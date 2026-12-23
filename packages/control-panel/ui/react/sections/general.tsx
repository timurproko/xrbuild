import { Field, SelectField, Switch } from '../design-system/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';
import type { RunSwitchModel } from '../types.ts';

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

function General({ model }: SectionProps) {
  const { dropdowns, switches, groupSwitches } = model.general!;
  const rows = switches.map(f => <RunSwitch key={f.labelId} f={f} />);
  return (
    <div className="settings-grid xrb-field-grid inline runtime-settings">
      {dropdowns.map(dropdown => <SelectField key={dropdown.name} {...dropdown} />)}
      {groupSwitches && rows.length ? <div className="xrb-field-switches">{rows}</div> : rows}
    </div>
  );
}

registerSection({ key: 'general', title: 'Runtime', when: (_features, model) => !!model.general, Component: General });
