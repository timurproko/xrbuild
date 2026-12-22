import { Field, NumberInput, RangeInput, SelectField, tip } from '../blocks.tsx';
import { registerSection, type SectionProps } from '../registry.ts';
import type { GovernorSliderModel } from '../types.ts';
import { RunSwitch } from './general.tsx';

/** A Sync render with tracking slider: the number is the form field and the slider mirrors it (wireNumberSlider). */
function GovernorSlider({ s, first }: { s: GovernorSliderModel; first: boolean }) {
  const labelId = `settings-${s.name}-label`, bounds = { min: s.min, max: s.max, step: s.step };
  // The first slider starts a row of its own, so both sit side by side under the switch.
  return (
    <div className="governor-slider" style={first ? { gridColumnStart: 1 } : undefined}>
      <Field as="div" label={<span id={labelId} data-tooltip={s.tooltip}>{s.label}</span>}>
        <span className="app-setting-range-row" {...tip(s.tooltip)}>
          <NumberInput label={s.label} name={s.name} id={`settings-${s.name}`} aria-labelledby={labelId} {...bounds} defaultValue={s.value} required disabled={s.disabled} {...s.attributes} />
          <RangeInput data-governor-range={s.unit} aria-label={`${s.label} slider`} aria-valuetext={`${s.value} ${s.unit}`} {...bounds} defaultValue={s.value} disabled={s.disabled} />
          <span data-app-setting-value="" aria-hidden="true">{s.unit}</span>
        </span>
      </Field>
    </div>
  );
}

/** Saved Render choices; while the app runs the same controls apply to that run only. Sync render with tracking is a Run switch. */
function Render({ model }: SectionProps) {
  const { selects, switches = [], sliders = [] } = model.render!;
  return (
    <div className="settings-grid">
      {selects.map(select => <SelectField key={select.name} {...select} />)}
      {switches.map(f => <RunSwitch key={f.labelId} f={f} />)}
      {sliders.map((s, i) => <GovernorSlider key={s.name} s={s} first={i === 0} />)}
    </div>
  );
}

registerSection({ key: 'render', title: 'Render', className: 'rendering-settings-group', when: (_features, model) => !!model.render, Component: Render });
