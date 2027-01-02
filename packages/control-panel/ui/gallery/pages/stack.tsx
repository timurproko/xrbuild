import { Badge, Stack } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A column of children one stack gap apart.',
  usedIn: 'Cards, forms',
  variants: [
    { label: 'Default', node: <Stack data-case-row="stack"><Badge tone="ok">First</Badge><Badge tone="warn">Second</Badge></Stack> },
    { label: 'Gap', node: <Stack data-case-row="stack-gap" style={{ gap: 'var(--ds-space-section)' }}><Badge tone="ok">First</Badge><Badge tone="warn">Second</Badge></Stack> },
  ],
  usage: {
    import: "import { Stack } from '/design-system/components/index.ts';",
    code: '<Stack><Badge tone="ok">First</Badge><Badge tone="warn">Second</Badge></Stack>',
  },
});
