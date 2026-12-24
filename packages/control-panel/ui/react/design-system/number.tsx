import type { ChangeEvent, InputHTMLAttributes, ReactNode } from 'react';
import { join, type Size } from './types.ts';

export interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** Names the field in the steppers' accessible names: "Increase <label>". */
  label: string;
  invalid?: boolean;
  size?: Size;
}

/** A number field with its steppers; the design system's delegated click handler steps it. Controlled or uncontrolled like any input. */
export function NumberInput({ label, invalid, size = 'md', ...input }: NumberInputProps) {
  const button = (direction: 'up' | 'down') => (
    <button type="button" data-number-step={direction} aria-label={`${direction === 'up' ? 'Increase' : 'Decrease'} ${label}`} disabled={input.disabled || input.readOnly}><span className={`xrb-step-arrow xrb-step-${direction}`} /></button>
  );
  return (
    <span className="xrb-number-control" data-xrb-number-generated="" data-size={size === 'sm' ? 'sm' : undefined}>
      <input {...input} type="number" aria-invalid={invalid || input['aria-invalid']} />
      <span className="xrb-number-steps">{button('up')}{button('down')}</span>
    </span>
  );
}

export interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** The design system's range script keeps the filled part of the track in step with the value. */
  fill?: boolean;
}

/** A range input. Arrow keys, Home, End and Page keys move it natively; give it `aria-label` when no label wraps it. */
export function Slider({ className, fill = true, ...input }: SliderProps) {
  return <input {...input} type="range" className={join('xrb-range', className)} {...(fill ? { 'data-xrb-range-fill': '' } : {})} />;
}

type DataAttributes = { [name: `data-${string}`]: string | undefined };
type PartProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'value' | 'defaultValue' | 'onChange'> & DataAttributes;

export interface NumberSliderProps {
  /** Names the number field and its steppers. */
  label: string;
  name?: string;
  min?: number;
  max?: number;
  step?: number | 'any';
  /** Controlled: both inputs show `value` and report each change through `onChange`. Leave it out for an uncontrolled pair. */
  value?: number | '';
  defaultValue?: number | string;
  onChange?(value: number): void;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  /** Unit text after the slider; it stays out of the accessibility tree because the slider's value text carries it. */
  unit?: string;
  /** Keeps the legacy hook classes that scripts and tests find a row by. */
  className?: string;
  fill?: boolean;
  /** Extra attributes of the number field and of the slider (ids, labels and data attributes scripts read). */
  numberProps?: PartProps;
  sliderProps?: PartProps;
  unitProps?: DataAttributes;
  /** A control after the slider in its own column (a colour swatch). */
  after?: ReactNode;
}

/** A number with its slider in one grid row (`xrb-number-slider`): the number is the form field, the slider mirrors it. */
export function NumberSlider({ label, name, min, max, step, value, defaultValue, onChange, disabled, required, invalid, unit, className, fill, numberProps, sliderProps, unitProps, after }: NumberSliderProps) {
  const bounds = { min, max, step };
  const controlled = value !== undefined;
  const state = controlled ? { value, onChange: (event: ChangeEvent<HTMLInputElement>) => onChange?.(event.currentTarget.valueAsNumber) } : { defaultValue };
  return (
    <span className={join('xrb-number-slider', className)}>
      <NumberInput label={label} name={name} aria-label={`${label} value`} {...bounds} {...state} disabled={disabled} required={required} invalid={invalid} {...numberProps} />
      <Slider aria-label={label} {...bounds} {...state} disabled={disabled} fill={fill} {...sliderProps} />
      {unit ? <span data-xrb-slider-unit="" aria-hidden="true" {...unitProps}>{unit}</span> : null}
      {after}
    </span>
  );
}
