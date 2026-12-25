import { Field, SelectField, Switch, packFields } from '../../../design-system/components/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';
import type { RunSwitchModel } from '../../../state/types.ts';

/** A labelled switch on the line under the dropdowns; a forced one shows checked and disabled with its reason. */
export function RunSwitch({ f }: { f: RunSwitchModel }) {
  const tooltip = f.tooltip ?? undefined;
  return (
    <Field as="div" label={<span id={f.labelId} data-tooltip={tooltip}>{f.label}</span>}>
      <span className="settings-debug-switch run-option-switch" data-tooltip={tooltip}>
        <Switch sides={f.sides} {...f.attributes} data-run-inverted={f.inverted ? '' : undefined} aria-labelledby={f.labelId}
          aria-description={f.description} data-no-tooltip="" defaultChecked={f.checked} disabled={f.disabled} />
      </span>
    </Field>
  );
}

/**
 * The Run declaration's dropdowns a column each, then its switches on a line of their own, two or three to a column
 * (Fullscreen and Camera share one).
 */
function General({ model }: SectionProps) {
  const { dropdowns, switches } = model.general!;
  return (
    <div className="settings-grid xrb-field-grid inline runtime-settings">
      {dropdowns.map(dropdown => <SelectField key={dropdown.name} {...dropdown} />)}
      {switches.length ? <div className="runtime-switches">{packFields(switches.map(f => ({ key: f.labelId, compact: true, node: <RunSwitch f={f} /> })))}</div> : null}
    </div>
  );
}

registerSection({ key: 'general', title: 'Runtime', tabLabel: 'Display', when: (_features, model) => !!model.general, Component: General });
