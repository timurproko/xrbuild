import { Badge, Flex } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const three = [<Badge key="a" tone="ok">start</Badge>, <Badge key="b" tone="run">middle</Badge>, <Badge key="c" tone="err">end</Badge>];

export default definePage({
  description: 'A row of children with the alignment and gap a page asks for.',
  usedIn: 'Workflow card',
  variants: [
    { label: 'Start', node: <Flex data-case-row="flex-start" gap={12}>{three}</Flex> },
    { label: 'Between', node: <Flex data-case-row="flex" gap={12} justify="between" style={{ width: '100%' }}>{three}</Flex> },
    { label: 'Wrap', node: <Flex data-case-row="flex-wrap" gap={8} style={{ width: 140 }}>{three}</Flex> },
  ],
  usage: {
    import: "import { Flex } from '/design-system/components/index.ts';",
    code: '<Flex gap={12} justify="between">…</Flex>',
  },
});
