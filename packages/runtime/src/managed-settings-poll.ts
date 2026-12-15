/** Run-scoped settings share serial polling, finite requests and retirement on 404. */
export function pollManagedSettings(options: {
  endpoint: URL | null; apply(value: unknown): void; maxLength: number; fetch?: typeof fetch; intervalMs?: number;
}): (() => void) | null {
  const { endpoint } = options, request = options.fetch ?? globalThis.fetch;
  if (!endpoint || typeof request !== 'function') return null;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined, controller: AbortController | undefined;
  const poll = async () => {
    const active = new AbortController(); controller = active;
    const timeout = setTimeout(() => active.abort(), 2000);
    try {
      const response = await request(endpoint, { signal: active.signal, cache: 'no-store' });
      if (!stopped && !active.signal.aborted) {
        if (response.status === 404) stopped = true;
        else if (response.ok) {
          const text = await response.text();
          if (!stopped && !active.signal.aborted && text.length <= options.maxLength) options.apply(JSON.parse(text));
        }
      }
    } catch { /* keep the current settings while the panel is unavailable */ }
    finally { clearTimeout(timeout); controller = undefined; }
    if (!stopped) timer = setTimeout(poll, options.intervalMs ?? 1000);
  };
  void poll();
  return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
}
