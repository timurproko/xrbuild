import type { ButtonHTMLAttributes, Ref } from 'react';
import { iconSvg } from '../design-system.js';
import { join, type Size, type XrbIconName } from './types.ts';

/** An icon from the design system's one set (`iconSvg`). Decorative: name the control that holds it instead. */
export function Icon({ name, size = 'md', className }: { name: XrbIconName; size?: Size; className?: string }) {
  return <span className={join('ds-icon', className)} data-size={size === 'sm' ? 'sm' : undefined} aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg(name) }} />;
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> {
  icon: XrbIconName;
  /** The accessible name; also the hover hint unless `tooltip` says otherwise. */
  label: string;
  tooltip?: string;
  size?: Size;
  /** Destructive actions use danger colors on hover and keyboard focus, not at rest. */
  tone?: 'danger';
  /** A toggle's state, drawn by the stylesheet from aria-pressed. */
  pressed?: boolean;
  /** Spins the icon while work is under way and keeps the button from being pressed twice. */
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

/** A square icon button; the icon is the button's only child, as the stylesheet expects. */
export function IconButton({ icon, label, tooltip, size = 'md', tone, pressed, loading, className, disabled, ...rest }: IconButtonProps) {
  // The derived attributes come before the caller's, so an aria-busy or aria-pressed passed straight through is kept.
  return <button type="button" aria-pressed={pressed} aria-busy={loading || undefined} data-tooltip={tooltip} data-size={size === 'sm' ? 'sm' : undefined} data-spin={loading ? '' : undefined}
    {...rest} className={join('ds-icon-button', tone === 'danger' && 'ds-icon-button-danger', className)} aria-label={label} disabled={disabled || loading}
    dangerouslySetInnerHTML={{ __html: iconSvg(icon) }} />;
}

/**
 * The six-dot grip a floating surface moves by, centred on its top edge: a debug widget, a floating dialog. Its owner
 * moves the surface on a drag that starts on it and on its arrow keys; the label says so, and no hover hint repeats it.
 */
export function DragHandle({ className, ...rest }: Omit<IconButtonProps, 'icon' | 'tooltip' | 'pressed' | 'loading' | 'tone'>) {
  return <IconButton icon="grip" data-no-tooltip="" {...rest} className={join('ds-drag-handle', className)} />;
}
