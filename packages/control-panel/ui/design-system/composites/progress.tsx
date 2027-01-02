import type { ReactNode } from 'react';
import { Button, Checkbox, CodeBlock, Icon, join, ScrollArea, Spinner, type Attrs, type XrbIconName } from '../components/index.ts';
import { iconSvg } from '../design-system.js';
import { DialogActions, DialogClose } from './dialog.tsx';
import { useAutoclose, type AutocloseStorage } from './use-autoclose.ts';

export type ProgressState = 'running' | 'done' | 'failed' | 'idle';

export interface ProgressStatusProps {
  as?: 'div' | 'header';
  className?: string;
  /** The job's state: a spinner while it runs, then a check or an error mark. */
  state?: ProgressState;
  /** The icon of the `idle` state: a job that has not started and waits for a choice; a circled one (`arrow-down-circle`)
   *  matches the check and error marks. */
  idleIcon?: XrbIconName;
  /** A fixed icon instead of a job's state (a setup checklist, a stopped session). */
  icon?: XrbIconName;
  muted?: boolean;
  iconAttributes?: Attrs;
  title: ReactNode;
  titleAttributes?: Attrs;
  message?: ReactNode;
  messageAttributes?: Attrs;
  messageRole?: 'status' | 'alert';
  /** Controls after the text: the corner close button, or a refresh and close pair. */
  children?: ReactNode;
}

/** The header every progress dialog and status dialog starts with: its status icon, a title and one line of message. */
export function ProgressStatus({ as: Tag = 'div', className, state, idleIcon, icon, muted, iconAttributes, title, titleAttributes, message, messageAttributes, messageRole, children }: ProgressStatusProps) {
  return (
    <Tag className={join('ds-progress-status', className)}>
      {icon
        // The stylesheet sizes and colours a fixed icon as a direct child svg of the status icon, so it is drawn without an Icon wrapper.
        ? <span {...(iconAttributes as object)} className={join('ds-progress-status-icon', muted && 'ds-progress-status-icon--muted')} aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg(icon) }} />
        : <span {...(iconAttributes as object)} className="ds-progress-status-icon" data-state={state} aria-hidden="true">
          {idleIcon ? <span className="ds-progress-idle" dangerouslySetInnerHTML={{ __html: iconSvg(idleIcon) }} /> : null}
          <Spinner accent className="ds-progress-running" />
          <Icon name="check-circle" className="ds-progress-check" />
          <Icon name="error-circle" className="ds-progress-error" />
        </span>}
      <div>
        <h3 {...(titleAttributes as object)}>{title}</h3>
        {message === undefined ? null : <p {...(messageAttributes as object)} className="muted" role={messageRole}>{message}</p>}
      </div>
      {children}
    </Tag>
  );
}

/** The attributes (an id, a data attribute) a controller finds each part of the dialog by. */
export type ProgressParts = Partial<Record<'status' | 'title' | 'message' | 'close' | 'copy' | 'output' | 'actions' | 'autoclose' | 'cancel' | 'retry' | 'restart' | 'dismiss' | 'changes' | 'update', Attrs>>;

export interface ProgressDialogProps {
  parts: ProgressParts;
  state?: ProgressState;
  title: ReactNode;
  message: ReactNode;
  notice?: ReactNode;
  output: string;
  outputLabel?: string;
  /** Where Autoclose on finish is kept; none keeps it for the page. Every progress dialog shares the one choice. */
  storage?: AutocloseStorage;
  closeTooltip?: string;
  /** Which buttons show; Cancel is always drawn and starts disabled. */
  retry?: boolean;
  restart?: boolean;
  /** Draws, hidden, the list a job's review shows in the log's place and the primary Update button that starts the job. */
  review?: boolean;
}

/**
 * The progress dialog's content: status header with the corner close, the job's output with its copy button, and the
 * buttons. Their order is the same in every dialog: Cancel, Retry, Restart, Update (a review only), Close. A controller adopts the nodes by
 * `parts` and keeps their text, visibility and state current as the job runs.
 */
export function ProgressDialog({ parts, state = 'running', title, message, notice, output, outputLabel = 'Build output', storage, closeTooltip = 'Close (the job keeps running)', retry, restart, review }: ProgressDialogProps) {
  const autoclose = useAutoclose(storage ?? null);
  return <>
    <ProgressStatus state={state} idleIcon={review ? 'arrow-down-circle' : undefined} iconAttributes={parts.status} title={title} titleAttributes={parts.title} message={message} messageAttributes={parts.message} messageRole="status">
      <DialogClose attributes={{ ...parts.close, 'data-tooltip': closeTooltip }} />
    </ProgressStatus>
    {notice}
    <CodeBlock variant="log" aria-label={outputLabel} {...(parts.output as object)} copy={{ label: 'Copy job log', ...(parts.copy as object) }}>{output}</CodeBlock>
    {review ? <ScrollArea hidden tabIndex={0} aria-label="Changes Update brings" {...(parts.changes as object)} className="ds-update-changes" /> : null}
    <DialogActions className={join('ask-buttons', state === 'running' && 'is-building')} {...(parts.actions as object)}>
      <Checkbox label="Autoclose on finish" {...(parts.autoclose as object)} checked={autoclose.checked} onChange={autoclose.onChange} />
      <span className="spacer"></span>
      <Button className="action-button" disabled hidden={state !== 'running'} {...(parts.cancel as object)}>Cancel</Button>
      <Button className="action-button" hidden={!retry} {...(parts.retry as object)}>Retry</Button>
      <Button variant="primary" className="action-button" hidden={!restart} {...(parts.restart as object)}>Restart</Button>
      {review ? <Button variant="primary" className="action-button" hidden {...(parts.update as object)}>Update</Button> : null}
      <Button variant="primary" className="action-button" data-away-safe="" {...(parts.dismiss as object)}>Close</Button>
    </DialogActions>
  </>;
}
