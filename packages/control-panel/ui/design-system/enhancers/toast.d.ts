export interface ToastAction {
  label: string;
  href?: string;
  onClick?(): void;
}

export interface ToastOptions {
  title: string;
  message?: string;
  /** info, ok, warn, err or rebuild. */
  tone?: string;
  actions?: ToastAction[];
  /** A toast shown again with the same id replaces the one before. */
  id?: string | null;
  /** How long it stays, in milliseconds; 0 keeps it until closed. */
  timeoutMs?: number;
  dismissible?: boolean;
}

export function toast(options: ToastOptions, doc?: Document, root?: Document | Element): { close(): void };
export function closeToast(id: string): void;
export function listenForToasts(events: EventSource): void;
