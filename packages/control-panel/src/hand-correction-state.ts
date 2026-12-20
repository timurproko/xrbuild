import { createHash } from 'node:crypto';
import { HttpError } from './http.ts';
import { writeHandsState, validHandProviderKey } from './hands-state.ts';
import type { HandProviderKey } from './hand-providers.ts';
import { handCorrectionSettings, type HandCorrectionDeclaration } from './hand-correction-contract.ts';
import { discoverHandCorrectionPlugins } from './hand-correction-plugins.ts';
import { handCorrectionModules, migrateCorrectionSettings } from '@app/runtime/hand-correction-modules';
export const correctionKey = (v: HandProviderKey) => `${v.owner}/${v.id}`;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** One layer of the skeleton stack: which module, whether it runs, and its saved settings (null: the module's defaults). */
export interface CorrectionLayer { key: HandProviderKey; enabled: boolean; settings: { version: number; values: Record<string, unknown> } | null }
/** Preset correction, format 2: the skeleton layers in run order, and `stored`: the settings of modules no layer uses now, kept so removing or replacing a layer never loses its values. Format 1 (one selected module) reads as a stack of one. */
export interface CorrectionChoice { version: 2; layers: CorrectionLayer[]; stored?: Record<string, NonNullable<CorrectionLayer['settings']>> }
const CONSTRAINTS_KEY = 'core/constraints';
const MAX_LAYERS = 2;
/** A layer's place, which holds one layer at a time: Smoothing and the other filters, or the post-filter Constraints layer. Places say nothing of the run order, which is the list's order. */
const slotOf = (key: string): 0 | 1 => key === CONSTRAINTS_KEY ? 1 : 0;
const keyPattern = /^(core|(?:bundled|workspace):[a-zA-Z0-9][a-zA-Z0-9._-]*)\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
function layerSettings(key: string, entry: unknown): CorrectionLayer['settings'] {
  if (!object(entry) || !Number.isSafeInteger(entry.version) || Number(entry.version) < 1 || !object(entry.values) || Buffer.byteLength(JSON.stringify(entry.values)) > 2048) throw new HttpError(409, 'Invalid correction settings record');
  // Saved settings of an older schema are brought forward here, so every reader (the page, a run, a preset) sees the current one.
  const { version, values } = migrateCorrectionSettings(key, entry as { version: number; values: Record<string, unknown> });
  return { version, values };
}
export function correctionChoice(value: unknown): CorrectionChoice {
  if (value === undefined) return { version: 2, layers: [] };
  if (!object(value) || Buffer.byteLength(JSON.stringify(value)) > 8192) throw new HttpError(409, 'Invalid correction settings');
  let layers: CorrectionLayer[];
  const stored: Record<string, NonNullable<CorrectionLayer['settings']>> = {};
  if (value.version === 1) {
    if (value.selected !== null && !validHandProviderKey(value.selected) || value.enabled !== undefined && typeof value.enabled !== 'boolean' || !object(value.settings)) throw new HttpError(409, 'Invalid correction settings');
    for (const [key, entry] of Object.entries(value.settings)) if (!keyPattern.test(key) || !object(entry)) throw new HttpError(409, 'Invalid correction settings record');
    const settings = value.settings as Record<string, unknown>, selected = value.selected as HandProviderKey | null;
    for (const [key, entry] of Object.entries(settings)) if (!selected || key !== correctionKey(selected)) stored[key] = layerSettings(key, entry)!;
    layers = selected ? [{ key: selected, enabled: value.enabled !== false, settings: settings[correctionKey(selected)] ? layerSettings(correctionKey(selected), settings[correctionKey(selected)]) : null }] : [];
  } else if (value.version === 2) {
    if (!Array.isArray(value.layers) || value.layers.length > MAX_LAYERS || value.stored !== undefined && !object(value.stored)) throw new HttpError(409, 'Invalid correction settings');
    for (const [key, entry] of Object.entries(value.stored ?? {})) { if (!keyPattern.test(key)) throw new HttpError(409, 'Invalid correction settings record'); stored[key] = layerSettings(key, entry)!; }
    layers = value.layers.map((raw: unknown) => {
      if (!object(raw) || !validHandProviderKey(raw.key) || typeof raw.enabled !== 'boolean') throw new HttpError(409, 'Invalid correction layer');
      return { key: raw.key, enabled: raw.enabled, settings: raw.settings === null || raw.settings === undefined ? null : layerSettings(correctionKey(raw.key), raw.settings) };
    });
  } else throw new HttpError(409, 'Invalid correction settings');
  const places = layers.map(l => slotOf(correctionKey(l.key)));
  if (new Set(places).size !== places.length) throw new HttpError(409, 'Invalid correction settings');
  for (const l of layers) delete stored[correctionKey(l.key)];
  return { version: 2, layers, ...(Object.keys(stored).length ? { stored } : {}) };
}
/** The layers a run applies: enabled ones, in run order. */
export const runningCorrectionLayers = (choice: CorrectionChoice): CorrectionLayer[] => choice.layers.filter(l => l.enabled);
export async function liveCorrectionRegistry(core: string, workspace: string) {
  const discovered = await discoverHandCorrectionPlugins(core, workspace);
  const builtins = handCorrectionModules().map(m => ({ owner: m.owner, id: m.id, label: m.label, available: true, reason: '', closure: null,
    declaration: { version: 1, id: m.id, label: m.label, filteringPolicy: m.filteringPolicy, module: 'core.js', settingsVersion: m.settingsVersion ?? 1, settings: (m.settings ?? []).map(f => ({ ...f })) } as HandCorrectionDeclaration }));
  const plugins = [...builtins, ...discovered.plugins];
  return { plugins, revision: createHash('sha256').update(JSON.stringify([discovered.revision, builtins])).digest('hex') };
}
/**
 * Saves one change to the skeleton stack. With `order` the request only reorders the layers, naming every layer's
 * `owner/id` in the new run order. With `layer` the request edits that layer alone: `selected` equal to it adds it at
 * the end or updates it in place (taking the place of the other layer of its place), `selected: null` removes it.
 * Without either it is the format-1 request, one module chosen for the whole stack (`null` clears it).
 */
export async function saveCorrectionChoice(core: string, workspace: string, registry: Awaited<ReturnType<typeof liveCorrectionRegistry>>, request: { selected?: unknown; layer?: unknown; order?: unknown; enabled?: unknown; values?: unknown; revision?: unknown; registryRevision?: unknown }, initialProvider: HandProviderKey | null = null, write = writeHandsState) {
  if (request.registryRevision !== registry.revision) throw new HttpError(409, 'Correction modules changed; reload before saving');
  if (request.order !== undefined) {
    if (!Array.isArray(request.order) || request.order.some(k => typeof k !== 'string')) throw new HttpError(400, 'Give the skeleton layers in their new order');
    const order = request.order as string[];
    return write(core, workspace, request.revision, state => {
      const previous = correctionChoice(state.raw.correction), keys = previous.layers.map(l => correctionKey(l.key));
      if (order.length !== keys.length || new Set(order).size !== order.length || order.some(k => !keys.includes(k))) throw new HttpError(409, 'Skeleton layers changed; reload before reordering');
      const correction: CorrectionChoice = { ...previous, layers: order.map(k => previous.layers[keys.indexOf(k)]) };
      return { provider: state.exists ? state.provider : initialProvider, correction };
    });
  }
  if (request.selected !== null && !validHandProviderKey(request.selected)) throw new HttpError(400, 'Choose Off or an available correction');
  if (request.layer !== undefined && !validHandProviderKey(request.layer)) throw new HttpError(400, 'Choose a skeleton layer');
  const selected = request.selected as HandProviderKey | null, layer = request.layer as HandProviderKey | undefined;
  if (layer && selected && correctionKey(layer) !== correctionKey(selected)) throw new HttpError(400, 'The layer to edit and the module chosen differ');
  const plugin = selected && registry.plugins.find(p => correctionKey(p) === correctionKey(selected));
  if (request.enabled !== undefined && typeof request.enabled !== 'boolean') throw new HttpError(400, 'Layer on/off must be true or false');
  let values: Record<string, unknown> = {};
  if (plugin?.available) { try { values = handCorrectionSettings(plugin.declaration, request.values ?? {}); } catch (e) { throw new HttpError(400, (e as Error).message); } }
  const slot = (key: HandProviderKey) => registry.plugins.find(p => correctionKey(p) === correctionKey(key))?.declaration.filteringPolicy === 'post-filter' ? 1 : slotOf(correctionKey(key));
  return write(core, workspace, request.revision, state => {
    const previous = correctionChoice(state.raw.correction), before = selected && previous.layers.find(l => correctionKey(l.key) === correctionKey(selected));
    if (selected && !plugin?.available && (!before || request.enabled !== false)) throw new HttpError(409, 'Selected correction is unavailable');
    const entry: CorrectionLayer | null = selected ? { key: selected, enabled: typeof request.enabled === 'boolean' ? request.enabled : before?.enabled ?? true,
      settings: plugin?.available ? { version: plugin.declaration.settingsVersion, values } : before?.settings ?? null } : null;
    // The list's order is the run order. An edited layer, or the one it takes the place of, keeps its index; a new one runs last.
    const gives = (l: CorrectionLayer) => correctionKey(l.key) === correctionKey(layer!) || (!!entry && slot(l.key) === slot(entry.key));
    const at = layer && entry ? previous.layers.findIndex(gives) : -1;
    const layers = layer ? previous.layers.filter(l => !gives(l)) : [];
    if (entry) layers.splice(at < 0 ? layers.length : at, 0, entry);
    // Every module's settings stay saved: a layer taken out or replaced moves its values to `stored`, as format 1's per-module map did.
    const all = { ...previous.stored, ...Object.fromEntries(previous.layers.filter(l => l.settings).map(l => [correctionKey(l.key), l.settings!])) };
    for (const l of layers) delete all[correctionKey(l.key)];
    const correction: CorrectionChoice = { version: 2, layers, ...(Object.keys(all).length ? { stored: all } : {}) };
    correctionChoice(correction); return { provider: state.exists ? state.provider : initialProvider, correction };
  });
}
