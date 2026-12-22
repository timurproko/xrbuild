import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ColorField, Field, FoldingTabControls, Help, NumberInput, RangeInput, SelectField, Switch, tip } from '../blocks.tsx';
import { useFoldingTabs } from '../folding-tabs.ts';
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
    // The stepper already shows the number, so the slider's end shows only the unit, and nothing when there is none.
    return (
      <Field as="div" label={label} error={control.error}>
        <span className="app-setting-range-row">
          <NumberInput label={`${label} value`} name={name} aria-label={`${label} value`} aria-invalid={control.error ? true : undefined} {...bounds} defaultValue={control.value} required {...locked} />
          <RangeInput data-app-setting-range={control.unit} aria-label={label} aria-valuetext={control.unit ? shown : undefined} {...bounds} defaultValue={control.value} {...locked} />
          {control.unit ? <span data-app-setting-value="" aria-hidden="true">{control.unit}</span> : null}
        </span>
      </Field>
    );
  }
  return <Field label={label} error={control.error}><NumberInput label={label} name={name} aria-label={label} aria-invalid={control.error ? true : undefined} {...tip(title)} {...bounds} defaultValue={control.value} required disabled={control.disabled} /></Field>;
}

function LibraryControl({ field }: { field: LibraryField }) {
  return field.kind === 'color' ? <ColorField label={field.label} name={field.name} value={field.value} error={field.error} /> : <SelectField {...field.select} />;
}

type SectionFrame = { id: string; className: string; hidden: boolean; role?: 'tabpanel'; 'aria-labelledby'?: string; 'data-app-section': string };

/**
 * Draws the Controllers heading and the island's attributes; controller-mapping.js appends the controller sections after
 * the heading and draws their menus.
 */
function Controllers({ model, frame }: { model: SettingsModel; frame: SectionFrame }) {
  const island = useRef<HTMLElement>(null);
  const { mountControllers } = model.actions;
  useLayoutEffect(() => (island.current ? mountControllers(island.current) : undefined), [mountControllers]);
  return <section ref={island} {...frame} className={`${frame.className} controller-settings`} data-controller-group="" data-react-island="">
    <div className="settings-subgroup-heading"><h3 className="xrb-section-label" id="controller-settings-title">Controllers</h3><span className="controller-presets" data-controller-presets=""></span></div>
  </section>;
}

interface AppSection { key: string; title: string; draw(frame: SectionFrame, first: boolean): ReactNode }

const APP_TITLE = 'App';

/** A library's ID in an element ID and a tab's key: anything but letters, digits, `_` and `-` becomes `-`. */
const libraryKey = (id: string) => `library-${id.replace(/[^\w-]/g, '-')}`;

/**
 * The App card, always present, under Runtime: the app's own settings, then each section its app.json
 * declares (such as Sound), the settings of each library it exposes (UI Kit's Theme), and its controller mapping
 * where the platform has controllers. Expanded, every section shows under its heading; folded, one shows and their tabs sit
 * on the header row, like Runtime's. Each setting keeps its own storage and live behaviour; none is a Run value. An app
 * with none of them says so.
 */
export function AppCard({ model, host }: { model: SettingsModel; host: HTMLElement }) {
  const { own, libraries, controllers } = model.app;
  const sections: AppSection[] = [];
  for (const [index, section] of own.entries()) sections.push({ key: section.key, title: index === 0 ? APP_TITLE : section.title, draw: (frame, first) => (
    <section key={section.key} {...frame} className={`${frame.className} app-own-settings`}>
      {!first ? <h3 className="xrb-section-label">{index === 0 ? APP_TITLE : section.title}</h3> : null}
      <div className="settings-grid">{section.controls.map(control => <Control key={control.kind === 'select' ? control.select.name : control.name} control={control} />)}</div>
    </section>
  ) });
  for (const library of libraries) sections.push({ key: libraryKey(library.id), title: library.title, draw: (frame, first) => (
    <section key={library.id} {...frame} data-settings-library={library.id}>
      {!first ? <h3 className="xrb-section-label">{library.title}</h3> : null}
      <div className="settings-grid">{library.fields.map(field => <LibraryControl key={field.kind === 'select' ? field.select.name : field.name} field={field} />)}</div>
    </section>
  ) });
  if (controllers) sections.push({ key: 'controllers', title: 'Controllers', draw: frame => <Controllers key="controllers" model={model} frame={frame} /> });

  const { collapsed: folded, ordered, active, select, toggle } = useFoldingTabs({
    tabKey: 'panel.applicationTab', collapsedKey: 'panel.applicationCollapsed', stripLabel: 'Application sections', stripClass: 'app-section-tabs',
    shown: sections.map(section => section.key), order: saved => Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string') : [], host,
    animateHeights: model.actions.animateHeights,
  });
  const collapsed = folded && sections.length > 0;
  const shown = ordered.map(key => sections.find(section => section.key === key)!);
  return (
    <section className="card app-settings-card" data-settings-key="app" aria-labelledby="app-settings-title" data-collapsible="" data-collapsed={collapsed ? '' : undefined}>
      <div className="settings-owner-heading xrb-card-heading" data-collapse-heading="">
        <h2 id="app-settings-title" className={collapsed ? 'xrb-visually-hidden' : undefined}>{shown[0]?.title ?? APP_TITLE}</h2>
        <FoldingTabControls label="Application sections" stripId="app-sections" className="app-section-tabs" idPrefix="app-tab-"
          tabs={shown.map(section => ({ key: section.key, label: section.title, panelId: `app-section-${section.key}` }))} selected={active} onSelect={select}
          collapseName="app" collapseLabel="application" collapsed={collapsed} onToggle={toggle} />
      </div>
      {shown.length ? (
        <div id="app-sections">
          {shown.map((section, index) => section.draw({
            id: `app-section-${section.key}`, 'data-app-section': section.key, hidden: collapsed && active !== section.key,
            className: `xrb-stack settings-subgroup app-settings-group${index > 0 ? ' xrb-section-divider' : ''}`,
            ...(collapsed ? { role: 'tabpanel' as const, 'aria-labelledby': `app-tab-${section.key}` } : {}),
          }, index === 0))}
        </div>
      ) : <Help as="p" className="settings-empty">No app settings.</Help>}
    </section>
  );
}
