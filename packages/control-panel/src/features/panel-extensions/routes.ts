import { HttpError } from '../../http.ts';
import type { PanelFeature } from '../../platform/routes.ts';
import { defineRoute as route } from '../../platform/define-route.ts';

interface ExtensionPorts { handle(): Promise<boolean>; }

async function handle(_context: unknown, extensions: ExtensionPorts | undefined) {
  if (!extensions) return undefined;
  if (!await extensions.handle()) throw new HttpError(404, 'Extension route not found');
  return { handled: true as const };
}

export const panelExtensions: PanelFeature = { id: 'panel-extensions', routes: [
  route<ExtensionPorts>('GET', 'panel-extensions', 'panel-extensions', 'wait', false, handle),
  route<ExtensionPorts>('HEAD', 'panel-extensions', 'panel-extensions', 'wait', false, handle),
  route<ExtensionPorts>('POST', 'panel-extensions', 'panel-extensions', 'sync', false, handle),
  route<ExtensionPorts>('PUT', 'panel-extensions', 'panel-extensions', 'sync', false, handle),
  route<ExtensionPorts>('DELETE', 'panel-extensions', 'panel-extensions', 'sync', false, handle),
  route<ExtensionPorts>('GET', 'panel-extensions/:extension', 'panel-extensions', 'wait', false, handle),
  route<ExtensionPorts>('HEAD', 'panel-extensions/:extension', 'panel-extensions', 'wait', false, handle),
  route<ExtensionPorts>('POST', 'panel-extensions/:extension', 'panel-extensions', 'sync', false, handle),
  route<ExtensionPorts>('PUT', 'panel-extensions/:extension', 'panel-extensions', 'sync', false, handle),
  route<ExtensionPorts>('DELETE', 'panel-extensions/:extension', 'panel-extensions', 'sync', false, handle),
] };
