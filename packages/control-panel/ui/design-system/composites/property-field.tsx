import { useId, type ChangeEvent, type ReactNode, type Ref } from 'react';
import { ColorField, Input, NumberInput, NumberSlider, Select, SelectField, Switch, tip, type Attrs, type SelectModel } from '../components/index.ts';
import { FormField } from './form-field.tsx';

interface Common {
  label: string;
  name: string;
  hint?: string;
  /** The hint is a value, such as a folder path, shown exactly as given rather than as a sentence. */
  hintAsWritten?: boolean;
  /** The hover hint of the control; a disabled one says why. */
  title?: string;
  error?: string | null;
  disabled?: boolean;
  /** Attributes of the control itself: a `form` link, a data attribute a script finds it by. */
  attributes?: Attrs;
}

/**
 * A setting whose view an editor owns (the Hands layer card): the control shows the editor's text and reports through
 * refs the editor attaches its native listeners to, where an uncontrolled setting keeps its own value until a form is read.
 */
export interface ControlledNumber { text: string; slider: number | ''; numberRef?: Ref<HTMLInputElement>; sliderRef?: Ref<HTMLInputElement> }
export interface ControlledBoolean { onChange(event: ChangeEvent<HTMLInputElement>): void; ref?: Ref<HTMLInputElement> }

/**
 * One declared setting, as a plain model: the kind says which control draws it. The Runtime and App cards, the Plugins and
 * Settings pages and the Hands post-processing form each turn what a plugin or an app declares into one of these.
 */
export type Property =
  | (Common & { kind: 'boolean'; checked: boolean; className?: string; controlled?: ControlledBoolean })
  | { kind: 'select'; select: SelectModel & { label: string; hint?: string; after?: ReactNode; onChange?(value: string): void } }
  | (Common & { kind: 'text'; value: string; maxLength?: number; url?: boolean; shortcut?: boolean; trailingAction?: ReactNode })
  | (Common & { kind: 'number'; value: number | string; min?: number; max?: number; step?: number | 'any'; required?: boolean; rangeAttributes?: Attrs; controlled?: ControlledNumber })
  | (Common & { kind: 'range'; value: number | string; min: number; max: number; step: number; unit: string })
  | (Common & { kind: 'color'; value: string });

/**
 * `react` draws the finished controls (a dropdown, a number with steppers) because React owns the subtree; `drawn` is for
 * a page whose markup design-system.js finishes after it is drawn (the design gallery's plain-markup sample), so a select
 * and a number are the plain elements the script enhances.
 */
export type Surface = 'react' | 'drawn';

export function PropertyField({ property, surface = 'react' }: { property: Property; surface?: Surface }) {
  const inputId = useId();
  if (property.kind === 'select') {
    const { label, hint, after, ...select } = property.select;
    if (surface === 'drawn') {
      return <FormField label={label} hint={hint} error={select.error}>
        <select aria-label={label} disabled={select.disabled} {...(select.attributes as object)}>
          {select.options.map(value => <option key={value} value={value}>{select.labels?.[value] ?? value}</option>)}
        </select>
      </FormField>;
    }
    return <SelectField label={label} hint={hint} after={after} {...select} />;
  }
  if (property.kind === 'color') return <ColorField label={property.label} name={property.name} value={property.value} error={property.error} disabled={property.disabled} />;
  const { label, name, hint, hintAsWritten, title, error, disabled, attributes } = property;
  const link = (attributes ?? {}) as object;
  if (property.kind === 'boolean') {
    return <FormField as="div" label={label} hint={hint} error={error} className={property.className}>
      {property.controlled
        ? <Switch hint={title} name={name} aria-label={label} checked={property.checked} onChange={property.controlled.onChange} ref={property.controlled.ref} disabled={disabled} {...link} />
        : <Switch hint={title} name={name} aria-label={label} defaultChecked={property.checked} disabled={disabled} {...link} />}
    </FormField>;
  }
  if (property.kind === 'text') {
    const shortcut = property.shortcut ? { 'data-shortcut': '', autoComplete: 'off', placeholder: 'Press shortcut keys' } : {};
    const action = property.trailingAction;
    const input = <Input type="text" {...shortcut} id={action ? inputId : undefined} name={name} aria-label={label} {...tip(title)} defaultValue={property.value} maxLength={property.maxLength}
      inputMode={property.url ? 'url' : property.shortcut ? 'none' : undefined} invalid={!!error} disabled={disabled} {...link} trailingAction={action} />;
    // A label wraps one control, so with an action button beside the input the label names the input by its id instead.
    return action
      ? <FormField as="div" label={<label htmlFor={inputId}>{label}</label>} hint={hint} hintAsWritten={hintAsWritten} error={error}>{input}</FormField>
      : <FormField label={label} hint={hint} hintAsWritten={hintAsWritten} error={error}>{input}</FormField>;
  }
  if (property.kind === 'range') {
    const { min, max, step, unit, value } = property;
    const shown = `${value}${unit}`, locked = disabled ? tip(title) : {};
    // The number is the form field; the unnamed slider mirrors it (wireNumberSlider). The stepper already shows the
    // number, so the slider's end shows only the unit, and nothing when there is none.
    return <FormField as="div" label={label} hint={hint} error={error}>
      <NumberSlider className="app-setting-range-row" label={label} name={name} min={min} max={max} step={step} defaultValue={value} required disabled={disabled} invalid={!!error} unit={unit || undefined} unitProps={{ 'data-app-setting-value': '' }}
        numberProps={{ 'aria-label': `${label} value`, ...locked }} sliderProps={{ 'data-app-setting-range': unit, 'aria-valuetext': unit ? shown : undefined, ...locked }} />
    </FormField>;
  }
  const bounds = { min: property.min, max: property.max, step: property.step };
  if (surface === 'drawn') {
    const step = property.step ?? 'any';
    return <FormField label={label} hint={hint} error={error}>
      <span className="hands-number-row">
        <input type="number" aria-label={label} {...link} {...bounds} step={step} required />
        <input type="range" className="ds-range" aria-label={`${label} slider`} {...bounds} step={step} {...(property.rangeAttributes as object)} />
      </span>
    </FormField>;
  }
  if (property.rangeAttributes) {
    // The number is the form field; the slider beside it mirrors it, and carries the attributes a script finds it by.
    const { controlled } = property, shown = controlled ? { text: controlled.text, value: controlled.slider, error: error || undefined } : { defaultValue: property.value };
    return <FormField label={label} hint={hint} error={controlled ? undefined : error}>
      <NumberSlider className="hands-number-row" label={label} name={name} {...bounds} step={property.step ?? 'any'} {...shown} required disabled={disabled} invalid={!!error}
        numberProps={{ 'aria-label': label, ref: controlled?.numberRef, ...(link as object) }} sliderProps={{ 'aria-label': `${label} slider`, ref: controlled?.sliderRef, ...(property.rangeAttributes as object) }} />
    </FormField>;
  }
  return <FormField label={label} hint={hint} error={error}>
    <NumberInput label={label} name={name} aria-label={label} aria-invalid={error ? true : undefined} {...tip(title)} {...bounds} defaultValue={property.value} required={property.required} disabled={disabled} {...link} />
  </FormField>;
}
