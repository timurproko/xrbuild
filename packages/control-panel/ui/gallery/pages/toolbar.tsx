import { Badge, IconButton, Toolbar } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const clear = <IconButton icon="close" tone="danger" label="Clear" tooltip="Clear" />;

export default definePage({
  description: 'One heading row with a title or start, a center and an end.',
  usedIn: 'Console drawer',
  variants: [
    { label: 'Title', node: <Toolbar data-case-row="toolbar" title="Title" style={{ width: '100%' }} /> },
    { label: 'Center', node: <Toolbar data-case-row="toolbar-center" center={<Badge tone="run">center</Badge>} style={{ width: '100%' }} /> },
    { label: 'End', node: <Toolbar data-case-row="toolbar-end" end={clear} style={{ width: '100%' }} /> },
  ],
  usage: {
    import: "import { Toolbar } from '/design-system/components/index.ts';",
    code: '<Toolbar title="Console" center={badge} end={button} />',
  },
});
