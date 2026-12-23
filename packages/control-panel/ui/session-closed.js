// A stopped panel has one button-less status modal; the status bar owns recovery/reload.

// Loaded with the page, not when the session closes: once the panel has stopped nothing can serve the module. Node
// tests import this file through the status bar and cannot read .tsx, and they never draw the dialog.
const statusDialogs = typeof window === 'undefined' ? null : await import('./react/status-dialogs.tsx');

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
  statusDialogs.drawSessionClosedHeader(dialog, SESSION_CLOSED_TITLE);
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
