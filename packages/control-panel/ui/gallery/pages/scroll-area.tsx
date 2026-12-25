import { ScrollArea, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A box that scrolls inside the space it is given.',
  usedIn: 'Sidebars',
  variants: [{
    label: 'Vertical',
    node: <ScrollArea data-case-row="scroll" style={{ maxHeight: 120, width: '100%' }}>{Array.from({ length: 8 }, (_, index) => <Text variant="help" as="p" key={index}>Row {index + 1}</Text>)}</ScrollArea>,
  }],
  usage: {
    import: "import { ScrollArea } from '/design-system/components/index.ts';",
    code: '<ScrollArea style={{ maxHeight: 120 }}>…</ScrollArea>',
  },
});
