export function prepareAsk($, { title, message, address, input, link, ok, cancel, danger, closeOnly }) {
  const dlg = $('#ask');
  const closeButton = $('#ask-close');
  const actions = $('#ask-actions');
  $('#ask-title').textContent = title;
  closeButton.hidden = !closeOnly;
  actions.hidden = closeOnly;
  const messageElement = $('#ask-message');
  messageElement.textContent = message;
  // Keep the address separate so copied URLs never pick up sentence punctuation.
  if (address) { const line = document.createElement('span'); line.className = 'ask-address'; line.textContent = address; messageElement.append('\n', line); }
  messageElement.hidden = !message;
  const termsLink = $('#ask-link');
  termsLink.hidden = !link;
  if (link) { termsLink.href = link; termsLink.textContent = 'Read the terms'; }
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
  // A destructive action must not become the form's default Enter submission.
  okBtn.type = danger ? 'button' : 'submit';
  $('#ask-cancel').textContent = cancel ?? '';
  $('#ask-cancel').hidden = !cancel;
  return { dlg, closeButton, inputElement, okBtn, showInputError };
}
