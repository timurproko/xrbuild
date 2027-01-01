// A stopped panel has one button-less status modal; the status bar owns recovery/reload.

import { requireConsoleViews } from './console-views.js';

export const SESSION_CLOSED_TITLE = 'Session closed';
/** What Session closed says when a restart the panel started itself did not come back. */
export const RESTART_FAILED_MESSAGE = 'Restart failed';
export const sessionClosedMessage = (origin, { restartFailed = false } = {}) =>
  restartFailed ? `${RESTART_FAILED_MESSAGE} · ${new URL(origin).origin}` : new URL(origin).origin;

/** Native modal focus/cancel behavior also handles a dialog with no interactive descendants. */
export function sessionClosedDialog(doc = document) {
  let dialog = doc.querySelector('[data-ds-session-closed]');
  if (dialog) return dialog;
  dialog = doc.createElement('dialog');
  dialog.className = 'ds-dialog ds-progress-dialog';
  dialog.dataset.dsSessionClosed = '';
  dialog.setAttribute('aria-labelledby', 'ds-session-closed-title');
  dialog.setAttribute('aria-describedby', 'ds-session-closed-message');
  requireConsoleViews().drawSessionClosedHeader(dialog, SESSION_CLOSED_TITLE);
  // No custom focus loop or cancel handler: Escape dismisses; the status-bar item reopens it.
  doc.body.append(dialog);
  return dialog;
}

export function showSessionClosed(doc = document, origin = doc.defaultView.location.origin, { restartFailed = false } = {}) {
  const dialog = sessionClosedDialog(doc);
  dialog.querySelector('[data-ds-session-closed-message]').textContent = sessionClosedMessage(origin, { restartFailed });
  if (!dialog.open) dialog.showModal();
  return dialog;
}

/** Recovery keeps using the existing automatic reload/preparation path, not a dialog button. */
export function hideSessionClosed(doc = document) {
  const dialog = doc.querySelector('[data-ds-session-closed]');
  if (dialog?.open) dialog.close();
}
