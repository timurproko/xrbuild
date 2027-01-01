import { previewNotice } from '../features/shell/preview-notices.js';

const params = new URLSearchParams(location.search);
const route = params.get('route');
const token = params.get('token');
const session = params.get('session');
let target = null;
try {
  target = new URL(location.hash.slice(1));
  if (!['http:', 'https:'].includes(target.protocol) || !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(target.hostname.toLowerCase())) target = null;
} catch { target = null; }

if (!target || !route?.startsWith('/preview/') || !token) {
  document.body.textContent = 'Invalid preview address.';
} else {
  const frame = document.querySelector('#preview');
  // An app that declares Voice Assistant may ask for the microphone, from its own origin only; the browser still asks the
  // person. The policy is read when the frame navigates, so it is set before its address.
  if (params.get('microphone') === '1') frame.allow = `fullscreen; xr-spatial-tracking; microphone ${target.origin}`;
  // Install the bridge before navigating the iframe: dev-origin app modules may report immediately.
  let notice = null;
  const clearNotice = () => {
    if (!notice) return;
    notice.removed = true; notice.card?.close(true); notice = null;
  };
  const onNotice = (event) => {
    const data = event.data;
    if (event.source !== frame.contentWindow || event.origin !== target.origin || data?.type !== 'app-preview-notice'
      || data.route !== route || data.token !== token || !session || data.session !== session
      || typeof data.id !== 'string' || !/^[a-zA-Z0-9-]{1,128}$/.test(data.id)) return;
    if (data.message === null) { if (notice?.id === data.id) clearNotice(); return; }
    if (typeof data.message !== 'string' || data.message.length > 8192) return;
    clearNotice();
    const pending = notice = { id: data.id, removed: false, card: null };
    previewNotice(data.message, () => pending.removed).then(card => {
      pending.card = card; if (pending.removed) card.close(true);
    }).catch(() => {
      if (pending.removed) return;
      const fallback = document.createElement('div'), text = document.createElement('span'), dismiss = document.createElement('button');
      fallback.setAttribute('role', 'alert'); text.textContent = data.message; dismiss.textContent = 'Dismiss';
      Object.assign(fallback.style, { position: 'fixed', bottom: '16px', right: '16px', maxWidth: 'calc(100vw - 32px)', padding: '12px', background: '#20242b', color: '#fff', zIndex: '2147483647' });
      dismiss.onclick = () => fallback.remove(); fallback.append(text, dismiss); document.body.append(fallback);
      pending.card = { close() { fallback.remove(); } };
    });
  };
  addEventListener('message', onNotice);
  const channel = new BroadcastChannel('app-preview-projection');
  channel.onmessage = (event) => {
    if (event.data?.route !== route) return;
    frame.contentWindow?.postMessage({ ...event.data, token }, target.origin);
  };
  let closing = false;
  const closeRequest = async (event) => {
    const data = event.data;
    if (closing || event.source !== frame.contentWindow || ![target.origin, location.origin].includes(event.origin)
      || data?.type !== 'app-preview-close' || data.route !== route || data.token !== token || !session || data.session !== session) return;
    closing = true;
    try {
      await fetch('/api/preview/close', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ route, token, session }) });
    } catch { /* A closed/restarted owner cannot be controlled by this page. */ }
    finally { closing = false; }
  };
  addEventListener('message', closeRequest);
  addEventListener('beforeunload', () => { channel.close(); clearNotice(); removeEventListener('message', onNotice); removeEventListener('message', closeRequest); }, { once: true });
  frame.src = target.href;
}
