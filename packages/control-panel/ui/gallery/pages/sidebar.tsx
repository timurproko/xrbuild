import { useState } from 'react';
import { Card, Field, Flex, Glyph, Input, Sidebar } from '/design-system/components/index.ts';
import { SidebarAdd, SidebarEmpty, SidebarItem, SidebarList, SidebarRowContent, SidebarSection, SidebarStatusDot } from '/design-system/composites/sidebar-list.tsx';
import { definePage } from '../library.ts';
import { PluginContent } from '../../features/plugins/plugins-page.tsx';

const box = { position: 'static', width: '100%' } as const;

function PluginGap({ long }: { long: boolean }) {
  const reason = long ? 'Restart the panel to use this plugin.' : 'Reconnecting.';
  return <>
    <Sidebar as="nav" style={box} aria-label="Plugins example">
      <SidebarList><SidebarSection><SidebarItem details className="proj" aria-current="true" aria-label={long ? `Example plugin, Unavailable. ${reason}` : 'Example plugin'}>
        <SidebarRowContent icon={<Glyph symbol="🧩" />} name="Example plugin with a long name" meta="Plugin" pill={long ? <SidebarStatusDot plugin phase="warn" label={`Unavailable. ${reason}`} /> : undefined} />
      </SidebarItem></SidebarSection></SidebarList>
    </Sidebar>
    <PluginContent paused unavailable={long}><Card><h2>Settings</h2><Field label="Name"><Input name="sample-plugin-name" defaultValue="Previously loaded value" /></Field></Card></PluginContent>
  </>;
}

function Items({ compact = false, heading = true }: { compact?: boolean; heading?: boolean }) {
  const [selected, setSelected] = useState('Sketch');
  return (
    <Sidebar as="nav" style={box} aria-label="Sidebar example">
      <SidebarList compact={compact}>
        <SidebarSection heading={heading ? 'Examples' : undefined}>
          {['Sketch', 'Viewer', 'Planner'].map(name => <SidebarItem key={name} aria-current={name === selected ? 'true' : undefined} onClick={() => setSelected(name)}>{name}</SidebarItem>)}
        </SidebarSection>
      </SidebarList>
    </Sidebar>
  );
}

function Sections() {
  return (
    <Sidebar as="nav" style={box} aria-label="Sections example">
      <SidebarList>
        <SidebarSection heading="Examples"><SidebarItem aria-current="true">Sketch</SidebarItem><SidebarItem>Viewer</SidebarItem></SidebarSection>
        <SidebarSection heading="Archive"><SidebarItem>Planner</SidebarItem></SidebarSection>
      </SidebarList>
    </Sidebar>
  );
}

const foldGroups: Array<[string, Array<[string, number]>]> = [['Headset', [['Hands and Controllers', 3], ['Cable and Wi-Fi', 2]]], ['Desktop', [['Hand delay', 1]]]];

function Folding() {
  const [folded, setFolded] = useState<string[]>(['Desktop']);
  const toggle = (name: string) => setFolded(names => names.includes(name) ? names.filter(n => n !== name) : [...names, name]);
  return (
    <Sidebar as="nav" style={box} aria-label="Folding example">
      <SidebarList compact>
        {foldGroups.map(([name, rows]) => (
          <SidebarSection key={name} heading={name} fold={{ collapsed: folded.includes(name), onToggle: () => toggle(name), bodyId: `fold-example-${name.toLowerCase()}` }}>
            {rows.map(([row, count], index) => <SidebarItem key={row} aria-current={name === 'Headset' && index === 0 ? 'true' : undefined}><Flex as="span" wrap={false} justify="between"><span>{row}</span><small className="muted">{count}</small></Flex></SidebarItem>)}
          </SidebarSection>
        ))}
      </SidebarList>
    </Sidebar>
  );
}

function Empty() {
  return (
    <Sidebar as="nav" style={box} aria-label="Empty example">
      <SidebarList><SidebarSection heading="New items"><SidebarEmpty>No new items yet.</SidebarEmpty></SidebarSection></SidebarList>
    </Sidebar>
  );
}

function AddAction() {
  const [added, setAdded] = useState(['Sketch']);
  return (
    <Sidebar as="nav" style={box} aria-label="Add action example">
      <SidebarList>
        <SidebarSection>{added.map(name => <SidebarItem key={name}>{name}</SidebarItem>)}</SidebarSection>
        <SidebarAdd onClick={() => setAdded([...added, `Example ${added.length}`])}>+ Add example</SidebarAdd>
      </SidebarList>
    </Sidebar>
  );
}

function Scrolling() {
  return (
    <Sidebar as="nav" style={{ ...box, height: 180 }} aria-label="Scrolling example">
      <SidebarList>
        <SidebarSection heading="Many rows">{Array.from({ length: 12 }, (_, index) => <SidebarItem key={index}>Row {index + 1}</SidebarItem>)}</SidebarSection>
      </SidebarList>
    </Sidebar>
  );
}

export default definePage({
  description: 'The list column beside a page: grouped rows, one selected, with an optional add action.',
  usedIn: 'Apps, Debug Tests Cases, Plugins, Settings, Hands Display (status dot), Design',
  variants: [
    { label: 'Sections', node: <Sections /> },
    { label: 'Items', node: <Items heading={false} /> },
    { label: 'Compact rows', node: <Items compact /> },
    { label: 'Folding groups', node: <Folding /> },
    { label: 'Empty', node: <Empty /> },
    { label: 'Add action', node: <AddAction /> },
    { label: 'Reconnecting', node: <PluginGap long={false} /> },
    { label: 'Restart needed', node: <PluginGap long /> },
    { label: 'Scrolling', node: <Scrolling /> },
  ],
  usage: {
    import: "import { Sidebar } from '/design-system/components/index.ts';\nimport { SidebarList, SidebarSection, SidebarItem, SidebarStatusDot } from '/design-system/composites/sidebar-list.tsx';",
    code: '<SidebarList compact><SidebarSection heading="Group"><SidebarItem aria-current="true">Name</SidebarItem></SidebarSection></SidebarList>\n// A group the person can fold; the owner keeps which are folded:\n<SidebarSection heading="Group" fold={{ collapsed, onToggle, bodyId: "group-rows" }}>…</SidebarSection>\n// The corner status dot can also sit inline after a label:\n<SidebarStatusDot inline plugin phase="warn" label="Prerequisite" />',
    live: <Items compact />,
  },
});
