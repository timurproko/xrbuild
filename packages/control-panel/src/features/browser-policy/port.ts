import { allowAutoFullscreen, autoFullscreenStatus, disallowAutoFullscreen, openChromePolicyPage } from '../../browser-fullscreen-policy.ts';
import type { BrowserPolicyRoutePorts } from './routes.ts';

/** The policy names the panel's own origin: the address it was opened at, else the port it listens on. */
export function createBrowserPolicyPort(panel: { readonly panelUrl: string | null }, port: number): BrowserPolicyRoutePorts {
  const origin = () => new URL(panel.panelUrl ?? `http://127.0.0.1:${port}/`).origin;
  return {
    openPolicy: () => openChromePolicyPage(),
    status: () => autoFullscreenStatus(origin()),
    allow: () => allowAutoFullscreen(origin()),
    disallow: () => disallowAutoFullscreen(origin()),
  };
}
