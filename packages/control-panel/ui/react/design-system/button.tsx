import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { join, type Size } from './types.ts';

export type ButtonVariant = 'default' | 'primary' | 'danger' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: Size;
  /** Work is under way: the button is unavailable and says so to assistive technology (aria-busy). */
  loading?: boolean;
  children?: ReactNode;
}

/** The panel's text button. Hover, active, focus and disabled come from the stylesheet's button rules. */
export function Button({ variant = 'default', size = 'md', loading, className, disabled, type = 'button', ...rest }: ButtonProps) {
  // aria-busy comes before the caller's, so one passed straight through is kept when `loading` is not used.
  return <button aria-busy={loading || undefined} {...rest} type={type} className={join(variant !== 'default' && variant, size === 'sm' && 'small', className)} data-loading={loading ? '' : undefined} disabled={disabled || loading} />;
}
