import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

// Each tile draws the AI plugin's own KeyDialog with a sample provider; Save answers at once.
const frame = (state: string, height = 380) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height });

export default definePage({
  description: "The dialog that tests and saves a provider's API key.",
  usedIn: 'Plugins > AI',
  variants: [
    { label: 'Add key', wide: true, frame: frame('agents-key') },
    { label: 'Replace', wide: true, frame: frame('agents-key-replace') },
    { label: 'No provider key page', wide: true, frame: frame('agents-key-no-page') },
  ],
  usage: {
    import: "import { KeyDialog } from '/features/plugins/agents/key-dialog.tsx';",
    code: '<KeyDialog provider={provider} catalog={entry} takenNames={names} submit={testAndSave} onClose={close} />',
    live: <Text variant="help" as="p">Each tile draws the dialog with a sample provider; no key is kept.</Text>,
  },
});
