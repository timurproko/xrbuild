import { Badge, CodeBlock, IconButton, Item } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A list row with a coloured stripe, a title, a detail line and a value.',
  usedIn: 'Builds, Jobs, Build publish notice',
  variants: [
    { label: 'Ok', node: <Item tone="ok" title="Ready" detail="build-1.2.0.zip" /> },
    { label: 'Warn', node: <Item tone="warn" title="Needs attention" detail="build-1.1.0.zip" /> },
    { label: 'Error', node: <Item tone="err" title="Failed" note="Exit code 1" value={<Badge tone="err">Failed</Badge>} /> },
    { label: 'With action', node: <Item tone="ok" title="Ready" detail="build-1.2.0.zip" value={<IconButton icon="trash" label="Delete package" tooltip="Delete package" />} /> },
    { label: 'With body', node: <Item tone="err" title="Failed" value={<Badge tone="err">Failed</Badge>} body={<details><summary>output</summary><CodeBlock variant="log">Build failed.</CodeBlock></details>} /> },
  ],
  usage: {
    import: "import { Item } from '/design-system/components/index.ts';",
    code: '<Item tone="ok" title="Ready" detail="build-1.2.0.zip" />',
  },
});
