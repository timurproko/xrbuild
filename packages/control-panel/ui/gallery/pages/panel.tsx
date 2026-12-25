import { Panel } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A bordered surface for a whole view.',
  usedIn: 'Hands',
  variants: [{ label: 'Default', node: <Panel data-case-row="panel" style={{ width: '100%' }}><p className="xrb-help">A bordered surface.</p></Panel> }],
  usage: {
    import: "import { Panel } from '/design-system/components/index.ts';",
    code: '<Panel>…</Panel>',
  },
});
