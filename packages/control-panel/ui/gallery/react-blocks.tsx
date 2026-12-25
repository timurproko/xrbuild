// The panel's React building blocks, one group per state: what each draws is the design system's own markup.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { installDropdowns, installIcons, installNumberSteppers, installRanges, installTabs, installTooltips } from '/design-system/design-system.js';
import { Arrangements, Cards, Panes, TabStrips } from '/gallery/react-layout.tsx';
import { Badge, Button, Checkbox, CollapseButton, ColorField, CompactFields, Field, Glyph, Icon, IconButton, Input, NumberInput, NumberSlider, Radio, SecondaryTabs, Select, SelectField, Separator, Slider, Switch, Tabs, Text, Tooltip, packFields, type ButtonVariant, type Tone } from '/design-system/components/index.ts';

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
      <h2>Switches, numbers and sliders</h2>
      <div className="settings-grid">
        <Field as="div" label="Switch (On and Off)"><Switch name="sample-switch" aria-label="Switch" defaultChecked /></Field>
        <Field as="div" label="Switch off"><Switch name="sample-switch-off" aria-label="Switch off" /></Field>
        <Field as="div" label="Switch disabled"><Switch name="sample-switch-disabled" aria-label="Switch disabled" defaultChecked disabled /></Field>
        <Field as="div" label="Switch with sides"><Switch sides={{ off: '3D', on: '2D' }} name="sample-sides" aria-label="Switch with sides" /></Field>
        <Field as="div" label="Switch with reversed sides"><Switch sides={{ off: 'Off', on: 'On', reversed: true }} name="sample-sides-reversed" aria-label="Switch with reversed sides" /></Field>
        <Field as="div" label="Bare switch"><Switch bare name="sample-bare" aria-label="Bare switch" defaultChecked /></Field>
        <Field label="Number"><NumberInput label="number" name="sample-number" min={0} max={10} step={1} defaultValue={4} /></Field>
        <Field label="Number, small"><NumberInput label="small number" size="sm" name="sample-number-small" min={0} max={10} step={1} defaultValue={4} /></Field>
        <Field label="Number, invalid"><NumberInput label="invalid number" invalid name="sample-number-invalid" min={0} max={10} step={1} defaultValue={40} /></Field>
        <Field label="Number, disabled"><NumberInput label="disabled number" disabled name="sample-number-disabled" min={0} max={10} step={1} defaultValue={4} /></Field>
        <Field label="Slider"><Slider name="sample-range" min={0} max={100} step={1} defaultValue={40} /></Field>
        <Field label="Slider, disabled"><Slider name="sample-range-disabled" min={0} max={100} step={1} defaultValue={40} disabled /></Field>
        <Field as="div" label="Number slider"><NumberSlider label="Number slider" name="sample-number-slider" min={0} max={100} step={1} defaultValue={40} /></Field>
        <Field as="div" label="Number slider with a unit"><NumberSlider label="Volume" name="sample-number-slider-unit" min={0} max={100} step={1} defaultValue={40} unit="%" /></Field>
        <Field as="div" label="Number slider, disabled"><NumberSlider label="Locked" name="sample-number-slider-disabled" min={0} max={100} step={1} defaultValue={40} disabled /></Field>
      </div>
      <h3 className="xrb-section-label">Compact fields</h3>
      <div className="settings-grid" data-case-row="compact-fields">
        {packFields([
          { key: 'volume', compact: false, node: <Field as="div" label="Master volume"><NumberSlider label="Master volume" name="sample-compact-volume" min={0} max={100} step={1} defaultValue={60} unit="%" /></Field> },
          { key: 'effects', compact: true, node: <Field as="div" label="Sound effects"><Switch name="sample-compact-effects" aria-label="Sound effects" defaultChecked /></Field> },
          { key: 'ambient', compact: true, node: <Field as="div" label="Ambient sound"><Switch name="sample-compact-ambient" aria-label="Ambient sound" /></Field> },
        ])}
        <Field as="div" label="Sync"><Switch name="sample-compact-sync" aria-label="Sync" defaultChecked /></Field>
        <CompactFields>
          {['Render', 'Tracking', 'Rate step'].map(label => (
            <Field key={label} label={`${label}, fps`}><NumberInput label={label} name={`sample-compact-${label.toLowerCase().replace(' ', '-')}`} min={5} max={90} step={5} defaultValue={30} /></Field>
          ))}
        </CompactFields>
      </div>
    </div>
  );
}

const VARIANTS: ButtonVariant[] = ['default', 'primary', 'danger', 'ghost'];
const TONES: Tone[] = ['neutral', 'none', 'ok', 'warn', 'err', 'rebuild', 'live', 'run'];

function Buttons() {
  return (
    <div className="xrb-stack">
      <h2>Buttons, icons and tooltips</h2>
      {(['md', 'sm'] as const).map(size => (
        <div key={size} className="row" data-case-row={`button-${size}`}>
          {VARIANTS.map(variant => <Button key={variant} variant={variant} size={size}>{variant} {size}</Button>)}
          {VARIANTS.map(variant => <Button key={`${variant}-off`} variant={variant} size={size} disabled>{variant} disabled</Button>)}
          {VARIANTS.map(variant => <Button key={`${variant}-busy`} variant={variant} size={size} loading>{variant} loading</Button>)}
        </div>
      ))}
      {(['md', 'sm'] as const).map(size => (
        <div key={size} className="row xrb-inline-icons" data-case-row={`icon-${size}`}>
          <Icon name="settings" size={size} />
          <IconButton icon="settings" label={`Settings (${size})`} size={size} tooltip="An icon button" />
          <IconButton icon="settings" label={`Pressed (${size})`} size={size} pressed />
          <IconButton icon="settings" label={`Disabled (${size})`} size={size} disabled />
          <IconButton icon="refresh" label={`Loading (${size})`} size={size} loading />
        </div>
      ))}
      <div className="row"><Tooltip text="Shown on hover and focus"><Button>Button with a tooltip</Button></Tooltip></div>
    </div>
  );
}

function TextAndBadges() {
  return (
    <div className="xrb-stack">
      <h2>Text, badges and separators</h2>
      <div className="xrb-stack">
        <Text>Body text</Text>
        <Text tone="muted">Muted body text</Text>
        <Text variant="label">Label text</Text>
        <Text variant="help">Help text</Text>
        <Text variant="help" tone="error">Error text</Text>
        <Text variant="mono">Mono text</Text>
      </div>
      <Separator />
      <div className="row" data-case-row="badges">{TONES.map(tone => <Badge key={tone} tone={tone}>{tone}</Badge>)}</div>
      <div className="row"><Text>Left</Text><Separator orientation="vertical" /><Text>Right</Text></div>
      <div className="row"><Glyph symbol="🧩" /><Glyph symbol="🧩" detailed /></div>
    </div>
  );
}

function Choices() {
  return (
    <div className="xrb-stack">
      <h2>Inputs, checkboxes and radios</h2>
      <div className="settings-grid">
        <Field label="Input"><Input name="sample-input" defaultValue="Text" /></Field>
        <Field label="Input, small"><Input name="sample-input-small" size="sm" defaultValue="Text" /></Field>
        <Field label="Input, invalid" error="Enter a name."><Input name="sample-input-invalid" invalid defaultValue="" /></Field>
        <Field label="Input, disabled"><Input name="sample-input-disabled" disabled defaultValue="Text" /></Field>
        <Checkbox name="sample-check" label="Checked" defaultChecked />
        <Checkbox name="sample-check-off" label="Unchecked" />
        <Checkbox name="sample-check-disabled" label="Disabled" disabled defaultChecked />
        <Radio name="sample-radio" value="a" label="First" defaultChecked />
        <Radio name="sample-radio" value="b" label="Second" />
        <Radio name="sample-radio" value="c" label="Disabled" disabled />
      </div>
    </div>
  );
}

function Navigation() {
  const [tab, setTab] = useState('one'), [hand, setHand] = useState('left'), [collapsed, setCollapsed] = useState(false);
  const tabs = [{ key: 'one', label: 'One', panelId: 'p-one' }, { key: 'two', label: 'Two', panelId: 'p-two', dot: 'warning' as const, dotLabel: 'Needs attention' }, { key: 'last', label: 'Last', panelId: 'p-last' }];
  return (
    <div className="xrb-stack">
      <h2>Tabs and collapse heading</h2>
      <Tabs label="Sample tabs" stripId="design-react-tabs" idPrefix="sample-tab-" tabs={tabs} selected={tab} onSelect={setTab} />
      <p className="xrb-help">Selected: {tab}</p>
      <h2>Secondary tabs</h2>
      <SecondaryTabs label="Sample sides" idPrefix="sample-side-" selected={hand} onSelect={setHand}
        tabs={[{ key: 'left', label: 'Left', panelId: 'sample-side-panel' }, { key: 'right', label: 'Right', panelId: 'sample-side-panel' }, { key: 'off', label: 'Off', disabled: true }]} />
      <p id="sample-side-panel" role="tabpanel" aria-labelledby={`sample-side-${hand}`} className="xrb-help">Shown: {hand}</p>
      <div className="collapse-heading" data-collapse-heading>
        <h2 id="design-react-collapse">Collapsible</h2>
        <CollapseButton name="sample" controls="design-react-body" collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} label="sample" />
      </div>
      <p id="design-react-body" hidden={collapsed} className="xrb-help">The chevron folds this text; only the chevron toggles.</p>
    </div>
  );
}

try {
  const view = { fields: <Fields />, controls: <Controls />, buttons: <Buttons />, text: <TextAndBadges />, choices: <Choices />, navigation: <Navigation />, tabs: <TabStrips />, cards: <Cards />, layout: <Arrangements />, panes: <Panes /> }[state] ?? <Fields />;
  const root = document.querySelector('#blocks-case')!;
  installIcons(document); installDropdowns(document); installNumberSteppers(document); installRanges(document); installTooltips(document); installTabs(document);
  createRoot(root).render(<form data-react-root="">{view}</form>);
  new MutationObserver((_, observer) => { if (root.childElementCount) { observer.disconnect(); document.documentElement.dataset.fixtureReady = 'true'; } }).observe(root, { childList: true, subtree: true });
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
