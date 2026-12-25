import { mountPresetMenu } from '../shell/preset-menu.js';
import { CUSTOM_RUN, reorderedPresetIds } from '../../shared/models/run-preset-model.js';

const PLATFORM_NAMES = { desktop: 'Desktop', browser: 'Browser', headset: 'Headset' };
/** The panel's rule for a new Run preset name: whitespace, format characters and marks alone show nothing. */
export const runPresetNameProblem = name => /[^\s\p{Z}\p{Cf}\p{M}]/u.test(name) ? null : 'Enter a name with at least one visible character.';

/**
 * The presets icon of one app: the presets of its Run platform, and the one its values equal. Choosing one copies its values
 * to the app; only Save, Rename, Delete and reordering change a preset. Every change names the revision the menu showed, so a
 * list changed elsewhere is refused and shown again. `settings` are the page's Run settings (run-settings-state.js);
 * `locked()` tells whether the app runs, when its values stay as they are.
 */
export function mountRunPresets(slot, { projectId, settings, onError, after = () => {}, locked = () => false, platform = () => null }) {
  const view = () => {
    const shown = settings.view(projectId), choice = shown?.choice;
    // A built-in preset is read-only in the menu: it is chosen or duplicated, never renamed, deleted, dragged or overwritten.
    const presets = (shown?.presets ?? []).map(preset => preset.builtIn ? { ...preset, readOnly: true } : preset);
    return { presets, revision: shown?.libraryRevision ?? '', selected: choice?.kind === 'preset' ? choice.id : CUSTOM_RUN };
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
    else if (operation === 'reorder') {
      // The menu lists the built-in presets above the workspace's own, and the stored order holds only its own.
      const own = presets.filter(item => !item.builtIn), ids = own.map(item => item.id);
      const order = reorderedPresetIds(own, ids, preset.id, Math.max(0, args.index - (presets.length - own.length)));
      if (order.join('\n') !== ids.join('\n')) await library({ action: 'reorder', order });
    }
    else if (operation === 'duplicate') await library({ action: 'add', name: args.name, values: preset.values });
    else if (operation === 'save') {
      const saved = await library(preset ? { action: 'overwrite', id: preset.id, values: values() } : { action: 'add', name: args.name, values: values() });
      const id = preset?.id ?? saved.createdId, working = settings.workingRevision(projectId);
      // Another preset may hold the same values: the one just saved is the one in use. The Apply is decided on the values the
      // Save stored, so it is fenced by the working revision read with them: an edit queued or saved meanwhile wins, never undone.
      // Only a queued change of the values skips it; an overlay switch or another library write does not.
      if (view().selected !== id && !locked() && !settings.changing(projectId)) {
        try { await settings.apply(projectId, id, undefined, working); }
        catch (error) { if (error?.status !== 409) throw error; }
      }
    }
    after();
    return view();
  }
  const menu = mountPresetMenu(slot, {
    classPrefix: 'run', noun: 'Run', onError, bound: true, nameProblem: runPresetNameProblem, disabledReason: () => locked() ? 'Stop the app to change its Run presets' : null, label: () => `${PLATFORM_NAMES[settings.view(projectId)?.platform ?? platform()] ?? ''} Run presets`.trim(),
    load: async () => { await settings.settled(projectId); return view(); },
    // Settings redraws the menu often (each card render, each run status). Settings that failed and were never read are
    // read again only when asked, as ensureRunSettings does: otherwise every redraw would send another GET that fails.
    readOnRefresh: () => !!settings.view(projectId) || !settings.problem(projectId),
    mutate,
    reset: async () => { unlocked(); await settings.clear(projectId); after(); },
  });
  return { refresh: () => menu.refresh(), close: () => menu.close(), dispose: () => menu.dispose() };
}
