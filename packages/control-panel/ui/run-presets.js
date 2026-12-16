import { mountPresetMenu } from './preset-menu.js';
import { CUSTOM_RUN, reorderedPresetIds, runRecordKind, runRecordValues, sameRunRecords } from './run-preset-model.js';

export { CUSTOM_RUN } from './run-preset-model.js';
// Compatibility exports for record-shaped callers. The checked registry owns all classification and codec decisions.
export const sameRunValues = (a, b, registry) => sameRunRecords(registry, a, b);
export const runPresetKind = (values, registry) => runRecordKind(registry, values);
export const runValues = (record, registry) => runRecordValues(registry, record);

/**
 * The presets icon of one app: the presets of its Run platform, and the one its values equal. Choosing one copies its values
 * to the app; only Save, Rename, Delete and reordering change a preset. Every change names the revision the menu showed, so a
 * list changed elsewhere is refused and shown again. `settings` are the page's Run settings (run-settings-state.js);
 * `locked()` tells whether the app runs, when its values stay as they are.
 */
export function mountRunPresets(slot, { projectId, settings, onError, after = () => {}, locked = () => false }) {
  const view = () => {
    const shown = settings.view(projectId), choice = shown?.choice;
    return { presets: shown?.presets ?? [], revision: shown?.libraryRevision ?? '', selected: choice?.kind === 'preset' ? choice.id : CUSTOM_RUN };
  };
  const unlocked = () => { if (locked()) throw new Error('Stop the app to change its Run values'); };
  const apply = async (id, revision) => { unlocked(); await settings.apply(projectId, id, revision); };
  async function mutate(operation, args, { presets, revision }) {
    const library = (edit) => settings.library(projectId, edit, revision), values = () => settings.view(projectId).values;
    const preset = args.id === undefined ? null : presets.find(item => item.id === args.id);
    if (args.id !== undefined && !preset) throw new Error('Run preset is missing');
    if (operation === 'select') await apply(preset.id, revision);
    else if (operation === 'rename') await library({ action: 'rename', id: preset.id, name: args.name });
    else if (operation === 'delete') await library({ action: 'delete', id: preset.id });
    else if (operation === 'reorder') { const ids = presets.map(item => item.id); await library({ action: 'reorder', order: reorderedPresetIds(presets, ids, preset.id, args.index) }); }
    else if (operation === 'duplicate') await library({ action: 'add', name: args.name, values: preset.values });
    else if (operation === 'save') {
      const saved = await library(preset ? { action: 'overwrite', id: preset.id, values: values() } : { action: 'add', name: args.name, values: values() });
      const id = preset?.id ?? saved.createdId;
      // Another preset may hold the same values: the one just saved is the one in use.
      if (view().selected !== id && !locked()) await apply(id);
    }
    after();
    return view();
  }
  const menu = mountPresetMenu(slot, {
    classPrefix: 'run', noun: 'Run', onError,
    load: async () => { await settings.ensure(projectId); return view(); },
    mutate,
    reset: async () => { unlocked(); await settings.clear(projectId); after(); },
  });
  return { refresh: () => menu.refresh(), close: () => menu.close(), dispose: () => menu.dispose() };
}
