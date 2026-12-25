import { definePage } from '../library.ts';
import { TOKEN_PATTERNS, TokenTable } from '../token-table.tsx';

export default definePage({
  description: 'The palette and the colors every surface, text and status takes from it, in both themes.',
  usedIn: 'Every page',
  variants: [
    { label: 'Palette', wide: true, node: <TokenTable match={TOKEN_PATTERNS.palette} /> },
    { label: 'Surfaces', wide: true, node: <TokenTable match={/^--xrb-surface-/} /> },
    { label: 'Text', wide: true, node: <TokenTable match={/^--xrb-text-/} /> },
    { label: 'Status', wide: true, node: <TokenTable match={/^--xrb-(success|warning|error|info|rebuild|test)/} /> },
    { label: 'Labels', wide: true, node: <TokenTable match={/^--xrb-label-/} /> },
    { label: 'Aliases', wide: true, node: <TokenTable match={/^--(bg|surface|surface-2|fg|muted|line|accent|ok|warn|err|c-[a-z0-9-]+)$/} /> },
  ],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.note { color: var(--xrb-text-secondary); background: var(--xrb-surface-subtle); }',
    live: <p className="design-sample-note">Secondary text on a subtle surface</p>,
  },
});
