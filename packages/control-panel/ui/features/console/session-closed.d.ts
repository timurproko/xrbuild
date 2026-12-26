export const SESSION_CLOSED_TITLE: string;
export function sessionClosedMessage(origin: string): string;
export function sessionClosedDialog(doc?: Document): HTMLDialogElement;
/** Opens the Session closed modal naming the panel address `origin`. */
export function showSessionClosed(doc?: Document, origin?: string): HTMLDialogElement;
export function hideSessionClosed(doc?: Document): void;
