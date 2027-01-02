import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { join, type Size } from './types.ts';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** `lg` is as tall as a large button (ds-button-large), for a field beside large buttons. */
  size?: Size | 'lg';
  /** Marks the field invalid (aria-invalid); the stylesheet draws the error outline. */
  invalid?: boolean;
  /** A small IconButton at the input's trailing edge, with its own name and keyboard focus. */
  trailingAction?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

/** A text field. Controlled with `value` and `onChange`, or uncontrolled with `defaultValue`. */
export function Input({ size = 'md', invalid, className, type = 'text', trailingAction, ...rest }: InputProps) {
  const input = <input aria-invalid={invalid || undefined} {...rest} type={type} className={join(size === 'sm' && 'ds-input-small', size === 'lg' && 'ds-input-large', className) || undefined} />;
  return trailingAction ? <span className="ds-input-with-action">{input}<span className="ds-input-action">{trailingAction}</span></span> : input;
}
