import { useState } from 'react';
import { Badge, Card, CardHeading, CollapseButton, Flex, FoldingTabControls, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

function Folding() {
  const [collapsed, setCollapsed] = useState(true), [tab, setTab] = useState('one');
  return (
    <Card style={{ width: '100%' }} collapsible collapsed={collapsed} collapseMode="tabs" aria-labelledby="card-tabs-title">
      <CardHeading>
        <h2 id="card-tabs-title">Settings</h2>
        <FoldingTabControls label="Sections" stripId="card-tabs-strip" tabs={[{ key: 'one', label: 'One' }, { key: 'two', label: 'Two' }]} selected={tab} onSelect={setTab}
          collapseName="card-tabs" collapseLabel="settings" collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
      </CardHeading>
      <Text variant="help" as="p">{collapsed ? `Section ${tab} shows; the tabs sit on the heading.` : 'Every section shows; the tabs are hidden.'}</Text>
    </Card>
  );
}

function Foldable() {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <Card style={{ width: '100%' }} className="ds-card-fold" collapsible collapsed={collapsed} aria-labelledby="card-fold-title">
      <CardHeading>
        <h2 id="card-fold-title">Card</h2>
        {collapsed ? <Flex as="span" className="ds-card-heading-summary" wrap={false} style={{ gap: 'var(--ds-space-chip)' }}><Badge tone="warn">2 of 3 Ready</Badge><Badge tone="warn">Disconnected</Badge></Flex> : null}
        <CollapseButton name="card-fold" controls="card-fold-body" collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} label="card" />
      </CardHeading>
      <Text variant="help" as="p" id="card-fold-body" hidden={collapsed}>Only the chevron folds the card; folded, its heading can sum up what it hides.</Text>
    </Card>
  );
}

export default definePage({
  description: 'The bordered surface that settings and workflow views sit on.',
  usedIn: 'Settings card, Apps, Debug Tests Run and Prerequisites',
  variants: [
    { label: 'Default', node: <Card style={{ width: '100%' }}><Text variant="help" as="p">A card holds its content on a raised surface.</Text></Card> },
    { label: 'Heading', node: <Card style={{ width: '100%' }}><CardHeading><h2>Heading</h2></CardHeading><Text variant="help" as="p">A heading row above the content.</Text></Card> },
    { label: 'Collapsible', node: <Foldable /> },
    { label: 'Folding tabs', node: <Folding /> },
  ],
  usage: {
    import: "import { Card, CardHeading, CollapseButton, FoldingTabControls } from '/design-system/components/index.ts';",
    code: '<Card>\n  <CardHeading><h2>Title</h2></CardHeading>\n  …\n</Card>',
    live: <Card style={{ width: '100%' }}><CardHeading><h2>Title</h2></CardHeading><Text variant="help" as="p">Content</Text></Card>,
  },
});
