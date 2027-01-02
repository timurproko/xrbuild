import { Field } from './field.tsx';
import { tip } from './tooltip.tsx';

/**
 * A colour swatch opening the shared colour popover, with a hidden input carrying `#rrggbb`. `swatchLabel` names the
 * swatch where its label alone would repeat another one's, as two groups' Color fields do.
 */
export function ColorField({ label, name, value, error, disabled, swatchLabel }: { label: string; name: string; value: string; error?: string | null; disabled?: boolean; swatchLabel?: string }) {
  return (
    <Field as="div" label={label} error={error}>
      <ColorSwatch name={name} value={value} label={swatchLabel ?? `Choose ${label.toLowerCase()}`} invalid={!!error} disabled={disabled} />
    </Field>
  );
}

/** The swatch and hidden input alone, after a control that names what it colours (Pointer's Mode); `label` is its spoken name. */
export function ColorSwatch({ name, value, label, invalid, disabled }: { name: string; value: string; label: string; invalid?: boolean; disabled?: boolean }) {
  return (
    <span className="component-color-row">
      <input type="hidden" name={name} defaultValue={value ?? ''} aria-invalid={invalid ? true : undefined} />
      <button type="button" className="ds-swatch component-color" data-component-color={name} data-color-value={value ?? ''}
        aria-label={label} aria-haspopup="dialog" disabled={disabled} style={{ backgroundColor: value }} {...tip(value)} />
    </span>
  );
}
