// The app keeps its own layout/styles. Only the shared toast lives in this isolated shadow root.
import { toast } from '../../design-system/enhancers/toast.js';

let ready;
function noticeRoot() {
  return ready ??= new Promise((resolve, reject) => {
    const host = document.createElement('div');
    host.dataset.previewNotices = '';
    host.style.cssText = 'all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;';
    try { const theme = localStorage.getItem('panel.theme'); if (['light', 'dark'].includes(theme)) host.dataset.theme = theme; } catch {}
    const root = host.attachShadow({ mode: 'open' });
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/design-system/design-system.css';
    const base = document.createElement('style'); base.textContent = '.xrb-toasts { font: 15px/1.5 var(--font-sans); }';
    css.onload = () => resolve(root);
    css.onerror = () => { host.remove(); ready = null; reject(new Error('Preview notification styles unavailable')); };
    root.append(css, base); document.body.append(host);
  });
}

export async function previewNotice(message, removed = () => false) {
  const root = await noticeRoot();
  if (removed()) return { close() {} };
  const separator = message.indexOf(':');
  return toast({
    title: separator > 0 ? message.slice(0, separator) : 'Runtime status',
    message: separator > 0 ? message.slice(separator + 1).trim() : message,
    tone: 'warn', timeoutMs: 0,
  }, document, root);
}
