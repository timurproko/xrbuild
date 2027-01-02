import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { UUID, MAX_CLIP_BYTES } from './format.mjs';

/** The platforms a take can come from; a take without one is shown as Unknown. */
export const PLATFORMS = Object.freeze(['browser', 'desktop', 'station', 'headset']);
export const TAKE_EXTENSION = '.xrtake', TAKE_FORMAT = 'xrtake', LIBRARY_LOCK = '.library.lock';
export class LibraryError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const missing = e => { if (e.code === 'ENOENT') return null; throw e; };
const revision = bytes => createHash('sha256').update(bytes).digest('hex');
const DELETING = '.deleting-', BIG = { bigint: true };
const at = file => fs.lstat(file, BIG).catch(missing);
const sameFile = (a, b) => a && b && a.dev === b.dev && a.ino === b.ino;
const deleteConflict = () => new LibraryError('Interrupted Delete has conflicting files; they are left for investigation', 409);
export function deleteStages(id, names) {
  return names.filter(name => ['.json', TAKE_EXTENSION, '.meta.json'].some(ext => {
    const prefix = id + ext + DELETING;
    return name.startsWith(prefix) && UUID.test(name.slice(prefix.length));
  }));
}
async function directory(file, create = false) {
  const absolute = path.resolve(file), parts = absolute.slice(path.parse(absolute).root.length).split(path.sep);
  let current = path.parse(absolute).root;
  for (const part of parts) {
    current = path.join(current, part);
    let stat = await fs.lstat(current).catch(missing);
    if (!stat && create) { await fs.mkdir(current).catch(e => { if (e.code !== 'EEXIST') throw e; }); stat = await fs.lstat(current); }
    if (!stat) return false;
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new LibraryError('Recording storage must use ordinary directories');
  }
  return true;
}
async function fileInfo(file, max) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > max) throw new LibraryError('Recording file is linked, invalid or too large');
  return stat;
}
async function metadata(file) {
  const before = await fileInfo(file, 32768), handle = await fs.open(file, 'r');
  try {
    const after = await handle.stat();
    if (before.dev !== after.dev || before.ino !== after.ino || after.nlink !== 1 || after.size > 32768) throw new LibraryError('Recording metadata changed; retry', 409);
    const buffer = Buffer.alloc(32769); let size = 0;
    while (size < buffer.length) { const { bytesRead } = await handle.read(buffer, size, buffer.length - size, null); if (!bytesRead) break; size += bytesRead; }
    if (size > 32768) throw new LibraryError('Recording metadata exceeds its size bound', 413);
    const bytes = buffer.subarray(0, size);
    return { value: JSON.parse(bytes.toString('utf8')), revision: revision(bytes) };
  } finally { await handle.close(); }
}
function checked(value, id) {
  if (!value || value.version !== 1 || value.id !== id || typeof value.name !== 'string' || !value.name.trim() || value.name.length > 100 || /[\x00-\x1f]/.test(value.name) || !Number.isFinite(value.duration) || value.duration <= 0 || value.duration > 600 || !Number.isFinite(value.in) || !Number.isFinite(value.out) || value.in < 0 || value.in >= value.out || value.out > value.duration) throw new LibraryError('Invalid recording metadata');
  if(value.kinds!==undefined&&(!Array.isArray(value.kinds)||!value.kinds.length||value.kinds.length>16||new Set(value.kinds).size!==value.kinds.length||value.kinds.some(k=>!['hands','webxr-hands','mouse','keyboard'].includes(k))))throw new LibraryError('Invalid recording kind summary');
  if(value.platform!==undefined&&!PLATFORMS.includes(value.platform))throw new LibraryError('Invalid recording platform');
  if(value.format!==undefined&&value.format!==TAKE_FORMAT)throw new LibraryError('Invalid recording format');
  if(value.sha256!==undefined&&(value.format!==TAKE_FORMAT||typeof value.sha256!=='string'||!/^[0-9a-f]{64}$/.test(value.sha256)))throw new LibraryError('Invalid recording digest');
  return value;
}
/** Where new Hands takes are kept, under the person's own user folder: `<home>/recordings/hands`. */
export const handsPlace = home => ({ home, folder: path.join('recordings', 'hands') });
/** A plain home keeps the older flat `<home>/recordings`; a place from `handsPlace` names its own folder. */
export const libraryRoot = place => typeof place === 'string' ? path.join(path.resolve(place), 'recordings') : path.join(path.resolve(place.home), place.folder);
const stillAndDelete = new Map();
export class RecordingLibrary {
  #sidecarOperations = new Map();
  constructor(home, { active = () => null } = {}) { this.root = libraryRoot(home); this.active = active; }
  #withSidecar(file, operation) {
    // Windows refuses replacement while our inventory has the destination open. Queue only I/O for that sidecar.
    const work = (this.#sidecarOperations.get(file) ?? Promise.resolve()).then(operation, operation);
    this.#sidecarOperations.set(file, work);
    return work.finally(() => { if (this.#sidecarOperations.get(file) === work) this.#sidecarOperations.delete(file); });
  }
  serializeStillAndDelete(operation) {
    const work = (stillAndDelete.get(this.root) ?? Promise.resolve()).then(operation), queued = work.catch(() => {});
    stillAndDelete.set(this.root, queued);
    void queued.then(() => { if (stillAndDelete.get(this.root) === queued) stillAndDelete.delete(this.root); });
    return work;
  }
  /** A thumbnail in this panel must not make a confirmed Delete lose the library lock. Other holders still refuse it. */
  publishStill(work, id) { return this.serializeStillAndDelete(() => this.locked(work, false, id)); }
  /** `format` is what the take's own metadata says it was committed as; without one the take is the JSON file older versions wrote. */
  paths(id, format) {
    if (typeof id !== 'string' || !UUID.test(id)) throw new LibraryError('Invalid recording ID');
    const json = path.join(this.root, `${id}.json`), take = path.join(this.root, `${id}${TAKE_EXTENSION}`);
    return { raw: format === TAKE_FORMAT ? take : json, json, take, meta: path.join(this.root, `${id}.meta.json`) };
  }
  /** The file a listed take is stored in. */
  rawFile(entry) { return this.paths(entry.id, entry.format).raw; }
  async ensure(create = false) { return directory(this.root, create); }
  async entry(id) {
    const files = this.paths(id);
    if (!await this.ensure()) throw new LibraryError('Recording no longer exists', 404);
    const state = await this.#withSidecar(files.meta, () => metadata(files.meta)), value = checked(state.value, id);
    await fileInfo(this.paths(id, value.format).raw, MAX_CLIP_BYTES);
    return { ...value, revision: state.revision };
  }
  async list() {
    // Retry a changing snapshot first; an interrupted Delete can leave one entry missing indefinitely.
    // Never accept a still-linked or invalid file.
    for (let attempt = 0; ; attempt++) {
      try { return await this.inventory(attempt === 2); }
      catch (error) {
        const changing = error.code === 'ENOENT' || error instanceof LibraryError && ['Recording metadata changed; retry', 'Recording file is linked, invalid or too large'].includes(error.message);
        if (!changing || attempt === 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
    }
  }
  async inventory(skipMissing = false) {
    if (!await this.ensure()) return [];
    const result = [], iterator = await fs.opendir(this.root);
    let count = 0, sidecars = 0;
    for await (const item of iterator) {
      if (++count > 4000) throw new LibraryError('Recording inventory exceeds its bound; review storage', 413);
      if (!item.name.endsWith('.meta.json')) continue;
      const id = item.name.slice(0, -10);
      if (!UUID.test(id)) continue;
      if (++sidecars > 1000) throw new LibraryError('Recording library exceeds 1000 items', 413);
      // An older take saved without createdUtc is listed with fileUtc, when its file was last written, so it can still be
      // dated. Only the list adds it: an edit writes entry() back, and must not store a time that was never recorded.
      try {
        const value = await this.entry(id);
        result.push(value.createdUtc ? value : { ...value, fileUtc: (await fs.lstat(this.rawFile(value))).mtime.toISOString() });
      } catch (error) { if (!skipMissing || error.code !== 'ENOENT') throw error; }
    }
    return result.sort((a, b) => String(b.createdUtc ?? '').localeCompare(String(a.createdUtc ?? '')) || a.id.localeCompare(b.id));
  }
  /** `id` is the take the work is on. The lock names it and this process, so explicit recovery of that take can release a lock whose holder ended inside the work. */
  async locked(work, create = false, id = null, deleteToken = null) {
    if (id !== null) this.paths(id);
    if (!await this.ensure(create)) throw new LibraryError('Recording no longer exists', 404);
    const file = path.join(this.root, LIBRARY_LOCK);
    const handle = await fs.open(file, 'wx').catch(e => { if (e.code === 'EEXIST') throw new LibraryError('Recording library is busy; retry', 409); throw e; });
    try {
      await handle.writeFile(JSON.stringify({ version: 1, id, owner: { pid: process.pid, startedAt: new Date(performance.timeOrigin).toISOString(), host: os.hostname() }, ...(deleteToken ? { deleteToken } : {}) }));
      return await work();
    } finally { await handle.close(); await fs.unlink(file); }
  }
  /** `beforeLink`, when given, runs after the metadata is staged and synced and right before a new one is linked into place; a throw there leaves no metadata. */
  async writeMeta(id, value, replace, beforeLink) {
    checked(value,id);
    const { meta } = this.paths(id), temp = `${meta}.partial-${randomUUID()}`;
    const handle = await fs.open(temp, 'wx');
    try { await handle.writeFile(JSON.stringify(checked(value, id), null, 2) + '\n'); await handle.sync(); }
    finally { await handle.close(); }
    try {
      if (replace) await this.#withSidecar(meta, () => fs.rename(temp, meta));
      else { await beforeLink?.(); await fs.link(temp, meta); await fs.unlink(temp); }
    } catch (error) { await fs.rm(temp, { force: true }); throw error; }
  }
  /** Only the capture writer calls this after publishing a validated raw file. */
  async commit(value) {
    const { raw } = this.paths(value.id, value.format);
    return this.locked(async () => {
      await fileInfo(raw, MAX_CLIP_BYTES);
      await this.writeMeta(value.id, value, false);
      return this.entry(value.id);
    }, true, value.id);
  }
  async edit(action, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new LibraryError('Recording operation requires an ID and revision');
    const deleteToken = action === 'delete' ? randomUUID() : null;
    const edit = () => this.locked(async () => {
      if (this.active() === input.id) throw new LibraryError('Finish this recording operation before changing the file', 409);
      const current = await this.entry(input.id);
      if (input.revision !== current.revision) throw new LibraryError('Recording changed; reload before editing', 409);
      const files = this.paths(current.id, current.format), value = { ...current }; delete value.revision;
      if (action === 'rename') {
        if (typeof input.name !== 'string' || input.name.length > 100 || /[\x00-\x1f]/.test(input.name)) throw new LibraryError('Name must contain at most 100 characters');
        if (!input.name.trim()) return current;
        value.name = input.name.trim();
      } else if (action === 'range') { value.in = input.in; value.out = input.out; checked(value, value.id); }
      else if (action === 'delete') {
        const suffix = DELETING + deleteToken, raw = files.raw + suffix, meta = files.meta + suffix;
        // The saved still and a journal that is provably redundant go with the take. They go first, so a failure leaves the
        // take whole to retry, and the still's publication takes this same lock, so none can appear after. A journal that is
        // live, under recovery, recovered or unverified is left as it is: it may be the only evidence of a take.
        await fs.rm(files.raw.replace(/\.(json|xrtake)$/, '.still.json'), { force: true });
        const { removeVerifiedJournal } = await import('./take-still.mjs');
        await removeVerifiedJournal(this.root, current.id, { raw: files.raw });
        await fs.rename(files.raw, raw);
        try { await fs.rename(files.meta, meta); } catch (error) { await fs.rename(raw, files.raw); throw error; }
        await fs.unlink(raw); await fs.unlink(meta);
        return { deleted: current.id };
      } else throw new LibraryError('Unknown recording operation');
      await this.writeMeta(value.id, value, true);
      return this.entry(value.id);
    }, false, input.id, deleteToken);
    return action === 'delete' ? this.serializeStillAndDelete(edit) : edit();
  }
  /** Only called under the named, ended holder's lock. The metadata rename is the Delete commit. */
  async reconcileDelete(id, names, token, checkLock) {
    if (token !== undefined && (typeof token !== 'string' || !UUID.test(token))) throw deleteConflict();
    const stages = deleteStages(id, names), tokens = new Set(stages.map(name => name.slice(-36)));
    if (tokens.size > 1 || (token !== undefined && tokens.size && !tokens.has(token))) throw deleteConflict();
    const canonical = this.paths(id), visible = await at(canonical.meta);
    if (!stages.length) {
      if (token === undefined) return null;
      if (visible) return this.entry(id);
      if (await at(canonical.json) || await at(canonical.take)) throw deleteConflict();
      return { id, deleted: true };
    }
    const suffix = DELETING + [...tokens][0], stagedMeta = canonical.meta + suffix;
    const finishing = stages.includes(path.basename(stagedMeta)), meta = finishing ? stagedMeta : canonical.meta;
    if (finishing ? visible : !visible) throw deleteConflict();
    const boundMeta = await at(meta), { value } = await metadata(meta);
    checked(value, id);
    const { raw } = this.paths(id, value.format), staged = raw + suffix;
    if (stages.some(name => name !== path.basename(staged) && name !== path.basename(stagedMeta))) throw deleteConflict();
    const stagedRaw = await at(staged), liveRaw = await at(raw);
    if ((!finishing && !stagedRaw) || (liveRaw && (finishing || !sameFile(stagedRaw, liveRaw) || stagedRaw.nlink !== 2n))) throw deleteConflict();
    if (stagedRaw && !liveRaw) {
      const { openRecording } = await import('./input-reader.mjs'), reader = await openRecording(staged);
      try { if (reader.header.id !== id || (value.sha256 && reader.hash !== value.sha256)) throw deleteConflict(); }
      finally { await reader.close(); }
    }
    await checkLock();
    const metaNow = await at(meta);
    if (!sameFile(boundMeta, metaNow) || metaNow.ctimeNs !== boundMeta.ctimeNs || (finishing && await at(canonical.meta))) throw deleteConflict();
    if (stagedRaw) {
      const now = await at(staged);
      if (!sameFile(stagedRaw, now) || now.ctimeNs !== stagedRaw.ctimeNs) throw deleteConflict();
      // Linking does not overwrite a file that arrived at the original name. If recovery ended after linking,
      // the two names must still be the two links to that exact inode.
      if (!finishing && !liveRaw) await fs.link(staged, raw);
      else if ((liveRaw && !sameFile(liveRaw, await at(raw))) || (finishing && await at(raw))) throw deleteConflict();
      await fs.unlink(staged);
    }
    if (!finishing) return this.entry(id);
    await fs.unlink(stagedMeta);
    return { id, deleted: true };
  }
}
