import { definePage } from '../library.ts';
import { TokenTable, tokenPage } from '../token-table.tsx';

const sizes = (name: string, value: string) => tokenPage(name, value) === 'sizes';

export default definePage({
  description: 'Fixed component sizes, layer order, and opacities. The shared run header uses the Play control and icon sizes to pad its fixed caption slot.',
  usedIn: 'Every page',
  variants: [],
  tokens: [
    { label: 'Components', wide: true, node: <TokenTable match={(name, value) => sizes(name, value) && !/^--ds-(z|opacity)-/.test(name)} /> },
    { label: 'Layers', wide: true, node: <TokenTable match={(name, value) => sizes(name, value) && /^--ds-z-/.test(name)} /> },
    { label: 'Opacity', wide: true, node: <TokenTable match={(name, value) => sizes(name, value) && /^--ds-opacity-/.test(name)} /> },
  ],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.menu { z-index: var(--ds-z-menu); } .field { block-size: var(--ds-select-h); }',
    live: <TokenTable match={name => name === '--ds-select-h'} />,
  },
});
