import { HttpError } from '../../http.ts';
import { defineFeature, type RouteContext } from '../../platform/routes.ts';

export interface PanelExtensionRoutePorts { handle(context: RouteContext): Promise<boolean>; }

async function handle(context: RouteContext, extensions: PanelExtensionRoutePorts) {
  if (!await extensions.handle(context)) throw new HttpError(404, 'Extension route not found');
  return { handled: true as const };
}

export const panelExtensions = defineFeature<PanelExtensionRoutePorts>('panel-extensions', (extensions, route) => [
  route('GET', 'panel-extensions', 'wait', false, context => handle(context, extensions)),
  route('HEAD', 'panel-extensions', 'wait', false, context => handle(context, extensions)),
  route('POST', 'panel-extensions', 'sync', false, context => handle(context, extensions)),
  route('PUT', 'panel-extensions', 'sync', false, context => handle(context, extensions)),
  route('DELETE', 'panel-extensions', 'sync', false, context => handle(context, extensions)),
  route('GET', 'panel-extensions/:extension', 'wait', false, context => handle(context, extensions)),
  route('GET', 'panel-extensions/:extension/:path*', 'wait', false, context => handle(context, extensions)),
  route('HEAD', 'panel-extensions/:extension', 'wait', false, context => handle(context, extensions)),
  route('HEAD', 'panel-extensions/:extension/:path*', 'wait', false, context => handle(context, extensions)),
  route('POST', 'panel-extensions/:extension', 'sync', false, context => handle(context, extensions)),
  route('POST', 'panel-extensions/:extension/:path*', 'sync', false, context => handle(context, extensions)),
  route('PUT', 'panel-extensions/:extension', 'sync', false, context => handle(context, extensions)),
  route('PUT', 'panel-extensions/:extension/:path*', 'sync', false, context => handle(context, extensions)),
  route('DELETE', 'panel-extensions/:extension', 'sync', false, context => handle(context, extensions)),
  route('DELETE', 'panel-extensions/:extension/:path*', 'sync', false, context => handle(context, extensions)),
]);
