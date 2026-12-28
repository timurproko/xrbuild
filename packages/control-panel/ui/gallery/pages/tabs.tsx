import { useState } from 'react';
import { IconButton, Spacer, Tabs, type TabModel } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const base: TabModel[] = [
  { key: 'one', label: 'One', panelId: 'p-one' },
  { key: 'two', label: 'Two', panelId: 'p-two' },
  { key: 'last', label: 'Last', panelId: 'p-last' },
];

function Text() {
  const [selected, setSelected] = useState('one');
  return <Tabs label="Text tabs" stripId="design-tabs-text" idPrefix="design-tab-text-" tabs={base} selected={selected} onSelect={setSelected} />;
}
// The Usage example carries no ids, so it never repeats the ids of the Text variant above it.
function Sections() {
  const [selected, setSelected] = useState('one');
  return <Tabs label="Sections" stripId="design-tabs-usage" tabs={base.map(({ key, label }) => ({ key, label }))} selected={selected} onSelect={setSelected} />;
}
function Counts() {
  const [selected, setSelected] = useState('active');
  return <Tabs label="Tabs with counts" stripId="design-tabs-counts" selected={selected} onSelect={setSelected}
    tabs={[{ key: 'active', label: 'Active', count: 12 }, { key: 'archive', label: 'Archive', count: 3, dot: 'warning', dotLabel: 'Needs attention' }, { key: 'empty', label: 'Empty', count: 0 }]} />;
}
function Icons() {
  const [selected, setSelected] = useState('setup');
  return <>
    <Tabs label="Icon tabs" stripId="design-tabs-icons" icons selected={selected} onSelect={setSelected}
      tabs={[{ key: 'setup', label: 'Setup', icon: 'settings', id: 'example-icon-setup', panelId: 'example-icon-setup-panel' }, { key: 'geometry', label: 'Transform', icon: 'transform' }, { key: 'appearance', label: 'Display', icon: 'eye', id: 'example-icon-display', panelId: 'example-icon-display-panel' }, { key: 'post', label: 'Layers', icon: 'layers' }]} />
    <div id="example-icon-setup-panel" role="tabpanel" aria-labelledby="example-icon-setup" hidden={selected !== 'setup'}>Setup panel</div>
    <div id="example-icon-display-panel" role="tabpanel" aria-labelledby="example-icon-display" hidden={selected !== 'appearance'}>Display panel</div>
  </>;
}
function Overflow() {
  const [selected, setSelected] = useState('one');
  return <Tabs label="Tabs with an overflow menu" stripId="design-tabs-more" tabs={base.slice(0, 2)} selected={selected} onSelect={setSelected}
    overflow={<IconButton icon="more-vertical" label="More tabs" tooltip="More tabs" aria-haspopup="menu" aria-expanded="false" />} />;
}
function Actions() {
  const [selected, setSelected] = useState('one');
  return <Tabs label="Tabs with actions" stripId="design-tabs-actions" tabs={base.slice(0, 2)} selected={selected} onSelect={setSelected}>
    <Spacer /><IconButton icon="settings" label="Tab actions" tooltip="Tab actions" />
  </Tabs>;
}
function Attention() {
  const [selected, setSelected] = useState('one');
  return <Tabs label="Tab needing attention" stripId="design-tabs-attention" selected={selected} onSelect={setSelected}
    tabs={[base[0]!, { key: 'two', label: 'Two', panelId: 'p-two', dot: 'warning', dotLabel: 'Needs attention' }, base[2]!]} />;
}
function Reorder() {
  const [selected, setSelected] = useState('one');
  return <Tabs label="Tabs you can reorder" stripId="design-tabs-reorder" tabs={base} selected={selected} onSelect={setSelected} />;
}

export default definePage({
  description: 'A strip of tabs that picks one panel, with a sliding underline.',
  usedIn: 'Workflow card, Settings card, Hands, console',
  variants: [
    { label: 'Text', node: <Text /> },
    { label: 'Counts', node: <Counts /> },
    { label: 'Icons', node: <Icons /> },
    { label: 'Overflow', node: <Overflow /> },
    { label: 'Actions', node: <Actions /> },
    { label: 'Attention', node: <Attention /> },
    { label: 'Reorder', node: <Reorder /> },
  ],
  usage: {
    import: "import { Tabs } from '/design-system/components/index.ts';",
    code: '<Tabs label="Sections" stripId="sections" tabs={tabs} selected={key} onSelect={setKey} />',
    live: <Sections />,
  },
});
