import { useState } from 'react';
import { Badge, Collapsible, Item } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

function Sample({ id, initial, count }: { id: string; initial: boolean; count?: number }) {
  const [collapsed, setCollapsed] = useState(initial);
  return (
    <div style={{ width: '100%' }}><Collapsible name={id} label="builds" headingId={`${id}-title`} bodyId={`${id}-body`} collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)}
      heading={<>Builds{count === undefined ? null : <> <span className="xrb-tab-count">{count}</span></>}</>}>
      <div id={`${id}-body`} className="list" hidden={collapsed}>
        <Item tone="ok" title="Ready" detail="build-1.2.0.zip" value={<Badge tone="ok">Done</Badge>} />
      </div>
    </Collapsible></div>
  );
}

export default definePage({
  description: 'A titled section with a chevron that folds its body.',
  usedIn: 'Builds, Hands',
  variants: [
    { label: 'Open', node: <Sample id="collapsible-open" initial={false} /> },
    { label: 'Folded', node: <Sample id="collapsible-folded" initial /> },
    { label: 'With count', node: <Sample id="collapsible-count" initial={false} count={3} /> },
  ],
  usage: {
    import: "import { Collapsible } from '/design-system/components/index.ts';",
    code: '<Collapsible name="builds" label="builds" headingId="h" bodyId="b"\n  collapsed={folded} onToggle={toggle} heading="Builds">\n  <div id="b" hidden={folded}>…</div>\n</Collapsible>',
    live: <Sample id="collapsible-usage" initial={false} />,
  },
});
