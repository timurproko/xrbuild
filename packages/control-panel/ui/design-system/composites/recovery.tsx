import type { HTMLAttributes } from 'react';
import { Button, type Attrs } from '../components/index.ts';

export interface RecoveryProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** The problem, shown as an alert line when the owner gives one. Left out where the owner shows the problem elsewhere (a toast). */
  message?: string | null;
  messageAttributes?: Attrs;
  retryAttributes?: Attrs;
  discardAttributes?: Attrs;
  /** "Use saved" shows only after a conflict, when the saved values differ from the person's. */
  discard?: boolean;
  /** Leave Retry in the toast and show only the section's secondary choice. */
  discardOnly?: boolean;
  busy?: boolean;
  onRetry?(): void;
  onDiscard?(): void;
  /** Draws a line for the message even when it is empty: a script that fills it by data attribute needs the element. */
  withMessage?: boolean;
}

/**
 * What a failed save offers: Retry, and Use saved after a conflict. The owner's attributes carry the data attributes its
 * controller queries by.
 */
export function Recovery({ message, messageAttributes, retryAttributes, discardAttributes, discard, discardOnly, busy, onRetry, onDiscard, withMessage, className, ...rest }: RecoveryProps) {
  return (
    <div {...rest} className={className}>
      {!discardOnly && (withMessage || message) ? <p className="field-error" role="alert" {...(messageAttributes as object)}>{message}</p> : null}
      <div className="ds-button-row">
        <Button size="sm" hidden={discardOnly} disabled={busy} onClick={onRetry} {...(retryAttributes as object)}>Retry</Button>
        <Button size="sm" disabled={busy} hidden={!discard} onClick={onDiscard} {...(discardAttributes as object)}>Use saved</Button>
      </div>
    </div>
  );
}
