import type { IncomingMessage, ServerResponse } from 'node:http';

export type DiscoveryPolicy = 'independent' | 'wait' | 'wait-stale' | 'sync';

const PASSIVE_REQUESTS: ReadonlySet<string> = new Set(['/api/ping', '/api/activity', '/api/app-rendering', '/api/app-ai', '/api/headset/frame', '/api/headset/prepare']);

export function isPassiveRequest(pathname: string, route?: Pick<Route, 'passive'>): boolean {
  return route?.passive ?? PASSIVE_REQUESTS.has(pathname);
}

export interface RouteContext {
  method: string;
  path: string;
  params: Readonly<Record<string, string>>;
  url: URL;
  req: IncomingMessage;
  res: ServerResponse;
}

export type RouteResult = { status: number; body: unknown } | { handled: true };

export interface Route {
  method: string;
  path: string;
  feature: string;
  discovery: DiscoveryPolicy;
  passive?: boolean;
  discoveryHeader?: boolean;
  /** Literal segments also match their decoded form. Only features that serve encoded paths opt in. */
  decodeLiterals?: boolean;
  handle: (context: RouteContext) => RouteResult | undefined | Promise<RouteResult | undefined>;
}

export interface RouteMatch {
  route: Route;
  params: Readonly<Record<string, string>>;
}

export interface PanelFeature<Ports> {
  id: string;
  routes: (ports: Ports) => Route[];
  start?: (ports: Ports) => void | Promise<void>;
  dispose?: (ports: Ports) => void | Promise<void>;
}

export type FeatureRoute = (method: string, path: string, discovery: DiscoveryPolicy, passive: boolean, handle: Route['handle'], discoveryHeader?: boolean) => Route;

export function defineRoute(
  method: string,
  path: string,
  feature: string,
  discovery: DiscoveryPolicy,
  passive: boolean,
  handle: Route['handle'],
  discoveryHeader?: boolean,
): Route {
  return { method, path, feature, discovery, ...(passive ? { passive: true } : {}), ...(discoveryHeader === undefined ? {} : { discoveryHeader }), handle };
}

export function defineFeature<Ports>(
  id: string,
  routes: (ports: Ports, route: FeatureRoute) => Route[],
  options: { decodeLiterals?: boolean } = {},
): PanelFeature<Ports> {
  const define = (method: string, path: string, discovery: DiscoveryPolicy, passive: boolean, handle: Route['handle'], discoveryHeader?: boolean) =>
    ({ ...defineRoute(method, path, id, discovery, passive, handle, discoveryHeader), ...(options.decodeLiterals ? { decodeLiterals: true } : {}) });
  return { id, routes: ports => routes(ports, define) };
}

/** A literal segment of a route that opts in matches its decoded form: an encoded letter names the same route. */
function decodeSegment(segment: string): string {
  try { return decodeURIComponent(segment); }
  catch { return segment; }
}

function segments(path: string): string[] {
  return path.split('/').filter(Boolean);
}

function parameterRank(segment: string): number {
  if (!segment.startsWith(':')) return 0;
  return segment.endsWith('*') ? 2 : 1;
}

function compareRouteSpecificity(left: Route, right: Route): number {
  const leftSegments = segments(left.path), rightSegments = segments(right.path);
  const sharedLength = Math.min(leftSegments.length, rightSegments.length);
  for (let index = 0; index < sharedLength; index += 1) {
    const leftRank = parameterRank(leftSegments[index]!);
    const rightRank = parameterRank(rightSegments[index]!);
    if (leftRank !== rightRank) return leftRank - rightRank;
  }
  return rightSegments.length - leftSegments.length;
}

/** The path's segments as the old Panel matched them: each one decoded, then split again on its own slashes. */
function decodedSegments(path: string): string[] {
  return segments(path).flatMap(segment => decodeSegment(segment).split('/')).filter(Boolean);
}

/**
 * Literal segments of a route that opts in to decodeLiterals match the decoded path, so an encoded separator
 * (run%2Fstop) names the same route as run/stop. A route matched that way is not one of the independent reads: the
 * old gate only let the plain segments through, so it waits for discovery as any other request does.
 */
export function match(routes: readonly Route[], method: string, path: string): RouteMatch | undefined {
  const raw = segments(path), decoded = decodedSegments(path);
  const actualFor = (route: Route) => route.decodeLiterals ? decoded : raw;
  const candidates = routes
    .filter(route => {
      if (route.method.toUpperCase() !== method.toUpperCase()) return false;
      const pattern = segments(route.path), actual = actualFor(route);
      const restIndex = pattern.findIndex(segment => segment.startsWith(':') && segment.endsWith('*'));
      if (restIndex === -1) return pattern.length === actual.length;
      return restIndex === pattern.length - 1 && actual.length > restIndex;
    })
    .sort(compareRouteSpecificity);
  for (const route of candidates) {
    const pattern = segments(route.path), actual = actualFor(route);
    // Decoded segments are already decoded, so a parameter is read from them as they are.
    const value = (segment: string) => route.decodeLiterals ? segment : decodeURIComponent(segment);
    const params: Record<string, string> = {};
    let matched = true;
    for (let index = 0; index < pattern.length; index += 1) {
      const expected = pattern[index]!;
      if (expected.startsWith(':') && expected.endsWith('*')) {
        // A rest parameter is nonempty, so the exact GET debug route stays outside debug/:path*.
        try { params[expected.slice(1, -1)] = actual.slice(index).map(value).join('/'); }
        catch { matched = false; }
        break;
      }
      if (expected.startsWith(':')) {
        try { params[expected.slice(1)] = value(actual[index]!); }
        catch { matched = false; break; }
      } else if (expected !== actual[index]) { matched = false; break; }
    }
    if (!matched) continue;
    const separatorAlias = route.decodeLiterals === true && raw.some(segment => decodeSegment(segment).includes('/'));
    return { route: separatorAlias && route.discovery === 'independent' ? { ...route, discovery: 'wait' } : route, params };
  }
  return undefined;
}

export async function prepareRoute(route: Route, method: string, actions: {
  wait: (allowStale: boolean) => Promise<boolean | null>;
  synchronize: () => Promise<void>;
}): Promise<boolean | null> {
  const policy = route.discovery;
  if (policy === 'independent') return false;
  if (policy === 'sync') { await actions.synchronize(); return false; }
  if (['GET', 'HEAD'].includes(method.toUpperCase())) return actions.wait(policy === 'wait-stale');
  await actions.synchronize();
  return false;
}

export function createDispatcher(routes: readonly Route[]) {
  return {
    match(method: string, path: string) { return match(routes, method, path); },
    prepare(route: Route, method: string, actions: Parameters<typeof prepareRoute>[2]) { return prepareRoute(route, method, actions); },
    async dispatch(method: string, path: string, context: Omit<RouteContext, 'method' | 'path' | 'params'>) {
      const result = match(routes, method, path);
      if (!result) return undefined;
      return result.route.handle({ ...context, method, path, params: result.params });
    },
  };
}
