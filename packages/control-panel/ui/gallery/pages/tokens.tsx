import { definePage } from '../library.ts';
import { TokenTable, tier } from '../token-table.tsx';

export default definePage({
  description: 'Every design token the stylesheet declares, by tier: primitive values, meaning, component sizes and script aliases.',
  usedIn: 'design-system.css',
  variants: [
    { label: 'Primitive', wide: true, node: <TokenTable match={tier.primitive} /> },
    { label: 'Semantic', wide: true, node: <TokenTable match={tier.semantic} /> },
    { label: 'Component', wide: true, node: <TokenTable match={tier.component} /> },
    { label: 'Aliases', wide: true, node: <TokenTable match={tier.aliases} /> },
  ],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.panel { background: var(--xrb-surface-raised); border: 1px solid var(--xrb-border-default); }',
    live: <div className="design-swatch-box"><code>--xrb-surface-raised</code></div>,
  },
});
