import { Field } from './field.tsx';
import { tip } from './tooltip.tsx';

/**
 * A colour swatch opening the shared colour popover, with a hidden input carrying `#rrggbb`. `swatchLabel` names the
 * swatch where its label alone would repeat another one's, as two groups' Color fields do.
 */
export function ColorField({ label, name, value, error, disabled, swatchLabel }: { label: string; name: string; value: string; error?: string | null; disabled?: boolean; swatchLabel?: string }) {
  return (
    <Field label={label} error={error}>
      <span className="component-color-row">
        <input type="hidden" name={name} defaultValue={value ?? ''} aria-invalid={error ? true : undefined} />
        <button type="button" className="ds-swatch component-color" data-component-color={name} data-color-value={value ?? ''}
          aria-label={swatchLabel ?? `Choose ${label.toLowerCase()}`} aria-haspopup="dialog" disabled={disabled} style={{ backgroundColor: value }} {...tip(value)} />
      </span>
    </Field>
  );
}
