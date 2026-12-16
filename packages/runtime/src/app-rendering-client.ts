import { managedSettingsEndpoint } from './component-settings-client.ts';
import { pollManagedSettings } from './managed-settings-poll.ts';
import { renderingChoiceErrors, selectRendering, type RenderingChoice } from './rendering-settings.ts';

export type AppRenderingChoice = RenderingChoice;

/** A published or ordinary page has no managed endpoint and keeps its launch settings. */
export function appRenderingEndpoint(href: string): URL | null {
  return managedSettingsEndpoint(href, '/api/app-rendering');
}

/** Report the app-owned inputs, not the current choice (which may already include panel overrides). */
export function reportAppRenderingBaseline(href: string, authored?: RenderingChoice, legacyScale?: number): void {
  const endpoint = appRenderingEndpoint(href);
  if (!endpoint) return;
  void fetch(endpoint, { method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(2000),
    body: JSON.stringify({ authored: selectRendering(authored), legacyScale }) }).catch(() => { /* older or unavailable panel */ });
}

/** Poll a run's complete sparse snapshot, not resolved defaults from a previous preset. */
export function watchAppRendering(options: { href: string; initial: AppRenderingChoice; defaults?: AppRenderingChoice; apply(choice: AppRenderingChoice): void; fetch?: typeof fetch; intervalMs?: number }): (() => void) | null {
  const defaults = options.defaults ?? options.initial;
  let last = JSON.stringify(selectRendering(options.initial));
  return pollManagedSettings({ ...options, endpoint: appRenderingEndpoint(options.href), maxLength: 1024, apply(value) {
    if (!value || renderingChoiceErrors(value).length) return;
    const choice = selectRendering(value, defaults);
    const key = JSON.stringify(choice);
    if (key === last) return;
    last = key;
    options.apply(choice);
  } });
}
