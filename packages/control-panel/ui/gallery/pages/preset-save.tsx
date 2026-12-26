import { PresetSave } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

// The first tile mounts the shared preset menu and presses its Save preset item, so preset-menu.js opens its own dialog; the others draw PresetSave, the form it puts in that dialog.
const dialog = (start: string | null) => <dialog open className="ds-dialog ds-preset-save design-preset-save" aria-label="Save preset" style={{ position: 'static', margin: 0 }}>
  <PresetSave title="Save preset" targets={[{ id: 'studio', name: 'Studio' }, { id: 'lab', name: 'Lab' }]} start={start} maxName={40} />
</dialog>;
const frame = (state: string, height = 290) => ({ src: `/gallery/fixtures/dialogs.html?state=${state}`, height });

export default definePage({
  description: "Saves the current values to a chosen preset or a new one.",
  usedIn: "Run presets, Hands, Debug, Controllers",
  variants: [
    { label: 'Save', frame: frame('preset-save') },
    { label: 'New preset', plain: true, node: dialog(null) },
    { label: 'Overwrite', plain: true, node: dialog('studio') },
  ],
  usage: {
    import: "import { PresetSave } from '/design-system/composites/index.ts';\nimport { mountPresetMenu } from '/features/shell/preset-menu.js';",
    code: "mountPresetMenu(slot, { load, mutate, reset, label: 'Run presets' }); // its Save preset dialog draws <PresetSave />",
    live: dialog('studio'),
  },
});
