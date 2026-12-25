import type { InputHTMLAttributes, ReactNode } from 'react';
import { join } from './types.ts';

export interface ToggleProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children' | 'className'> {
  children: ReactNode;
  /** `pill` is a rounded chip in a row of actions; `plain` is a checkbox with its words, as in a dialog's footer. */
  variant?: 'pill' | 'plain';
  compact?: boolean;
  /** Work is under way: the pill shows a spinner in place of its checkbox and ignores the pointer. */
  busy?: boolean;
  /** A hover hint on the whole pill. */
  tooltip?: string | null;
  /** Classes for the wrapping label; everything else goes to the checkbox. */
  className?: string;
}

/** A yes or no beside its words, as a pill or plain. Controlled or uncontrolled like any checkbox. */
export function Toggle({ children, variant = 'pill', compact, busy, tooltip, className, ...input }: ToggleProps) {
  return (
    <label className={join('toggle', variant === 'pill' && 'xrb-toggle-pill', variant === 'pill' && compact && 'xrb-toggle-pill-compact', className)}
      aria-busy={busy ? true : undefined} data-tooltip={tooltip || undefined}>
      <input {...input} type="checkbox" /> {children}
    </label>
  );
}
