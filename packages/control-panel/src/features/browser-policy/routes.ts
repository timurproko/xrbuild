import { defineFeature } from '../../platform/routes.ts';

export interface BrowserPolicyRoutePorts {
  openPolicy(): Promise<void>;
  status(): Promise<object>;
  allow(): Promise<object>;
  disallow(): Promise<object>;
}

export const browserPolicy = defineFeature<BrowserPolicyRoutePorts>('browser-policy', (policy, route) => [
  route('POST', 'browser/chrome-policy', 'independent', false, async () => {
    await policy.openPolicy();
    return { status: 200, body: { opened: true } };
  }),
  route('GET', 'browser/auto-fullscreen', 'independent', false, async () => ({ status: 200, body: await policy.status() })),
  route('POST', 'browser/auto-fullscreen', 'independent', false, async () => {
    const result = await policy.allow();
    return { status: 200, body: { ...result, ...await policy.status() } };
  }),
  route('DELETE', 'browser/auto-fullscreen', 'independent', false, async () => {
    const result = await policy.disallow();
    return { status: 200, body: { ...result, ...await policy.status() } };
  }),
]);
