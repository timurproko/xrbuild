// What the Plugins and Settings pages keep between redraws, outside the page's inventory: typed configuration that is
// not saved yet, and the plugins whose change is being applied. A page redraws from its inventory; the small views that
// show this (the Not saved label, the Saving spinner) follow it through `usePluginUi` without a redraw.
import { useSyncExternalStore } from 'react';

/** Unsaved typed configuration values per plugin; they survive switch changes and redraws until saved. */
export const pluginConfigDrafts = new Map<string, Record<string, unknown>>();

export const SETTINGS_SAVING_DELAY_MS = 300;

/** Plugins with a change under way past the spinner's delay, with how many. */
export const settingsSaving = new Map<string, number>();

let version = 0;
const listeners = new Set<() => void>();

export function notifyPluginUi() {
  version++;
  for (const listener of [...listeners]) listener();
}

export function usePluginUi() {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => version);
}
