import { HttpError } from '../../http.ts';
import { defineFeature, type RouteContext } from '../../platform/routes.ts';

export interface DebugRoutePorts {
  status(): Promise<unknown>;
  topics(): Promise<unknown>;
  session(context: RouteContext): Promise<boolean>;
  overlay(context: RouteContext): Promise<boolean>;
  shortcut(context: RouteContext): Promise<boolean>;
  tools(context: RouteContext): Promise<boolean>;
}

async function handle(context: RouteContext, request: (context: RouteContext) => Promise<boolean>) {
  if (!await request(context)) throw new HttpError(404, 'not found');
  return { handled: true as const };
}

export const debug = defineFeature<DebugRoutePorts>('debug', (debug, route) => [
  route('GET', 'debug', 'independent', false, async () => ({ status: 200, body: await debug.status() })),
  ...(['GET', 'POST'] as const).flatMap(method => [
    route(method, 'debug/session', 'independent', false, context => handle(context, debug.session)),
    route(method, 'debug/session/:session', 'independent', false, context => handle(context, debug.session)),
  ]),
  route('GET', 'debug/overlay', 'independent', false, context => handle(context, debug.overlay)),
  route('POST', 'debug/overlay', 'independent', false, context => handle(context, debug.overlay)),
  route('GET', 'debug/topics', 'independent', false, async () => ({ status: 200, body: await debug.topics() })),
  route('GET', 'debug/shortcut', 'independent', false, context => handle(context, debug.shortcut)),
  route('PUT', 'debug/shortcut', 'independent', false, context => handle(context, debug.shortcut)),
  route('GET', 'debug/presets', 'independent', false, context => handle(context, debug.tools)),
  route('PUT', 'debug/presets', 'independent', false, context => handle(context, debug.tools)),
  route('POST', 'debug/presets/:path*', 'independent', false, context => handle(context, debug.tools)),
  route('GET', 'debug/tools/:path*', 'independent', false, context => handle(context, debug.tools)),
  route('HEAD', 'debug/tools/:path*', 'independent', false, context => handle(context, debug.tools)),

]);
