import type { Route, RouteContext, RouteResult } from './routes.ts';

export function defineRoute<Ports = unknown>(
  method: string,
  path: string,
  feature: string,
  discovery: Route['discovery'] = 'wait',
  passive = false,
  handle?: (context: RouteContext, ports: Ports | undefined) => RouteResult | undefined | Promise<RouteResult | undefined>,
): Route {
  const invoke: Route['handle'] = handle ? (context, ports) => handle(context, ports as Ports | undefined) : () => undefined;
  return { method, path, feature, discovery, ...(passive ? { passive: true } : {}), handle: invoke };
}
