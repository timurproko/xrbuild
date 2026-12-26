import { Help, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';
import { TokenTable, tokenPage } from '../token-table.tsx';

export default definePage({
  description: 'Headings and the text roles a page reads in: body, muted, label, help, error and code.',
  usedIn: 'Every page',
  variants: [
    { label: 'Headings', plain: true, node: <><h1>Page heading</h1><h2>Section label</h2><h3>Dialog heading</h3></> },
    { label: 'Body', node: <Text>Body text for descriptions and content.</Text> },
    { label: 'Muted', node: <Text tone="muted">Muted supporting text.</Text> },
    { label: 'Label', node: <Text variant="label">Label text</Text> },
    { label: 'Help', node: <Text variant="help">Field help and guidance.</Text> },
    { label: 'Error', node: <Text variant="help" tone="error">A value needs attention.</Text> },
    { label: 'Mono', node: <Text variant="mono">projects/example</Text> },
  ],
  tokens: [{ label: 'Fonts', wide: true, node: <TokenTable match={name => tokenPage(name) === 'typography'} /> }],
  usage: {
    import: "import { Text, Help } from '/design-system/components/index.ts';",
    code: '<Text variant="label">Name</Text>\n<Help>Shown in the list.</Help>',
    live: <><Text variant="label">Name</Text><Help>Shown in the list.</Help></>,
  },
});
