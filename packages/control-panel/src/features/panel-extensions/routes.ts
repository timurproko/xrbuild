import { HttpError } from '../../http.ts';
import { defineFeature, type RouteContext } from '../../platform/routes.ts';

export interface PanelExtensionRoutePorts { handle(context: RouteContext): Promise<boolean>; }

async function handle(context: RouteContext, extensions: PanelExtensionRoutePorts) {
  if (!await extensions.handle(context)) throw new HttpError(404, 'Extension route not found');
  return { handled: true as const };
}

export const panelExtensions = defineFeature<PanelExtensionRoutePorts>('panel-extensions', (extensions, route) => {
  const read = (method: 'GET' | 'HEAD', path: string) => route(method, path, 'wait', false, context => handle(context, extensions), false);
  const write = (method: 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'OPTIONS', path: string) => route(method, path, 'sync', false, context => handle(context, extensions));
  return [
    read('GET', 'panel-extensions'),
    read('HEAD', 'panel-extensions'),
    read('GET', 'panel-extensions/:extension'),
    read('GET', 'panel-extensions/:extension/:path*'),
    read('HEAD', 'panel-extensions/:extension'),
    read('HEAD', 'panel-extensions/:extension/:path*'),
    ...(['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'] as const).flatMap(method => [
      write(method, 'panel-extensions'),
      write(method, 'panel-extensions/:extension'),
      write(method, 'panel-extensions/:extension/:path*'),
    ]),
  ];
});
