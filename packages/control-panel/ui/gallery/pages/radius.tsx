import { definePage } from '../library.ts';

const box = (name: string) => <div className="design-swatch-box" style={{ borderRadius: `var(--ds-radius-${name})` }}><code>--ds-radius-{name}</code></div>;

export default definePage({
  description: 'Corner rounding, from small controls to cards and pills.',
  usedIn: 'Every page',
  variants: [
    { label: 'XS', node: box('xs') },
    { label: 'SM', node: box('sm') },
    { label: 'MD', node: box('md') },
    { label: 'LG', node: box('lg') },
    { label: 'Pill', node: box('pill') },
  ],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.chip { border-radius: var(--ds-radius-pill); }',
    live: box('lg'),
  },
});
