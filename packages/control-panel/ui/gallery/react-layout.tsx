// The layout and container components of the Design gallery's React blocks case: the tab strip, cards, collapsible sections,
// list rows and the arrangements pages compose. Each state draws what it names and nothing is saved but the sample fold.
import { useState } from 'react';
import {
  Badge, Card, CardHeading, Collapsible, Flex, Grid, Header, IconButton, Item, Panel, ResizablePanel, ScrollArea, Section, Sidebar, SplitPane, Stack, Tabs, Toolbar,
  type TabModel,
} from '/design-system/components/index.ts';
import { useStoredFlag } from '/shared/storage.ts';

const base: TabModel[] = [
  { key: 'one', label: 'One', panelId: 'p-one' },
  { key: 'two', label: 'Two', panelId: 'p-two', dot: 'warning', dotLabel: 'Needs attention' },
  { key: 'last', label: 'Last', panelId: 'p-last' },
];

export function TabStrips() {
  const [text, setText] = useState('one'), [counts, setCounts] = useState('active'), [icons, setIcons] = useState('setup'), [more, setMore] = useState('one');
  return (
    <Stack>
      <h2>Tab strips</h2>
      <p className="xrb-help">One strip draws every variant. Drag a tab or press Alt+Left or Alt+Right to move it; the order is kept in this browser.</p>
      <Tabs label="Text tabs" stripId="design-tabs-text" idPrefix="design-tab-text-" tabs={base} selected={text} onSelect={setText} />
      <Tabs label="Tabs with counts" stripId="design-tabs-counts" tabs={[
        { key: 'active', label: 'Active', count: 12 }, { key: 'archive', label: 'Archive', count: 3 }, { key: 'empty', label: 'Empty', count: 0 },
      ]} selected={counts} onSelect={setCounts} />
      <Tabs label="Icon tabs" stripId="design-tabs-icons" icons tabs={[
        { key: 'setup', label: 'Setup', icon: 'settings' }, { key: 'geometry', label: 'Transform', icon: 'transform' }, { key: 'appearance', label: 'Display', icon: 'eye' }, { key: 'post', label: 'Layers', icon: 'layers' },
      ]} selected={icons} onSelect={setIcons} />
      <Tabs label="Tabs with an overflow menu and actions" stripId="design-tabs-more" tabs={base.slice(0, 2)} selected={more} onSelect={setMore}
        overflow={<IconButton icon="more-vertical" label="More tabs" tooltip="More tabs" aria-haspopup="menu" aria-expanded="false" />}>
        <span className="spacer" /><IconButton icon="settings" label="Tab actions" tooltip="Tab actions" />
      </Tabs>
      <p className="xrb-help">Selected: {text}, {counts}, {icons}, {more}</p>
    </Stack>
  );
}

export function Cards() {
  const [collapsed, setCollapsed] = useStoredFlag('xrb.design.collapsible');
  const [card, setCard] = useState(false);
  return (
    <Stack>
      <h2>Cards, collapsible sections and list rows</h2>
      <Card collapsible collapsed={card} aria-labelledby="design-card-title">
        <CardHeading><h2 id="design-card-title">Card</h2></CardHeading>
        <p className="xrb-help" hidden={card}>A card with a heading row. Fold it with the chevron on the Collapsible below, or keep it open.</p>
        <button type="button" className="small" onClick={() => setCard(!card)}>{card ? 'Unfold' : 'Fold'} the card</button>
      </Card>
      <Collapsible name="sample" label="sample list" headingId="design-collapsible-title" bodyId="design-collapsible-list" collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)} heading={<>Collapsible <span className="xrb-tab-count">3</span></>}>
        <div id="design-collapsible-list" className="list" hidden={collapsed}>
          <Item tone="ok" title="Ready" detail="build-1.2.0.zip" value={<IconButton icon="trash" label="Delete package" tooltip="Delete package" />} />
          <Item tone="warn" title="Needs attention" detail="build-1.1.0.zip" />
          <Item tone="err" title="Failed" note="Exit code 1" value={<Badge tone="err">Failed</Badge>}
            body={<details><summary>output</summary><pre className="log">Build failed.</pre></details>} />
        </div>
      </Collapsible>
    </Stack>
  );
}

export function Arrangements() {
  return (
    <Stack>
      <h2>Layout components</h2>
      <Section title="Stack and Flex">
        <Stack data-case-row="stack"><Badge tone="ok">first</Badge><Badge tone="warn">second</Badge></Stack>
        <Flex data-case-row="flex" gap={12} justify="between"><Badge tone="ok">start</Badge><Badge tone="run">middle</Badge><Badge tone="err">end</Badge></Flex>
      </Section>
      <Section title="Grid">
        <Grid data-case-row="grid"><Badge tone="ok">one</Badge><Badge tone="warn">two</Badge><Badge tone="run">three</Badge><Badge tone="err">four</Badge></Grid>
        <Grid columns={3} data-case-row="grid-3"><Badge tone="ok">one</Badge><Badge tone="warn">two</Badge><Badge tone="run">three</Badge></Grid>
      </Section>
      <Section title="Panel">
        <Panel data-case-row="panel"><p className="xrb-help">A bordered surface.</p></Panel>
      </Section>
      <Section title="Header and Toolbar">
        <Header wrap data-case-row="header"><h1 className="xrb-brand">XR Build</h1><span className="spacer" /><Badge tone="ok">Ready</Badge></Header>
        <Toolbar data-case-row="toolbar" start={<span className="xrb-console-title">Title</span>} center={<Badge tone="run">center</Badge>} end={<IconButton icon="close" label="Clear" tooltip="Clear" />} />
      </Section>
      <Section title="Sidebar and ScrollArea">
        <Flex align="stretch" data-case-row="sidebar">
          <Sidebar heading="Projects" style={{ maxHeight: 160, position: 'static' }}>
            <ScrollArea className="xrb-workspace-sidebar-content" data-case-row="scroll">
              {Array.from({ length: 8 }, (_, index) => <p key={index} className="xrb-help">Project {index + 1}</p>)}
            </ScrollArea>
          </Sidebar>
        </Flex>
      </Section>
    </Stack>
  );
}

export function Panes() {
  const [size, setSize] = useState(160);
  const resize = (step: number) => setSize(current => Math.min(240, Math.max(80, current + step)));
  return (
    <Stack>
      <h2>Split pane and resizable panel</h2>
      <SplitPane as="div" data-case-row="split" style={{ height: 120 }} first={<Panel>Left pane</Panel>} second={<Panel>Right pane</Panel>}
        splitter={{ id: 'design-splitter', label: 'Resize the right pane' }} />
      <ResizablePanel edge="top" className="xrb-card" handle={{ id: 'design-resizable', label: 'Resize the panel', min: 80, max: 240, now: size,
        onKeyDown: event => { if (event.key === 'ArrowUp') { event.preventDefault(); resize(16); } if (event.key === 'ArrowDown') { event.preventDefault(); resize(-16); } } }}>
        <div data-case-row="resizable" style={{ height: size }}>Panel {size}px high. Tab to the handle on its top edge and press Up or Down.</div>
      </ResizablePanel>
    </Stack>
  );
}
