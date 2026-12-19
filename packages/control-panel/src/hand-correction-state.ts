import { createHash } from 'node:crypto';
import { HttpError } from './http.ts';
import { writeHandsState, validHandProviderKey } from './hands-state.ts';
import type { HandProviderKey } from './hand-providers.ts';
import { handCorrectionSettings, type HandCorrectionDeclaration } from './hand-correction-contract.ts';
import { discoverHandCorrectionPlugins } from './hand-correction-plugins.ts';
import { handCorrectionModules, migrateCorrectionSettings } from '@app/runtime/hand-correction-modules';
import type { MeshChoice } from './hand-mesh-state.ts';
export const correctionKey = (v: HandProviderKey) => `${v.owner}/${v.id}`;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function correctionChoice(value: unknown): MeshChoice {
  if (value === undefined) return { version: 1, selected: null, settings: {} };
  if (!object(value) || value.version !== 1 || value.selected !== null && !validHandProviderKey(value.selected)
    || value.enabled !== undefined && typeof value.enabled !== 'boolean' || !object(value.settings) || Buffer.byteLength(JSON.stringify(value)) > 8192) throw new HttpError(409, 'Invalid correction settings');
  for (const [key, entry] of Object.entries(value.settings)) if (!/^(core|(?:bundled|workspace):[a-zA-Z0-9][a-zA-Z0-9._-]*)\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(key)
    || !object(entry) || !Number.isSafeInteger(entry.version) || Number(entry.version) < 1 || !object(entry.values) || Buffer.byteLength(JSON.stringify(entry.values)) > 2048) throw new HttpError(409, 'Invalid correction settings record');
  // Saved settings of an older schema are brought forward here, so every reader (the page, a run, a preset) sees the current one.
  const settings = Object.fromEntries(Object.entries(value.settings as Record<string, { version: number; values: Record<string, unknown> }>).map(([key, entry]) => [key, migrateCorrectionSettings(key, entry)]));
  return { ...value, settings } as unknown as MeshChoice;
}
export async function liveCorrectionRegistry(core: string, workspace: string) {
  const discovered = await discoverHandCorrectionPlugins(core, workspace);
  const builtins = handCorrectionModules().map(m => ({ owner: m.owner, id: m.id, label: m.label, available: true, reason: '', closure: null,
    declaration: { version: 1, id: m.id, label: m.label, filteringPolicy: m.filteringPolicy, module: 'core.js', settingsVersion: m.settingsVersion ?? 1, settings: (m.settings ?? []).map(f => ({ ...f })) } as HandCorrectionDeclaration }));
  const plugins = [...builtins, ...discovered.plugins];
  return { plugins, revision: createHash('sha256').update(JSON.stringify([discovered.revision, builtins])).digest('hex') };
}
export async function saveCorrectionChoice(core: string, workspace: string, registry: Awaited<ReturnType<typeof liveCorrectionRegistry>>, request: { selected?: unknown; enabled?: unknown; values?: unknown; revision?: unknown; registryRevision?: unknown }, initialProvider: HandProviderKey | null = null, write = writeHandsState) {
  if (request.registryRevision !== registry.revision) throw new HttpError(409, 'Correction modules changed; reload before saving');
  if (request.selected !== null && !validHandProviderKey(request.selected)) throw new HttpError(400, 'Choose Off or an available correction');
  const selected = request.selected as HandProviderKey | null;
  const plugin = selected && registry.plugins.find(p => correctionKey(p) === correctionKey(selected));
  if (request.enabled !== undefined && typeof request.enabled !== 'boolean') throw new HttpError(400, 'Layer on/off must be true or false');
  let values: Record<string, unknown> = {};
  if (plugin?.available) { try { values = handCorrectionSettings(plugin.declaration, request.values ?? {}); } catch (e) { throw new HttpError(400, (e as Error).message); } }
  return write(core, workspace, request.revision, state => {
    const previous = correctionChoice(state.raw.correction), same = JSON.stringify(previous.selected) === JSON.stringify(selected);
    if (selected && !plugin?.available && (!same || request.enabled !== false)) throw new HttpError(409, 'Selected correction is unavailable');
    const enabled = typeof request.enabled === 'boolean' ? request.enabled : same ? previous.enabled ?? true : true;
    const correction = { ...previous, selected, enabled, settings: { ...previous.settings,
      ...(plugin?.available ? { [correctionKey(plugin)]: { version: plugin.declaration.settingsVersion, values } } : {}) } };
    correctionChoice(correction); return { provider: state.exists ? state.provider : initialProvider, correction };
  });
}
