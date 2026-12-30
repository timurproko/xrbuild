import { Fragment, useLayoutEffect, useRef } from 'react';
import { Alert, Field, SelectField, Switch, packFields } from '../../../design-system/components/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';
import type { RunSwitchModel } from '../../../state/types.ts';

/** A labelled switch on the line under the dropdowns; a forced one shows checked and disabled with its reason. */
export function RunSwitch({ f, sync = false }: { f: RunSwitchModel; sync?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (sync && input.current) input.current.checked = f.checked;
  });
  const tooltip = f.tooltip ?? undefined;
  return (
    <Field as="div" label={<span id={f.labelId} data-tooltip={tooltip}>{f.label}</span>}>
      <span className="settings-debug-switch run-option-switch" data-tooltip={tooltip}>
        <Switch ref={input} sides={f.sides} {...f.attributes} data-run-inverted={f.inverted ? '' : undefined} aria-labelledby={f.labelId}
          aria-description={f.description} data-no-tooltip="" defaultChecked={f.checked} disabled={f.disabled} />
      </span>
    </Field>
  );
}

/**
 * The Run declaration's dropdowns a column each, then its switches on a line of their own, two or three to a column
 * (Fullscreen and Camera share one).
 */
function General({ model, epoch }: SectionProps) {
  const { dropdowns, switches, modeWarning } = model.general!;
  return (
    <div className="settings-grid ds-field-grid inline runtime-settings">
      {dropdowns.map(({ modeStatus, modeAnnouncement, ...dropdown }) => <Fragment key={dropdown.name === 'headsetMode' ? `${model.scope}:${dropdown.name}` : `${dropdown.name}:${epoch}`}><SelectField {...dropdown} restoreFocusAfterRefresh={dropdown.name === 'headsetMode' && dropdown.attributes?.['data-mode-run'] !== undefined} />{dropdown.name === 'headsetMode' ? <span role="status" className="ds-visually-hidden">{modeStatus || modeAnnouncement}</span> : null}</Fragment>)}
      {modeWarning ? <Alert className="runtime-switches" role="status">{modeWarning}</Alert> : null}
      {switches.length ? <div key={epoch} className="runtime-switches">{packFields(switches.map(f => ({ key: f.labelId, compact: true, node: <RunSwitch f={f} /> })))}</div> : null}
    </div>
  );
}

registerSection({ key: 'general', title: 'Runtime', tabLabel: 'Display', when: (_features, model) => !!model.general, Component: General });
