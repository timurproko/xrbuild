import { componentSettingsEndpoint } from './component-settings-client.ts';
import { isCursorScale, isCursorStyle, type CursorStyle } from './cursor-style.ts';

export interface AppCursorChoice { cursor: CursorStyle; cursorScale: number }

/**
 * Where a run started from the panel reads its app's cursor style and scale while it runs: the same managed launch
 * scope as its component settings. A packaged app or an ordinary page has none, and keeps the cursor it started with.
 */
export function appCursorEndpoint(href: string): URL | null {
  const endpoint = componentSettingsEndpoint(href);
  if (endpoint) endpoint.pathname = '/api/app-cursor';
  return endpoint;
}

function validChoice(value: unknown): value is AppCursorChoice {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && isCursorStyle((value as AppCursorChoice).cursor) && isCursorScale((value as AppCursorChoice).cursorScale);
}

/**
 * Serial bounded polling, as for component settings: each change the panel saves for this app reaches `apply` within
 * about a second. Stops when the panel says the run is over (404) or the returned function is called.
 */
export function watchAppCursor(options: { href: string; apply(choice: AppCursorChoice): void; fetch?: typeof fetch; intervalMs?: number }): (() => void) | null {
  const endpoint = appCursorEndpoint(options.href), request = options.fetch ?? globalThis.fetch;
  if (!endpoint || typeof request !== 'function') return null;
  let stopped = false, last = '', timer: ReturnType<typeof setTimeout> | undefined, controller: AbortController | undefined;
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
      const key = `${value.cursor}|${value.cursorScale}`;
      if (key === last) return;
      last = key;
      options.apply({ cursor: value.cursor, cursorScale: value.cursorScale });
    } catch { /* keep the current cursor while the panel is unavailable */ }
    finally { clearTimeout(timeout); controller = undefined; }
  };
  const poll = async () => {
    await read();
    if (!stopped) timer = setTimeout(poll, options.intervalMs ?? 1000);
  };
  void poll();
  return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
}
