import { Field } from './field.tsx';
import { tip } from './tooltip.tsx';

/** A colour swatch opening the shared colour popover, with a hidden input carrying `#rrggbb`. */
export function ColorField({ label, name, value, error, disabled }: { label: string; name: string; value: string; error?: string | null; disabled?: boolean }) {
  return (
    <Field label={label} error={error}>
      <span className="component-color-row">
        <input type="hidden" name={name} defaultValue={value ?? ''} aria-invalid={error ? true : undefined} />
        <button type="button" className="ds-swatch component-color" data-component-color={name} data-color-value={value ?? ''}
          aria-label={`Choose ${label.toLowerCase()}`} aria-haspopup="dialog" disabled={disabled} style={{ backgroundColor: value }} {...tip(value)} />
      </span>
    </Field>
  );
}
