import type { ReactNode } from 'react';
import { Button, Icon, IconButton, join, type Attrs, type XrbIconName } from '../design-system/index.ts';
import { iconSvg } from '../../design-system.js';
import { DialogClose } from './dialog.tsx';
import { useAutoclose, type AutocloseStorage } from './use-autoclose.ts';

export type ProgressState = 'running' | 'done' | 'failed';

export interface ProgressStatusProps {
  as?: 'div' | 'header';
  className?: string;
  /** The job's state: a spinner while it runs, then a check or an error mark. */
  state?: ProgressState;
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
export function ProgressStatus({ as: Tag = 'div', className, state, icon, muted, iconAttributes, title, titleAttributes, message, messageAttributes, messageRole, children }: ProgressStatusProps) {
  return (
    <Tag className={join('xrb-progress-status', className)}>
      {icon
        // The stylesheet sizes and colours a fixed icon as a direct child svg of the status icon, so it is drawn without an Icon wrapper.
        ? <span {...(iconAttributes as object)} className={join('xrb-progress-status-icon', muted && 'xrb-progress-status-icon--muted')} aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg(icon) }} />
        : <span {...(iconAttributes as object)} className="xrb-progress-status-icon" data-state={state} aria-hidden="true">
          <span className="xrb-spinner xrb-spinner-accent xrb-progress-running"></span>
          <Icon name="check-circle" className="xrb-progress-check" />
          <Icon name="error-circle" className="xrb-progress-error" />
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
export type ProgressParts = Partial<Record<'status' | 'title' | 'message' | 'close' | 'copy' | 'output' | 'actions' | 'autoclose' | 'cancel' | 'retry' | 'restart' | 'dismiss', Attrs>>;

export interface ProgressDialogProps {
  parts: ProgressParts;
  state?: ProgressState;
  title: ReactNode;
  message: ReactNode;
  output: string;
  outputLabel?: string;
  /** Where Autoclose on finish is kept; none keeps it for the page. Every progress dialog shares the one choice. */
  storage?: AutocloseStorage;
  closeTooltip?: string;
  /** Which buttons show; Cancel is always drawn and starts disabled. */
  retry?: boolean;
  restart?: boolean;
}

/**
 * The progress dialog's content: status header with the corner close, the job's output with its copy button, and the
 * buttons. Their order is the same in every dialog: Cancel, Retry, Restart, Close. A controller adopts the nodes by
 * `parts` and keeps their text, visibility and state current as the job runs.
 */
export function ProgressDialog({ parts, state = 'running', title, message, output, outputLabel = 'Build output', storage, closeTooltip = 'Close (the job keeps running)', retry, restart }: ProgressDialogProps) {
  const autoclose = useAutoclose(storage ?? null);
  return <>
    <ProgressStatus state={state} iconAttributes={parts.status} title={title} titleAttributes={parts.title} message={message} messageAttributes={parts.message} messageRole="status">
      <DialogClose attributes={{ ...parts.close, 'data-tooltip': closeTooltip }} />
    </ProgressStatus>
    <div className="xrb-copy-block"><IconButton icon="copy" className="xrb-copy-action" label="Copy job log" {...(parts.copy as object)} />
      <pre className="log" aria-label={outputLabel} {...(parts.output as object)}>{output}</pre></div>
    <div className={join('row ask-buttons', state === 'running' && 'is-building')} {...(parts.actions as object)}>
      <label className="toggle"><input type="checkbox" {...(parts.autoclose as object)} checked={autoclose.checked} onChange={autoclose.onChange} /> Autoclose on finish</label>
      <span className="spacer"></span>
      <Button className="action-button" disabled hidden={state !== 'running'} {...(parts.cancel as object)}>Cancel</Button>
      <Button className="action-button" hidden={!retry} {...(parts.retry as object)}>Retry</Button>
      <Button variant="primary" className="action-button" hidden={!restart} {...(parts.restart as object)}>Restart</Button>
      <Button variant="primary" className="action-button" data-away-safe="" {...(parts.dismiss as object)}>Close</Button>
    </div>
  </>;
}
