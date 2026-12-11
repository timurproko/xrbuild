// A stopped panel has one button-less status modal; the status bar owns recovery/reload.
import { iconSvg } from './design-system.js';

export const SESSION_CLOSED_TITLE = 'Session closed';
export const sessionClosedMessage = origin => new URL(origin).origin;

/** Native modal focus/cancel behavior also handles a dialog with no interactive descendants. */
export function sessionClosedDialog(doc = document) {
  let dialog = doc.querySelector('[data-xrb-session-closed]');
  if (dialog) return dialog;
  dialog = doc.createElement('dialog');
  dialog.className = 'xrb-dialog xrb-progress-dialog';
  dialog.dataset.xrbSessionClosed = '';
  dialog.setAttribute('aria-labelledby', 'xrb-session-closed-title');
  dialog.setAttribute('aria-describedby', 'xrb-session-closed-message');
  dialog.innerHTML = `<div class="xrb-progress-status"><span class="xrb-progress-status-icon xrb-progress-status-icon--muted" aria-hidden="true">${iconSvg('power')}</span><div><h3 id="xrb-session-closed-title">${SESSION_CLOSED_TITLE}</h3><p id="xrb-session-closed-message" class="muted" data-xrb-session-closed-message></p></div></div>`;
  // No custom focus loop or cancel handler: Escape dismisses; the status-bar item reopens it.
  doc.body.append(dialog);
  return dialog;
}

export function showSessionClosed(doc = document, origin = doc.defaultView.location.origin) {
  const dialog = sessionClosedDialog(doc);
  dialog.querySelector('[data-xrb-session-closed-message]').textContent = sessionClosedMessage(origin);
  if (!dialog.open) dialog.showModal();
  return dialog;
}

/** Recovery keeps using the existing automatic reload/preparation path, not a dialog button. */
export function hideSessionClosed(doc = document) {
  const dialog = doc.querySelector('[data-xrb-session-closed]');
  if (dialog?.open) dialog.close();
}
