import type { HTMLAttributes } from 'react';
import { join } from './types.ts';

export interface SpinnerProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  size?: 'md' | 'sm';
  /** Draws the ring in the interactive colour instead of the surrounding text colour. */
  accent?: boolean;
  /** What is happening ("Saving"). Without one the ring is decorative and hidden from assistive technology. */
  label?: string;
}

/** A turning ring that shows work in progress. */
export function Spinner({ size = 'md', accent, label, className, ...rest }: SpinnerProps) {
  return <span {...(label ? { role: 'status', 'aria-label': label } : { 'aria-hidden': true })} {...rest}
    className={join('xrb-spinner', size === 'sm' && 'xrb-spinner-small', accent && 'xrb-spinner-accent', className)} />;
}

/** The mark that stands beside a busy button, so the button keeps its width; `label` is announced as a status. */
export function BusyMark({ label }: { label: string }) {
  return <span className="xrb-busy-after" role="status"><Spinner size="sm" /><span className="xrb-visually-hidden">{label}</span></span>;
}
