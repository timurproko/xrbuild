// Toasts: short notices in the bottom-right corner, shared by every panel page and plugin UI.
//   toast({ title, message?, tone?, action?, id?, timeoutMs?, onDismiss? }) -> { close }
// Optional document/root arguments let embedded notices reuse this component in an isolated shadow root.
// A toast with the same `id` replaces the previous one. Info and success fade after a few seconds (paused while hovered);
// an error with an action stays until it is acted on or closed. Server code raises the same toast with a `toast` event.
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
// Node unit tests load this script without a DOM and cannot read .tsx; the browser always has a document.
const { Toast } = typeof document === 'undefined' ? {} : await import('../composites/toast.tsx');

const open = new Map();
const TONES = new Set(['info', 'ok', 'warn', 'err', 'rebuild']);

function host(doc, root) {
  let layer = root.querySelector('.ds-toasts');
  if (!layer) {
    layer = doc.createElement('div'); layer.className = 'ds-toasts'; layer.setAttribute('role', 'region'); layer.setAttribute('aria-label', 'Notifications');
    if (typeof layer.showPopover === 'function') layer.setAttribute('popover', 'manual');
    (root === doc ? doc.body : root).append(layer);
    // Stay visible over a fullscreen viewer and the overlay scrollbars: a manual popover lives in the top layer, where
    // the one shown last is in front, so the toasts move to the front again whenever another layer opens.
    // A modal dialog always stays in front of them: while one is open the toasts are not raised, so they wait under it
    // and its scrim, and they come forward when the last one closes. A dialog's close event does not bubble, so the
    // document hears it in the capture phase.
    const show = () => { if (doc.querySelector('dialog:modal')) return; try { layer.hidePopover?.(); layer.showPopover?.(); } catch {} };
    layer.xrbRaise = show;
    show(); doc.addEventListener('fullscreenchange', show);
    doc.addEventListener('ds-layer-open', show);
    doc.addEventListener('close', show, true);
  }
  return layer;
}

export function toast({ title, message = '', tone = 'info', action, id = null, timeoutMs, onDismiss } = {}, doc = globalThis.document, root = doc) {
  if (!doc || !title) return { close() {} };
  const layer = host(doc, root);
  if (!layer.childElementCount) layer.xrbRaise?.();
  if (id && open.has(id)) open.get(id).close(true);
  const shownTone = TONES.has(tone) ? tone : 'info';
  const valid = typeof action?.label === 'string' && (typeof action.onClick === 'function' || typeof action.href === 'string');
  // The card is drawn by the Toast component inside a box-less wrapper, so the layer still stacks one box per notice.
  const slot = doc.createElement('div'); slot.style.display = 'contents'; slot.setAttribute('data-react-root', '');
  layer.append(slot);
  const reactRoot = createRoot(slot);
  const sticky = (shownTone === 'err' || shownTone === 'rebuild') && valid;
  const life = Number.isFinite(timeoutMs) ? timeoutMs : sticky ? 0 : shownTone === 'err' || shownTone === 'warn' ? 8000 : 5000;
  let timer = null, closed = false, leaving = false;
  const arm = () => { clearTimeout(timer); if (life > 0) timer = setTimeout(() => handle.close(), life); };
  const draw = () => flushSync(() => reactRoot.render(createElement(Toast, {
    title: String(title).slice(0, 120), message: message ? String(message).slice(0, 400) : '', tone: shownTone, id: id ? String(id) : null, leaving,
    // An action that writes to the panel joins panel-away.js's pause (tooltip, no press) instead of closing the alert.
    // `holdWhile` keeps the alert up and presses nothing while it answers true (a preset is being chosen).
    action: valid ? { label: action.label.slice(0, 32), sendsToPanel: !!action.sendsToPanel,
      onPress: () => { if (action.holdWhile?.()) return; handle.close(); if (action.onClick) action.onClick(); else doc.defaultView.location.assign(action.href); } } : undefined,
    onClose: () => { if (!closed) { handle.close(); onDismiss?.(); } }, onPointerEnter: () => clearTimeout(timer), onPointerLeave: arm,
  })));
  const remove = () => { reactRoot.unmount(); slot.remove(); };
  const handle = {
    close(immediate = false) {
      if (closed) return; closed = true; clearTimeout(timer);
      if (id && open.get(id) === handle) open.delete(id);
      if (immediate) remove(); else { leaving = true; draw(); setTimeout(remove, 180); }
    },
  };
  draw();
  if (id) open.set(id, handle);
  arm();
  return handle;
}

/** Closes the toast with this id, if it is showing. */
export function closeToast(id) { open.get(id)?.close(); }

/** Shows toasts the server sends as `toast` events (title, message, tone, id, action with href). */
export function listenForToasts(events) {
  events.addEventListener('toast', event => {
    try {
      const t = JSON.parse(event.data);
      // Older extension versions can still send an array; use only the first safe local action.
      const action = [t.action, ...(Array.isArray(t.actions) ? t.actions : [])].find(a => typeof a?.href === 'string' && /^\/(?![\\/])[^\x00-\x1f]*$/.test(a.href));
      toast({ title: t.title, message: t.message, tone: t.tone, id: t.id, action });
    } catch {}
  });
}
