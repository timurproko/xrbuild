import { definePage } from '../library.ts';
import { TokenTable, tokenPage } from '../token-table.tsx';

const sizes = (name: string, value: string) => tokenPage(name, value) === 'sizes';

export default definePage({
  description: 'Fixed sizes the components are drawn at, the layers that stack above the page, and the opacities.',
  usedIn: 'Every page',
  variants: [
    { label: 'Components', wide: true, node: <TokenTable match={(name, value) => sizes(name, value) && !/^--xrb-(z|opacity)-/.test(name)} /> },
    { label: 'Layers', wide: true, node: <TokenTable match={(name, value) => sizes(name, value) && /^--xrb-z-/.test(name)} /> },
    { label: 'Opacity', wide: true, node: <TokenTable match={(name, value) => sizes(name, value) && /^--xrb-opacity-/.test(name)} /> },
  ],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.menu { z-index: var(--xrb-z-menu); } .field { block-size: var(--xrb-select-h); }',
    live: <TokenTable match={name => name === '--xrb-select-h'} />,
  },
});
