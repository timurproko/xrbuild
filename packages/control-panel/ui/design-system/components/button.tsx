import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { join, type Size } from './types.ts';

/** `tool` is the full-width button with an icon and a word that a tool strip stacks, as the icon studio's Take and Reset. */
export type ButtonVariant = 'default' | 'primary' | 'danger' | 'ghost' | 'tool';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: Size | 'lg';
  /** A dialog's or card's main action: the shared width and height that keep a row of actions even. */
  action?: boolean;
  children?: ReactNode;
}

/** The panel's text button. Hover, active, focus and disabled come from the stylesheet's button rules. */
export function Button({ variant = 'default', size = 'md', action, className, type = 'button', ...rest }: ButtonProps) {
  return <button {...rest} type={type} className={join(action && 'action-button', variant === 'tool' ? 'ds-tool-button' : variant !== 'default' && variant, size === 'sm' && 'small', size === 'lg' && 'ds-button-large', className)} />;
}

/** A genuine navigation link with the same treatment as a text button. */
export function ButtonLink({ size = 'md', className, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; size?: Size }) {
  return <a {...rest} className={join('ds-button-link', size === 'sm' && 'small', className)} />;
}
