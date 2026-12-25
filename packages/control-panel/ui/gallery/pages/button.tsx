import { Button, Icon, Tooltip } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'Starts an action. Four looks, two sizes, and a disabled or loading state.',
  usedIn: 'Every page',
  variants: [
    { label: 'Default', node: <Button>Default</Button> },
    { label: 'Primary', node: <Button variant="primary">Primary</Button> },
    { label: 'Danger', node: <Button variant="danger">Danger</Button> },
    { label: 'Ghost', node: <Button variant="ghost">Ghost</Button> },
    { label: 'Small', node: <Button size="sm">Small</Button> },
    { label: 'Disabled', node: <Button disabled>Disabled</Button> },
    { label: 'Loading', node: <Button loading>Loading</Button> },
    { label: 'Busy', plain: true, node: <span className="row"><button type="button" className="action-button" aria-busy="true" disabled>Publish</button><span className="xrb-busy-after" role="status"><span className="xrb-spinner xrb-spinner-small" aria-hidden="true" /><span className="xrb-visually-hidden">Publishing…</span></span></span> },
    { label: 'Tool', plain: true, node: <button type="button" className="xrb-tool-button"><Icon name="play" /><span>Tool action</span></button> },
  ],
  usage: {
    import: "import { Button } from '/design-system/components/index.ts';",
    code: '<Button variant="primary" onClick={save}>Save</Button>',
    live: <Tooltip text="Shown on hover and focus"><Button variant="primary">Save</Button></Tooltip>,
  },
});
