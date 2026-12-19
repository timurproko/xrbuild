import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ColorField, Field, Help, NumberInput, RangeInput, SelectField, Switch, tip } from '../blocks.tsx';
import type { SettingsModel } from '../types.ts';
import type { AppControl, LibraryField } from '../types.ts';

function Control({ control }: { control: AppControl }) {
  if (control.kind === 'select') return <SelectField {...control.select} />;
  const { label, name, title } = control;
  if (control.kind === 'switch') {
    return <Field label={label}><Switch hint={title} name={name} aria-label={label} defaultChecked={control.checked} disabled={control.disabled} /></Field>;
  }
  if (control.kind === 'text') {
    return (
      <Field label={label} error={control.error}>
        <input type="text" data-app-setting-text="" name={name} aria-label={label} {...tip(title)} defaultValue={control.value} maxLength={control.maxLength}
          inputMode={control.url ? 'url' : undefined} aria-invalid={control.error ? true : undefined} disabled={control.disabled} />
      </Field>
    );
  }
  const bounds = { min: control.min, max: control.max, step: control.step };
  if (control.kind === 'range') {
    const shown = `${control.value}${control.unit}`;
    const locked = control.disabled ? { disabled: true, ...tip(title) } : {};
    // The number is the form field; the unnamed slider mirrors it (wireNumberSlider), as the panel's number slider does.
    return (
      <Field as="div" label={label} error={control.error}>
        <span className="app-setting-range-row">
          <NumberInput label={`${label} value`} name={name} aria-label={`${label} value`} aria-invalid={control.error ? true : undefined} {...bounds} defaultValue={control.value} required {...locked} />
          <RangeInput data-app-setting-range={control.unit} aria-label={label} aria-valuetext={control.unit ? shown : undefined} {...bounds} defaultValue={control.value} {...locked} />
          <span data-app-setting-value="" aria-hidden="true">{shown}</span>
        </span>
      </Field>
    );
  }
  return <Field label={label} error={control.error}><NumberInput label={label} name={name} aria-label={label} aria-invalid={control.error ? true : undefined} {...tip(title)} {...bounds} defaultValue={control.value} required disabled={control.disabled} /></Field>;
}

function LibraryControl({ field }: { field: LibraryField }) {
  return field.kind === 'color' ? <ColorField label={field.label} name={field.name} value={field.value} error={field.error} /> : <SelectField {...field.select} />;
}

/** Fills the controller map island and wires it; the island's markup and menus are drawn by controller-mapping.js. */
function Controllers({ model, divider }: { model: SettingsModel; divider: boolean }) {
  const island = useRef<HTMLElement>(null);
  const { mountControllers } = model.actions;
  useLayoutEffect(() => (island.current ? mountControllers(island.current) : undefined), [mountControllers]);
  return <section ref={island} className={`xrb-stack settings-subgroup controller-settings${divider ? ' xrb-section-divider' : ''}`} data-controller-group="" data-react-island="" />;
}

/**
 * The App card, always present and no tab: the app's own settings, then the settings of each library it exposes (UI Kit's
 * Theme), then its controller mapping where the platform has controllers. Each keeps its own storage and live behaviour;
 * none is a Run value. An app with none of them says so.
 */
export function AppCard({ model }: { model: SettingsModel }) {
  const { own, libraries, controllers } = model.app;
  const parts: Array<(divider: boolean) => ReactNode> = [];
  if (own.length) parts.push(divider => (
    <section key="own" className={`xrb-stack settings-subgroup${divider ? ' xrb-section-divider' : ''} app-own-settings`}>
      <div className="settings-grid">{own.map(control => <Control key={control.kind === 'select' ? control.select.name : control.name} control={control} />)}</div>
    </section>
  ));
  for (const library of libraries) parts.push(divider => (
    <section key={`library:${library.id}`} className={`xrb-stack settings-subgroup${divider ? ' xrb-section-divider' : ''}`} data-settings-library={library.id}>
      <h3 className="xrb-section-label">{library.title}</h3>
      <div className="settings-grid">{library.fields.map(field => <LibraryControl key={field.kind === 'select' ? field.select.name : field.name} field={field} />)}</div>
    </section>
  ));
  if (controllers) parts.push(divider => <Controllers key="controllers" model={model} divider={divider} />);
  return (
    <section className="card app-settings-card" data-settings-key="app" aria-labelledby="app-settings-title">
      <div className="settings-owner-heading xrb-card-heading"><h2 id="app-settings-title">App</h2></div>
      {parts.length ? parts.map((part, index) => part(index > 0)) : <Help as="p" className="settings-empty">No app settings.</Help>}
    </section>
  );
}
