// The panel's React building blocks, one group per state: what each draws is the design system's own markup.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { installDropdowns, installIcons, installNumberSteppers, installRanges, installTabs, installTooltips } from '/design-system.js';
import { CollapseButton, ColorField, Field, Icon, IconButton, NumberInput, RangeInput, Select, SelectField, Switch, Tabs } from '/react/blocks.tsx';

const pick = (name: string, value: string, options: string[], extra: object = {}) => ({ name, value, options, labels: Object.fromEntries(options.map(option => [option, option[0]!.toUpperCase() + option.slice(1)])), ...extra });
const state = new URLSearchParams(location.search).get('state') ?? 'fields';

function Fields() {
  return (
    <div className="xrb-stack">
      <h2>Fields and selects</h2>
      <div className="settings-grid">
        <SelectField label="Select" hint="A dropdown with its label and a hint." {...pick('sample-select', 'two', ['one', 'two', 'three'])} />
        <SelectField label="Compact" {...pick('sample-compact', 'one', ['one', 'two'], { compact: true })} />
        <SelectField label="Fit options" {...pick('sample-fit', 'one', ['one', 'a much longer option'], { fitOptions: true })} />
        <SelectField label="Align end" {...pick('sample-end', 'one', ['one', 'two'], { compact: true, alignEnd: true })} />
        <SelectField label="Multiple" {...pick('sample-multi', JSON.stringify(['one', 'three']), ['one', 'two', 'three'], { multiple: true })} />
        <SelectField label="With an error" error="Choose another one." {...pick('sample-error', 'one', ['one', 'two'])} />
        <SelectField label="Loading" {...pick('sample-busy', 'one', ['one'], { busyLabel: 'Loading' })} />
        <Field label="Standalone select"><Select {...pick('sample-alone', 'one', ['one', 'two'], { disabled: true })} /></Field>
        <ColorField label="Colour" name="sample-color" value="#3366ff" />
      </div>
    </div>
  );
}

function Controls() {
  return (
    <div className="xrb-stack">
      <h2>Switches, numbers and ranges</h2>
      <div className="settings-grid">
        <Field as="div" label="Switch"><Switch name="sample-switch" aria-label="Switch" defaultChecked /></Field>
        <Field as="div" label="Switch with sides"><Switch sides={{ off: '3D', on: '2D' }} name="sample-sides" aria-label="Switch with sides" /></Field>
        <Field label="Number"><NumberInput label="number" name="sample-number" min={0} max={10} step={1} defaultValue={4} /></Field>
        <Field label="Range"><RangeInput name="sample-range" min={0} max={100} step={1} defaultValue={40} /></Field>
        <Field as="div" label="Icons"><span className="row xrb-inline-icons" style={{ lineHeight: 0 }}><Icon name="settings" /><IconButton icon="settings" label="Settings" tooltip="An icon button" /></span></Field>
      </div>
    </div>
  );
}

function Navigation() {
  const [tab, setTab] = useState('one'), [collapsed, setCollapsed] = useState(false);
  const tabs = [{ key: 'one', label: 'One', panelId: 'p-one' }, { key: 'two', label: 'Two', panelId: 'p-two', dot: 'warning' as const, dotLabel: 'Needs attention' }, { key: 'last', label: 'Last', panelId: 'p-last' }];
  return (
    <div className="xrb-stack">
      <h2>Tabs and collapse heading</h2>
      <Tabs label="Sample tabs" stripId="design-react-tabs" idPrefix="sample-tab-" tabs={tabs} selected={tab} onSelect={setTab} />
      <p className="xrb-help">Selected: {tab}</p>
      <div className="collapse-heading" data-collapse-heading>
        <h2 id="design-react-collapse">Collapsible</h2>
        <CollapseButton name="sample" controls="design-react-body" collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} label="sample" />
      </div>
      <p id="design-react-body" hidden={collapsed} className="xrb-help">The chevron folds this text; only the chevron toggles.</p>
    </div>
  );
}

try {
  const view = { fields: <Fields />, controls: <Controls />, navigation: <Navigation /> }[state] ?? <Fields />;
  const root = document.querySelector('#blocks-case')!;
  installIcons(document); installDropdowns(document); installNumberSteppers(document); installRanges(document); installTooltips(document); installTabs(document);
  createRoot(root).render(<form data-react-root="">{view}</form>);
  new MutationObserver((_, observer) => { if (root.childElementCount) { observer.disconnect(); document.documentElement.dataset.fixtureReady = 'true'; } }).observe(root, { childList: true, subtree: true });
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
