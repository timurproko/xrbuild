// The new portable Run model: one ordered preset list per Run platform for the workspace, in config/run/portable-presets.json.
// Separate from the older Run presets, which this never reads, imports or changes. Nothing uses it before the runtime cutover.
import { randomUUID } from 'node:crypto';
import { HttpError } from './http.ts';
import { readPortableFile, replacePortableFile, type PortableFile } from './portable-run-files.ts';
import { isRunPlatform, plainList, plainRecord, pluginBlockId, portablePluginRegistry, PortableRunValueError, RUN_PLATFORMS, type PortablePluginRegistry } from './portable-run-plugins.ts';
import { parsePortableRunValues, type PortableRunValues, type RunPlatform } from './portable-run-values.ts';

export interface PortableRunPreset<P extends RunPlatform = RunPlatform> { id: string; name: string; values: PortableRunValues<P> }
export type PortableRunLists = { [P in RunPlatform]: PortableRunPreset<P>[] };
/** A detached snapshot. Its plugin blocks are stored data; nothing here admits them for running or shipping. */
export interface PortableRunLibrary { version: 1; revision: string; lists: PortableRunLists }
/** Edit values stay unknown until checked. `overwrite` replaces values only; `reorder` needs every id of the platform's list once. */
export type LibraryEdit =
  | { action: 'add'; name: unknown; values: unknown }
  | { action: 'overwrite'; id: string; values: unknown }
  | { action: 'rename'; id: string; name: unknown }
  | { action: 'delete'; id: string }
  | { action: 'reorder'; order: readonly string[] };

const MAX_PRESETS = 64, LIBRARY_BYTES = 256 * 1024;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}', GENERATION = new RegExp(`^${UUID}$`), PRESET_ID = new RegExp(`^r-${UUID}$`);
const NO_PLUGINS = portablePluginRegistry([]);

const invalid = (message: string): never => { throw new PortableRunValueError(message); };
/** Runs a check of supplied input: a refused value is the caller's error. */
function input<T>(check: () => T): T {
  try { return check(); } catch (error) { throw error instanceof PortableRunValueError ? new HttpError(400, error.message) : error; }
}
function platformOf<P extends RunPlatform>(platform: P): P {
  return isRunPlatform(platform) ? platform : invalid('Run platform is invalid');
}
function revisionOf(value: unknown, field: string): string {
  return typeof value === 'string' ? value : invalid(`${field} revision required`);
}
function presetId(value: unknown): string {
  return typeof value === 'string' && PRESET_ID.test(value) ? value : invalid('Run preset id is invalid');
}
function nameOf(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.length <= 40 && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(name) ? name : invalid('Preset name must contain 1 to 40 printable characters');
}
/** Stored bytes as a document, or a conflict that says which file to review and nothing about its contents. */
function decode<T>(file: PortableFile, bytes: Buffer, parse: (raw: Record<string, unknown>) => T, keys: string[]): T {
  try {
    const raw = plainRecord(JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)), 'Document', ['version', 'generation', ...keys]);
    if (raw.version !== 1 || typeof raw.generation !== 'string' || !GENERATION.test(raw.generation)) return invalid('Document version is unsupported');
    return parse(raw);
  } catch { throw new HttpError(409, `${file.label} cannot be read; review ${file.relative}`); }
}
/**
 * A new generation makes every commit's revision new, even when it restores earlier values. Compact, so the largest valid
 * payload on every platform still fits an app's working copy.
 */
const encode = (document: Record<string, unknown>) => Buffer.from(`${JSON.stringify({ version: 1, generation: randomUUID(), ...document })}\n`);

/** New or changed plugin blocks need their exact installed schema; a block equal to the one already in this entry stays as it is. */
function authorizePlugins(platform: RunPlatform, values: PortableRunValues, saved: PortableRunValues | undefined, registry: PortablePluginRegistry): void {
  const kept = new Set((saved?.plugins ?? []).map(block => JSON.stringify(block)));
  for (const block of values.plugins ?? []) if (!kept.has(JSON.stringify(block))) {
    const reason = registry.refusal(platform, block);
    if (reason) throw new HttpError(400, `Run plugin values are not accepted: ${reason}`);
  }
}

const libraryFile = (core: string, workspace: string): PortableFile => ({ core, workspace, relative: 'config/run/portable-presets.json', label: 'The portable Run preset library', limit: LIBRARY_BYTES });
function parseLists(raw: Record<string, unknown>): PortableRunLists {
  const source = plainRecord(raw.lists, 'Lists', RUN_PLATFORMS), ids = new Set<string>();
  const list = <P extends RunPlatform>(platform: P): PortableRunPreset<P>[] => {
    const names = new Set<string>();
    return plainList(source[platform], 'List', MAX_PRESETS).map(value => {
      const preset = plainRecord(value, 'Preset', ['id', 'name', 'values']), id = presetId(preset.id), name = nameOf(preset.name);
      if (ids.has(id) || names.has(name) || name !== preset.name) return invalid('Preset is duplicated or misnamed');
      ids.add(id); names.add(name);
      return { id, name, values: parsePortableRunValues(platform, preset.values) };
    });
  };
  return { browser: list('browser'), desktop: list('desktop'), headset: list('headset') };
}
const listsOf = (file: PortableFile, bytes: Buffer | null): PortableRunLists => bytes ? decode(file, bytes, parseLists, ['lists']) : { browser: [], desktop: [], headset: [] };

/** Every platform's presets in menu order. A missing library is empty and is not created. */
export async function readPortableRunLibrary(core: string, workspace: string): Promise<PortableRunLibrary> {
  const file = libraryFile(core, workspace), { bytes, revision } = await readPortableFile(file);
  return { version: 1, revision, lists: listsOf(file, bytes) };
}

type CheckedEdit = { name?: string; values?: PortableRunValues; id?: string; order?: string[] };
function checkEdit(platform: RunPlatform, edit: LibraryEdit): CheckedEdit {
  const keys = { add: ['name', 'values'], overwrite: ['id', 'values'], rename: ['id', 'name'], delete: ['id'], reorder: ['order'] };
  const { action } = plainRecord(edit, 'Run preset edit');
  if (typeof action !== 'string' || !Object.hasOwn(keys, action)) return invalid('Run preset action is invalid');
  const expected = keys[action as LibraryEdit['action']], source = plainRecord(edit, 'Run preset edit', ['action', ...expected]);
  return {
    ...(expected.includes('id') ? { id: presetId(source.id) } : {}),
    ...(expected.includes('name') ? { name: nameOf(source.name) } : {}),
    ...(expected.includes('values') ? { values: parsePortableRunValues(platform, source.values) } : {}),
    ...(expected.includes('order') ? { order: plainList(source.order, 'Order', MAX_PRESETS).map(presetId) } : {}),
  };
}
/** Applies one checked edit to one platform's list in place; returns the id of an added preset. */
function applyEdit(platform: RunPlatform, list: PortableRunPreset[], action: LibraryEdit['action'], edit: CheckedEdit, registry: PortablePluginRegistry): string | undefined {
  if (action === 'reorder') {
    const order = edit.order!, byId = new Map(list.map(preset => [preset.id, preset]));
    if (order.length !== list.length || new Set(order).size !== order.length || !order.every(id => byId.has(id))) throw new HttpError(400, 'Order must contain every preset of this platform exactly once');
    list.splice(0, list.length, ...order.map(id => byId.get(id)!));
    return;
  }
  const index = list.findIndex(preset => preset.id === edit.id), preset = list[index];
  if (action !== 'add' && !preset) throw new HttpError(404, 'Run preset is missing from this platform');
  if (edit.name !== undefined && list.some(other => other !== preset && other.name === edit.name)) throw new HttpError(400, 'Preset name is already used on this platform');
  if (edit.values) authorizePlugins(platform, edit.values, preset?.values, registry);
  if (action === 'add') {
    if (list.length >= MAX_PRESETS) throw new HttpError(400, `At most ${MAX_PRESETS} Run presets per platform`);
    const id = `r-${randomUUID()}`;
    list.push({ id, name: edit.name!, values: edit.values! });
    return id;
  }
  if (action === 'overwrite') preset.values = edit.values!;
  else if (action === 'rename') preset.name = edit.name!;
  else list.splice(index, 1);
}
/**
 * One edit of one platform's list against the current revision; other lists and every app's working copy stay as they are. Without
 * a registry no new or changed plugin value is accepted, while untouched blocks of unavailable owners are kept.
 */
export async function mutatePortableRunLibrary<P extends RunPlatform>(core: string, workspace: string, platform: P,
  revision: string, edit: LibraryEdit, registry: PortablePluginRegistry = NO_PLUGINS): Promise<PortableRunLibrary & { createdId?: string }> {
  const checked = input(() => { platformOf(platform); revisionOf(revision, 'Run preset library'); return checkEdit(platform, edit); });
  const file = libraryFile(core, workspace);
  let createdId: string | undefined, saved: PortableRunLists;
  const committed = await replacePortableFile([{ file, revision }], ([current]) => {
    const lists = listsOf(file, current);
    createdId = applyEdit(platform, lists[platform] as PortableRunPreset[], edit.action, checked, registry);
    const bytes = encode({ lists });
    saved = listsOf(file, bytes); // checked, and detached from the caller, before anything is written
    return bytes;
  });
  return { version: 1, revision: committed.revision, lists: saved!, ...(createdId ? { createdId } : {}) };
}
