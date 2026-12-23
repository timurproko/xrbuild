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
  return <button {...rest} type={type} className={join(variant !== 'default' && variant, size === 'sm' && 'small', className)} aria-busy={loading || undefined} data-loading={loading ? '' : undefined} disabled={disabled || loading} />;
}
