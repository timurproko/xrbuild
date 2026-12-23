import type { InputHTMLAttributes, ReactNode } from 'react';
import { join } from './types.ts';

type ChoiceProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> & { label: ReactNode; labelClassName?: string };

/** A checkbox with its label; the whole row is the target. Controlled with `checked` and `onChange`, or uncontrolled with `defaultChecked`. */
export function Checkbox({ label, labelClassName, ...input }: ChoiceProps) {
  return <label className={join('toggle', labelClassName)}><input {...input} type="checkbox" /><span>{label}</span></label>;
}

/** A radio with its label. Give radios of one group the same `name`; arrow keys then move between them natively. */
export function Radio({ label, labelClassName, ...input }: ChoiceProps) {
  return <label className={join('toggle', labelClassName)}><input {...input} type="radio" /><span>{label}</span></label>;
}
