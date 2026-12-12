// Run presets: how an app runs (display with its monitor, inputs, fullscreen, 2D), shared by every app of the workspace
// in config/run/presets.json. The Run tab applies one; Build packages from one. Revisioned, locked, atomic writes.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { assertWritablePath } from './project-access.ts';
import { HttpError } from './http.ts';
import { headsetInputsOf, type HeadsetInputs, type Manifest } from './projects.ts';

/** `platform: 'browser'` marks a Browser preset (the page on a monitor); without it a preset is Desktop's, or Headset's with `headset`. */
export interface RunPresetValues { platform?: 'browser'; display: string; monitor: number; inputs: string[]; fullscreen: boolean; flat: boolean; headset?: HeadsetInputs }
export interface RunPreset extends RunPresetValues { id: string; name: string }
export interface RunPresetsState { version: 1; presets: RunPreset[]; revision: string }
const FILE = 'config/run/presets.json', MAX_BYTES = 128 * 1024, MAX_PRESETS = 64;
const PROVIDER = /^[a-z0-9][a-z0-9-]{0,63}$/, ID = /^r-[a-f0-9-]{36}$/;
const hash = (bytes: Buffer | null) => createHash('sha256').update(bytes ?? 'missing').digest('hex');
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const validRunPresetId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

function nameOf(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 40 || /[\x00-\x1f\x7f]/.test(value)) throw new HttpError(400, 'Preset name must contain 1 to 40 printable characters');
  return value.trim();
}
/** The values a Run preset stores; throws 400 for anything else. */
export function runPresetValues(value: unknown): RunPresetValues {
  if (!object(value)) throw new HttpError(400, 'Run preset values must be an object');
  const { display, monitor, inputs, fullscreen, flat, platform } = value;
  if (platform !== undefined && platform !== 'browser') throw new HttpError(400, 'Run preset platform is invalid');
  if (platform === 'browser' && (display !== 'desktop' || value.headset !== undefined)) throw new HttpError(400, 'A Browser run preset shows the app on a monitor');
  if (typeof display !== 'string' || !PROVIDER.test(display)) throw new HttpError(400, 'Run preset display is invalid');
  if (!Number.isInteger(monitor) || Number(monitor) < 0 || Number(monitor) > 255) throw new HttpError(400, 'Run preset monitor is invalid');
  if (!Array.isArray(inputs) || inputs.length > 16 || !inputs.every(input => typeof input === 'string' && PROVIDER.test(input) && input !== 'none') || new Set(inputs).size !== inputs.length) throw new HttpError(400, 'Run preset inputs are invalid');
  if (typeof fullscreen !== 'boolean' || typeof flat !== 'boolean') throw new HttpError(400, 'Run preset fullscreen and 2D must be true or false');
  let headset: HeadsetInputs | undefined;
  if (value.headset !== undefined) {
    const h = value.headset;
    if (!object(h) || Object.entries(h).some(([key, field]) => key === 'controllerModels'
      ? typeof field !== 'string' || !['realistic', 'simple', 'off'].includes(field)
      : !['hands', 'controllers', 'handRay'].includes(key) || typeof field !== 'boolean')) throw new HttpError(400, 'Run preset headset settings are invalid');
    headset = headsetInputsOf({ headset: h as Manifest['headset'] });
    const expected = [...(headset.hands ? ['hand'] : []), ...(headset.controllers ? ['controller'] : [])];
    if ([...inputs].sort().join(',') !== expected.sort().join(',')) throw new HttpError(400, 'Run preset headset inputs do not match its settings');
  }
  return { ...(platform ? { platform } : {}), display, monitor: Number(monitor), inputs: [...inputs as string[]], fullscreen, flat, ...(headset ? { headset } : {}) };
}
/** Apply only settings meaningful to the build target; old headset clients keep their saved manifest choices. */
export function withRunPresetValues(m: Manifest, run: RunPresetValues | undefined): Manifest {
  if (!run) return m;
  if (run.headset) {
    if (m.target !== 'webxr' || !m.platform) throw new HttpError(400, 'A Headset run preset requires a Headset build');
    return { ...m, headset: { ...m.headset, ...run.headset } };
  }
  // A Browser preset runs the local preview only; a build keeps its own manifest choices.
  if (m.target === 'webxr' || run.platform === 'browser') return m;
  const next: Manifest = { ...m, display: run.display, inputs: [...run.inputs], plugins: { ...m.plugins, desktop: { ...m.plugins?.desktop, monitor: run.monitor } } };
  delete next.input;
  return next;
}
function validate(raw: unknown): Omit<RunPresetsState, 'revision'> {
  if (!object(raw) || raw.version !== 1 || !Array.isArray(raw.presets) || raw.presets.length > MAX_PRESETS) throw new Error('Invalid run preset store');
  const ids = new Set<string>(), names = new Set<string>();
  const presets = raw.presets.map(value => {
    if (!object(value) || !validRunPresetId(value.id) || ids.has(value.id)) throw new Error('Invalid run preset');
    const name = nameOf(value.name);
    if (names.has(name)) throw new Error('Duplicate run preset name');
    ids.add(value.id); names.add(name);
    return { id: value.id, name, ...runPresetValues(value) };
  });
  return { version: 1, presets };
}
export async function readRunPresets(core: string, workspace: string): Promise<RunPresetsState> {
  const file = path.join(workspace, FILE);
  try { assertWritablePath(core, workspace, file); } catch (e) { throw new HttpError(409, `Run preset store is unsafe: ${(e as Error).message}`); }
  const stat = await fs.lstat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (!stat) return { version: 1, presets: [], revision: hash(null) };
  if (!stat.isFile() || stat.size > MAX_BYTES) throw new HttpError(409, 'Run preset store is unsafe or oversized');
  const bytes = await fs.readFile(file);
  try { return { ...validate(JSON.parse(bytes.toString('utf8').replace(/^﻿/, ''))), revision: hash(bytes) }; }
  catch { throw new HttpError(409, 'Run preset store is invalid; review config/run/presets.json'); }
}
async function writeRunPresets(core: string, workspace: string, revision: unknown, update: (state: RunPresetsState) => void): Promise<RunPresetsState> {
  if (typeof revision !== 'string') throw new HttpError(400, 'Run preset revision required');
  const file = path.join(workspace, FILE), lock = `${file}.lock`, temp = `${file}.${randomUUID()}.tmp`;
  assertWritablePath(core, workspace, file); await fs.mkdir(path.dirname(file), { recursive: true });
  const lease = await fs.open(lock, 'wx', 0o600).catch((e: NodeJS.ErrnoException) => { if (e.code === 'EEXIST') throw new HttpError(409, 'Run preset lock exists; verify its writer stopped before recovery'); throw e; });
  try {
    const state = await readRunPresets(core, workspace);
    if (state.revision !== revision) throw new HttpError(409, 'Run presets changed; reload before saving');
    update(state);
    let validated; try { validated = validate(state); } catch (e) { throw new HttpError(400, (e as Error).message); }
    const content = JSON.stringify(validated, null, 2) + '\n';
    if (Buffer.byteLength(content) > MAX_BYTES) throw new HttpError(400, 'Run preset store is oversized');
    assertWritablePath(core, workspace, temp); await fs.writeFile(temp, content, { flag: 'wx', mode: 0o600 });
    assertWritablePath(core, workspace, file); await fs.rename(temp, file);
    return await readRunPresets(core, workspace);
  } finally { await fs.rm(temp, { force: true }); await lease.close(); await fs.unlink(lock); }
}
export type RunPresetAction = 'add' | 'overwrite' | 'rename' | 'delete' | 'reorder';
/** add {name, values}; overwrite {values} (Save preset); rename {name}; delete; reorder {order}. Each needs the current revision. */
export async function mutateRunPresets(core: string, workspace: string, action: RunPresetAction, id: string | undefined, body: Record<string, unknown>): Promise<RunPresetsState & { id?: string }> {
  if (id !== undefined && !validRunPresetId(id)) throw new HttpError(400, 'Invalid run preset id');
  let created: string | undefined;
  const saved = await writeRunPresets(core, workspace, body.revision, state => {
    if (action === 'add') {
      if (state.presets.length >= MAX_PRESETS) throw new HttpError(400, `At most ${MAX_PRESETS} run presets`);
      const name = nameOf(body.name);
      if (state.presets.some(p => p.name === name)) throw new HttpError(400, 'Preset name is already used');
      created = `r-${randomUUID()}`;
      state.presets.push({ id: created, name, ...runPresetValues(body.values) });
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
      const values = runPresetValues(body.values);
      if (!values.headset) delete preset.headset;
      if (!values.platform) delete preset.platform;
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
