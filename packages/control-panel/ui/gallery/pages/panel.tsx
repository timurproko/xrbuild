import { Panel, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A bordered surface for a whole view.',
  usedIn: 'Hands',
  variants: [{ label: 'Default', node: <Panel data-case-row="panel" style={{ width: '100%' }}><Text variant="help" as="p">A bordered surface.</Text></Panel> }],
  usage: {
    import: "import { Panel } from '/design-system/components/index.ts';",
    code: '<Panel>…</Panel>',
  },
});
