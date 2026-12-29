import { defineFeature } from '../../platform/routes.ts';
import { sendJson } from '../../http.ts';
import type { UpdateRoutePort } from './contracts.ts';

export const update = defineFeature<UpdateRoutePort>('update', (service, route) => [
  route('GET', 'update/available', 'independent', false, ({ res }) => {
    sendJson(res, 200, service.available());
    return { handled: true };
  }),
  route('GET', 'update', 'independent', false, async ({ res }) => {
    sendJson(res, 200, await service.status());
    return { handled: true };
  }),
  route('POST', 'update', 'independent', false, async ({ res }) => {
    const result = await service.start();
    sendJson(res, result.status, result.body);
    return { handled: true };
  }),
]);
