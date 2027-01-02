import type { MouseEventHandler } from 'react';
import { IconButton } from '../components/index.ts';
import { capital } from '../status-words.ts';
import { Dialog, DialogActions } from './dialog.tsx';

export interface ErrorDialogProps {
  /** Prefix of the title and message ids the dialog is labelled by. */
  idPrefix: string;
  title: string;
  message: string;
  /** Copyable output under the message; the block is left out when there is none. */
  details?: string;
  retry?: boolean;
  restart?: boolean;
  onClose?: () => void;
  onRetry?: () => void;
  onRestart?: () => void;
  /** The copy button's click: the page's copy handler writes the details and shows its confirmation pill. */
  onCopy?: MouseEventHandler<HTMLButtonElement>;
}

/** The server's words start as they were written, often lowercase; the dialog writes the capital, except for a name such as adb. */
const shown = (text: string) => /^(adb|npm|pnpm|git|gh|node)\b/.test(text) ? text : capital(text);

/**
 * The content of a notice dialog: title, message, copyable details and the actions. Closing is always safe; Retry and
 * Restart are drawn only when the notice offers them. The `<dialog>` element and its queue belong to the page
 * (enhancers/error-dialog.js).
 */
export function ErrorDialog({ idPrefix, title, message, details = '', retry, restart, onClose, onRetry, onRestart, onCopy }: ErrorDialogProps) {
  return (
    <Dialog title={title} titleId={`${idPrefix}-title`} titleAttributes={{ 'data-error-title': '' } as React.HTMLAttributes<HTMLHeadingElement>}
      description={shown(message)} descriptionAttributes={{ id: `${idPrefix}-message`, 'data-error-message': '' } as React.HTMLAttributes<HTMLParagraphElement>}
      close={{ attributes: { 'data-error-corner': '', onClick: onClose } }}>
      <div className="ds-copy-block ds-copy-block-area" data-error-block="" hidden={!details}>
        <IconButton icon="copy" className="ds-copy-action" label="Copy error details" data-error-copy="" onClick={onCopy} />
        <pre className="log" aria-label="Error details" tabIndex={0} data-error-details="">{details}</pre>
      </div>
      <DialogActions>
        <button type="button" data-error-close="" onClick={onClose}>Close</button>
        <button type="button" className={restart ? undefined : 'primary'} data-error-retry="" hidden={!retry} onClick={onRetry}>Retry</button>
        <button type="button" className="primary" data-error-restart="" hidden={!restart} onClick={onRestart}>Restart</button>
      </DialogActions>
    </Dialog>
  );
}
