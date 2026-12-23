import type { InputHTMLAttributes } from 'react';
import { join, type Size } from './types.ts';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  size?: Size;
  /** Marks the field invalid (aria-invalid); the stylesheet draws the error outline. */
  invalid?: boolean;
}

/** A text field. Controlled with `value` and `onChange`, or uncontrolled with `defaultValue`. */
export function Input({ size = 'md', invalid, className, type = 'text', ...rest }: InputProps) {
  return <input aria-invalid={invalid || undefined} {...rest} type={type} className={join(size === 'sm' && 'xrb-input-small', className) || undefined} />;
}
