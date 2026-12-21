import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { assertWritablePath } from './project-access.ts';
import { HttpError } from './http.ts';
import { handProfile, type HandProfile } from '@app/runtime/core';
import { correctionChoice, type CorrectionChoice } from './hand-correction-state.ts';
import { meshChoice, type MeshChoice } from './hand-mesh-state.ts';
import { readHandsState, writeHandsState, validHandProviderKey, type HandsState } from './hands-state.ts';
import { replaceFile, type Manifest } from './projects.ts';
import type { HandProviderKey } from './hand-providers.ts';

/**
 * `owner`: an app's own Custom values (the project id), hidden from every preset list: an edit or a deletion in that
 * app's Hands dialog lands there, so no other app's values and not the workspace's Custom values or choice move.
 */
// A library write must not change a preset's stored correction: it is checked here and kept as read, and readers normalise it.
const validatedCorrection = (value: unknown): CorrectionChoice => (correctionChoice(value), value as CorrectionChoice);
export interface HandPreset { id: string; name: string; provider: HandProviderKey | null; profile: HandProfile; postprocessing: MeshChoice; correction?: CorrectionChoice; owner?: string }
export interface HandPresetsState { version: 1; selected: string; presets: HandPreset[]; order?: string[]; revision: string }
import { validHandPresetId, APP_CUSTOM_HANDS } from './hand-preset-id.ts';
export { validHandPresetId } from './hand-preset-id.ts';
// The cap counts the workspace's own presets; apps' own Custom values (one per app) have their own.
const FILE = 'config/hands/presets.json', MAX_BYTES = 512 * 1024, MAX_PRESETS = 100, MAX_APP_PRESETS = 1000;
const hash = (bytes: Buffer | null) => createHash('sha256').update(bytes ?? 'missing').digest('hex');
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** The project an app-owned preset belongs to: 1 to 200 printable characters. */
export const validPresetOwner = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200 && !/[\x00-\x1f\x7f]/.test(v);
const listed = (preset: { owner?: string }) => preset.owner === undefined;
function nameOf(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 40 || /[\x00-\x1f\x7f]/.test(value)) throw new HttpError(400, 'Preset name must contain 1 to 40 printable characters');
  return value.trim();
}
function validate(raw: unknown): Omit<HandPresetsState, 'revision'> {
  if (!object(raw) || raw.version !== 1 || !validHandPresetId(raw.selected) || !Array.isArray(raw.presets)) throw new Error('Invalid preset store');
  const ownedCount = raw.presets.filter(value => object(value) && value.owner !== undefined).length;
  if (raw.presets.length - ownedCount > MAX_PRESETS || ownedCount > MAX_APP_PRESETS) throw new Error('Invalid preset store');
  const ids = new Set(['default']), names = new Set(['Default']), owned = new Set<string>(), owners = new Set<string>();
  const presets = raw.presets.map(value => {
    if (!object(value) || !validHandPresetId(value.id) || ids.has(value.id) || owned.has(value.id) || value.provider !== null && !validHandProviderKey(value.provider) || !object(value.profile)) throw new Error('Invalid preset');
    if (value.owner !== undefined && (!validPresetOwner(value.owner) || owners.has(value.owner))) throw new Error('Invalid preset owner');
    const name = nameOf(value.name);
    if (value.owner === undefined) { if (names.has(name)) throw new Error('Duplicate preset name'); ids.add(value.id); names.add(name); }
    else { owned.add(value.id); owners.add(value.owner); }
    return { ...value, id: value.id, name, provider: value.provider as HandProviderKey | null, profile: handProfile(value.profile), postprocessing: meshChoice(value.postprocessing), correction: validatedCorrection(value.correction) };
  });
  // The workspace selects, orders and lists only its own presets; an app's Custom values stay out of them.
  if (!ids.has(raw.selected)) throw new Error('Selected preset is missing');
  if (raw.order !== undefined && (!Array.isArray(raw.order) || raw.order.length !== ids.size || new Set(raw.order).size !== ids.size || !raw.order.every(id => typeof id === 'string' && ids.has(id)))) throw new Error('Invalid preset order');
  const { revision: _revision, ...rest } = raw;
  return { ...rest, version: 1, selected: raw.selected, presets };
}
export async function readHandPresetsState(core: string, workspace: string): Promise<HandPresetsState> {
  const file = path.join(workspace, FILE);
  try { assertWritablePath(core, workspace, file); } catch (e) { throw new HttpError(409, `Hands preset store is unsafe: ${(e as Error).message}`); }
  const stat = await fs.lstat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (!stat) return { version: 1, selected: 'default', presets: [], revision: hash(null) };
  if (!stat.isFile() || stat.size > MAX_BYTES) throw new HttpError(409, 'Hands preset store is unsafe or oversized');
  const handle = await fs.open(file, 'r'); let bytes: Buffer;
  try {
    const opened = await handle.stat();
    if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== 1) throw new HttpError(409, 'Hands preset store changed while opening');
    const buffer = Buffer.alloc(MAX_BYTES + 1); let size = 0;
    while (size < buffer.length) { const r = await handle.read(buffer, size, buffer.length - size, null); if (!r.bytesRead) break; size += r.bytesRead; }
    if (size > MAX_BYTES) throw new HttpError(409, 'Hands preset store is oversized');
    bytes = buffer.subarray(0, size);
  } finally { await handle.close(); }
  try { return { ...validate(JSON.parse(bytes.toString('utf8'))), revision: hash(bytes) }; }
  catch { throw new HttpError(409, 'Hands preset store is invalid; review config/hands/presets.json'); }
}
export async function writeHandPresetsState(core: string, workspace: string, revision: unknown, update: (state: HandPresetsState) => void): Promise<HandPresetsState> {
  if (typeof revision !== 'string') throw new HttpError(400, 'Hands preset revision required');
  const file = path.join(workspace, FILE), lock = `${file}.lock`, temp = `${file}.${randomUUID()}.tmp`;
  assertWritablePath(core, workspace, file); await fs.mkdir(path.dirname(file), { recursive: true });
  const lease = await fs.open(lock, 'wx', 0o600).catch((e: NodeJS.ErrnoException) => { if (e.code === 'EEXIST') throw new HttpError(409, 'Hands preset lock exists; verify its writer stopped before recovery'); throw e; });
  try {
    const state = await readHandPresetsState(core, workspace);
    if (state.revision !== revision) throw new HttpError(409, 'Hands presets changed; reload before saving');
    update(state);
    let validated; try { validated = validate(state); } catch (e) { throw new HttpError(400, (e as Error).message); }
    const { revision: _revision, ...raw } = state;
    const content = JSON.stringify({ ...raw, ...validated }, null, 2);
    if (Buffer.byteLength(content) > MAX_BYTES) throw new HttpError(400, 'Hands preset store is oversized');
    assertWritablePath(core, workspace, temp); await fs.writeFile(temp, content, { flag: 'wx', mode: 0o600 });
    await replaceFile(temp, file, async (from, to) => {
      if ((await readHandPresetsState(core, workspace)).revision !== revision) throw new HttpError(409, 'Hands presets changed before saving');
      assertWritablePath(core, workspace, from);
      assertWritablePath(core, workspace, to);
      await fs.rename(from, to);
    });
    return await readHandPresetsState(core, workspace);
  } finally {
    try { await fs.rm(temp, { force: true }); }
    finally { await lease.close(); await fs.unlink(lock); }
  }
}
export async function readHandPreset(core: string, workspace: string, id: unknown = 'default'): Promise<HandPreset & { missing: boolean; state: HandsState; problem?: string }> {
  if (id !== undefined && !validHandPresetId(id)) throw new HttpError(400, 'Invalid hand preset id');
  if (id && id !== 'default') {
    const store = await readHandPresetsState(core, workspace), preset = store.presets.find(p => p.id === id);
    if (preset) return { ...structuredClone(preset), missing: false, state: { exists: preset.provider !== null, provider: preset.provider, revision: store.revision, profile: preset.profile, raw: { ...preset.profile, postprocessing: preset.postprocessing, correction: preset.correction } } };
  }
  const state = await readHandsState(core, workspace);
  return { id: 'default', name: 'Default', provider: state.provider, profile: state.profile, postprocessing: meshChoice(state.raw.postprocessing), correction: correctionChoice(state.raw.correction), missing: !!id && id !== 'default', state };
}
export async function resolveAppHandPreset(core: string, workspace: string, manifest: Pick<Manifest, 'handPreset'>) {
  let first = 'default';
  try { first = appHandPresetsList(await readHandPresetsState(core, workspace))[0]?.id ?? 'default'; }
  catch (e) { if (!(e instanceof HttpError) || e.status !== 409) throw e; }
  // Legacy Default and absent references follow the same visible Hands order, without rewriting the app.
  // `custom`: the app uses the Custom values (the base settings) an edit of its preset moved it to.
  if (manifest.handPreset === APP_CUSTOM_HANDS) first = 'default';
  let preset = await readHandPreset(core, workspace, !manifest.handPreset || manifest.handPreset === 'default' ? first : manifest.handPreset === APP_CUSTOM_HANDS ? 'default' : manifest.handPreset);
  if (preset.missing && first !== 'default') preset = { ...await readHandPreset(core, workspace, first), missing: true };
  return { presetId: preset.id, presetName: manifest.handPreset === APP_CUSTOM_HANDS || preset.owner !== undefined ? 'Custom' : preset.name, provider: preset.provider, profile: structuredClone(preset.profile), postprocessing: structuredClone(preset.postprocessing), correction: structuredClone(preset.correction), missing: preset.missing,
    state: { ...preset.state, exists: preset.provider !== null } };
}
/** One app operation's Hands choice, all from the same library read: `base` is the editable profile, used only while no preset is named. */
export interface OperationHands {
  presetId: string; presetName: string; provider: HandProviderKey | null; profile: HandProfile; postprocessing: MeshChoice; correction: CorrectionChoice;
  libraryRevision: string; baseRevision?: string;
}
/**
 * Resolve an app's reference exactly. An explicit preset must be one the Hands menu lists, else null: no other preset, the
 * editor's selection or an app's private Custom values never stand in for it. Only an unset reference uses the first listed
 * preset, or the base profile when there is none. A damaged library is an error, not an unset reference.
 */
export async function resolveOperationHands(core: string, workspace: string, presetId?: string, library?: HandPresetsState): Promise<OperationHands | null> {
  const store = library ?? await readHandPresetsState(core, workspace), listed = appHandPresetsList(store), id = presetId ?? listed[0]?.id;
  if (id === undefined) {
    const state = await readHandsState(core, workspace);
    return { presetId: 'default', presetName: 'Default', provider: state.provider, profile: structuredClone(state.profile), postprocessing: meshChoice(state.raw.postprocessing), correction: correctionChoice(state.raw.correction), libraryRevision: store.revision, baseRevision: state.revision };
  }
  const preset = listed.some(entry => entry.id === id) ? store.presets.find(entry => entry.id === id) : undefined;
  return preset ? { presetId: preset.id, presetName: preset.name, provider: preset.provider, profile: structuredClone(preset.profile), postprocessing: structuredClone(preset.postprocessing), correction: correctionChoice(preset.correction), libraryRevision: store.revision } : null;
}
export async function readSelectedHandPreset(core: string, workspace: string) {
  // A damaged named store must not make Default unusable. The list API still reports the damage.
  let selected = 'default', problem: string | undefined;
  try { selected = (await readHandPresetsState(core, workspace)).selected; }
  catch (e) { if (!(e instanceof HttpError) || e.status !== 409) throw e; problem = e.message; }
  return { ...await readHandPreset(core, workspace, selected), ...(problem ? { problem } : {}) };
}
export async function writeHandPresetState(core: string, workspace: string, id: unknown, revision: unknown, update: (state: HandsState) => Record<string, unknown>): Promise<HandsState> {
  if (!validHandPresetId(id)) throw new HttpError(400, 'Hand preset id required');
  if (id === 'default') return writeHandsState(core, workspace, revision, update);
  const store = await writeHandPresetsState(core, workspace, revision, state => {
    const preset = state.presets.find(p => p.id === id);
    if (!preset) throw new HttpError(409, 'Hand preset was deleted; reload before saving');
    const raw = { ...preset.profile, provider: preset.provider, postprocessing: preset.postprocessing, correction: preset.correction };
    const next = { ...raw, ...update({ exists: preset.provider !== null, raw, provider: preset.provider, profile: preset.profile, revision: state.revision }) };
    if (next.provider !== null && !validHandProviderKey(next.provider)) throw new HttpError(400, 'Invalid hand provider');
    preset.provider = next.provider; preset.profile = handProfile(next); preset.postprocessing = meshChoice(next.postprocessing); preset.correction = validatedCorrection(next.correction);
  });
  const preset = store.presets.find(p => p.id === id)!;
  return { exists: true, provider: preset.provider, profile: preset.profile, revision: store.revision, raw: { ...preset.profile, postprocessing: preset.postprocessing, correction: preset.correction } };
}
export const handPresetsList = (state: HandPresetsState) => {
  const presets = [{ id: 'default', name: 'Default' }, ...state.presets.filter(listed).map(({ id, name }) => ({ id, name }))];
  const byId = new Map(presets.map(p => [p.id, p]));
  const order = state.order ?? presets.map(p => p.id);
  return { presets: order.map(id => byId.get(id)!), selected: state.selected, revision: state.revision };
};
/** Match the Hands menu: base settings are not a separate selectable app preset. */
export const appHandPresetsList = (state: HandPresetsState) => handPresetsList(state).presets.filter(p => p.id !== 'default');
function uniqueName(state: HandPresetsState, base: string) {
  let name = base, n = 2;
  while (name === 'Default' || state.presets.some(p => listed(p) && p.name === name)) { const suffix = ` ${n++}`; name = base.slice(0, 40 - suffix.length) + suffix; }
  return name;
}
/** Copies values into an app's own Custom preset (made on first use) and returns its id. */
function ownAppPreset(state: HandPresetsState, owner: string, values: Pick<HandPreset, 'provider' | 'profile' | 'postprocessing' | 'correction'>): string {
  const copy = structuredClone({ provider: values.provider, profile: values.profile, postprocessing: values.postprocessing, correction: values.correction });
  let preset = state.presets.find(p => p.owner === owner);
  if (!preset) { preset = { id: `p-${randomUUID()}`, name: 'Custom', owner, ...copy }; state.presets.push(preset); }
  else Object.assign(preset, copy);
  return preset.id;
}
export async function mutateHandPresets(core: string, workspace: string, action: 'add' | 'rename' | 'delete' | 'select' | 'import' | 'reorder' | 'overwrite', id: string | undefined, body: Record<string, unknown>): Promise<HandPresetsState & { created?: string; kept?: string }> {
  if (id && !validHandPresetId(id)) throw new HttpError(400, 'Invalid hand preset id');
  if (id === 'default' && (action === 'rename' || action === 'delete' || action === 'overwrite')) throw new HttpError(400, 'Default cannot be renamed, deleted or overwritten');
  // `app`: the request comes from that app's Hands dialog. It never moves the workspace's selected preset.
  if (body.app !== undefined && !validPresetOwner(body.app)) throw new HttpError(400, 'Invalid app');
  const app = body.app as string | undefined;
  // Deleting the workspace's preset in use keeps its values as the workspace's Custom values, so what runs does not
  // change. An app deleting its own preset (`keepValues`) keeps them as that app's own Custom values instead.
  // The last preset can go too; Custom stays.
  if (action === 'delete' && id) {
    const store = await readHandPresetsState(core, workspace);
    if (store.revision === body.revision && store.presets.some(p => p.id === id && listed(p)) && store.selected === id) {
      await detachHandPreset(core, workspace, id, body.revision);
      body = { ...body, revision: (await readHandPresetsState(core, workspace)).revision };
    }
  }
  let created: string | undefined, kept: string | undefined;
  const source = action === 'add' ? await readHandPreset(core, workspace, body.from ?? 'default') : action === 'overwrite' ? await readHandPreset(core, workspace, body.from ?? 'default') : null;
  if (source?.missing) throw new HttpError(404, 'Preset to copy is missing');
  const saved = await writeHandPresetsState(core, workspace, body.revision, state => {
    if (action === 'add') {
      if (source!.id !== 'default' && source!.state.revision !== state.revision) throw new HttpError(409, 'Preset changed before copying');
      const name = nameOf(body.name);
      if (name === 'Default' || state.presets.some(p => listed(p) && p.name === name)) throw new HttpError(400, 'Preset name is already used');
      const next = { id: `p-${randomUUID()}`, name, provider: source!.provider, profile: source!.profile, postprocessing: source!.postprocessing, correction: source!.correction };
      state.presets.push(next); created = next.id;
      if (!app) state.selected = next.id;
    } else if (action === 'reorder') {
      // The order holds the listed presets only (what every list shows); apps' own Custom values are not in it.
      const ids = new Set(['default', ...state.presets.filter(listed).map(p => p.id)]);
      if (!Array.isArray(body.order) || body.order.length !== ids.size || new Set(body.order).size !== ids.size || !body.order.every(id => typeof id === 'string' && ids.has(id))) throw new HttpError(400, 'Order must contain every preset exactly once');
      state.order = [...body.order] as string[];
    } else if (action === 'select') {
      if (!validHandPresetId(body.id) || body.id !== 'default' && !state.presets.some(p => p.id === body.id && listed(p))) throw new HttpError(404, 'Preset is missing');
      state.selected = body.id;
    } else if (action === 'import') {
      if (!Array.isArray(body.presets) || body.presets.length > MAX_PRESETS) throw new HttpError(400, 'Invalid browser presets');
      for (const entry of body.presets) {
        if (!object(entry) || !object(entry.values)) throw new HttpError(400, 'Invalid browser preset');
        const profile: Record<string, unknown> = { offsetMm: {}, appearance: {} };
        if (object(entry.values.adjust)) for (const [key, value] of Object.entries(entry.values.adjust)) {
          const [group, field] = key.split('.');
          if ((group === 'offsetMm' || group === 'appearance') && field) (profile[group] as Record<string, unknown>)[field] = value;
          else if (key === 'sizeFactor') profile.sizeFactor = value;
        }
        const mesh = entry.values.mesh, postprocessing = meshChoice(undefined);
        if (object(mesh) && typeof mesh.layer === 'string' && mesh.layer) {
          const slash = mesh.layer.lastIndexOf('/'), selected = { owner: mesh.layer.slice(0, slash), id: mesh.layer.slice(slash + 1) };
          postprocessing.selected = selected;
          postprocessing.settings[mesh.layer] = { version: 1, values: object(mesh.settings) ? mesh.settings : {} };
        }
        state.presets.push({ id: `p-${randomUUID()}`, name: uniqueName(state, nameOf(entry.name)), provider: null, profile: handProfile(profile), postprocessing: meshChoice(postprocessing) });
      }
    } else {
      const preset = state.presets.find(p => p.id === id && listed(p));
      if (!preset) throw new HttpError(404, 'Preset is missing');
      if (action === 'overwrite') {
        // Save preset: the values in use (`from`: the custom base settings, or the preset in use) replace this preset's,
        // and it becomes the one in use.
        if (source!.id !== 'default' && source!.state.revision !== state.revision) throw new HttpError(409, 'Preset changed before copying');
        preset.provider = source!.provider; preset.profile = source!.profile; preset.postprocessing = source!.postprocessing; preset.correction = source!.correction;
        if (!app) state.selected = preset.id;
      } else if (action === 'rename') {
        const name = nameOf(body.name);
        if (name === 'Default' || state.presets.some(p => p.id !== id && listed(p) && p.name === name)) throw new HttpError(400, 'Preset name is already used');
        preset.name = name;
      } else {
        if (app && body.keepValues === true) kept = ownAppPreset(state, app, preset);
        state.presets = state.presets.filter(p => p.id !== id); if (state.order) state.order = state.order.filter(entry => entry !== id); if (state.selected === id) state.selected = 'default'; }
    }
    if (state.order) { const known = new Set(state.order); for (const p of state.presets) if (listed(p) && !known.has(p.id)) state.order.push(p.id); }
  });
  return { ...saved, ...(created ? { created } : {}), ...(kept ? { kept } : {}) };
}

/**
 * A Hands page edit never overwrites the selected preset: the first one copies that preset into the base settings
 * (shown as Custom) and selects them, so the edit lands there and the stored preset stays as it was saved.
 */
export async function detachHandPreset(core: string, workspace: string, id: string, revision: unknown): Promise<HandsState> {
  const store = await readHandPresetsState(core, workspace);
  if (store.revision !== revision) throw new HttpError(409, 'Hands presets changed; reload before saving');
  const preset = store.presets.find(p => p.id === id);
  if (!preset) throw new HttpError(409, 'Hand preset was deleted; reload before saving');
  const base = await readHandsState(core, workspace);
  const saved = await writeHandsState(core, workspace, base.revision, () => ({ ...structuredClone(preset.profile), provider: preset.provider, postprocessing: structuredClone(preset.postprocessing), correction: structuredClone(preset.correction) }));
  // The workspace leaves the preset only when it was the one in use; any other choice stays.
  if (store.selected === id) await writeHandPresetsState(core, workspace, store.revision, state => { state.selected = 'default'; });
  return saved;
}

/**
 * An edit in an app's Hands dialog never changes a saved preset or the workspace's Custom values: the first one copies
 * the values in use (`sourceId`: a preset, or the workspace's Custom values) into that app's own Custom preset.
 */
export async function copyIntoAppPreset(core: string, workspace: string, sourceId: string, owner: string, revision: unknown): Promise<string> {
  if (!validPresetOwner(owner)) throw new HttpError(400, 'Invalid app');
  const source = await readHandPreset(core, workspace, sourceId);
  if (source.missing) throw new HttpError(409, 'Hand preset was deleted; reload before saving');
  if (source.state.revision !== revision) throw new HttpError(409, 'Hands presets changed; reload before saving');
  const store = await readHandPresetsState(core, workspace);
  let id = '';
  await writeHandPresetsState(core, workspace, store.revision, state => { id = ownAppPreset(state, owner, source); });
  return id;
}
/** Whether a preset id is an app's own Custom preset, and whose. */
export async function presetOwner(core: string, workspace: string, id: string): Promise<string | undefined> {
  if (id === 'default') return undefined;
  try { return (await readHandPresetsState(core, workspace)).presets.find(p => p.id === id)?.owner; }
  catch (e) { if (e instanceof HttpError && e.status === 409) return undefined; throw e; }
}
