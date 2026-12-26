import { Flex, Separator, Stack, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A thin rule between groups of content.',
  usedIn: 'Settings, menus',
  variants: [
    { label: 'Horizontal', node: <Stack style={{ width: '100%' }}><Text>Above</Text><Separator /><Text>Below</Text></Stack> },
    { label: 'Vertical', node: <Flex><Text>Left</Text><Separator orientation="vertical" /><Text>Right</Text></Flex> },
  ],
  usage: {
    import: "import { Separator } from '/design-system/components/index.ts';",
    code: '<Separator orientation="vertical" />',
  },
});
