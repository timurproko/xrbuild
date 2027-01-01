import { defineFeature } from '../../platform/routes.ts';
import { sendJson } from '../../http.ts';
import type { PanelFreshness } from '../../panel-freshness.ts';

export interface PanelStatusPort {
  freshness(): PanelFreshness;
  /** A plugin change or a plugin service that only a panel restart recovers. */
  pluginRestartNeeded(): boolean;
  instanceId(): string;
  updateActivation(): unknown;
  updateQueued(): boolean;
}

export const platform = defineFeature<PanelStatusPort>('platform', (port, route) => [
  route('GET', 'panel', 'independent', false, ({ res }) => {
    const freshness = port.freshness(), pluginRestartNeeded = port.pluginRestartNeeded();
    sendJson(res, 200, { ...freshness, outdated: freshness.outdated || pluginRestartNeeded, pluginRestartNeeded, instanceId: port.instanceId(), updateActivation: port.updateActivation(), updateQueued: port.updateQueued() });
    return { handled: true };
  }),
]);
