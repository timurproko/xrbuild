import type { ReactNode } from 'react';
import { ColorField, NumberInput, NumberSlider, Select, SelectField, Switch, tip, type Attrs, type SelectModel } from '../design-system/index.ts';
import { FormField } from './form-field.tsx';

interface Common {
  label: string;
  name: string;
  hint?: string;
  /** The hover hint of the control; a disabled one says why. */
  title?: string;
  error?: string | null;
  disabled?: boolean;
  /** Attributes of the control itself: a `form` link, a data attribute a script finds it by. */
  attributes?: Attrs;
}

/**
 * One declared setting, as a plain model: the kind says which control draws it. The Runtime and App cards, the Plugins and
 * Settings pages and the Hands post-processing form each turn what a plugin or an app declares into one of these.
 */
export type Property =
  | (Common & { kind: 'boolean'; checked: boolean; className?: string })
  | { kind: 'select'; select: SelectModel & { label: string; hint?: string; after?: ReactNode } }
  | (Common & { kind: 'text'; value: string; maxLength?: number; url?: boolean; shortcut?: boolean })
  | (Common & { kind: 'number'; value: number | string; min?: number; max?: number; step?: number | 'any'; required?: boolean; rangeAttributes?: Attrs })
  | (Common & { kind: 'range'; value: number | string; min: number; max: number; step: number; unit: string })
  | (Common & { kind: 'color'; value: string });

/**
 * `react` draws the finished controls (a dropdown, a number with steppers) because React owns the subtree; `drawn` is for
 * a page whose markup design-system.js finishes after it is drawn (the design gallery's plain-markup sample), so a select
 * and a number are the plain elements the script enhances.
 */
export type Surface = 'react' | 'drawn';

export function PropertyField({ property, surface = 'react' }: { property: Property; surface?: Surface }) {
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
  const { label, name, hint, title, error, disabled, attributes } = property;
  const link = (attributes ?? {}) as object;
  if (property.kind === 'boolean') {
    return <FormField label={label} hint={hint} error={error} className={property.className}>
      <Switch hint={title} name={name} aria-label={label} defaultChecked={property.checked} disabled={disabled} {...link} />
    </FormField>;
  }
  if (property.kind === 'text') {
    const shortcut = property.shortcut ? { 'data-shortcut': '', autoComplete: 'off', placeholder: 'Press shortcut keys' } : {};
    return <FormField label={label} hint={hint} error={error}>
      <input type="text" {...shortcut} name={name} aria-label={label} {...tip(title)} defaultValue={property.value} maxLength={property.maxLength}
        inputMode={property.url ? 'url' : property.shortcut ? 'none' : undefined} aria-invalid={error ? true : undefined} disabled={disabled} {...link} />
    </FormField>;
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
        <input type="range" className="xrb-range" aria-label={`${label} slider`} {...bounds} step={step} {...(property.rangeAttributes as object)} />
      </span>
    </FormField>;
  }
  if (property.rangeAttributes) {
    // The number is the form field; the slider beside it mirrors it, and carries the attributes a script finds it by.
    return <FormField label={label} hint={hint} error={error}>
      <NumberSlider className="hands-number-row" label={label} name={name} {...bounds} step={property.step ?? 'any'} defaultValue={property.value} required disabled={disabled} invalid={!!error}
        numberProps={{ 'aria-label': label, ...(link as object) }} sliderProps={{ 'aria-label': `${label} slider`, ...(property.rangeAttributes as object) }} />
    </FormField>;
  }
  return <FormField label={label} hint={hint} error={error}>
    <NumberInput label={label} name={name} aria-label={label} aria-invalid={error ? true : undefined} {...tip(title)} {...bounds} defaultValue={property.value} required={property.required} disabled={disabled} {...link} />
  </FormField>;
}
