// The standard confirmation, usable from owned plugin mounts on every panel page.
// Node's source and gallery inventory tests import this module without a DOM or a JSX loader.
const { mountConfirmation } = typeof document === 'undefined' ? {} : await import('./panel-extension-confirm-view.tsx');

let nextConfirmation = 0;
export function confirmPanelAction(doc, { title, message = '', extraContent, ok = 'OK', cancel = 'Cancel', danger = false, onConfirm }, signal) {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    const id = `extension-confirm-${++nextConfirmation}`, previous = doc.activeElement;
    const dialog = doc.createElement('dialog'); dialog.className = 'ds-dialog ds-dialog-small ask';
    dialog.setAttribute('aria-labelledby', `${id}-title`);
    if (message) dialog.setAttribute('aria-describedby', `${id}-message`);
    const dispose = mountConfirmation(dialog, { id, title, message, extraContent, ok, cancel, danger });
    const no = dialog.querySelector('[data-confirm-cancel]'), yes = dialog.querySelector('[data-confirm-ok]');
    doc.body.append(dialog);
    let done = false;
    const abort = () => finish(false);
    const finish = value => {
      if (done) return;
      done = true;
      signal?.removeEventListener('abort', abort);
      if (dialog.open) dialog.close();
      dispose(); dialog.remove();
      previous?.focus?.({ preventScroll: true }); resolve(value);
    };
    signal?.addEventListener('abort', abort, { once: true });
    no.onclick = () => finish(false);
    yes.onclick = () => { try { onConfirm?.(); } finally { finish(true); } };
    dialog.querySelector('[data-confirm-close]').onclick = () => finish(false);
    dialog.onclose = () => finish(false);
    dialog.oncancel = event => { event.preventDefault(); finish(false); };
    // Consume this Escape before closing. A newly exposed modal must not also receive this key's native close request.
    dialog.onkeydown = event => {
      if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); finish(false); }
    };
    dialog.showModal(); no.focus();
  });
}
