export const SESSION_CLOSED_TITLE: string;
export const RESTART_FAILED_MESSAGE: string;
export function sessionClosedMessage(origin: string, options?: { restartFailed?: boolean }): string;
export function sessionClosedDialog(doc?: Document): HTMLDialogElement;
/** Opens the Session closed modal naming the panel address `origin`, and that the restart failed when it did. */
export function showSessionClosed(doc?: Document, origin?: string, options?: { restartFailed?: boolean }): HTMLDialogElement;
export function hideSessionClosed(doc?: Document): void;
