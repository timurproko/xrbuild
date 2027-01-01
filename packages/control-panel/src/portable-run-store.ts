// The new portable Run model: one ordered preset list per Run platform for the workspace, in config/run/portable-presets.json, and
// a separate working copy per app, in config/projects/<scope>/portable-run-working.json. Separate from the older Run presets and
// app choices, which this never reads or imports; the older preset file is only removed (retireOldRunPresets).
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { CatalogProject, ExtensionOrigin, ProjectCatalog } from './extension-catalog.ts';
import { BUILT_IN_RUN_PRESET_ID, builtInRunPreset, builtInRunPresets } from './portable-run-builtins.ts';
import { HttpError } from './http.ts';
import { canonicalFuturePath } from './plugin-artifacts.ts';
import { assertPlainDirectories, readPortableFile, replacePortableFile, retirePortableFile, type PortableFile, type Retirement } from './portable-run-files.ts';
import { isRunPlatform, plainList, plainRecord, pluginBlockId, portablePluginRegistry, PortableRunValueError, RUN_PLATFORMS, type PortablePluginRegistry } from './portable-run-plugins.ts';
import { parsePortableRunValues, type PortableRunValues, type RunPlatform } from './portable-run-values.ts';
import { liveId } from './projects.ts';

export interface PortableRunPreset<P extends RunPlatform = RunPlatform> {
  id: string; name: string; values: PortableRunValues<P>; builtIn?: true; workspaceOverride?: true;
}
export type PortableRunLists = { [P in RunPlatform]: PortableRunPreset<P>[] };
type RunOrder = Record<RunPlatform, string[]>;
type RunOverrides = Record<RunPlatform, Record<string, PortableRunValues>>;
/** A detached snapshot. The presentation order never changes which equal-valued preset wins a match. */
export interface PortableRunLibrary { version: 1; revision: string; lists: PortableRunLists; overrides: RunOverrides; order: RunOrder; matchOrder: RunOrder }
/** Edit values stay unknown until checked. `overwrite` replaces values only; `reorder` needs every id of the platform's list once. */
export type LibraryEdit =
  | { action: 'add'; name: unknown; values: unknown }
  | { action: 'overwrite'; id: string; values: unknown }
  | { action: 'rename'; id: string; name: unknown }
  | { action: 'delete' | 'restore'; id: string }
  | { action: 'reorder'; order: readonly string[] };

const MAX_PRESETS = 64, MAX_ORDER = MAX_PRESETS + 64, LIBRARY_BYTES = 256 * 1024;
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
/** An ordinary workspace preset has a different identity from a shipped row, even when it copies that row's values. */
function presetId(value: unknown): string {
  if (typeof value === 'string' && BUILT_IN_RUN_PRESET_ID.test(value)) return invalid('A built-in Run preset cannot be renamed or deleted');
  return typeof value === 'string' && PRESET_ID.test(value) ? value : invalid('Run preset id is invalid');
}
function anyPresetId(value: unknown): string {
  return typeof value === 'string' && BUILT_IN_RUN_PRESET_ID.test(value) ? value : presetId(value);
}
/** A stored name: 1 to 40 printable characters, as names were checked when they were saved. */
function storedNameOf(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.length <= 40 && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(name) ? name : invalid('Preset name must contain 1 to 40 printable characters');
}
/** A new or changed name also needs one visible character: whitespace, format characters and marks alone show nothing. */
function nameOf(value: unknown): string {
  const name = storedNameOf(value);
  return /[^\s\p{Z}\p{Cf}\p{M}]/u.test(name) ? name : invalid('Preset name must contain at least one visible character');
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
/** The presets of the version before this model: never read or imported, only removed while that is safe. */
export const retireOldRunPresets = (core: string, workspace: string): Promise<Retirement> =>
  retirePortableFile({ core, workspace, relative: 'config/run/presets.json', label: 'The old Run preset file', limit: 0 });
/** Retired launch preferences never select a browser. Only reads of saved Headset documents drop these two legacy keys. */
function parseSavedValues<P extends RunPlatform>(platform: P, raw: unknown): PortableRunValues<P> {
  if (platform !== 'headset') return parsePortableRunValues(platform, raw);
  const withoutLaunch = (value: unknown, field: string) => Object.fromEntries(Object.entries(plainRecord(value, field))
    .filter(([key]) => key !== 'runtime' && key !== 'browser'));
  const values = withoutLaunch(raw, 'Run values');
  if ('general' in values) values.general = withoutLaunch(values.general, 'Run general');
  return parsePortableRunValues(platform, values);
}
function parseLists(raw: Record<string, unknown>): PortableRunLists {
  const source = plainRecord(raw.lists, 'Lists', RUN_PLATFORMS), ids = new Set<string>();
  const list = <P extends RunPlatform>(platform: P): PortableRunPreset<P>[] => {
    const names = new Set<string>();
    return plainList(source[platform], 'List', MAX_PRESETS).map(value => {
      const preset = plainRecord(value, 'Preset', ['id', 'name', 'values']), id = presetId(preset.id), name = storedNameOf(preset.name);
      if (ids.has(id) || names.has(name) || name !== preset.name) return invalid('Preset is duplicated or misnamed');
      ids.add(id); names.add(name);
      return { id, name, values: parseSavedValues(platform, preset.values) };
    });
  };
  return { browser: list('browser'), desktop: list('desktop'), headset: list('headset') };
}
const platforms = <T>(get: (platform: RunPlatform) => T): Record<RunPlatform, T> => ({ browser: get('browser'), desktop: get('desktop'), headset: get('headset') });
function parseLibrary(raw: Record<string, unknown>) {
  const lists = parseLists(raw), orders = raw.order === undefined ? {} : plainRecord(raw.order, 'Orders', RUN_PLATFORMS);
  const order = platforms(platform => {
    const known = [...builtInRunPresets(platform), ...lists[platform]].map(preset => preset.id);
    const saved = orders[platform] === undefined ? [] : plainList(orders[platform], 'Order', MAX_ORDER).map(anyPresetId);
    if (new Set(saved).size !== saved.length) return invalid('The same Run preset appears twice in the order');
    // Unknown ids from removed built-ins drop out. Newly available presets follow the saved order.
    return [...saved.filter(id => known.includes(id)), ...known.filter(id => !saved.includes(id))];
  });
  const stored = raw.overrides === undefined ? {} : plainRecord(raw.overrides, 'Overrides', RUN_PLATFORMS);
  const overrides = platforms(platform => {
    const entries = stored[platform] === undefined ? [] : Object.entries(plainRecord(stored[platform], 'Preset overrides'));
    if (entries.length > MAX_ORDER) return invalid('Too many built-in Run preset overrides');
    const own: RunOverrides[RunPlatform] = {};
    // Keep well-formed overrides of retired ids without displaying them, in case a later version ships those ids again.
    for (const [id, value] of entries) {
      if (!BUILT_IN_RUN_PRESET_ID.test(id)) return invalid('Built-in Run preset id is invalid');
      own[id] = parseSavedValues(platform, value);
    }
    return own;
  });
  return { lists, order, overrides };
}
const libraryOf = (file: PortableFile, bytes: Buffer | null) => bytes ? decode(file, bytes, parseLibrary, ['lists', 'order', 'overrides'])
  : parseLibrary({ lists: { browser: [], desktop: [], headset: [] } });
function libraryView(revision: string, { lists, order, overrides }: ReturnType<typeof libraryOf>): PortableRunLibrary {
  const own = <P extends RunPlatform>(platform: P): PortableRunLists[P] => {
    const byId = new Map(lists[platform].map(preset => [preset.id, preset]));
    return order[platform].flatMap(id => byId.has(id) ? [byId.get(id)!] : []) as PortableRunLists[P];
  };
  return { version: 1, revision, lists: { browser: own('browser'), desktop: own('desktop'), headset: own('headset') }, order, overrides,
    matchOrder: platforms(platform => [...builtInRunPresets(platform), ...lists[platform]].map(preset => preset.id)) };
}

/** Every platform's workspace presets in menu order, plus the order of the complete menu. A read writes nothing. */
export async function readPortableRunLibrary(core: string, workspace: string): Promise<PortableRunLibrary> {
  const file = libraryFile(core, workspace), { bytes, revision } = await readPortableFile(file);
  return libraryView(revision, libraryOf(file, bytes));
}
function effectivePreset(preset: PortableRunPreset, overrides: RunOverrides[RunPlatform]): PortableRunPreset {
  const values = preset.builtIn ? overrides[preset.id] : undefined;
  return values === undefined ? preset : { ...preset, values, workspaceOverride: true };
}
export function portableRunPresets(library: PortableRunLibrary, platform: RunPlatform): PortableRunPreset[] {
  const byId = new Map<string, PortableRunPreset>([...builtInRunPresets(platform), ...library.lists[platform]].map(preset => [preset.id, preset]));
  return library.order[platform].map(id => effectivePreset(byId.get(id)!, library.overrides[platform]));
}

type CheckedEdit = { action: LibraryEdit['action']; name?: string; values?: PortableRunValues; id?: string; order?: string[] };
function checkEdit(platform: RunPlatform, edit: LibraryEdit): CheckedEdit {
  const keys = { add: ['name', 'values'], overwrite: ['id', 'values'], rename: ['id', 'name'], delete: ['id'], restore: ['id'], reorder: ['order'] };
  const { action } = plainRecord(edit, 'Run preset edit');
  if (typeof action !== 'string' || !Object.hasOwn(keys, action)) return invalid('Run preset action is invalid');
  const expected = keys[action as LibraryEdit['action']], source = plainRecord(edit, 'Run preset edit', ['action', ...expected]);
  return {
    action: action as LibraryEdit['action'],
    ...(expected.includes('id') ? { id: (action === 'overwrite' || action === 'restore' ? anyPresetId : presetId)(source.id) } : {}),
    ...(expected.includes('name') ? { name: nameOf(source.name) } : {}),
    ...(expected.includes('values') ? { values: parsePortableRunValues(platform, source.values) } : {}),
    ...(expected.includes('order') ? { order: plainList(source.order, 'Order', MAX_ORDER).map(anyPresetId) } : {}),
  };
}
/** Applies one checked edit to one platform's list in place; returns the id of an added preset. */
function applyEdit(platform: RunPlatform, list: PortableRunPreset[], edit: CheckedEdit, registry: PortablePluginRegistry): string | undefined {
  const { action } = edit;
  const index = list.findIndex(preset => preset.id === edit.id), preset = list[index];
  if (action !== 'add' && !preset) throw new HttpError(404, 'Run preset is missing from this platform');
  if (edit.name !== undefined && [...builtInRunPresets(platform), ...list].some(other => other !== preset && other.name === edit.name)) throw new HttpError(400, 'Preset name is already used on this platform');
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
  let createdId: string | undefined, saved: ReturnType<typeof libraryOf>;
  const committed = await replacePortableFile([{ file, revision }], ([current]) => {
    const { lists, order, overrides } = libraryOf(file, current);
    // The checked action, never the caller's object: it may change while this call waits for the lock.
    if (checked.action === 'reorder') {
      const next = checked.order!, known = new Set(order[platform]);
      if (next.length !== known.size || new Set(next).size !== next.length || !next.every(id => known.has(id))) throw new HttpError(400, 'Order must contain every preset of this platform exactly once');
      order[platform] = next;
    } else if (checked.action === 'restore' || checked.id && BUILT_IN_RUN_PRESET_ID.test(checked.id)) {
      const id = checked.id!, shipped = builtInRunPreset(platform, id), own = overrides[platform];
      if (!shipped) throw new HttpError(404, 'Built-in Run preset is missing from this platform');
      if (checked.action === 'restore') {
        if (!Object.hasOwn(own, id)) throw new HttpError(404, 'The Run preset has no workspace override');
        delete own[id];
      } else {
        authorizePlugins(platform, checked.values!, own[id] ?? shipped.values, registry);
        own[id] = checked.values!;
      }
    } else {
      createdId = applyEdit(platform, lists[platform] as PortableRunPreset[], checked, registry);
      if (createdId) order[platform].push(createdId);
      if (checked.action === 'delete') order[platform] = order[platform].filter(id => id !== checked.id);
    }
    const bytes = encode({ lists, order, ...(Object.values(overrides).some(own => Object.keys(own).length) ? { overrides } : {}) });
    saved = libraryOf(file, bytes); // checked, and detached from the caller, before anything is written
    return bytes;
  });
  return { ...libraryView(committed.revision, saved!), ...(createdId ? { createdId } : {}) };
}

// ---- App working copies ----
export interface PortableRunEntry<P extends RunPlatform = RunPlatform> {
  values: PortableRunValues<P>;
  /** The preset last applied, as a hint only: it selects nothing and may name a deleted preset. */
  previousPresetId?: string;
}
export type PortableRunEntries = { [P in RunPlatform]?: PortableRunEntry<P> };
export interface PortableRunWorkingCopy { version: 1; revision: string; entries: PortableRunEntries }
/** `write` replaces the platform's whole entry, so a hint that is left out is gone; `clear` removes the entry. */
export type WorkingEdit = { action: 'write'; values: unknown; previousPresetId?: string } | { action: 'clear' };
declare const checkedScope: unique symbol;
/** One app proven by the catalog; opaque, made only by `checkPortableRunAppScope`. Refresh it after the app's folder moves. */
export interface PortableRunAppScope { readonly [checkedScope]: true }

interface AppScope { core: string; projects: string; key: string; root: string; source: string; fingerprint: string }
const scopes = new WeakMap<object, AppScope>();
const WORKING_BYTES = 32 * 1024;
const sha256 = (tuple: string[]) => createHash('sha256').update(JSON.stringify(tuple)).digest('hex');
const sourceOf = ({ origin, project }: CatalogProject) => origin === 'bundled' ? project.productDir ?? project.dir : project.dir;

/** The folder or a parent is missing, or a file took a parent's place (ENOTDIR; Windows reports that as ENOENT). */
const GONE = ['ENOENT', 'ENOTDIR'];
/** The identity of the app's own folder: kept by a rename on its volume, not shared by another folder of that name. */
async function appFingerprint(root: string, source: string): Promise<string> {
  try {
    assertPlainDirectories(root, source);
    const { dev, ino, birthtimeNs } = await fs.lstat(source, { bigint: true });
    if (ino <= 0n || birthtimeNs <= 0n) throw new Error('No usable folder identity');
    return sha256(['portable-run-app/v1', `${dev}`, `${ino}`, `${birthtimeNs}`]);
  } catch (error) {
    // A folder the system refused to read for a moment (EPERM, EACCES, EBUSY) did not move: its code is the only trace of why.
    const code = (error as NodeJS.ErrnoException | null)?.code;
    if (typeof code === 'string' && !GONE.includes(code)) throw new HttpError(409, `The app folder could not be read (${code}); try again`);
    throw new HttpError(409, 'The app folder moved or cannot be identified; reload the projects');
  }
}
/**
 * Prove which app a working copy belongs to. `catalog` is the full current discovery of these roots, with its rejected candidates:
 * every app whose folder name is claimed twice in its origin is refused, whichever of them discovery listed under the plain key.
 */
export async function checkPortableRunAppScope(core: string, projects: string, selected: CatalogProject, catalog: ProjectCatalog): Promise<PortableRunAppScope> {
  const refuse = (message: string): never => { throw new HttpError(409, message); };
  if (!catalog.projects.includes(selected) || !Array.isArray(catalog.rejectedCandidates)) return refuse('The app is not in the current project catalog; reload the projects');
  const folderOf = (origin: ExtensionOrigin, folder: string) => `${origin}:${folder.toLowerCase()}`, keyOf = (entry: CatalogProject) => liveId(entry.key).toLowerCase();
  const source = path.resolve(sourceOf(selected)), key = keyOf(selected), folder = folderOf(selected.origin, path.basename(source));
  const claims = [...catalog.projects.map(entry => folderOf(entry.origin, path.basename(sourceOf(entry)))), ...catalog.rejectedCandidates.map(entry => folderOf(entry.origin, entry.folder))];
  if (claims.filter(claim => claim === folder).length !== 1 || catalog.projects.filter(entry => keyOf(entry) === key).length !== 1)
    return refuse('More than one project uses this folder name; rename or remove the others, then reload the projects');
  if (!selected.project.manifest || selected.project.errors.length) return refuse('The app needs a valid manifest');
  const canonicalCore = canonicalFuturePath(core), canonicalProjects = canonicalFuturePath(projects);
  const root = selected.origin === 'bundled' ? canonicalFuturePath(path.join(core, 'embedded')) : canonicalProjects, segments = path.relative(root, source).split(path.sep);
  if (key !== folder || canonicalFuturePath(selected.workspaceRoot) !== root || segments.length !== 3 || segments[0] !== 'projects' || segments.includes('..'))
    return refuse('The app does not belong to the selected projects; reload the projects');
  const scope = Object.freeze({}) as PortableRunAppScope;
  scopes.set(scope, { core: canonicalCore, projects: canonicalProjects, key, root, source, fingerprint: await appFingerprint(root, source) });
  return scope;
}
function scopeOf(app: PortableRunAppScope): AppScope {
  const scope = scopes.get(app);
  if (!scope) throw new HttpError(409, 'The app was not checked against the project catalog');
  return scope;
}
/** The document is addressed by the app's move-stable catalog key; its fingerprint decides who may use it. */
function workingFile(workspace: string, scope: AppScope): PortableFile {
  const hash = sha256(['portable-run-working/v1', scope.core, scope.projects, scope.key]).slice(0, 24);
  return { core: scope.core, workspace, relative: `config/projects/${hash}/portable-run-working.json`, label: 'The app\'s portable Run settings', limit: WORKING_BYTES, scope: [scope.fingerprint] };
}
/** A document a former folder of this name left: named, so it can be reviewed, and resettable from Settings. */
const replaced = (file: PortableFile, subject: string) => new HttpError(409,
  `${subject} to another app that used this name; review ${file.relative} in the workspace, or use Reset Run settings`, { reason: 'app-replaced', document: file.relative });
const assertCurrent = async (scope: AppScope) => {
  if (await appFingerprint(scope.root, scope.source) !== scope.fingerprint) throw new HttpError(409, 'The app folder was replaced; reload the projects');
};
interface RunDocument<T> { keys: readonly string[]; parse(raw: Record<string, unknown>): T }
/** Ownership is usable only after both the fingerprint and the entire stored value have been checked. */
function decodeOwned<T>(file: PortableFile, bytes: Buffer, { keys, parse }: RunDocument<T>): { owner: string; value: T } {
  return decode(file, bytes, raw => {
    if (typeof raw.appFingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(raw.appFingerprint)) return invalid('Owner is invalid');
    return { owner: raw.appFingerprint, value: parse(raw) };
  }, ['appFingerprint', ...keys]);
}
const WORKING_DOCUMENT: RunDocument<PortableRunEntries> = {
  keys: ['entries'],
  parse(raw) {
    const source = plainRecord(raw.entries, 'Entries', RUN_PLATFORMS);
    return Object.fromEntries(RUN_PLATFORMS.filter(platform => platform in source).map(platform => {
      const entry = plainRecord(source[platform], 'Entry', ['values', 'previousPresetId']);
      return [platform, { values: parseSavedValues(platform, entry.values), ...('previousPresetId' in entry ? { previousPresetId: anyPresetId(entry.previousPresetId) } : {}) }];
    })) as PortableRunEntries;
  },
};
function entriesOf(file: PortableFile, scope: AppScope, bytes: Buffer | null): PortableRunEntries {
  if (!bytes) return {};
  const { owner, value } = decodeOwned(file, bytes, WORKING_DOCUMENT);
  if (owner !== scope.fingerprint) throw replaced(file, 'These portable Run settings belong');
  return value;
}
/** Commits one change of one platform's entry; `sources` are locked first and rechecked with the destination. */
async function commitEntries(workspace: string, scope: AppScope, revision: string, sources: Array<{ file: PortableFile; revision: string }>, change: (entries: PortableRunEntries, sources: Array<Buffer | null>) => void): Promise<PortableRunWorkingCopy> {
  const file = workingFile(workspace, scope);
  let saved: PortableRunEntries;
  const committed = await replacePortableFile([...sources, { file, revision }], current => {
    const entries = entriesOf(file, scope, current.at(-1)!);
    change(entries, current);
    const bytes = encode({ appFingerprint: scope.fingerprint, entries });
    saved = entriesOf(file, scope, bytes);
    return bytes;
  }, () => assertCurrent(scope));
  return { version: 1, revision: committed.revision, entries: saved! };
}

/** The app's values per platform. An app without any reads as empty and nothing is created. */
export async function readPortableRunWorkingCopy(workspace: string, app: PortableRunAppScope): Promise<PortableRunWorkingCopy> {
  const scope = scopeOf(app), file = workingFile(workspace, scope);
  await assertCurrent(scope);
  const { bytes, revision } = await readPortableFile(file);
  return { version: 1, revision, entries: entriesOf(file, scope, bytes) };
}
/** Write or clear one platform's values; other platforms, apps and every named preset stay as they are. */
export async function writePortableRunWorkingCopy<P extends RunPlatform>(workspace: string, app: PortableRunAppScope,
  platform: P, revision: string, edit: WorkingEdit, registry: PortablePluginRegistry = NO_PLUGINS): Promise<PortableRunWorkingCopy> {
  const next = input((): PortableRunEntry | null => {
    platformOf(platform); revisionOf(revision, 'App Run settings');
    const { action } = plainRecord(edit, 'App Run edit');
    if (action === 'clear') { plainRecord(edit, 'App Run edit', ['action']); return null; }
    if (action !== 'write') return invalid('App Run action is invalid');
    const source = plainRecord(edit, 'App Run edit', ['action', 'values', 'previousPresetId']);
    return { values: parsePortableRunValues(platform, source.values), ...('previousPresetId' in source ? { previousPresetId: anyPresetId(source.previousPresetId) } : {}) };
  });
  return commitEntries(workspace, scopeOf(app), revision, [], entries => {
    const all = entries as Partial<Record<RunPlatform, PortableRunEntry>>, saved = all[platform];
    if (next) { authorizePlugins(platform, next.values, saved?.values, registry); all[platform] = next; return; }
    if (!saved) throw new HttpError(404, 'The app has no Run settings for this platform');
    delete all[platform];
  });
}
/**
 * Apply a saved preset: copy its values, as stored, to the same platform of this app. Both revisions must be current, and the library
 * stays locked until the copy is committed. This is the only way to store plugin blocks whose owner is unavailable, because they come
 * from the checked library and not from the caller; it does not admit them for running or shipping. Built-ins use the same
 * library revision because a workspace override may have changed since the row was shown.
 */
export async function copyPortableRunPresetToWorkingCopy<P extends RunPlatform>(workspace: string, app: PortableRunAppScope, platform: P,
  source: { presetId: string; libraryRevision: string }, workingRevision: string): Promise<PortableRunWorkingCopy> {
  const scope = scopeOf(app), from = input(() => {
    platformOf(platform); revisionOf(workingRevision, 'App Run settings');
    const { presetId: id, libraryRevision } = plainRecord(source, 'Run preset source', ['presetId', 'libraryRevision']);
    return { id: anyPresetId(id), revision: revisionOf(libraryRevision, 'Run preset library') };
  });
  const library = libraryFile(scope.core, workspace);
  return commitEntries(workspace, scope, workingRevision, [{ file: library, revision: from.revision }], (entries, [bytes]) => {
    const { lists, overrides } = libraryOf(library, bytes);
    const preset = builtInRunPreset(platform, from.id) ?? (lists[platform] as PortableRunPreset[]).find(entry => entry.id === from.id);
    if (!preset) throw new HttpError(404, 'Run preset is missing from this platform');
    (entries as Partial<Record<RunPlatform, PortableRunEntry>>)[platform] = { values: effectivePreset(preset, overrides[platform]).values, previousPresetId: preset.id };
  });
}

// ---- App-local companions ----
/** One small revisioned document beside the app's working copy: same address, same ownership check, never a preset value. */
export interface PortableRunCompanion<T> {
  read(): Promise<{ value: T | null; revision: string }>;
  replace(revision: string, value: T): Promise<{ value: T; revision: string }>;
}
/** A companion's file name and the parser used for both ordinary reads and Reset. */
export interface PortableRunCompanionFile<T extends object = object> extends RunDocument<T> { name: string; label: string }
const companionFile = (working: PortableFile, { name, label }: PortableRunCompanionFile): PortableFile =>
  ({ ...working, relative: working.relative.replace(/[^/]+$/, name), label, limit: 4096 });
/** A document of another folder that used this name is refused, not shown. */
export function portableRunCompanion<T extends object>(workspace: string, app: PortableRunAppScope, document: PortableRunCompanionFile<T>): PortableRunCompanion<T> {
  const scope = scopeOf(app), file = companionFile(workingFile(workspace, scope), document);
  const valueOf = (bytes: Buffer | null): T | null => {
    if (!bytes) return null;
    const { owner, value } = decodeOwned(file, bytes, document);
    if (owner !== scope.fingerprint) throw replaced(file, `${file.label} belongs`);
    return value;
  };
  return {
    async read() {
      await assertCurrent(scope);
      const { bytes, revision } = await readPortableFile(file);
      return { value: valueOf(bytes), revision };
    },
    async replace(revision, value) {
      let saved: T;
      const committed = await replacePortableFile([{ file, revision }], ([current]) => {
        valueOf(current); // another owner's or an unreadable document is never replaced
        const bytes = encode({ appFingerprint: scope.fingerprint, ...value });
        saved = valueOf(bytes)!;
        return bytes;
      }, () => assertCurrent(scope));
      return { value: saved!, revision: committed.revision };
    },
  };
}

// ---- Reset after a replaced folder ----
export interface PortableRunReset { reset: string[]; kept: Array<{ document: string; reason: string }> }
/**
 * Removes, each at the revision it was read with, exactly the app's Run documents that a former folder of this name owns: the
 * working copy and the named companions. Documents this folder owns, unreadable ones and the preset library are never touched;
 * an absent document reads as a new app's. Refused when there is nothing to reset.
 */
export async function resetReplacedPortableRunApp(workspace: string, app: PortableRunAppScope, companions: readonly PortableRunCompanionFile[]): Promise<PortableRunReset> {
  const scope = scopeOf(app), working = workingFile(workspace, scope);
  await assertCurrent(scope);
  const documents: Array<{ file: PortableFile; document: RunDocument<object> }> = [{ file: working, document: WORKING_DOCUMENT },
    ...companions.map(document => ({ file: companionFile(working, document), document }))];
  const result: PortableRunReset = { reset: [], kept: [] };
  for (const { file, document } of documents) {
    const keep = (error: unknown) => { result.kept.push({ document: file.relative, reason: error instanceof Error ? error.message : String(error) }); };
    let revision: string;
    try {
      const snapshot = await readPortableFile(file);
      if (!snapshot.bytes || decodeOwned(file, snapshot.bytes, document).owner === scope.fingerprint) continue;
      revision = snapshot.revision;
    } catch (error) { keep(error); continue; }
    const retired = await retirePortableFile(file, revision);
    if (retired.result === 'retired') result.reset.push(file.relative);
    else if (retired.result === 'kept') keep(retired.reason);
  }
  if (!result.reset.length) throw new HttpError(409, result.kept.length ? `Nothing was reset: ${result.kept[0].reason}` : 'These Run settings belong to this app; there is nothing to reset', result);
  return result;
}
