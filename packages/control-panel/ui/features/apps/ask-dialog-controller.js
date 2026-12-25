export function runAsk($, { dlg, closeButton, inputElement, okBtn, showInputError, input, validate, onBusy, onIdle, onCancel, onFocus }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      dlg.removeEventListener('close', onClose);
      dlg.removeEventListener('cancel', cancelDialog);
      okBtn.onclick = null;
      inputElement.oninput = null;
      closeButton.onclick = null;
      $('#ask-cancel').onclick = null;
      if (dlg.open) dlg.close();
      callback(value);
    };
    const done = (value) => finish(resolve, value);
    const fail = (error) => finish(reject, error);
    // A previous dialog's deferred close event must not settle a newly opened dialog.
    const onClose = () => { if (!dlg.open) done(null); };
    let busy = false;
    const cancelDialog = (event) => onCancel(event, busy);
    dlg.addEventListener('close', onClose);
    dlg.addEventListener('cancel', cancelDialog);
    okBtn.onclick = async (ev) => {
      ev.preventDefault();
      const value = input ? inputElement.value.trim() : true;
      if (!validate) return done(value);
      okBtn.disabled = true; $('#ask-cancel').disabled = true; busy = true;
      onBusy();
      try {
        const error = await validate(value);
        if (error) {
          showInputError(error);
          inputElement.focus();
          return;
        }
        done(value);
      } catch (error) {
        fail(error);
      } finally {
        okBtn.disabled = false; $('#ask-cancel').disabled = false; busy = false;
        onIdle();
      }
    };
    $('#ask-cancel').onclick = (ev) => { ev.preventDefault(); if (!busy) done(null); };
    closeButton.onclick = (event) => { event.preventDefault(); done(null); };
    // A confirmation over a progress dialog must hide the dialog underneath.
    dlg.classList.toggle('is-stacked', [...document.querySelectorAll('dialog[open]')].some(other => other !== dlg));
    dlg.showModal();
    onFocus();
  });
}
