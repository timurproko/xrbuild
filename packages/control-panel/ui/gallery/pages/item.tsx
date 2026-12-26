import { Badge, Button, CodeBlock, IconButton, Item } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A list row with a coloured stripe, a title or a regular-weight message, a detail line and a value. Warning messages reserve the same height with or without a small action and grow when the text wraps.',
  usedIn: 'Builds, Jobs, AI and Headset setup notices',
  variants: [
    { label: 'Ok', node: <Item tone="ok" title="Ready" detail="build-1.2.0.zip" /> },
    { label: 'Warn', node: <Item tone="warn" title="Needs attention" detail="build-1.1.0.zip" /> },
    { label: 'Error', node: <Item tone="err" title="Failed" note="Exit code 1" value={<Badge tone="err">Failed</Badge>} /> },
    { label: 'With action', node: <Item tone="ok" title="Ready" detail="build-1.2.0.zip" value={<IconButton icon="trash" label="Delete package" tooltip="Delete package" />} /> },
    { label: 'Message with action', node: <Item tone="warn" message="Install development runtime to run apps in immersive mode." value={<Button size="sm">Install</Button>} /> },
    { label: 'Provider needs a key', node: <Item tone="warn" message="Add a key to use Anthropic." value={<Button size="sm">Add key</Button>} /> },
    { label: 'Provider needs sign-in', node: <Item tone="warn" message="Sign in to Cloudflare to use Anthropic." /> },
    { label: 'With body', node: <Item tone="err" title="Failed" value={<Badge tone="err">Failed</Badge>} body={<details><summary>output</summary><CodeBlock variant="log">Build failed.</CodeBlock></details>} /> },
  ],
  usage: {
    import: "import { Button, Item } from '/design-system/components/index.ts';",
    code: '<Item tone="warn" message="Install the runtime once." value={<Button size="sm">Install</Button>} />',
  },
});
