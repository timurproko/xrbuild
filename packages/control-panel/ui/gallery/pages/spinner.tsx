import { Spinner } from '/design-system/components/index.ts';
import { LoadingStatus, ReloadingItems } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A turning ring that shows work in progress.',
  usedIn: 'Dialogs, Saving, Workflow card',
  variants: [
    { label: 'Accent', node: <Spinner accent label="Loading" /> },
    { label: 'Small', node: <Spinner size="sm" /> },
    { label: 'Loading status', node: <LoadingStatus /> },
    { label: 'Reloading item', node: <ReloadingItems label="Reloading" /> },
  ],
  usage: {
    import: "import { Spinner } from '/design-system/components/index.ts';\nimport { LoadingStatus, ReloadingItems } from '/design-system/composites/index.ts';",
    code: '<Spinner size="sm" accent label="Saving" />\n// LoadingStatus and ReloadingItems are the spinner rows inside the page card and status bar; Samples, Loading shows them there',
    live: <Spinner size="sm" accent label="Saving" />,
  },
});
