import { Help, Stack } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';
import { TokenTable, tokenPage } from '../token-table.tsx';

const spacing = (name: string) => tokenPage(name) === 'spacing';

export default definePage({
  description: 'One scale of gaps, with named gaps for fields, neighbouring chips and tags, stacked items and sections.',
  usedIn: 'Every page',
  variants: [],
  tokens: [
    { label: 'Scale', wide: true, node: <TokenTable match={name => spacing(name) && /^--ds-space-\d/.test(name)} /> },
    { label: 'Named gaps', wide: true, node: <TokenTable match={name => spacing(name) && !/^--ds-space-\d/.test(name)} /> },
  ],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.group { display: grid; gap: var(--ds-space-stack); }',
    live: <Stack><Help>First</Help><Help>Second</Help></Stack>,
  },
});
