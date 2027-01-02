import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

// Each tile opens the panel's ask dialog with the Apps page's own askIn, or the console's confirmPanelAction.
const frame = (state: string, height = 230) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height });

export default definePage({
  description: "The panel's own dialog for a yes or no, a typed value, a message or a destructive choice. A download or install that accepts terms says so in one sentence with the terms linked in it, and lists the rest in a log block.",
  usedIn: "Apps, Publish, Presets, Console",
  variants: [
    { label: 'Confirmation', frame: frame('confirmation') },
    { label: 'Danger', frame: frame('danger') },
    { label: 'Question', frame: frame('question') },
    { label: 'Address', frame: frame('address') },
    { label: 'Message', frame: frame('message') },
    { label: 'Terms', frame: frame('terms', 360) },
    { label: 'Console confirm', frame: frame('extension') },
  ],
  usage: {
    import: "import { ask } from '/features/apps/api.js';",
    code: "if (await ask({ title: 'Delete package?', message, ok: 'Delete', danger: true })) remove();",
    live: <Text variant="help" as="p">Each tile opens the dialog with the code the Apps page runs; nothing is deleted or sent.</Text>,
  },
});
