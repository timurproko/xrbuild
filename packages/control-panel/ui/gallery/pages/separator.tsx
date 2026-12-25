import { Separator, Stack, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A thin rule between groups of content.',
  usedIn: 'Settings, menus',
  variants: [
    { label: 'Horizontal', node: <Stack style={{ width: '100%' }}><Text>Above</Text><Separator /><Text>Below</Text></Stack> },
    { label: 'Vertical', node: <div className="row"><Text>Left</Text><Separator orientation="vertical" /><Text>Right</Text></div> },
    { label: 'Section label', plain: true, node: <div className="xrb-section-divider" style={{ width: '100%' }}>Section divider</div> },
  ],
  usage: {
    import: "import { Separator } from '/design-system/components/index.ts';",
    code: '<Separator orientation="vertical" />',
  },
});
