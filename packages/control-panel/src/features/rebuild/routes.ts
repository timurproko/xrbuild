import { defineFeature } from '../../platform/routes.ts';
import { HttpError, readJson, sendJson } from '../../http.ts';
import type { DesktopSetupBody, RebuildRoutePort } from './contracts.ts';

export const rebuild = defineFeature<RebuildRoutePort>('rebuild', (service, route) => [
  route('GET', 'host', 'independent', false, async ({ res }) => {
    sendJson(res, 200, await service.hostStatus());
    return { handled: true };
  }),
  route('GET', 'background-rebuild', 'wait', false, ({ res }) => {
    sendJson(res, 200, service.backgroundRebuildState());
    return { handled: true };
  }),
  route('POST', 'background-rebuild', 'sync', false, async ({ req, res }) => {
    const { enabled } = await readJson<{ enabled?: unknown }>(req);
    if (typeof enabled !== 'boolean') throw new HttpError(400, 'enabled must be true or false');
    sendJson(res, 200, service.setBackgroundRebuild(enabled));
    return { handled: true };
  }),
  route('POST', 'background-rebuild/retry', 'sync', false, ({ res }) => {
    if (!service.retryBackgroundRebuild()) throw new HttpError(409, 'Background rebuilds are off');
    sendJson(res, 200, service.backgroundRebuildState());
    return { handled: true };
  }),
  route('GET', 'host/setup', 'wait', false, async ({ res }) => {
    sendJson(res, 200, await service.desktopCheck());
    return { handled: true };
  }),
  route('POST', 'host/setup', 'sync', false, async ({ req, res }) => {
    const job = await service.setupDesktop(await readJson<DesktopSetupBody>(req));
    sendJson(res, 202, { ...job, lines: undefined });
    return { handled: true };
  }),
  route('POST', 'host/rebuild', 'sync', false, async ({ req, res }) => {
    const refusal = await service.hostRebuildRefusal();
    if (refusal) throw new HttpError(409, refusal);
    const { all = false } = await readJson<{ all?: unknown }>(req);
    if (typeof all !== 'boolean') throw new HttpError(400, 'all must be true or false');
    sendJson(res, 202, { ...service.hostRebuild(all), lines: undefined });
    return { handled: true };
  }),
]);
