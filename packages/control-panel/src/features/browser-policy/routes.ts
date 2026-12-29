import type { PanelFeature } from '../../platform/routes.ts';
import { defineRoute as route } from '../../platform/define-route.ts';

interface BrowserPolicyPorts {
  openPolicy(): Promise<void>;
  status(): Promise<object>;
  allow(): Promise<object>;
  disallow(): Promise<object>;
}

export const browserPolicy: PanelFeature = { id: 'browser-policy', routes: [
  route<BrowserPolicyPorts>('POST', 'browser/chrome-policy', 'browser-policy', 'sync', false, async (_context, policy) => {
    if (!policy) return undefined;
    await policy.openPolicy();
    return { status: 200, body: { opened: true } };
  }),
  route<BrowserPolicyPorts>('GET', 'browser/auto-fullscreen', 'browser-policy', 'wait', false, async (_context, policy) => {
    if (!policy) return undefined;
    return { status: 200, body: await policy.status() };
  }),
  route<BrowserPolicyPorts>('POST', 'browser/auto-fullscreen', 'browser-policy', 'sync', false, async (_context, policy) => {
    if (!policy) return undefined;
    const result = await policy.allow();
    return { status: 200, body: { ...result, ...await policy.status() } };
  }),
  route<BrowserPolicyPorts>('DELETE', 'browser/auto-fullscreen', 'browser-policy', 'sync', false, async (_context, policy) => {
    if (!policy) return undefined;
    const result = await policy.disallow();
    return { status: 200, body: { ...result, ...await policy.status() } };
  }),
] };
