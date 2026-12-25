import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { join, type Size } from './types.ts';

/** `tool` is the full-width button with an icon and a word that a tool strip stacks, as the icon studio's Take and Reset. */
export type ButtonVariant = 'default' | 'primary' | 'danger' | 'ghost' | 'tool';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: Size;
  /** A dialog's or card's main action: the shared width and height that keep a row of actions even. */
  action?: boolean;
  /** Work is under way: the button is unavailable and says so to assistive technology (aria-busy). */
  loading?: boolean;
  children?: ReactNode;
}

/** The panel's text button. Hover, active, focus and disabled come from the stylesheet's button rules. */
export function Button({ variant = 'default', size = 'md', action, loading, className, disabled, type = 'button', ...rest }: ButtonProps) {
  // aria-busy comes before the caller's, so one passed straight through is kept when `loading` is not used.
  return <button aria-busy={loading || undefined} {...rest} type={type} className={join(action && 'action-button', variant === 'tool' ? 'xrb-tool-button' : variant !== 'default' && variant, size === 'sm' && 'small', className)} data-loading={loading ? '' : undefined} disabled={disabled || loading} />;
}
