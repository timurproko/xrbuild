import { managedSettingsEndpoint } from './component-settings-client.ts';
import { pollManagedSettings } from './managed-settings-poll.ts';
import { renderingChoiceErrors, selectRendering, type RenderingChoice } from './rendering-settings.ts';

export type AppRenderingChoice = RenderingChoice;

/** A published or ordinary page has no managed endpoint and keeps its launch settings. */
export function appRenderingEndpoint(href: string): URL | null {
  return managedSettingsEndpoint(href, '/api/app-rendering');
}

/** Report the app-owned inputs, not the current choice (which may already include panel overrides). */
export function reportAppRenderingBaseline(href: string, authored?: RenderingChoice, legacyScale?: number, stop?: AbortSignal): Promise<boolean> | undefined {
  const endpoint = appRenderingEndpoint(href);
  if (!endpoint) return;
  const timeout = AbortSignal.timeout(2000), signal = stop ? AbortSignal.any([stop, timeout]) : timeout;
  return fetch(endpoint, { method: 'POST', credentials: 'omit', signal,
    body: JSON.stringify({ authored: selectRendering(authored), legacyScale }) }).then(response => response.ok, () => false);
}

/** Keep one report in flight and send only the newest queued authored state. */
export function appRenderingReporter(href: string, legacyScale?: number) {
  const lifetime = new AbortController();
  let pending: RenderingChoice | undefined, sent = '', busy = false;
  async function flush() {
    busy = true;
    try {
      while (pending && !lifetime.signal.aborted) {
        const choice = pending;
        pending = undefined;
        const key = JSON.stringify(choice);
        if (key === sent) continue;
        if (await reportAppRenderingBaseline(href, choice, legacyScale, lifetime.signal)) sent = key;
      }
    } finally { busy = false; }
  }
  return {
    report(choice: RenderingChoice) { if (!lifetime.signal.aborted) { pending = choice; if (!busy) void flush(); } },
    dispose() { lifetime.abort(); pending = undefined; },
  };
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
