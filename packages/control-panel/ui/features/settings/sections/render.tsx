import { CompactFields, Field, Grid, NumberInput, SelectField, packFields, tip } from '../../../design-system/components/index.ts';
import { PropertyField } from '../../../design-system/composites/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';
import type { GovernorStepperModel, RenderModel } from '../../../state/types.ts';
import { RunSwitch } from './general.tsx';

/** A Sync render with tracking stepper: the number is the form field, with its unit in the label. */
function GovernorStepper({ s }: { s: GovernorStepperModel }) {
  const labelId = `settings-${s.name}-label`;
  return (
    <Field as="div" label={<span id={labelId} data-tooltip={s.tooltip}>{`${s.label}, ${s.unit}`}</span>}>
      <span className="governor-stepper" {...tip(s.tooltip)}>
        <NumberInput label={s.label} name={s.name} id={`settings-${s.name}`} aria-labelledby={labelId} min={s.min} max={s.max} step={s.step}
          defaultValue={s.value} required disabled={s.disabled} {...s.attributes} />
      </span>
    </Field>
  );
}

/** FPS: the Sync render with tracking switch, then its three steppers sharing the column beside it. */
function AdaptiveFps({ toggle, steppers }: NonNullable<RenderModel['syncRender']>) {
  return (
    <section className="ds-stack settings-subgroup ds-section-divider adaptive-fps-settings" aria-labelledby="settings-adaptive-fps-label">
      <h3 className="ds-section-label" id="settings-adaptive-fps-label">FPS</h3>
      <Grid className="settings-grid">
        <RunSwitch f={toggle} />
        {steppers.length ? <CompactFields className="governor-steppers">{steppers.map(s => <GovernorStepper key={s.name} s={s} />)}</CompactFields> : null}
      </Grid>
    </section>
  );
}

/** Upscaler: Resolution, the share of each eye the 3D scene is drawn at, and Type, how it is enlarged. */
function Upscaler({ selects }: { selects: NonNullable<RenderModel['upscaler']> }) {
  return (
    <section className="ds-stack settings-subgroup ds-section-divider upscaler-settings" aria-labelledby="settings-upscaler-label">
      <h3 className="ds-section-label" id="settings-upscaler-label">Upscaler</h3>
      <Grid className="settings-grid">
        {selects.map(select => <SelectField key={select.name} {...select} />)}
      </Grid>
    </section>
  );
}

/**
 * Saved Render choices, dropdowns a column each and switches two or three to a column, then the Upscaler and FPS
 * sections; while the app runs the same controls apply to that run only. Sync render with tracking is a Run switch.
 */
function Render({ model }: SectionProps) {
  const { selects, foveation, upscaler = [], switches = [], syncRender } = model.render!;
  return (
    <>
      <Grid className="settings-grid">
        {packFields([
          ...selects.map(select => ({ key: select.name, compact: false, node: <SelectField {...select} /> })),
          ...(foveation ? [{ key: foveation.name, compact: false, node: <PropertyField property={foveation} /> }] : []),
          ...switches.map(f => ({ key: f.labelId, compact: true, node: <RunSwitch f={f} /> })),
        ])}
      </Grid>
      {upscaler.length ? <Upscaler selects={upscaler} /> : null}
      {syncRender ? <AdaptiveFps {...syncRender} /> : null}
    </>
  );
}

registerSection({ key: 'render', title: 'Render', className: 'rendering-settings-group', when: (_features, model) => !!model.render, Component: Render });
