// The standard ask surface, usable from owned plugin mounts on every panel page.
export function confirmPanelAction(doc, { title, message = '', ok = 'OK', cancel = 'Cancel', danger = false }, signal) {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    const dialog = doc.createElement('dialog'); dialog.className = 'xrb-dialog ask';
    const form = doc.createElement('form'); form.method = 'dialog';
    const header = doc.createElement('div'); header.className = 'xrb-dialog-header';
    const heading = doc.createElement('h3'); heading.textContent = title; header.append(heading);
    const description = doc.createElement('p'); description.className = 'muted'; description.textContent = message;
    const row = doc.createElement('div'); row.className = 'row ask-buttons';
    const spacer = doc.createElement('span'); spacer.className = 'spacer';
    const no = doc.createElement('button'); no.type = 'button'; no.className = 'action-button'; no.setAttribute('data-away-safe', ''); no.textContent = cancel;
    const yes = doc.createElement('button'); yes.type = 'button'; yes.className = `action-button${danger ? ' danger-solid' : ''}`; yes.textContent = ok;
    row.append(spacer, no, yes); form.append(header, description, row); dialog.append(form); doc.body.append(dialog);
    const previous = doc.activeElement;
    let done = false;
    const abort = () => finish(false);
    const finish = value => { if (done) return; done = true; signal?.removeEventListener('abort', abort); dialog.close(); dialog.remove(); previous?.focus?.({ preventScroll: true }); resolve(value); };
    signal?.addEventListener('abort', abort, { once: true });
    no.onclick = () => finish(false); yes.onclick = () => finish(true);
    dialog.oncancel = event => { event.preventDefault(); finish(false); };
    dialog.showModal(); no.focus();
  });
}
