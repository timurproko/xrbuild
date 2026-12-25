import { BusyMark, Button, Spinner } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A turning ring that shows work in progress.',
  usedIn: 'Dialogs, Saving, Workflow card',
  variants: [
    { label: 'Accent', node: <Spinner accent label="Loading" /> },
    { label: 'Small', node: <Spinner size="sm" /> },
    { label: 'Beside a button', node: <span className="row"><Button className="action-button" loading>Publish</Button><BusyMark label="Publishing…" /></span> },
  ],
  usage: {
    import: "import { Spinner } from '/design-system/components/index.ts';",
    code: '<Spinner size="sm" accent label="Saving" />',
    live: <Spinner size="sm" accent label="Saving" />,
  },
});
