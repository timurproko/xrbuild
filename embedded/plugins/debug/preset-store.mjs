// The workspace preset store: config/plugins/debug/presets.json, read with validation and written atomically
// (staged file, flush, rename) behind a revision check and a writer lock, so an interrupted save leaves the previous file
// readable and two browsers or panels cannot overwrite each other unnoticed.
//
// The store alone issues preset ids: `l-<epoch>-<number>`, from a counter written in the same save as the preset. An id is
// never issued twice, so a reference to a deleted preset can never come to mean another one, not even a preset of the same
// name or a restored built-in. Presets from a version 1 file keep the ids they have.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { addPreset, BUILTIN_IDS, BUILTIN_PRESETS, CUSTOM, defaultPresets, duplicatePreset, PRESETS_VERSION, renumberPresets, resetPresets, savePresetFrom, validatePresets } from './browser/presets.mjs';

export const PRESETS_FILE = 'presets.json';
const MAX_BYTES = 64 * 1024, LOCK_ATTEMPTS = 40, LOCK_WAIT_MS = 25;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const plain = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

export class PresetStoreError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const invalid = (reason) => { throw Object.assign(new Error(`Invalid debug presets: ${reason}`), { code: 'invalid-presets' }); };

/** The stored library: the document a page sees, plus what only the store may know and change. */
function parseLibrary(value) {
  if (!plain(value)) invalid('not an object');
  if (value.version === 1) {
    const document = validatePresets(value);
    return { document, allocator: null, templates: Object.fromEntries(document.presets.filter(p => BUILTIN_IDS.has(p.id)).map(p => [p.id, p.id])) };
  }
  const { allocator, templates, ...rest } = value, document = validatePresets(rest), ids = new Set(document.presets.map(p => p.id));
  if (!plain(allocator) || Object.keys(allocator).sort().join() !== 'epoch,next' || !/^[0-9a-f]{32}$/.test(allocator.epoch) || !Number.isSafeInteger(allocator.next) || allocator.next < 1) invalid('the id counter is damaged');
  if (!plain(templates) || Object.entries(templates).some(([key, id]) => !BUILTIN_IDS.has(key) || !ids.has(id)) || new Set(Object.values(templates)).size !== Object.keys(templates).length) invalid('the built-in presets are damaged');
  const issued = new RegExp(`^l-${allocator.epoch}-([0-9a-z]{12})$`);
  for (const id of ids) { const match = issued.exec(id); if (match && Number.parseInt(match[1], 36) >= allocator.next) invalid('the id counter is behind its presets'); }
  return { document, allocator: { ...allocator }, templates: { ...templates } };
}

/** dir: the plugin's user configuration folder. fileSystem: replaceable for tests (rename, open). */
export function createPresetStore(dir, fileSystem = fs) {
  const file = path.join(dir, PRESETS_FILE), lockFile = `${file}.lock`;
  let queue = Promise.resolve();
  const serial = (work) => { const next = queue.then(work, work); queue = next.catch(() => {}); return next; };

  async function readRaw() {
    const stat = await fs.lstat(file).catch((error) => { if (error.code === 'ENOENT') return null; throw error; });
    if (!stat) return null;
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) return { bytes: null, problem: 'The presets file is linked, not a file or too large; built-in presets are shown and the next save replaces it.' };
    return { bytes: await fs.readFile(file) };
  }
  /** `library` is null while nothing usable is stored: what is shown then is only a preview of the built-in presets. */
  async function readState() {
    const raw = await readRaw(), preview = { library: null, document: defaultPresets() };
    if (!raw) return { revision: 'missing', ...preview };
    if (!raw.bytes) return { revision: 'invalid', ...preview, problem: raw.problem };
    const revision = digest(raw.bytes);
    try {
      const library = parseLibrary(JSON.parse(raw.bytes.toString('utf8').replace(/^\uFEFF/, '')));
      return { revision, library, document: library.document };
    } catch (error) {
      return { revision, ...preview, problem: `The presets file could not be read (${error.message}); built-in presets are shown and the next save replaces it.` };
    }
  }
  /** { revision, document, stored, problem? }. `stored` false: the presets shown have no lasting ids yet. */
  const shown = ({ revision, document, library, problem }) => ({ revision, document, stored: !!library, ...(problem ? { problem } : {}) });

  async function lock() {
    await fs.mkdir(dir, { recursive: true });
    const token = randomUUID();
    for (let attempt = 1; ; attempt++) {
      try { await fs.writeFile(lockFile, token, { flag: 'wx', mode: 0o600 }); break; }
      catch (error) {
        if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
        if (attempt >= LOCK_ATTEMPTS) throw new PresetStoreError(409, `The Debug presets are locked by another writer. If it died, stop every panel of this workspace, remove ${PRESETS_FILE}.lock and try again.`);
        await new Promise(resolve => setTimeout(resolve, LOCK_WAIT_MS));
      }
    }
    const held = async () => (await fs.readFile(lockFile, 'utf8').catch(() => null)) === token;
    return { held, release: async () => { if (await held()) await fs.unlink(lockFile).catch(() => {}); } };
  }
  /**
   * One explicit change. `change` gets the library as stored, with a preview already turned into real presets, and a way to
   * issue ids; it returns the next document (and templates). `ids` in the answer says what the preview's presets are now.
   */
  async function commit(revision, change, { created } = {}) {
    const guard = await lock();
    try {
      const current = await readState();
      if (revision !== current.revision) throw new PresetStoreError(409, 'Debug presets changed elsewhere; reload and try again.');
      const allocator = { ...(current.library?.allocator ?? { epoch: randomBytes(16).toString('hex'), next: 1 }) };
      const issue = () => {
        if (allocator.next >= Number.MAX_SAFE_INTEGER) throw new PresetStoreError(409, 'No more Debug presets can be created in this library.');
        return `l-${allocator.epoch}-${(allocator.next++).toString(36).padStart(12, '0')}`;
      };
      const ids = current.library ? {} : Object.fromEntries(BUILTIN_PRESETS.map(p => [p.id, issue()]));
      const library = current.library ?? { document: renumberPresets(current.document, ids), templates: { ...ids } };
      const next = change({ document: library.document, templates: library.templates, ids, issue });
      const document = validatePresets(next.document), known = new Set(document.presets.map(p => p.id));
      const templates = Object.fromEntries(Object.entries(next.templates ?? library.templates).filter(([, id]) => known.has(id)));
      const { version: _version, ...content } = document;
      const text = `${JSON.stringify({ version: PRESETS_VERSION, allocator, templates, ...content }, null, 2)}\n`;
      if (Buffer.byteLength(text) > MAX_BYTES) throw new PresetStoreError(400, 'Debug presets exceed 64 KiB.');
      if (current.problem && current.revision !== 'invalid') await fs.copyFile(file, path.join(dir, 'presets.corrupt.json')).catch(() => {});
      const staged = path.join(dir, `presets-${randomUUID()}.tmp`);
      try {
        const handle = await fileSystem.open(staged, 'wx', 0o600);
        try { await handle.writeFile(text); await handle.sync(); } finally { await handle.close(); }
        if (!await guard.held() || (await readState()).revision !== current.revision) throw new PresetStoreError(409, 'Debug presets changed elsewhere; reload and try again.');
        await fileSystem.rename(staged, file);
      } finally {
        await fs.unlink(staged).catch((error) => { if (error.code !== 'ENOENT') throw error; });
      }
      return { ...shown(await readState()), ...(Object.keys(ids).length ? { ids } : {}), ...(created?.id ? { createdId: created.id } : {}) };
    } finally { await guard.release(); }
  }

  return {
    file,
    read: () => serial(async () => shown(await readState())),
    /** Edits, reorders or removes presets that exist. A document cannot bring in a preset: that is `create`. */
    write: (document, revision) => serial(async () => {
      const wanted = validatePresets(document);
      return commit(revision, ({ document: current, ids }) => {
        // A document sent by the menu can only reorder its rows, not change how apps compose the layouts.
        const next = renumberPresets({ ...wanted, layoutOrder: current.layoutOrder }, ids), known = new Set(current.presets.map(p => p.id));
        if (next.presets.some(p => !known.has(p.id))) throw new PresetStoreError(409, 'A preset that is not in the library cannot be saved back; create a new one.');
        return { document: next };
      });
    }),
    /** action: `add` (empty), `duplicate` (preset `source`) or `save` (the custom values or preset `source`), named `name`. */
    create: ({ revision, action, source, name }) => serial(async () => {
      if (!['add', 'duplicate', 'save'].includes(action) || typeof name !== 'string' || (action !== 'add' && typeof source !== 'string')) throw new PresetStoreError(400, 'Invalid request for a new preset.');
      const created = {};
      return commit(revision, ({ document, ids, issue }) => {
        const from = source === CUSTOM ? CUSTOM : ids[source] ?? source;
        if (action !== 'add' && from !== CUSTOM && !document.presets.some(p => p.id === from)) throw new PresetStoreError(409, 'The preset to copy no longer exists; reload and try again.');
        created.id = issue();
        try {
          return action === 'add' ? addPreset(document, created.id, name) : action === 'duplicate' ? duplicatePreset(document, from, created.id, name) : savePresetFrom(document, from, { newId: created.id, name });
        } catch (error) { throw error instanceof PresetStoreError ? error : new PresetStoreError(400, error.message); }
      }, { created });
    }),
    reset: (revision) => serial(() => commit(revision, ({ document, templates, issue }) => {
      try { return resetPresets(document, templates, issue); }
      catch (error) { throw error.code === 'preset-limit' ? new PresetStoreError(409, error.message) : error; }
    })),
    /** Turns the shown built-in presets into stored ones, so an app can refer to them. A stored library is left as it is. */
    initialize: (revision) => serial(async () => {
      const current = await readState();
      if (current.library && current.revision === revision) return shown(current);
      return commit(current.library ? null : revision, ({ document }) => ({ document }));
    }),
  };
}
