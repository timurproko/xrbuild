import { Badge, Button, CodeBlock, IconButton, Item, Notice, Stack } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A list row with a coloured stripe, a title or a regular-weight message, a detail line and a value. Messages reserve the same height with or without a small action and grow when the text wraps.',
  usedIn: 'Builds, Jobs, AI and Headset setup notices',
  variants: [
    { label: 'Ok', node: <Item tone="ok" title="Ready" detail="build-1.2.0.zip" /> },
    { label: 'Warn', node: <Item tone="warn" title="Needs attention" detail="build-1.1.0.zip" /> },
    { label: 'Error', node: <Item tone="err" title="Failed" note="Exit code 1" value={<Badge tone="err">Failed</Badge>} /> },
    { label: 'With action', node: <Item tone="ok" title="Ready" detail="build-1.2.0.zip" value={<IconButton icon="trash" tone="danger" label="Delete package" tooltip="Delete package" />} /> },
    { label: 'Informational message', node: <Notice tone="info" message="Checking for updates…" /> },
    { label: 'Info with action', node: <Notice tone="info" message="An optional tool is ready." value={<Button size="sm">Open</Button>} /> },
    { label: 'Warning with action', node: <Notice message="Install Android tools on this PC to use a headset." value={<Button size="sm">Install</Button>} /> },
    { label: 'Error message', node: <Notice tone="err" role="alert" message="The settings could not be saved. Try again." /> },
    { label: 'Unknown or disabled', node: <Notice tone="neutral" message="No tool is selected." /> },
    { label: 'Notice between controls', node: <Stack><div><Button size="sm">Key storage</Button></div>
      <Notice message="Add a key to use Anthropic." value={<Button size="sm">Add key</Button>} /><div><Button size="sm">Default model</Button></div></Stack> },
    { label: 'With body', node: <Item tone="err" title="Failed" value={<Badge tone="err">Failed</Badge>} body={<details><summary>output</summary><CodeBlock variant="log">Build failed.</CodeBlock></details>} /> },
  ],
  usage: {
    import: "import { Button, Item, Notice } from '/design-system/components/index.ts';",
    code: '<Item tone="ok" title="Ready" detail="build-1.2.0.zip" />\n<Notice message="Install Android tools on this PC to use a headset." value={<Button size="sm">Install</Button>} />',
  },
});
