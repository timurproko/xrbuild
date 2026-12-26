import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

// Each tile mounts the shared preset menu and presses its Save preset item, so preset-menu.js opens its own dialog.
const frame = (state: string, height = 290) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height });

export default definePage({
  description: "Saves the current values to a chosen preset or a new one.",
  usedIn: "Run presets, Hands, Debug, Controllers",
  variants: [
    { label: 'New preset', frame: frame('preset-save') },
    { label: 'Overwrite', frame: frame('preset-save-overwrite') },
  ],
  usage: {
    import: "import { mountPresetMenu } from '/features/shell/preset-menu.js';",
    code: "mountPresetMenu(slot, { load, mutate, reset, label: 'Run presets' }); // its Save preset dialog draws <PresetSave />",
    live: <Text variant="help" as="p">Each tile opens the dialog from a sample menu; nothing is saved.</Text>,
  },
});
