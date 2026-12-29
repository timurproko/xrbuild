import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Plugin } from '../../shared/models/plugin-model.ts';
import { pluginIssue } from '../../shared/models/plugin-model.ts';
import { extensionGap, watchExtensionGaps } from '../../shared/extension-availability.js';

const SHOW_AFTER = 5_000;

/** Keep inventory-backed forms intact while discovery temporarily has no service-backed values. */
export function mergePluginAvailability(current: Plugin, previous?: Plugin) {
  const same = previous !== undefined && previous.key === current.key && previous.enabled === current.enabled && previous.selected === current.selected;
  if (current.availability?.state !== 'unavailable') return { ...current, availabilitySince: undefined, hasKnownContent: true };
  const known = same && previous?.hasKnownContent === true && !pluginIssue(previous);
  const content = known && previous ? { destinationStatus: previous.destinationStatus, config: previous.config, configValues: previous.configValues, configRevision: previous.configRevision,
    settings: previous.settings, values: previous.values, panelSettings: previous.panelSettings, panelValues: previous.panelValues, samples: previous.samples } : {};
  return { ...current, ...content, hasKnownContent: known,
    availabilitySince: same && previous?.availabilitySince !== undefined ? previous.availabilitySince : Date.now() };
}

export function usePluginAvailability(plugin: Plugin) {
  const transport = useSyncExternalStore(watchExtensionGaps, () => extensionGap(plugin.key));
  const inventory = plugin.availability?.state === 'unavailable' ? plugin.availability : null;
  // Invalid, unselected, unbuilt and intentionally disabled plugins already have their own presentation.
  const canBeUnavailable = plugin.enabled && !pluginIssue(plugin);
  const since = canBeUnavailable ? Math.min(inventory ? plugin.availabilitySince ?? Infinity : Infinity, transport?.since ?? Infinity) : Infinity;
  const paused = Number.isFinite(since);
  const [shownSince, show] = useState<number | null>(null);
  useEffect(() => {
    if (!paused) { show(null); return; }
    const remaining = since + SHOW_AFTER - Date.now();
    if (remaining <= 0) { show(since); return; }
    const timer = setTimeout(() => show(since), remaining);
    return () => clearTimeout(timer);
  }, [since, paused]);
  const restart = inventory?.recovery === 'restart' || transport?.recovery === 'restart';
  return { canBeUnavailable, paused, show: paused && (shownSince === since || Date.now() >= since + SHOW_AFTER),
    reason: restart ? 'Restart the panel to use this plugin.' : inventory?.reason ?? 'Reconnecting.',
    titlesOnly: paused && plugin.hasKnownContent === false };
}