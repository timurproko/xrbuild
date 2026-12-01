/** Delegate managed cross-origin iframe notices without importing panel UI into a standalone app. */
export function relayPreviewNotice(message: string): { remove(): void } | null {
  if (typeof window === 'undefined' || window.parent === window) return null;
  try {
    const params = new URLSearchParams(window.location.search);
    // Keep the historical launch query wire contract readable as well as current managed launches.
    const get = (key: string) => params.get(`app-preview-${key}`) ?? params.get(['xrb', 'preview', key].join('-'));
    const token = get('token'), session = get('session'), route = get('route');
    const panel = new URL(get('panel') ?? '');
    const loopback = (hostname: string) => ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(hostname.toLowerCase());
    if (!token || token.length > 256 || !session || session.length > 128 || !route?.startsWith('/preview/') || route.length > 4096
      || panel.protocol !== 'http:' || !loopback(panel.hostname) || !loopback(window.location.hostname)
      || new URL(document.referrer).origin !== panel.origin) return null;
    const id = window.crypto.randomUUID();
    const send = (text: string | null) => window.parent.postMessage({ type: 'app-preview-notice', route, token, session, id, message: text }, panel.origin);
    send(message);
    let removed = false;
    const remove = () => {
      if (removed) return;
      removed = true;
      window.removeEventListener('pagehide', remove);
      send(null);
    };
    window.addEventListener('pagehide', remove, { once: true });
    return { remove };
  } catch { return null; } // Direct, unscoped or foreign embeddings keep the runtime's independent fallback.
}
