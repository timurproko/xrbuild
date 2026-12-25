import type { ChangeEvent, InputHTMLAttributes, ReactNode, Ref } from 'react';
import { join, type Size } from './types.ts';

export interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** Names the field in the steppers' accessible names: "Increase <label>". */
  label: string;
  invalid?: boolean;
  /** The problem with the value, drawn after the field. */
  error?: string;
  size?: Size;
  ref?: Ref<HTMLInputElement>;
}

/** A number field with its steppers; the design system's delegated click handler steps it. Controlled or uncontrolled like any input. */
export function NumberInput({ label, invalid, error, size = 'md', ...input }: NumberInputProps) {
  const button = (direction: 'up' | 'down') => (
    <button type="button" data-number-step={direction} aria-label={`${direction === 'up' ? 'Increase' : 'Decrease'} ${label}`} disabled={input.disabled || input.readOnly}><span className={`xrb-step-arrow xrb-step-${direction}`} /></button>
  );
  return (
    <>
      <span className="xrb-number-control" data-xrb-number-generated="" data-size={size === 'sm' ? 'sm' : undefined}>
        <input {...input} type="number" aria-invalid={invalid || !!error || input['aria-invalid']} />
        <span className="xrb-number-steps">{button('up')}{button('down')}</span>
      </span>
      {error ? <span className="xrb-help field-error">{error}</span> : null}
    </>
  );
}

export interface SliderProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  ref?: Ref<HTMLInputElement>;
  /** The design system's range script keeps the filled part of the track in step with the value. */
  fill?: boolean;
  /** A rainbow track for choosing a colour's hue (0 to 359); it is never filled. */
  hue?: boolean;
}

/** A range input. Arrow keys, Home, End and Page keys move it natively; give it `aria-label` when no label wraps it. */
export function Slider({ className, fill = true, hue, ...input }: SliderProps) {
  return <input {...input} type="range" className={join('xrb-range', hue && 'xrb-hue', className)} {...(fill && !hue ? { 'data-xrb-range-fill': '' } : {})} />;
}

type DataAttributes = { [name: `data-${string}`]: string | undefined };
type PartProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'value' | 'defaultValue' | 'onChange'> & DataAttributes & { ref?: Ref<HTMLInputElement> };

export interface NumberSliderProps {
  /** Names the number field and its steppers. */
  label: string;
  name?: string;
  min?: number;
  max?: number;
  step?: number | 'any';
  /** Controlled: both inputs show `value` and report each change through `onChange`. Leave it out for an uncontrolled pair. */
  value?: number | '';
  /** The number field's own text, for an owner that shows what a person typed (a half-typed number) while the slider follows `value`. Both stay controlled. */
  text?: string;
  /** The problem with the number, drawn after its field. */
  error?: string;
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
export function NumberSlider({ label, name, min, max, step, value, text, error, defaultValue, onChange, disabled, required, invalid, unit, className, fill, numberProps, sliderProps, unitProps, after }: NumberSliderProps) {
  const bounds = { min, max, step };
  const controlled = value !== undefined;
  const state = controlled ? { value, onChange: (event: ChangeEvent<HTMLInputElement>) => onChange?.(event.currentTarget.valueAsNumber) } : { defaultValue };
  const numberState = text === undefined ? state : { value: text, onChange: () => {} };
  const sliderState = text === undefined ? state : { value: value ?? '', onChange: () => {} };
  return (
    <span className={join('xrb-number-slider', className)}>
      <NumberInput label={label} name={name} aria-label={`${label} value`} {...bounds} {...numberState} disabled={disabled} required={required} invalid={invalid} error={error} {...numberProps} />
      <Slider aria-label={label} {...bounds} {...sliderState} disabled={disabled} fill={fill} {...sliderProps} />
      {unit ? <span data-xrb-slider-unit="" aria-hidden="true" {...unitProps}>{unit}</span> : null}
      {after}
    </span>
  );
}
