import type { Route } from '../../platform/routes.ts';
import { defineRoute } from '../../platform/routes.ts';
import { HttpError, sendJson } from '../../http.ts';
import type { HandsApiPorts } from './contracts.ts';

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
    if (!await ports.page.pageRoute(method, path, req, res)) throw new HttpError(404, 'not found');
    return { handled: true };
  };
  // These writes read the plugin catalog from disk themselves and never touch packager or publisher services. A forced
  // plugin scan before them took 2 to 20 s on a slow disk, so a save waited behind a scan it does not use. Only the
  // postprocessing setup routes keep 'sync': an install changes plugin files, so the services must be fresh around it.
  const page = (method: string, path: string, discovery: 'wait' | 'sync' | 'independent') => defineRoute(method, path, 'hands', discovery, false, panelRoute);
  return [
    ...[
      page('DELETE', 'hands/presets/:id', 'independent'), page('GET', 'controllers/mappings', 'independent'),
      page('GET', 'hands', 'wait'), page('GET', 'hands/correction', 'wait'),
      page('GET', 'hands/correction/module/:owner/:module', 'wait'), page('GET', 'hands/postprocessing', 'wait'),
      page('GET', 'hands/presets', 'wait'), page('GET', 'hands/runtime', 'wait'),
      page('PATCH', 'hands/presets/:id', 'independent'), page('POST', 'hands/apply', 'independent'),
      page('POST', 'hands/correction/retry', 'independent'), page('POST', 'hands/drawing', 'independent'),
      page('POST', 'hands/postprocessing/retry', 'independent'), page('POST', 'hands/postprocessing/setup', 'sync'),
      page('POST', 'hands/postprocessing/setup-help', 'sync'), page('POST', 'hands/postprocessing/setup-input', 'sync'),
      page('POST', 'hands/postprocessing/setup-plan', 'sync'), page('POST', 'hands/postprocessing/setup/cancel', 'sync'),
      page('POST', 'hands/presets', 'independent'), page('POST', 'hands/presets/import', 'independent'),
      page('PUT', 'hands', 'independent'), page('PUT', 'hands/correction', 'independent'), page('PUT', 'hands/postprocessing', 'independent'),
      page('PUT', 'hands/presets/:id/values', 'independent'), page('PUT', 'hands/presets/order', 'independent'), page('PUT', 'hands/presets/selected', 'independent'),
    ],
    defineRoute('GET', 'hands/session', 'hands', 'independent', false, session),
    defineRoute('POST', 'hands/session', 'hands', 'independent', false, session),
    defineRoute('POST', 'hands/session/:path*', 'hands', 'independent', false, session),
    defineRoute('GET', 'hands/tools', 'hands', 'independent', false, tools),
    defineRoute('GET', 'hands/tools/:path*', 'hands', 'independent', false, tools),
    defineRoute('PUT', 'hands/tools/preferences', 'hands', 'independent', false, tools),
  ];
}
