import { definePage } from '../library.ts';
import { TokenTable, tokenPage } from '../token-table.tsx';

const radius = <TokenTable match={name => tokenPage(name) === 'radius'} />;

export default definePage({
  description: 'Corner rounding, from small controls to cards and pills.',
  usedIn: 'Every page',
  variants: [],
  tokens: [{ label: 'Scale', wide: true, node: radius }],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.chip { border-radius: var(--ds-radius-pill); }',
    live: <TokenTable match={name => name === '--ds-radius-lg'} />,
  },
});
