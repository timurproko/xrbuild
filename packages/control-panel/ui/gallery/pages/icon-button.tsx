import { IconButton, Tooltip } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A square button that holds one icon; its label is the accessible name and the hover hint.',
  usedIn: 'Headers, cards, console',
  variants: [
    { label: 'Medium', node: <IconButton icon="settings" label="Settings" /> },
    { label: 'Small', node: <IconButton icon="settings" label="Settings, small" size="sm" /> },
    { label: 'Pressed', node: <IconButton icon="settings" label="Pressed" pressed /> },
    { label: 'Disabled', node: <IconButton icon="settings" label="Disabled" disabled /> },
    { label: 'Danger', node: <IconButton icon="trash" tone="danger" label="Delete sample" /> },
    { label: 'Disabled danger', node: <IconButton icon="trash" tone="danger" label="Delete unavailable" disabled /> },
    { label: 'Refresh and Reset', node: <span className="ds-button-row"><IconButton icon="refresh" label="Refresh" /><IconButton icon="reset" label="Reset" /></span> },
    { label: 'Loading', node: <IconButton icon="refresh" label="Loading" loading /> },
    { label: 'Tooltip', node: <Tooltip text="Shown on hover and focus"><IconButton icon="settings" label="With a tooltip" tooltip="An icon button" /></Tooltip> },
  ],
  usage: {
    import: "import { Icon, IconButton } from '/design-system/components/index.ts';",
    code: '<IconButton icon="settings" label="Settings" tooltip="Settings" onClick={open} />\n<IconButton icon="trash" tone="danger" label="Delete" onClick={remove} />\n// Icon alone draws the glyph: <Icon name="settings" />',
    live: <IconButton icon="settings" label="Open settings" tooltip="Settings" />,
  },
});
