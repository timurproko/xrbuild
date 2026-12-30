import { mountPresetMenu } from '../shell/preset-menu.js';
import { CUSTOM_RUN } from '../../shared/models/run-preset-model.ts';

const PLATFORM_NAMES = { desktop: 'Desktop', browser: 'Browser', headset: 'Headset' };
/** The panel's rule for a new Run preset name: whitespace, format characters and marks alone show nothing. */
export const runPresetNameProblem = name => /[^\s\p{Z}\p{Cf}\p{M}]/u.test(name) ? null : 'Enter a name with at least one visible character.';

/**
 * The presets icon of one app: the presets of its Run platform, and the one its values equal. Choosing one copies its values
 * to the app; only Save, Rename, Delete and reordering change a preset. Every change names the revision the menu showed, so a
 * list changed elsewhere is refused and shown again. `settings` are the page's Run settings (run-settings-state.js);
 * `locked()` tells whether the app runs, when its values stay as they are.
 */
export function mountRunPresets(slot, { projectId, settings, onError, after = () => {}, locked = () => false, platform = () => null, domain = () => undefined }) {
  const scope = () => settings.scope?.(projectId);
  const scopeKey = () => scope()?.key ?? platform();
  const view = () => {
    const shown = settings.view(projectId), choice = shown?.choice;
    if (!shown) return null;
    // Built-in names and values are read-only, not their position.
    const presets = (shown?.presets ?? []).map(preset => preset.builtIn ? { ...preset, readOnly: true } : preset);
    return { presets, platform: shown.platform, scope: scopeKey(), revision: shown.libraryRevision, selected: choice?.kind === 'preset' ? choice.id : CUSTOM_RUN };
  };
  const unlocked = () => { if (locked()) throw new Error('Stop the app to change its Run values'); };
  async function mutate(operation, args, { presets, revision, platform: expected, scope: opened }) {
    const sameScope = () => opened === scopeKey() && settings.view(projectId)?.platform === expected;
    if (!sameScope()) throw new Error('The Run platform changed; make the change again');
    const library = edit => settings.library(projectId, edit, revision, expected);
    const preset = args.id === undefined ? null : presets.find(item => item.id === args.id);
    if (args.id !== undefined && !preset) throw new Error('Run preset is missing');
    if (operation === 'select') { unlocked(); await settings.apply(projectId, preset.id, revision, undefined, expected); }
    else if (operation === 'rename') await library({ action: 'rename', id: preset.id, name: args.name });
    else if (operation === 'delete') await library({ action: 'delete', id: preset.id });
    else if (operation === 'reorder') await library({ action: 'reorder', order: args.order });
    else if (operation === 'duplicate') await library({ action: 'add', name: args.name, values: preset.values });
    else if (operation === 'save') {
      const owner = scope()?.store ?? settings;
      // A preview can show the menu before the active read. Let field edits waiting on that read enter the queue first.
      if (owner.view(projectId)?.platform !== expected) {
        await owner.settled(projectId);
        if (!sameScope() || owner.view(projectId)?.platform !== expected) throw new Error('The Run platform changed; make the change again');
      }
      let working;
      const saved = await library(({ values, workingRevision }) => {
        working = workingRevision;
        // Desktop's Main shows the app's own Domain until one is chosen; a preset keeps what Main shows.
        const shown = expected === 'desktop' && values.main?.domain === undefined ? domain() : undefined;
        const stored = shown === undefined ? values : { ...values, main: { ...values.main, domain: shown } };
        return preset ? { action: 'overwrite', id: preset.id, values: stored } : { action: 'add', name: args.name, values: stored };
      });
      const id = preset?.id ?? saved.createdId;
      // Another preset may hold the same values: the one just saved is the one in use. The Apply is decided on the values the
      // Save stored, so it is fenced by the working revision read with them: an edit queued or saved meanwhile wins, never undone.
      // Only a queued change of the values skips it; an overlay switch or another library write does not.
      if (opened === scopeKey() && view()?.platform === expected && view()?.selected !== id && !locked() && !settings.changing(projectId)) {
        try { await settings.apply(projectId, id, undefined, working, expected); }
        catch (error) { if (error?.status !== 409) throw error; }
      }
    }
    after();
    return view();
  }
  const menu = mountPresetMenu(slot, {
    classPrefix: 'run', noun: 'Run', onError, bound: true, scope: scopeKey, nameProblem: runPresetNameProblem,
    disabledReason: () => locked() ? 'Stop the app to change its Run presets' : !view() && !settings.problem(projectId) ? 'Run presets are not available yet' : null,
    label: () => `${PLATFORM_NAMES[scope()?.platform ?? platform() ?? settings.view(projectId)?.platform] ?? ''} Run presets`.trim(),
    load: async () => {
      if (!scope() || !view()) await settings.settled(projectId);
      return view();
    },
    readOnRefresh: () => false,
    mutate,
    reset: async () => { unlocked(); const expected = view()?.platform; if (expected) { await settings.clear(projectId, expected); after(); } },
  });
  menu.refresh(view());
  return { refresh: () => menu.refresh(view() ?? undefined), close: () => menu.close(), dispose: () => menu.dispose() };
}
