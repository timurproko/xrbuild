import type { ReactNode } from 'react';
import { Field } from '../design-system/index.ts';

export interface FormFieldProps {
  label: ReactNode;
  hint?: string;
  error?: string | null;
  /** `div` groups controls that each carry their own label; `label` lets a click on the label reach the control. */
  as?: 'label' | 'div';
  className?: string;
  /** A status beside the control (a chip, the library version in use). It makes the field a group, so hovering the chip never lights the control. */
  status?: ReactNode;
  /** The id that names the control when a status makes the field a group. */
  labelId?: string;
  children: ReactNode | ((labelId: string | undefined) => ReactNode);
}

/** A labelled row: the label, the control, then its hint and error; the one frame under every setting the panel draws. */
export function FormField({ label, hint, error, as, className, status, labelId, children }: FormFieldProps) {
  if (!status) return <Field label={label} hint={hint} error={error} as={as} className={className}>{typeof children === 'function' ? children(undefined) : children}</Field>;
  const id = labelId ?? `field-label-${String(typeof label === 'string' ? label : 'status').replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  return <Field as="div" label={<span id={id}>{label}</span>} hint={hint} error={error} className={className}><span className="field-with-status">{typeof children === 'function' ? children(id) : children}{status}</span></Field>;
}
