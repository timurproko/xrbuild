import type { ButtonHTMLAttributes } from 'react';
import { join } from './types.ts';

export interface SwatchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> {
  /** The accessible name, "Choose grid color". */
  label: string;
  /** A swatch of the colour the owner shows is drawn by the owner (`style.backgroundColor`) as the colour changes. */
  color?: string;
}

/** A round colour swatch that opens the shared colour popover; the owner draws its colour and handles the press. */
export function Swatch({ label, color, className, style, ...rest }: SwatchProps) {
  return <button type="button" aria-haspopup="dialog" {...rest} className={join('xrb-swatch', className)} aria-label={label} style={color ? { backgroundColor: color, ...style } : style} />;
}
