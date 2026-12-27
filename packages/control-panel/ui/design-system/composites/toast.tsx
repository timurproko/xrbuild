import type { PointerEventHandler } from 'react';
import { Button, IconButton } from '../components/index.ts';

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
  action?: ToastAction;
  id?: string | null;
  /** The fade-out state the stylesheet draws from data-leaving. */
  leaving?: boolean;
  onClose?: () => void;
  onPointerEnter?: PointerEventHandler<HTMLDivElement>;
  onPointerLeave?: PointerEventHandler<HTMLDivElement>;
}

/** One notice card: a tone dot, the title and message, one optional primary action and a close button. The layer that stacks cards belongs to the page (enhancers/toast.js). */
export function Toast({ title, message = '', tone = 'info', action, id = null, leaving = false, onClose, onPointerEnter, onPointerLeave }: ToastProps) {
  return (
    <div className="ds-toast" data-toast-id={id ?? undefined} data-tone={tone} data-leaving={leaving ? '' : undefined} role={tone === 'err' || tone === 'warn' || tone === 'rebuild' ? 'alert' : 'status'}
      onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <span className="ds-toast-dot" aria-hidden="true" />
      <div className="ds-toast-body">
        <strong>{title}</strong>
        {message ? <span className="ds-toast-text">{message}</span> : null}
        {action ? <Button size="sm" variant="primary" className="ds-toast-action" data-sends-to-panel={action.sendsToPanel ? '' : undefined} onClick={action.onPress}>{action.label}</Button> : null}
      </div>
      <IconButton icon="close" className="ds-toast-close" label="Dismiss" data-no-tooltip="" onClick={onClose} />
    </div>
  );
}
