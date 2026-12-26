import { definePage } from '../library.ts';
import { TokenTable, tokenPage } from '../token-table.tsx';

// The Colors page lists every colour token once: each table takes its kind, and Other takes the colours no kind names.
const KINDS: [string, RegExp][] = [
  ['Palette', /^--ds-(palette-|alpha-|white$|black$|gradient-)/],
  ['Surfaces', /^--ds-surface-/],
  ['Text', /^--ds-text-/],
  ['Status', /^--ds-(success|warning|error|info|rebuild|test)/],
  ['Labels', /^--ds-label-/],
  ['Aliases', /^--(?!ds-)/],
];
const kindOf = (name: string) => KINDS.find(([, pattern]) => pattern.test(name))?.[0] ?? 'Other';
const kind = (label: string) => ({ label, wide: true, node: <TokenTable match={(name, value) => tokenPage(name, value) === 'colors' && kindOf(name) === label} /> });

export default definePage({
  description: 'The palette and the colors every surface, text and status takes from it, in both themes.',
  usedIn: 'Every page',
  variants: [],
  tokens: [...KINDS.map(([label]) => kind(label)), kind('Other')],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.note { color: var(--ds-text-secondary); background: var(--ds-surface-subtle); }',
    live: <p className="design-sample-note">Secondary text on a subtle surface</p>,
  },
});
