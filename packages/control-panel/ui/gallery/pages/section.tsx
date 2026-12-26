import { Badge, Section, Switch } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A heading with an optional action at the far end, then its content one stack gap apart.',
  usedIn: 'Workflow card, Apps AI settings',
  variants: [
    { label: 'Titled', node: <Section title="Section" style={{ width: '100%' }}><Badge tone="ok">content</Badge></Section> },
    { label: 'With an action', node: <Section title="AI" headingClass="label" headingAction={<Switch bare aria-label="AI access" hint="AI access" />} style={{ width: '100%' }}><Badge tone="ok">content</Badge></Section> },
    { label: 'Untitled', node: <Section style={{ width: '100%' }}><Badge tone="ok">content</Badge></Section> },
  ],
  usage: {
    import: "import { Section, Switch } from '/design-system/components/index.ts';",
    code: '<Section title="AI" headingClass="label" headingAction={<Switch bare aria-label="AI access" hint="AI access" />}>…</Section>',
  },
});
