import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

// Each tile follows a sample job with the console's rebuildProgressDialog, the preparation card or Session closed.
const frame = (state: string, height = 360) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height });

export default definePage({
  description: "What the panel shows while a job runs, when it ends, while a workspace prepares and after the session closes.",
  usedIn: "Rebuild, Update (its review before it runs), Setup, Dev server",
  variants: [
    { label: 'Checking for updates', frame: frame('update-checking', 200) },
    { label: 'Update review', frame: frame('update-review', 620) },
    { label: 'Running', frame: frame('progress') },
    { label: 'Done', frame: frame('success') },
    { label: 'Failed', frame: frame('failure') },
    { label: 'Preparing', frame: frame('loading') },
    { label: 'Session closed', frame: frame('session-closed') },
  ],
  usage: {
    import: "import { rebuildProgressDialog } from '/features/console/rebuild-dialog.ts';",
    code: "rebuildProgressDialog({ idPrefix: 'setup' }).show(job);",
    live: <Text variant="help" as="p">Each tile shows a sample job; no job runs.</Text>,
  },
});
