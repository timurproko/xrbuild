const openPopup = '[aria-haspopup][aria-expanded="true"]';
const editable = 'input:not([type="hidden"], [type="checkbox"], [type="radio"]), textarea, select, [contenteditable="true"]';

/** Coalesce background draws without taking away the DOM the person is using. */
export function pluginRedraw(host: HTMLElement) {
  const doc = host.ownerDocument;
  let pending: (() => void) | undefined, frame = 0, pointer: number | undefined, writes = 0;
  const inUse = () => !host.closest('[hidden]') && (pointer !== undefined || writes > 0 || host.querySelector(openPopup)
    || host.querySelector('dialog:modal') || (host.contains(doc.activeElement) && doc.activeElement?.matches(editable)));
  const stop = () => { observer.disconnect(); cancelAnimationFrame(frame); frame = 0; };
  const flush = () => {
    if (!pending) return;
    const draw = pending;
    pending = undefined;
    stop();
    draw();
  };
  const settle = () => {
    // Closing a popup and dispatching its choice or opening a dialog can happen in the same click.
    if (pending && !frame) frame = requestAnimationFrame(() => { frame = 0; if (!inUse()) flush(); });
  };
  const observer = new MutationObserver(settle);
  doc.addEventListener('focusout', settle);
  doc.addEventListener('pointerdown', event => {
    if (event.target instanceof Element && (host.contains(event.target) || (event.target.closest('.dropdown-list') && host.querySelector(openPopup)))) pointer = event.pointerId;
  }, true);
  const release = () => { pointer = undefined; settle(); };
  for (const type of ['pointerup', 'pointercancel'] as const) doc.addEventListener(type, event => { if (pointer === event.pointerId) release(); }, true);
  doc.addEventListener('pointermove', event => { if (pointer === event.pointerId && !event.buttons) release(); }, true);
  doc.defaultView?.addEventListener('blur', release);
  return {
    draw(draw: () => void, navigate = false) {
      pending = draw;
      if (navigate || (!frame && !inUse())) { flush(); return; }
      observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-expanded', 'hidden', 'open'] });
    },
    async save<Result>(work: () => Promise<Result>) {
      writes++;
      try { return await work(); }
      finally { writes--; settle(); }
    },
  };
}
