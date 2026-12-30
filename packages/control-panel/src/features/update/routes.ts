import { defineFeature } from '../../platform/routes.ts';
import { HttpError, readJson, sendJson } from '../../http.ts';
import { reviewedCommits } from './service.ts';
import type { UpdateRoutePort } from './contracts.ts';

export function developmentSnapshotRefusal(method: string, pathname: string, enabled: boolean): { status: number; body: unknown } | null {
  if (!enabled) return null;
  if (method === 'GET' && pathname === '/api/update/available') return { status: 200, body: { available: false, devSnapshot: true } };
  if (method === 'POST' && (pathname === '/api/update' || pathname.startsWith('/api/update/')))
    throw new HttpError(409, 'Update is disabled for an isolated development snapshot. Stop this panel and rerun the development command with --refresh.');
  return null;
}

export const update = defineFeature<UpdateRoutePort>('update', (service, route) => [
  route('GET', 'update/available', 'independent', false, ({ res }) => {
    sendJson(res, 200, service.available());
    return { handled: true };
  }),
  route('GET', 'update', 'independent', false, async ({ res }) => {
    sendJson(res, 200, await service.status());
    return { handled: true };
  }),
  route('GET', 'update/incoming', 'independent', false, ({ res }) => {
    sendJson(res, 200, service.incoming());
    return { handled: true };
  }),
  route('POST', 'update/incoming', 'independent', false, async ({ res }) => {
    let leave = () => {};
    // The browser closing the dialog drops the request: that stops the read's Git processes.
    res.once('close', () => { if (!res.writableFinished) leave(); });
    const read = await service.readIncoming(stop => { leave = stop; });
    sendJson(res, 200, read);
    return { handled: true };
  }),
  route('POST', 'update', 'independent', false, async ({ req, res }) => {
    const { reviewed } = await readJson<{ reviewed?: unknown }>(req);
    const result = await service.start(reviewedCommits(reviewed));
    sendJson(res, result.status, result.body);
    return { handled: true };
  }),
]);
