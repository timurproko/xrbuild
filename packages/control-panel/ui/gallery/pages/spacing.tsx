import { Stack } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';
import { TokenTable } from '../token-table.tsx';

export default definePage({
  description: 'One scale of gaps, and three named gaps for fields, stacked items and sections.',
  usedIn: 'Every page',
  variants: [
    { label: 'Scale', wide: true, node: <TokenTable match={/^--ds-space-\d/} /> },
    { label: 'Field', wide: true, node: <TokenTable match={/^--ds-space-field$/} /> },
    { label: 'Stack', wide: true, node: <TokenTable match={/^--ds-space-stack$/} /> },
    { label: 'Section', wide: true, node: <TokenTable match={/^--ds-space-section$/} /> },
  ],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.group { display: grid; gap: var(--ds-space-stack); }',
    live: <Stack><span className="ds-help">First</span><span className="ds-help">Second</span></Stack>,
  },
});
