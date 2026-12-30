import { BusyMark, Button, ButtonLink, Flex, Icon, Tooltip } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'Starts an action. Four looks, two sizes, the action width a dialog or card shares, a tool look, and a disabled or loading state.',
  usedIn: 'Every page',
  variants: [
    { label: 'Default', node: <Button>Default</Button> },
    { label: 'Navigation link', node: <ButtonLink href="#design-page-title">Back to title</ButtonLink> },
    { label: 'Primary', node: <Button variant="primary">Primary</Button> },
    { label: 'Danger', node: <Button variant="danger">Danger</Button> },
    { label: 'Ghost', node: <Button variant="ghost">Ghost</Button> },
    { label: 'Small', node: <Button size="sm">Small</Button> },
    { label: 'Large', node: <Button size="lg">Large</Button> },
    { label: 'Disabled', node: <Button disabled>Disabled</Button> },
    { label: 'Action', node: <Flex><Button action>Cancel</Button><Button action variant="primary">Publish</Button></Flex> },
    { label: 'Busy', node: <Flex><Button action aria-busy disabled>Publish</Button><BusyMark label="Publishing…" /></Flex> },
    { label: 'Tool', plain: true, node: <Button variant="tool"><Icon name="camera" /><span>Take</span></Button> },
  ],
  usage: {
    import: "import { Button, ButtonLink, BusyMark } from '/design-system/components/index.ts';",
    code: '<Button variant="primary" onClick={save}>Save</Button>\n<ButtonLink href="/settings/">Open settings</ButtonLink>',
    live: <Tooltip text="Shown on hover and focus"><Button variant="primary">Save</Button></Tooltip>,
  },
});
