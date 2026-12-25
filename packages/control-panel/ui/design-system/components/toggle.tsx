import type { InputHTMLAttributes, ReactNode } from 'react';
import { join } from './types.ts';

export interface ToggleProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children' | 'className'> {
  children: ReactNode;
  compact?: boolean;
  /** Work is under way: the pill shows a spinner in place of its checkbox and ignores the pointer. */
  busy?: boolean;
  /** A hover hint on the whole pill. */
  tooltip?: string | null;
  /** Classes for the wrapping label; everything else goes to the checkbox. */
  className?: string;
}

/** A yes or no in a rounded pill beside its words; a plain checkbox with its words is `Checkbox`. Controlled or uncontrolled like any checkbox. */
export function Toggle({ children, compact, busy, tooltip, className, ...input }: ToggleProps) {
  return (
    <label className={join('toggle', 'xrb-toggle-pill', compact && 'xrb-toggle-pill-compact', className)}
      aria-busy={busy ? true : undefined} data-tooltip={tooltip || undefined}>
      <input {...input} type="checkbox" /> {children}
    </label>
  );
}
