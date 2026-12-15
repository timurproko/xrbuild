import { managedSettingsEndpoint } from './component-settings-client.ts';
import { pollManagedSettings } from './managed-settings-poll.ts';
import { isAntialiasMode, isRenderScale, type AntialiasMode } from './rendering-settings.ts';

export interface AppRenderingChoice { antialias: AntialiasMode; renderScale: number }

/**
 * Where a run started from the panel reads its app's Render settings while it runs: the same managed launch scope as
 * its cursor and component settings. A packaged app or an ordinary page has none, and keeps the settings it started with.
 */
export function appRenderingEndpoint(href: string): URL | null {
  return managedSettingsEndpoint(href, '/api/app-rendering');
}

/** The panel's answer: only the fields saved for the app; an absent field is unset (the app's own default applies). */
function validChoice(value: unknown): value is Partial<AppRenderingChoice> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { antialias, renderScale } = value as Record<string, unknown>;
  return (antialias === undefined || isAntialiasMode(antialias)) && (renderScale === undefined || isRenderScale(renderScale));
}

/**
 * Serial bounded polling, as for the cursor: each Render change the panel saves for this app reaches `apply` within about
 * a second. A field the panel has not saved resolves to `defaults` (the app's own settings), so an untouched app keeps
 * them, and resetting a choice returns to them. An answer is applied only when it differs from the settings in use
 * (`initial` at first). Stops on 404 or when the returned function runs.
 */
export function watchAppRendering(options: { href: string; initial: AppRenderingChoice; defaults?: AppRenderingChoice; apply(choice: AppRenderingChoice): void; fetch?: typeof fetch; intervalMs?: number }): (() => void) | null {
  const defaults = options.defaults ?? options.initial;
  let last = `${options.initial.antialias}|${options.initial.renderScale}`;
  return pollManagedSettings({ ...options, endpoint: appRenderingEndpoint(options.href), maxLength: 1024, apply(value) {
    if (!validChoice(value)) return;
    const choice = { antialias: value.antialias ?? defaults.antialias, renderScale: value.renderScale ?? defaults.renderScale };
    const key = `${choice.antialias}|${choice.renderScale}`;
    if (key === last) return;
    last = key;
    options.apply(choice);
  } });
}
