import type { PointerEventHandler } from 'react';
import { IconButton } from '../components/index.ts';

export type ToastTone = 'info' | 'ok' | 'warn' | 'err' | 'rebuild';

export interface ToastAction {
  label: string;
  /** Marks an action that writes to the panel, so the panel-away pause covers it (data-sends-to-panel). */
  sendsToPanel?: boolean;
  onPress?: () => void;
}

export interface ToastProps {
  title: string;
  message?: string;
  tone?: ToastTone;
  actions?: ToastAction[];
  id?: string | null;
  /** Without a close button; only for a notice whose recovery action must stay the one way out. */
  dismissible?: boolean;
  /** The fade-out state the stylesheet draws from data-leaving. */
  leaving?: boolean;
  onClose?: () => void;
  onPointerEnter?: PointerEventHandler<HTMLDivElement>;
  onPointerLeave?: PointerEventHandler<HTMLDivElement>;
}

/** One notice card: a tone dot, the title and message, up to two actions and a close button. The layer that stacks cards belongs to the page (enhancers/toast.js). */
export function Toast({ title, message = '', tone = 'info', actions = [], id = null, dismissible = true, leaving = false, onClose, onPointerEnter, onPointerLeave }: ToastProps) {
  return (
    <div className="xrb-toast" data-toast-id={id ?? undefined} data-tone={tone} data-leaving={leaving ? '' : undefined} role={tone === 'err' || tone === 'warn' || tone === 'rebuild' ? 'alert' : 'status'}
      onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <span className="xrb-toast-dot" aria-hidden="true" />
      <div className="xrb-toast-body">
        <strong>{title}</strong>
        {message ? <span className="xrb-toast-text">{message}</span> : null}
        {actions.length ? <div className="xrb-toast-actions">
          {actions.map((action, index) => <button key={index} type="button" className="small" data-sends-to-panel={action.sendsToPanel ? '' : undefined} onClick={action.onPress}>{action.label}</button>)}
        </div> : null}
      </div>
      {dismissible ? <IconButton icon="close" className="xrb-toast-close" label="Dismiss" data-no-tooltip="" onClick={onClose} /> : null}
    </div>
  );
}
