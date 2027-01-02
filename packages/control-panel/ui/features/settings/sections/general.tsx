import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Alert, ColorField, Field, NumberSlider, Section, SelectField, Switch, packFields } from '../../../design-system/components/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';
import type { EnvironmentSlider, GeneralModel, RunSwitchModel } from '../../../state/types.ts';

/** A labelled switch on the line under the dropdowns; a forced one shows checked and disabled with its reason. */
export function RunSwitch({ f, sync = false }: { f: RunSwitchModel; sync?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (sync && input.current) input.current.checked = f.checked;
  });
  const tooltip = f.tooltip ?? undefined;
  return (
    <Field as="div" label={<span id={f.labelId} data-tooltip={tooltip}>{f.label}</span>}>
      <Switch ref={input} sides={f.sides} wrapperClassName="settings-debug-switch run-option-switch" hint={tooltip} {...f.attributes} data-run-inverted={f.inverted ? '' : undefined}
        aria-labelledby={f.labelId} aria-description={f.description} data-no-tooltip="" defaultChecked={f.checked} disabled={f.disabled} />
    </Field>
  );
}

/** A percentage slider of MR's look: the number is the form field, the slider mirrors it. */
function PercentField({ id, label, f }: { id: string; label: string; f: EnvironmentSlider }) {
  return (
    <Field as="div" label={<span id={`${id}-label`}>{label}</span>}>
      <NumberSlider className="cursor-scale-row" label={label} name={f.name} min={f.min} max={f.max} step={f.step} defaultValue={f.value} disabled={f.disabled} required fill={false} unit="%"
        numberProps={{ id, 'aria-labelledby': `${id}-label`, 'aria-label': undefined }} sliderProps={{ 'aria-label': `${label} slider` }} />
    </Field>
  );
}

/** Environment under Output: VR's Color swatch, or MR's Brightness and Tint, with the status while the headset confirms a live change. */
function Environment({ f }: { f: NonNullable<GeneralModel['environment']> }) {
  return (
    <Section title="Environment" className="runtime-environment" headingClass="label">
      {f.colour ? <ColorField label="Color" name={f.colour.name} value={f.colour.value} swatchLabel={f.colour.swatchLabel} disabled={f.colour.disabled} /> : null}
      {f.mr ? <>
        <PercentField id="settings-environment-brightness" label="Brightness" f={f.mr.brightness} />
        <ColorField label="Tint" name={f.mr.tint.name} value={f.mr.tint.value} swatchLabel={f.mr.tint.swatchLabel} disabled={f.mr.tint.disabled} />
        <PercentField id="settings-environment-tint-strength" label="Strength" f={f.mr.strength} />
      </> : null}
      <span role="status" className="runtime-environment-status">{f.status}</span>
      {f.warning ? <Alert role="status">{f.warning}</Alert> : null}
    </Section>
  );
}

/**
 * The Run declaration's dropdowns a column each, then its switches on a line of their own, two or three to a column
 * (Fullscreen and Camera share one).
 */
function General({ model, epoch }: SectionProps) {
  const { dropdowns, switches, modeWarning, environment } = model.general!;
  // Environment belongs to Output: they share a cell, so Input stays beside them and follows them when the columns stack.
  // The group stays when MR hides Environment, so the focused Output keeps its node.
  const grouped = (name: string, node: ReactNode) => name === 'headsetMode'
    ? <div key={`${model.scope}:output-group`} className="runtime-output-group">{node}{environment ? <Environment f={environment} /> : null}</div> : node;
  return (
    <div className="settings-grid ds-field-grid inline runtime-settings">
      {dropdowns.map(({ modeStatus, modeAnnouncement, ...dropdown }) => grouped(dropdown.name, <Fragment key={dropdown.name === 'headsetMode' ? `${model.scope}:${dropdown.name}` : `${dropdown.name}:${epoch}`}><SelectField {...dropdown} restoreFocusAfterRefresh={dropdown.name === 'headsetMode' && dropdown.attributes?.['data-mode-run'] !== undefined} />{dropdown.name === 'headsetMode' ? <span role="status" className="ds-visually-hidden">{modeStatus || modeAnnouncement}</span> : null}</Fragment>))}
      {modeWarning ? <Alert className="runtime-switches" role="status">{modeWarning}</Alert> : null}
      {switches.length ? <div key={epoch} className="runtime-switches">{packFields(switches.map(f => ({ key: f.labelId, compact: true, node: <RunSwitch f={f} /> })))}</div> : null}
    </div>
  );
}

registerSection({ key: 'general', title: 'Runtime', tabLabel: 'Display', when: (_features, model) => !!model.general, Component: General });
