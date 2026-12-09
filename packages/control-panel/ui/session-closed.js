// The Session closed dialog: an open page whose panel stopped (its terminal closed, its process ended) says so, names the
// panel's address and offers Reload. It reuses the progress dialog's icon, title and description header with the power
// symbol in the muted tone where the spinner sits, since nothing is running. The status bar (status-bar.js) decides when
// a session is closed, keeps the page reloading by itself once the panel answers, and opens this dialog again after Close.
import { iconSvg } from './design-system.js';

export const SESSION_CLOSED_TITLE = 'Session closed';
/** What the dialog says, naming the panel's address (its origin, as the person opened it). */
export const sessionClosedMessage = origin => `The panel at ${origin} stopped. Start it again, then reload this page.`;

/** The one Session closed dialog of a document, created on first use. `reload` runs on Reload. */
export function sessionClosedDialog(doc = document, { reload = () => doc.defaultView.location.reload() } = {}) {
  let dialog = doc.querySelector('[data-xrb-session-closed]');
  if (dialog) return dialog;
  dialog = doc.createElement('dialog');
  dialog.className = 'xrb-dialog xrb-progress-dialog';
  dialog.dataset.xrbSessionClosed = '';
  dialog.setAttribute('aria-labelledby', 'xrb-session-closed-title');
  dialog.setAttribute('aria-describedby', 'xrb-session-closed-message');
  dialog.innerHTML = `<div class="xrb-progress-status"><span class="xrb-progress-status-icon xrb-progress-status-icon--muted" aria-hidden="true">${iconSvg('power')}</span><div><h3 id="xrb-session-closed-title">${SESSION_CLOSED_TITLE}</h3><p id="xrb-session-closed-message" class="muted" data-xrb-session-closed-message></p></div></div><div class="row ask-buttons"><span class="spacer"></span><button type="button" data-xrb-session-close>Close</button><button type="button" class="primary" data-xrb-session-reload>Reload</button></div>`;
  // Escape closes it like Close (the dialog's own cancel); the page stays readable behind it.
  dialog.querySelector('[data-xrb-session-close]').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-xrb-session-reload]').addEventListener('click', () => reload());
  doc.body.append(dialog);
  return dialog;
}

/** Shows the dialog for the panel at `origin` (again, after Close). */
export function showSessionClosed(doc = document, origin = doc.defaultView.location.origin, options = {}) {
  const dialog = sessionClosedDialog(doc, options);
  dialog.querySelector('[data-xrb-session-closed-message]').textContent = sessionClosedMessage(origin);
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('[data-xrb-session-reload]').focus();
  return dialog;
}

/** Closes the dialog when the session is no longer closed (the panel answered or a preparation took over). */
export function hideSessionClosed(doc = document) {
  const dialog = doc.querySelector('[data-xrb-session-closed]');
  if (dialog?.open) dialog.close();
}
