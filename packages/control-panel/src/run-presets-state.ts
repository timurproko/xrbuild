// Run presets: how an app runs (display with its monitor, inputs, fullscreen, 2D), shared by every app of the workspace
// in config/run/presets.json. The Run tab applies one; Build packages from one. Revisioned, locked, atomic writes.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { assertWritablePath } from './project-access.ts';
import { HttpError } from './http.ts';
import type { Manifest, HeadsetInputs } from './projects.ts';
import { runRegistryOf, type RunRegistry } from './run-declarations.ts';
import { classifyRecord, recordOf, valuesOfRecord, writeParameter, presetParameters, RunValueError } from '../ui/run-model.js';

/**
 * A preset's stored values. Built-in kinds keep their existing shape (`platform: 'browser'` marks Browser, `headset` marks
 * Headset, else Desktop); a declared plugin platform's preset is owner-qualified: `runPlatform` and its `parameters`.
 * Which fields exist is decided by the owning declaration, not by this type.
 */
export interface RunPresetValues {
  platform?: 'browser'; display?: string; monitor?: number; inputs?: string[]; fullscreen?: boolean; flat?: boolean; headset?: HeadsetInputs;
  runPlatform?: string; parameters?: Record<string, unknown>;
}
export interface RunPreset extends RunPresetValues { id: string; name: string }
export interface RunPresetsState { version: 1; presets: RunPreset[]; revision: string }
const FILE = 'config/run/presets.json', MAX_BYTES = 128 * 1024, MAX_PRESETS = 64;
const ID = /^r-[a-f0-9-]{36}$/;
const hash = (bytes: Buffer | null) => createHash('sha256').update(bytes ?? 'missing').digest('hex');
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const validRunPresetId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);
/** Without a discovered registry only the built-in Desktop and Browser declarations are known. */
const BUILTIN_REGISTRY = runRegistryOf();

function nameOf(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 40 || /[\x00-\x1f\x7f]/.test(value)) throw new HttpError(400, 'Preset name must contain 1 to 40 printable characters');
  return value.trim();
}
const refused = (e: unknown): never => { throw e instanceof RunValueError ? new HttpError(400, e.message) : e; };
/**
 * The values a Run preset stores, checked and normalized by the declaration that owns them; throws 400 for anything else,
 * including values of a platform whose declaration is unavailable.
 */
export function runPresetValues(value: unknown, registry: RunRegistry = BUILTIN_REGISTRY): RunPresetValues {
  if (!object(value)) throw new HttpError(400, 'Run preset values must be an object');
  const { id: _id, name: _name, ...values } = value;
  const found = classifyRecord(registry, values);
  if (!('entry' in found)) throw new HttpError(400, `Run preset ${found.reason}`);
  if (found.problem) throw new HttpError(400, found.problem);
  const { entry } = found;
  try { return recordOf(entry, valuesOfRecord(entry, values), { keep: values }) as RunPresetValues; } catch (e) { return refused(e); }
}
/**
 * Apply a preset's values to the manifest a build packages: only the bindings of the declaration that owns the build
 * (Desktop's for host builds, a platform's own for its builds). Browser preview values never change a package.
 */
export function withRunPresetValues(m: Manifest, run: RunPresetValues | undefined, registry: RunRegistry = BUILTIN_REGISTRY): Manifest {
  if (!run) return m;
  const found = classifyRecord(registry, run);
  if (!('entry' in found)) throw new HttpError(400, `Run preset ${found.reason}`);
  if (found.problem) throw new HttpError(400, found.problem);
  const { entry } = found, declaration = entry.declaration, platform = declaration.platform;
  const target = m.target ?? 'host', b = entry.builds;
  if (!b || b.target !== target || (b.platform !== undefined && b.platform !== m.platform)) {
    // Values of a platform-less kind (Browser's preview, Desktop's for another target) leave the build's own choices.
    if (!b?.platform) return m;
    const label = platform.charAt(0).toUpperCase() + platform.slice(1);
    throw new HttpError(400, `A ${label} run preset requires a ${label} build`);
  }
  let values;
  try { values = valuesOfRecord(entry, run as Record<string, unknown>); } catch (e) { return refused(e); }
  let next: Manifest = m;
  for (const param of presetParameters(declaration)) {
    if (param.binding && 'preference' in param.binding) continue;  // a browser preference, read by its consumer from the values
    next = writeParameter(param, values[param.id], next, { ownerKey: entry.ownerKey, elide: false }).manifest;
  }
  return next;
}
/** Every stored preset: checked by its owner's declaration, or kept as stored when its platform is unavailable. */
function validate(raw: unknown, registry: RunRegistry): Omit<RunPresetsState, 'revision'> {
  if (!object(raw) || raw.version !== 1 || !Array.isArray(raw.presets) || raw.presets.length > MAX_PRESETS) throw new Error('Invalid run preset store');
  const ids = new Set<string>(), names = new Set<string>();
  const presets = raw.presets.map(value => {
    if (!object(value) || !validRunPresetId(value.id) || ids.has(value.id)) throw new Error('Invalid run preset');
    const name = nameOf(value.name);
    if (names.has(name)) throw new Error('Duplicate run preset name');
    ids.add(value.id); names.add(name);
    const { id, name: _name, ...values } = value;
    const found = classifyRecord(registry, values);
    if (!('entry' in found)) return { ...value, id, name } as RunPreset;
    if (found.problem) throw new Error(found.problem);
    return { id, name, ...(recordOf(found.entry, valuesOfRecord(found.entry, values), { keep: values }) as RunPresetValues) };
  });
  return { version: 1, presets };
}
/** Whether a stored preset belongs to an available declaration; others are kept but cannot be changed or applied. */
export function runPresetAvailable(preset: RunPresetValues, registry: RunRegistry = BUILTIN_REGISTRY): boolean {
  return 'entry' in classifyRecord(registry, preset);
}
export async function readRunPresets(core: string, workspace: string, registry: RunRegistry = BUILTIN_REGISTRY): Promise<RunPresetsState> {
  const file = path.join(workspace, FILE);
  try { assertWritablePath(core, workspace, file); } catch (e) { throw new HttpError(409, `Run preset store is unsafe: ${(e as Error).message}`); }
  const stat = await fs.lstat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (!stat) return { version: 1, presets: [], revision: hash(null) };
  if (!stat.isFile() || stat.size > MAX_BYTES) throw new HttpError(409, 'Run preset store is unsafe or oversized');
  const bytes = await fs.readFile(file);
  try { return { ...validate(JSON.parse(bytes.toString('utf8').replace(/^﻿/, '')), registry), revision: hash(bytes) }; }
  catch { throw new HttpError(409, 'Run preset store is invalid; review config/run/presets.json'); }
}
async function writeRunPresets(core: string, workspace: string, registry: RunRegistry, revision: unknown, update: (state: RunPresetsState) => void): Promise<RunPresetsState> {
  if (typeof revision !== 'string') throw new HttpError(400, 'Run preset revision required');
  const file = path.join(workspace, FILE), lock = `${file}.lock`, temp = `${file}.${randomUUID()}.tmp`;
  assertWritablePath(core, workspace, file); await fs.mkdir(path.dirname(file), { recursive: true });
  const lease = await fs.open(lock, 'wx', 0o600).catch((e: NodeJS.ErrnoException) => { if (e.code === 'EEXIST') throw new HttpError(409, 'Run preset lock exists; verify its writer stopped before recovery'); throw e; });
  try {
    const state = await readRunPresets(core, workspace, registry);
    if (state.revision !== revision) throw new HttpError(409, 'Run presets changed; reload before saving');
    update(state);
    let validated; try { validated = validate(state, registry); } catch (e) { throw new HttpError(400, (e as Error).message); }
    const content = JSON.stringify(validated, null, 2) + '\n';
    if (Buffer.byteLength(content) > MAX_BYTES) throw new HttpError(400, 'Run preset store is oversized');
    assertWritablePath(core, workspace, temp); await fs.writeFile(temp, content, { flag: 'wx', mode: 0o600 });
    assertWritablePath(core, workspace, file); await fs.rename(temp, file);
    return await readRunPresets(core, workspace, registry);
  } finally { await fs.rm(temp, { force: true }); await lease.close(); await fs.unlink(lock); }
}
export type RunPresetAction = 'add' | 'overwrite' | 'rename' | 'delete' | 'reorder';
/** add {name, values}; overwrite {values} (Save preset); rename {name}; delete; reorder {order}. Each needs the current revision. */
export async function mutateRunPresets(core: string, workspace: string, action: RunPresetAction, id: string | undefined, body: Record<string, unknown>, registry: RunRegistry = BUILTIN_REGISTRY): Promise<RunPresetsState & { id?: string }> {
  if (id !== undefined && !validRunPresetId(id)) throw new HttpError(400, 'Invalid run preset id');
  let created: string | undefined;
  const saved = await writeRunPresets(core, workspace, registry, body.revision, state => {
    if (action === 'add') {
      if (state.presets.length >= MAX_PRESETS) throw new HttpError(400, `At most ${MAX_PRESETS} run presets`);
      const name = nameOf(body.name);
      if (state.presets.some(p => p.name === name)) throw new HttpError(400, 'Preset name is already used');
      created = `r-${randomUUID()}`;
      state.presets.push({ id: created, name, ...runPresetValues(body.values, registry) });
      return;
    }
    if (action === 'reorder') {
      const ids = state.presets.map(p => p.id);
      if (!Array.isArray(body.order) || body.order.length !== ids.length || new Set(body.order).size !== ids.length || !body.order.every(entry => typeof entry === 'string' && ids.includes(entry))) throw new HttpError(400, 'Order must contain every preset exactly once');
      state.presets = (body.order as string[]).map(entry => state.presets.find(p => p.id === entry)!);
      return;
    }
    const preset = state.presets.find(p => p.id === id);
    if (!preset) throw new HttpError(404, 'Run preset is missing');
    if (action === 'overwrite') {
      // Values of a platform that is unavailable now are kept as stored: they cannot be replaced without their schema.
      if (!runPresetAvailable(preset, registry)) throw new HttpError(409, 'This Run preset belongs to a platform that is not available');
      const values = runPresetValues(body.values, registry);
      for (const key of Object.keys(preset)) if (key !== 'id' && key !== 'name') delete (preset as unknown as Record<string, unknown>)[key];
      Object.assign(preset, values);
    }
    else if (action === 'rename') {
      const name = nameOf(body.name);
      if (state.presets.some(p => p.id !== id && p.name === name)) throw new HttpError(400, 'Preset name is already used');
      preset.name = name;
    } else state.presets = state.presets.filter(p => p.id !== id);
  });
  return { ...saved, ...(created ? { id: created } : {}) };
}
