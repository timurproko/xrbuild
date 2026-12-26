import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

// Each tile draws the Agents plugin's own KeyDialog with a sample provider; Test and save answers at once.
const frame = (state: string, height = 300) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height });

export default definePage({
  description: "The dialog that tests and saves a provider's API key.",
  usedIn: "Agents settings",
  variants: [
    { label: 'Add', frame: frame('agents-key') },
    { label: 'Replace', frame: frame('agents-key-replace') },
  ],
  usage: {
    import: "import { KeyDialog } from '/features/plugins/agents/key-dialog.tsx';",
    code: '<KeyDialog provider={provider} catalog={entry} replace={false} storage={store} submit={testAndSave} onClose={close} />',
    live: <Text variant="help" as="p">Each tile draws the dialog with a sample provider; no key is kept.</Text>,
  },
});
