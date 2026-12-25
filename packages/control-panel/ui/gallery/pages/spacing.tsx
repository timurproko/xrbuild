import { Stack } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';
import { TokenTable } from '../token-table.tsx';

export default definePage({
  description: 'One scale of gaps, and three named gaps for fields, stacked items and sections.',
  usedIn: 'Every page',
  variants: [
    { label: 'Scale', wide: true, node: <TokenTable match={/^--xrb-space-\d/} /> },
    { label: 'Field', wide: true, node: <TokenTable match={/^--xrb-space-field$/} /> },
    { label: 'Stack', wide: true, node: <TokenTable match={/^--xrb-space-stack$/} /> },
    { label: 'Section', wide: true, node: <TokenTable match={/^--xrb-space-section$/} /> },
  ],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.group { display: grid; gap: var(--xrb-space-stack); }',
    live: <Stack><span className="xrb-help">First</span><span className="xrb-help">Second</span></Stack>,
  },
});
