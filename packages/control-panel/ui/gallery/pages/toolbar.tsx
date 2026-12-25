import { Badge, IconButton, Toolbar } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const title = <span className="xrb-console-title">Title</span>;
const clear = <IconButton icon="close" label="Clear" tooltip="Clear" />;

export default definePage({
  description: 'One heading row with a start, a center and an end.',
  usedIn: 'Console drawer',
  variants: [
    { label: 'Start', node: <Toolbar data-case-row="toolbar" start={title} style={{ width: '100%' }} /> },
    { label: 'Center', node: <Toolbar data-case-row="toolbar-center" center={<Badge tone="run">center</Badge>} style={{ width: '100%' }} /> },
    { label: 'End', node: <Toolbar data-case-row="toolbar-end" end={clear} style={{ width: '100%' }} /> },
  ],
  usage: {
    import: "import { Toolbar } from '/design-system/components/index.ts';",
    code: '<Toolbar start={title} center={badge} end={button} />',
  },
});
