import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

// Each tile queues a notice in the shared error dialog with showErrorDialog, which draws it with ErrorDialog.
const frame = (state: string, height = 360) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height });

export default definePage({
  description: "A notice that something failed, with copyable details and a retry when one fits.",
  usedIn: "Every page",
  variants: [
    { label: 'Retry', wide: true, frame: frame('error') },
    { label: 'Restart', wide: true, frame: frame('error-restart') },
    { label: 'Message only', wide: true, frame: frame('error-plain', 260) },
  ],
  usage: {
    import: "import { showErrorDialog } from '/design-system/enhancers/error-dialog.js';",
    code: 'showErrorDialog({ title, message, details, retry }); // restart instead of retry offers Restart',
    live: <Text variant="help" as="p">The tiles open the dialog with a sample notice; Retry opens it again.</Text>,
  },
});
