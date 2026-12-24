// Preparation only: snapshots neutral selected-provider settings without opening a device.
import fs from 'node:fs/promises';
import path from 'node:path';
import { discoverHandProviders, sameHandProvider, type HandProviderKey } from './hand-providers.ts';
import { saveHandsState, resolveHandInput, prepareHandInput, selectedHandProvider } from './hands-state.ts';
import { readHandPreset, readSelectedHandPreset, writeHandPresetState } from './hands-presets-state.ts';
import { listProviders } from './host-build.ts';
import { resolvedHostPaths } from './host-artifacts.ts';
import { pluginOwnsPath, pluginPreferenceValues, resolvePluginCatalog } from './extension-catalog.ts';
import { effectiveSettings } from './plugin-manager.ts';
import { nativeBinaryFingerprint } from './plugin-artifacts.ts';

/** Synthetic hands on the Hands page: two hands held still, so their look can be adjusted without a device. */
export const SYNTHETIC_HANDS = Object.freeze({ hands: 2, motion: false });
/** Built-in synthetic clips (native builtin_inputs.cpp); circle is the original scripted motion. */
export const SYNTHETIC_ANIMATIONS = Object.freeze(['still', 'wave', 'pinch', 'grab', 'point', 'count', 'circle'] as const);
export type SyntheticAnimation = typeof SYNTHETIC_ANIMATIONS[number];

export interface SessionSelectionRequest { presetId?: string; provider: HandProviderKey; revision: string; registryRevision: string; animation?: SyntheticAnimation }
export async function prepareHandSession(core: string, workspace: string, expected: SessionSelectionRequest, probe = listProviders) {
  const registry = await discoverHandProviders(core, workspace, probe);
  const preset = expected.presetId === undefined ? await readSelectedHandPreset(core, workspace) : await readHandPreset(core, workspace, expected.presetId);
  if (preset.missing) throw new Error('Hands preset was deleted; reload before Start');
  const before = preset.state;
  if (registry.revision !== expected.registryRevision || before.revision !== expected.revision) throw new Error('Hands source/profile changed; reload before Start');
  const selected = selectedHandProvider(before, registry, 'native');
  if (!selected.key || !sameHandProvider(selected.key, expected.provider)) throw new Error('Save the selected provider before Start');
  const row = registry.providers.find(item => sameHandProvider(item, expected.provider));
  if (!row?.available) throw new Error(row?.reason ?? 'The selected hand provider is unavailable');
  if (row.transport !== 'native') throw new Error('Standalone Hands sessions require a native provider; WebXR requires its explicit app XR session');
  const resolved = preset.id === 'default' ? await prepareHandInput(core, workspace, registry, ['hand'], 'native') : resolveHandInput(['hand'], before, registry, 'native');
  if (preset.id !== 'default' && !before.exists && resolved.source) await saveHandsState(core, workspace, { owner: resolved.source.owner, id: resolved.source.id }, before.revision,
    (c, w, revision, update) => writeHandPresetState(c, w, preset.id, revision, update));
  if (!resolved.source || !sameHandProvider(resolved.source, expected.provider)) throw new Error('Save the selected provider before Start');
  const state = (await readHandPreset(core, workspace, preset.id)).state;
  if (before.exists && state.revision !== before.revision) throw new Error('Hands profile changed during preparation; reload before Start');
  const runtime = await resolvedHostPaths(core, workspace);
  if (runtime.problem) throw new Error(runtime.problem);
  const workerExe = path.join(runtime.releaseDir, 'xrb-provider-session.exe');
  const helperExe = path.join(runtime.releaseDir, 'xrb-acquisition.exe');
  for (const file of [workerExe, helperExe, path.join(runtime.releaseDir, 'xrb-provider-supervisor.exe')]) {
    const stat = await fs.lstat(file).catch(() => null);
    if (!stat?.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error('The provider-session runtime is missing or unsafe. Rebuild the host before Start.');
    nativeBinaryFingerprint(file);
  }
  const catalog = await resolvePluginCatalog(workspace, core, true), native = await probe(core, workspace, false);
  if (native.unsafe || native.error) throw new Error(native.error ?? 'Native provider discovery is unsafe');
  let pluginPath: string | undefined, pluginDir = runtime.releaseDir, settings: Record<string, unknown> = {}, version = '';
  if (row.owner !== 'core') {
    const owner = catalog.selected.find(item => item.key === row.owner);
    const matches = native.providers.filter(item => !item.builtin && item.role === 'input' && item.name === row.runtimeName && item.path && owner && pluginOwnsPath(owner, item.path));
    if (!owner || matches.length !== 1) throw new Error('Selected input binary identity changed; reload before Start');
    pluginPath = matches[0].path!; nativeBinaryFingerprint(pluginPath);
    pluginDir = path.dirname(pluginPath); version = matches[0].version;
    settings = effectiveSettings(owner.meta.settings ?? [], pluginPreferenceValues(owner, catalog.prefs));
  } else if (row.id === 'simulated') settings = { ...SYNTHETIC_HANDS, animation: expected.animation ?? 'still' };
  return {
    presetId: preset.id, source: { owner: row.owner, id: row.id, label: row.label, version },
    runtimeName: row.runtimeName!, pluginPath, workerExe, helperExe, revision: state.revision, profile: state.profile,
    postprocessing: structuredClone(state.raw.postprocessing), correction: structuredClone(state.raw.correction),
    config: { ...settings, host: { pluginDir, exeDir: runtime.releaseDir, debugImages: false, view: '3d' } },
  };
}
