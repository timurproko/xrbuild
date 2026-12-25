import { Button, IconButton, Tooltip } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A short hint shown on hover and on keyboard focus.',
  usedIn: 'Every icon button',
  variants: [
    { label: 'Hover', node: <Tooltip text="Shown on hover and focus"><Button id="example-tooltip">Hover me</Button></Tooltip> },
    { label: 'Focus', node: <IconButton icon="settings" label="Settings" tooltip="Settings" /> },
    { label: 'Long text', node: <Tooltip text="A longer hint wraps onto several lines instead of stretching across the page, so it stays readable."><Button>Long text</Button></Tooltip> },
  ],
  usage: {
    import: "import { Tooltip } from '/design-system/components/index.ts';",
    code: '<Tooltip text="Shown on hover and focus"><Button>Save</Button></Tooltip>',
    live: <Tooltip text="Shown on hover and focus"><Button>Save</Button></Tooltip>,
  },
});
