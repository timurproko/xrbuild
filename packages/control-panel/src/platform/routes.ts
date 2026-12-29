export type DiscoveryPolicy = 'independent' | 'wait' | 'wait-stale' | 'sync';

const PASSIVE_REQUESTS: ReadonlySet<string> = new Set(['/api/ping', '/api/activity', '/api/app-rendering', '/api/app-ai', '/api/headset/frame', '/api/headset/prepare']);

export function isPassiveRequest(pathname: string, route?: Pick<Route, 'passive'>): boolean {
  return route?.passive ?? PASSIVE_REQUESTS.has(pathname);
}

export interface RouteContext {
  method: string;
  path: string;
  params: Readonly<Record<string, string>>;
  url?: URL;
}

export type RouteResult = { status: number; body: unknown } | { handled: true };

export interface Route {
  method: string;
  path: string;
  feature: string;
  discovery: DiscoveryPolicy;
  passive?: boolean;
  handle: (context: RouteContext, ports?: unknown) => RouteResult | undefined | Promise<RouteResult | undefined>;
}

export interface RouteMatch {
  route: Route;
  params: Readonly<Record<string, string>>;
}

export interface PanelFeature {
  id: string;
  routes: Route[];
  start?: () => void | Promise<void>;
  dispose?: () => void | Promise<void>;
}

function segments(path: string): string[] {
  return path.split('/').filter(Boolean);
}

function compareRouteSpecificity(left: Route, right: Route): number {
  const leftSegments = segments(left.path), rightSegments = segments(right.path);
  for (let index = 0; index < leftSegments.length; index += 1) {
    const leftLiteral = !leftSegments[index]!.startsWith(':');
    const rightLiteral = !rightSegments[index]!.startsWith(':');
    if (leftLiteral !== rightLiteral) return leftLiteral ? -1 : 1;
  }
  return 0;
}

export function match(routes: readonly Route[], method: string, path: string): RouteMatch | undefined {
  const actual = segments(path);
  const candidates = routes
    .filter(route => route.method.toUpperCase() === method.toUpperCase() && segments(route.path).length === actual.length)
    .sort(compareRouteSpecificity);
  for (const route of candidates) {
    const pattern = segments(route.path);
    const params: Record<string, string> = {};
    let matched = true;
    for (let index = 0; index < pattern.length; index += 1) {
      const expected = pattern[index]!;
      if (expected.startsWith(':')) {
        try { params[expected.slice(1)] = decodeURIComponent(actual[index]!); }
        catch { matched = false; break; }
      } else if (expected !== actual[index]) { matched = false; break; }
    }
    if (matched) return { route, params };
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
    async dispatch(method: string, path: string, context: Omit<RouteContext, 'method' | 'path' | 'params'> = {}, ports: Readonly<Record<string, unknown>> = {}) {
      const result = match(routes, method, path);
      if (!result) return undefined;
      return result.route.handle({ ...context, method, path, params: result.params }, ports[result.route.feature]);
    },
  };
}
