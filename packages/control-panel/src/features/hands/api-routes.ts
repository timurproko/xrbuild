import type { Route } from '../../platform/routes.ts';
import { defineRoute } from '../../platform/routes.ts';
import { HttpError, sendJson } from '../../http.ts';
import type { HandSessions } from '../../hand-session.ts';
import type { HandsTools } from '../../hands-tools.ts';

export interface HandsApiPorts {
  sessions: Pick<HandSessions, 'handle'>;
  tools: Pick<HandsTools, 'handle' | 'status'>;
  pageRoute(method: string, path: string, req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<boolean>;
}

export function handsApiRoutes(ports: HandsApiPorts): Route[] {
  const session: Route['handle'] = async ({ req, res }) => {
    await ports.sessions.handle(req, res);
    return { handled: true };
  };
  const tools: Route['handle'] = async ({ method, path, url, req, res }) => {
    if (url.pathname === '/api/hands/tools' && method === 'GET') {
      sendJson(res, 200, await ports.tools.status());
      return { handled: true };
    }
    if (path.startsWith('hands/tools/') || (path === 'hands/tools' && (url.pathname === '/hands/tools/' || url.pathname === '/api/hands/tools/'))) {
      if (await ports.tools.handle(req, res)) return { handled: true };
      throw new HttpError(404, 'not found');
    }
    throw new HttpError(404, 'not found');
  };
  const panelRoute: Route['handle'] = async ({ method, path, req, res }) => {
    if (!await ports.pageRoute(method, path, req, res)) throw new HttpError(404, 'not found');
    return { handled: true };
  };
  const page = (method: string, path: string, discovery: 'wait' | 'sync' | 'independent') => defineRoute(method, path, 'hands', discovery, false, panelRoute);
  return [
    ...[
      page('DELETE', 'hands/presets/:id', 'sync'), page('GET', 'controllers/mappings', 'independent'),
      page('GET', 'hands', 'wait'), page('GET', 'hands/correction', 'wait'),
      page('GET', 'hands/correction/module/:owner/:module', 'wait'), page('GET', 'hands/postprocessing', 'wait'),
      page('GET', 'hands/presets', 'wait'), page('GET', 'hands/runtime', 'wait'),
      page('PATCH', 'hands/presets/:id', 'sync'), page('POST', 'hands/apply', 'sync'),
      page('POST', 'hands/correction/retry', 'sync'), page('POST', 'hands/drawing', 'sync'),
      page('POST', 'hands/postprocessing/retry', 'sync'), page('POST', 'hands/postprocessing/setup', 'sync'),
      page('POST', 'hands/postprocessing/setup-help', 'sync'), page('POST', 'hands/postprocessing/setup-input', 'sync'),
      page('POST', 'hands/postprocessing/setup-plan', 'sync'), page('POST', 'hands/postprocessing/setup/cancel', 'sync'),
      page('POST', 'hands/presets', 'sync'), page('POST', 'hands/presets/import', 'sync'),
      page('PUT', 'hands', 'sync'), page('PUT', 'hands/correction', 'sync'), page('PUT', 'hands/postprocessing', 'sync'),
      page('PUT', 'hands/presets/:id/values', 'sync'), page('PUT', 'hands/presets/order', 'sync'), page('PUT', 'hands/presets/selected', 'sync'),
    ],
    defineRoute('GET', 'hands/session', 'hands', 'independent', false, session),
    defineRoute('POST', 'hands/session', 'hands', 'independent', false, session),
    defineRoute('POST', 'hands/session/:path*', 'hands', 'independent', false, session),
    defineRoute('GET', 'hands/tools', 'hands', 'independent', false, tools),
    defineRoute('GET', 'hands/tools/:path*', 'hands', 'independent', false, tools),
    defineRoute('PUT', 'hands/tools/preferences', 'hands', 'independent', false, tools),
  ];
}
