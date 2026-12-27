export interface ToastAction {
  label: string;
  href?: string;
  onClick?(): void;
  sendsToPanel?: boolean;
  holdWhile?(): boolean;
}

export interface ToastOptions {
  title: string;
  message?: string;
  /** info, ok, warn, err or rebuild. */
  tone?: string;
  action?: ToastAction;
  /** A toast shown again with the same id replaces the one before. */
  id?: string | null;
  /** How long it stays, in milliseconds; 0 keeps it until closed. */
  timeoutMs?: number;
  /** Called by the Dismiss button, not when the notice expires, is replaced, or closes programmatically. */
  onDismiss?(): void;
}

export function toast(options: ToastOptions, doc?: Document, root?: Document | Element): { close(immediate?: boolean): void };
export function closeToast(id: string): void;
export function listenForToasts(events: EventSource): void;
