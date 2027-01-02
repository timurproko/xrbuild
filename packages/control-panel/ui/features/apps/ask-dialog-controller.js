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
      okBtn.disabled = true; $('#ask-cancel').disabled = true; closeButton.disabled = true; busy = true;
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
        okBtn.disabled = false; $('#ask-cancel').disabled = false; closeButton.disabled = false; busy = false;
        onIdle();
      }
    };
    $('#ask-cancel').onclick = (ev) => { ev.preventDefault(); if (!busy) done(null); };
    closeButton.onclick = (event) => { event.preventDefault(); if (!busy) done(null); };
    // A confirmation over a progress dialog must hide the dialog underneath.
    dlg.classList.toggle('is-stacked', [...document.querySelectorAll('dialog[open]')].some(other => other !== dlg));
    dlg.showModal();
    onFocus();
  });
}

/**
 * The panel's own dialog (instead of the browser's alert/confirm/prompt). Resolves to true (or
 * the entered text with `input`) on OK, and null on Cancel / Escape. `$` finds the dialog's parts (#ask, #ask-title…)
 * in the page that drew them with mountAskDialog. A `link` whose `linkLabel` the message names is that part of the
 * message; otherwise it follows the message. `details` go in the log block under them.
 */
export function askIn($, { title, message = '', address = '', input = null, link = null, linkLabel = 'Read the terms', details = '', ok = 'OK', busyLabel = '', cancel = 'Cancel', danger = false, validate = null, closeOnly = false, focus = null }) {
  const dlg = $('#ask');
  const closeButton = $('#ask-close');
  const actions = $('#ask-actions');
  $('#ask-title').textContent = title;
  closeButton.hidden = !closeOnly && !cancel;
  actions.hidden = closeOnly;
  const messageElement = $('#ask-message');
  const termsLink = $('#ask-link');
  // The link goes back after the message before the message is written again, so a message without it keeps it.
  if (messageElement.contains(termsLink)) messageElement.after(termsLink);
  messageElement.textContent = message;
  // An address goes on its own line at the end of the message, never broken in the middle and with no full stop after
  // it: it is a URL, and copying it must not take punctuation along.
  if (address) { const line = document.createElement('span'); line.className = 'ask-address'; line.textContent = address; messageElement.append('\n', line); }
  messageElement.hidden = !message;
  termsLink.hidden = !link;
  if (link) { termsLink.href = link; termsLink.textContent = linkLabel; }
  const at = link && !address ? message.indexOf(linkLabel) : -1;
  if (at >= 0) messageElement.replaceChildren(message.slice(0, at), termsLink, message.slice(at + linkLabel.length));
  const detailsElement = $('#ask-details');
  detailsElement.textContent = details;
  detailsElement.hidden = !details;
  const field = $('#ask-field');
  field.hidden = !input;
  const inputElement = $('#ask-input');
  const inputHint = $('#ask-input-hint');
  const inputError = $('#ask-input-error');
  inputHint.textContent = input?.hint ?? '';
  inputHint.hidden = !input?.hint || !!input?.error;
  const showInputError = (error) => {
    inputError.textContent = error ?? '';
    inputError.hidden = !error;
    inputHint.hidden = !input?.hint || !!error;
    if (error) inputElement.setAttribute('aria-invalid', 'true');
    else inputElement.removeAttribute('aria-invalid');
  };
  showInputError(input?.error);
  inputElement.oninput = input ? () => showInputError('') : null;
  if (input) {
    $('#ask-input-label').textContent = input.label;
    inputElement.value = input.value ?? '';
  }
  const okBtn = $('#ask-ok');
  okBtn.textContent = ok;
  okBtn.className = `action-button ${danger ? 'danger-solid' : 'primary'}`;
  // A destructive OK is never the form's default: Enter cannot submit it, only a click or Space/Enter on it.
  okBtn.type = danger ? 'button' : 'submit';
  $('#ask-cancel').textContent = cancel ?? '';
  $('#ask-cancel').hidden = !cancel;
  return runAsk($, { dlg, closeButton, inputElement, okBtn, showInputError, input, validate,
    onBusy: () => { if (busyLabel) okBtn.textContent = busyLabel; okBtn.setAttribute('aria-busy', 'true'); },
    onIdle: () => { okBtn.textContent = ok; okBtn.removeAttribute('aria-busy'); },
    onCancel: (event, busy) => { if (busy || (!cancel && !closeOnly)) event.preventDefault(); },
    onFocus: () => (input ? inputElement : closeOnly ? closeButton : focus === 'cancel' && cancel ? $('#ask-cancel') : okBtn).focus(),
  });
}
