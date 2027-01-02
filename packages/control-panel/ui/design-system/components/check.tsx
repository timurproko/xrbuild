import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { join } from './types.ts';

type ChoiceProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> & { ref?: Ref<HTMLInputElement>; label: ReactNode; labelClassName?: string; /** The hover hint of the control and label. */ hint?: string; /** Attributes on the row, which a script reads it by. */ labelAttributes?: Record<string, string | undefined> };

/** A checkbox with its label; the box and its label are the target. Controlled with `checked` and `onChange`, or uncontrolled with `defaultChecked`. */
export function Checkbox({ label, labelClassName, hint, labelAttributes, ...input }: ChoiceProps) {
  return <label className={join('toggle', labelClassName)} data-tooltip={hint} {...labelAttributes}><input {...input} type="checkbox" /><span>{label}</span></label>;
}

/** A radio with its label. Give radios of one group the same `name`; arrow keys then move between them natively. */
export function Radio({ label, labelClassName, hint, labelAttributes, ...input }: ChoiceProps) {
  return <label className={join('toggle', labelClassName)} data-tooltip={hint} {...labelAttributes}><input {...input} type="radio" /><span>{label}</span></label>;
}
