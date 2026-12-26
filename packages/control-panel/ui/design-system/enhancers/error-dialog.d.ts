export interface ErrorNotice {
  title: string;
  message: string;
  /** Shown in a copyable block; empty hides the block. */
  details?: string;
  retry?(): unknown;
  restart?(): unknown;
  /** The progress dialog a retry opens: the queue waits until it closes. */
  retryProgress?: HTMLDialogElement;
  retryProgressOwner?(): unknown;
}

/** Queues a notice in the error dialog and opens it; returns the dialog. */
export function showErrorDialog(notice: ErrorNotice, options?: { doc?: Document; container?: HTMLElement }): HTMLDialogElement;
