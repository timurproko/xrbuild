import type { IncomingMessage, ServerResponse } from 'node:http';

export type DiscoveryPolicy = 'independent' | 'wait' | 'wait-stale' | 'sync';

const PASSIVE_REQUESTS: ReadonlySet<string> = new Set(['/api/ping', '/api/activity', '/api/app-rendering', '/api/app-hands', '/api/app-measurements','/api/app-ai', '/api/headset/frame', '/api/headset/prepare', '/api/headset-eyes']);

export function isPassiveRequest(pathname: string, route?: Pick<Route, 'passive'>): boolean {
  return route?.passive ?? PASSIVE_REQUESTS.has(pathname);
}

export type DecodeMode = 'segments' | 'joined';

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
  /** Only routes that opt in decode their segments; see matchRoute. */
  decodeLiterals?: DecodeMode;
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
  options: { decodeLiterals?: DecodeMode } = {},
): PanelFeature<Ports> {
  const define = (method: string, path: string, discovery: DiscoveryPolicy, passive: boolean, handle: Route['handle'], discoveryHeader?: boolean) =>
    ({ ...defineRoute(method, path, id, discovery, passive, handle, discoveryHeader), ...(options.decodeLiterals ? { decodeLiterals: options.decodeLiterals } : {}) });
  return { id, routes: ports => routes(ports, define) };
}

/** A segment decoded as the old server did; a malformed one stays as it was sent. */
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

/**
 * Matches one route against the raw path segments. Raw segments are the default. A route that opts in compares its literals
 * in one of two ways the old server used: `segments` decodes each segment (the server's own checks), `joined` decodes each
 * segment and joins them with '/' into the key Panel.route switched on, so an encoded separator in a literal names the same
 * route. Parameters are always decoded once, strictly, from their raw segment: a malformed one refuses the route.
 */
function matchRoute(route: Route, raw: string[]): Record<string, string> | undefined {
  const pattern = segments(route.path);
  if (route.decodeLiterals === 'joined') {
    // The key Panel.route switched on: literal routes only, compared as one string.
    return !pattern.some(segment => segment.startsWith(':')) && raw.map(decodeSegment).join('/') === pattern.join('/') ? {} : undefined;
  }
  const actual = route.decodeLiterals === 'segments' ? raw.map(decodeSegment) : raw;
  const restIndex = pattern.findIndex(segment => segment.startsWith(':') && segment.endsWith('*'));
  if (restIndex === -1 ? pattern.length !== actual.length : !(restIndex === pattern.length - 1 && actual.length > restIndex)) return undefined;
  const params: Record<string, string> = {};
  for (let index = 0; index < pattern.length; index += 1) {
    const expected = pattern[index]!;
    if (expected.startsWith(':') && expected.endsWith('*')) {
      // A rest parameter is nonempty, so the exact GET debug route stays outside debug/:path*.
      try { params[expected.slice(1, -1)] = raw.slice(index).map(segment => decodeURIComponent(segment)).join('/'); }
      catch { return undefined; }
      break;
    }
    if (expected.startsWith(':')) {
      try { params[expected.slice(1)] = decodeURIComponent(raw[index]!); }
      catch { return undefined; }
    } else if (expected !== actual[index]) return undefined;
  }
  return params;
}

export function match(routes: readonly Route[], method: string, path: string): RouteMatch | undefined {
  const raw = segments(path);
  const candidates = routes
    .filter(route => route.method.toUpperCase() === method.toUpperCase())
    .sort(compareRouteSpecificity);
  for (const route of candidates) {
    const params = matchRoute(route, raw);
    if (!params) continue;
    // An encoded separator alias to a joined literal is not one of the independent reads: the old gate only let the plain
    // segments through, so it waits for discovery as any other request does. A slash inside a parameter is no alias.
    const separatorAlias = route.decodeLiterals === 'joined' && raw.some(segment => decodeSegment(segment).includes('/'));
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
