import { Badge, Section } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A heading, then its content one stack gap apart.',
  usedIn: 'Workflow card',
  variants: [
    { label: 'Titled', node: <Section title="Section" style={{ width: '100%' }}><Badge tone="ok">content</Badge></Section> },
    { label: 'Untitled', node: <Section style={{ width: '100%' }}><Badge tone="ok">content</Badge></Section> },
  ],
  usage: {
    import: "import { Section } from '/design-system/components/index.ts';",
    code: '<Section title="Section">…</Section>',
  },
});
