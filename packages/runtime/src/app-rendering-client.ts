import { componentSettingsEndpoint } from './component-settings-client.ts';
import { isAntialiasMode, isRenderScale, type AntialiasMode } from './rendering-settings.ts';

export interface AppRenderingChoice { antialias: AntialiasMode; renderScale: number }

/**
 * Where a run started from the panel reads its app's Render settings while it runs: the same managed launch scope as
 * its cursor and component settings. A packaged app or an ordinary page has none, and keeps the settings it started with.
 */
export function appRenderingEndpoint(href: string): URL | null {
  const endpoint = componentSettingsEndpoint(href);
  if (endpoint) endpoint.pathname = '/api/app-rendering';
  return endpoint;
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
  const endpoint = appRenderingEndpoint(options.href), request = options.fetch ?? globalThis.fetch;
  if (!endpoint || typeof request !== 'function') return null;
  let stopped = false, last = `${options.initial.antialias}|${options.initial.renderScale}`;
  let timer: ReturnType<typeof setTimeout> | undefined, controller: AbortController | undefined;
  const read = async () => {
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), 2000);
    try {
      const response = await request(endpoint, { signal: controller.signal, cache: 'no-store' });
      if (response.status === 404) { stopped = true; return; }
      if (!response.ok) return;
      const text = await response.text();
      if (stopped || text.length > 1024) return;
      const value: unknown = JSON.parse(text);
      if (!validChoice(value)) return;
      const choice = { antialias: value.antialias ?? defaults.antialias, renderScale: value.renderScale ?? defaults.renderScale };
      const key = `${choice.antialias}|${choice.renderScale}`;
      if (key === last) return;
      last = key;
      options.apply(choice);
    } catch { /* keep the current settings while the panel is unavailable */ }
    finally { clearTimeout(timeout); controller = undefined; }
  };
  const poll = async () => {
    await read();
    if (!stopped) timer = setTimeout(poll, options.intervalMs ?? 1000);
  };
  void poll();
  return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
}
