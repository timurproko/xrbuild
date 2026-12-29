import { HttpError } from '../../http.ts';
import type { PanelFeature } from '../../platform/routes.ts';
import { defineRoute as route } from '../../platform/define-route.ts';

interface DebugPorts {
  status(): Promise<unknown>;
  topics(): Promise<unknown>;
  session(): Promise<boolean>;
  overlay(): Promise<boolean>;
  shortcut(): Promise<boolean>;
}

export const debug: PanelFeature = { id: 'debug', routes: [
  route<DebugPorts>('GET', 'debug', 'debug', 'wait', false, async (_context, debug) => {
    if (!debug) return undefined;
    return { status: 200, body: await debug.status() };
  }),
  ...(['GET', 'POST'] as const).flatMap(method => [
    route<DebugPorts>(method, 'debug/session', 'debug', method === 'GET' ? 'wait' : 'sync', false, async (_context, debug) => {
      if (!debug) return undefined;
      if (!await debug.session()) throw new HttpError(404, 'not found');
      return { handled: true };
    }),
    route<DebugPorts>(method, 'debug/session/:session', 'debug', method === 'GET' ? 'wait' : 'sync', false, async (_context, debug) => {
      if (!debug) return undefined;
      if (!await debug.session()) throw new HttpError(404, 'not found');
      return { handled: true };
    }),
  ]),
  route<DebugPorts>('GET', 'debug/overlay', 'debug', 'wait', false, async (_context, debug) => {
    if (!debug) return undefined;
    if (!await debug.overlay()) throw new HttpError(404, 'not found');
    return { handled: true };
  }),
  route<DebugPorts>('POST', 'debug/overlay', 'debug', 'sync', false, async (_context, debug) => {
    if (!debug) return undefined;
    if (!await debug.overlay()) throw new HttpError(404, 'not found');
    return { handled: true };
  }),
  route<DebugPorts>('GET', 'debug/topics', 'debug', 'wait', false, async (_context, debug) => {
    if (!debug) return undefined;
    return { status: 200, body: await debug.topics() };
  }),
  route<DebugPorts>('GET', 'debug/shortcut', 'debug', 'wait', false, async (_context, debug) => {
    if (!debug) return undefined;
    if (!await debug.shortcut()) throw new HttpError(404, 'not found');
    return { handled: true };
  }),
  route<DebugPorts>('PUT', 'debug/shortcut', 'debug', 'sync', false, async (_context, debug) => {
    if (!debug) return undefined;
    if (!await debug.shortcut()) throw new HttpError(404, 'not found');
    return { handled: true };
  }),
] };
