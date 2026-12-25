import { definePage } from '../library.ts';
import { TokenTable, tokenPage } from '../token-table.tsx';

// The Colors page lists every colour token once: each tile takes its kind, and Other takes the colours no kind names.
const KINDS: [string, RegExp][] = [
  ['Palette', /^--xrb-(palette-|alpha-|white$|black$|gradient-)/],
  ['Surfaces', /^--xrb-surface-/],
  ['Text', /^--xrb-text-/],
  ['Status', /^--xrb-(success|warning|error|info|rebuild|test)/],
  ['Labels', /^--xrb-label-/],
  ['Aliases', /^--(?!xrb-)/],
];
const kindOf = (name: string) => KINDS.find(([, pattern]) => pattern.test(name))?.[0] ?? 'Other';
const kind = (label: string) => ({ label, wide: true, node: <TokenTable match={(name, value) => tokenPage(name, value) === 'colors' && kindOf(name) === label} /> });

export default definePage({
  description: 'The palette and the colors every surface, text and status takes from it, in both themes.',
  usedIn: 'Every page',
  variants: [...KINDS.map(([label]) => kind(label)), kind('Other')],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.note { color: var(--xrb-text-secondary); background: var(--xrb-surface-subtle); }',
    live: <p className="design-sample-note">Secondary text on a subtle surface</p>,
  },
});
