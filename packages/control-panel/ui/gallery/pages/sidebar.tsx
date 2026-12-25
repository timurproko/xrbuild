import { useState } from 'react';
import { Sidebar } from '/design-system/components/index.ts';
import { SidebarAdd, SidebarEmpty, SidebarItem, SidebarList, SidebarSection } from '/design-system/composites/sidebar-list.tsx';
import { definePage } from '../library.ts';

const box = { position: 'static', width: '100%' } as const;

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
  usedIn: 'Apps, Plugins, Settings, Design',
  variants: [
    { label: 'Sections', node: <Sections /> },
    { label: 'Items', node: <Items heading={false} /> },
    { label: 'Compact rows', node: <Items compact /> },
    { label: 'Empty', node: <Empty /> },
    { label: 'Add action', node: <AddAction /> },
    { label: 'Scrolling', node: <Scrolling /> },
  ],
  usage: {
    import: "import { Sidebar } from '/design-system/components/index.ts';\nimport { SidebarList, SidebarSection, SidebarItem } from '/design-system/composites/sidebar-list.tsx';",
    code: '<SidebarList compact><SidebarSection heading="Group"><SidebarItem aria-current="true">Name</SidebarItem></SidebarSection></SidebarList>',
    live: <Items compact />,
  },
});
