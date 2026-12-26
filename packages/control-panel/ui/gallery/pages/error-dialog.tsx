import { ErrorDialog } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

// The component draws the dialog's content; showErrorDialog (enhancers/error-dialog.js) owns the queue and the <dialog>,
// so the Retry tile opens the real one and the others show the content in a dialog frame.
const frame = (state: string, height = 360) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height });
const shell = (id: string, props: Partial<Parameters<typeof ErrorDialog>[0]>) => (
  <dialog open className="ds-dialog ds-error-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-message`} style={{ position: 'static', margin: 0 }}>
    <ErrorDialog idPrefix={id} title="Build failed" message="The build stopped before it finished." {...props} />
  </dialog>
);
const details = 'error: linker command failed with exit code 1\nld: library not found for -lexample';

export default definePage({
  description: "A notice that something failed, with copyable details and a retry when one fits.",
  usedIn: "Every page",
  variants: [
    { label: 'Retry', wide: true, frame: frame('error') },
    { label: 'Message only', plain: true, node: shell('design-error-plain', {}) },
    { label: 'With details', plain: true, node: shell('design-error-details', { details }) },
    { label: 'Restart', plain: true, node: shell('design-error-restart', { details, restart: true }) },
  ],
  usage: {
    import: "import { ErrorDialog } from '/design-system/composites/index.ts';\nimport { showErrorDialog } from '/design-system/enhancers/error-dialog.js';",
    code: 'showErrorDialog({ title, message, details, retry }); // draws <ErrorDialog idPrefix title message details retry />',
    live: shell('design-error-live', { details, retry: true }),
  },
});
