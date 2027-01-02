import fs from 'node:fs/promises';
import { RecordingLibrary, LibraryError, handsPlace } from './library.mjs';

/**
 * The takes a person can see: new ones in their user folder's `recordings/hands`, and the older flat `recordings`
 * folder of the workspace, read and edited in place. Both answer the one library interface playback and the routes use.
 */
export class RecordingLibraries {
  #owners = new Map();
  constructor({ workspace, userHome }, options = {}) {
    this.current = new RecordingLibrary(handsPlace(userHome), options);
    this.legacy = new RecordingLibrary(workspace, options);
  }
  #tag(entry, library) { this.#owners.set(entry.id, library); return { ...entry, origin: library === this.current ? 'user' : 'workspace' }; }
  /** The library that holds `id`: the user folder first, then the workspace's older folder. */
  async resolve(id) {
    const known = this.#owners.get(id);
    if (known && await fs.lstat(known.paths(id).meta).then(() => true, () => false)) return known;
    for (const library of [this.current, this.legacy]) {
      if (await fs.lstat(library.paths(id).meta).then(() => true, () => false)) { this.#owners.set(id, library); return library; }
    }
    throw new LibraryError('Recording no longer exists', 404);
  }
  paths(id, format) { return (this.#owners.get(id) ?? this.current).paths(id, format); }
  rawFile(entry) { return (this.#owners.get(entry.id) ?? this.current).rawFile(entry); }
  async entry(id) { const library = await this.resolve(id); return this.#tag(await library.entry(id), library); }
  async list() {
    const merged = [];
    for (const library of [this.current, this.legacy]) for (const entry of await library.list()) merged.push(this.#tag(entry, library));
    return merged.sort((a, b) => String(b.createdUtc ?? '').localeCompare(String(a.createdUtc ?? '')) || a.id.localeCompare(b.id));
  }
  async locked(work, create = false, id = null) { return (id ? await this.resolve(id) : this.current).locked(work, create, id); }
  async publishStill(work, id) { return (await this.resolve(id)).publishStill(work, id); }
  async edit(action, input) {
    const library = await this.resolve(input?.id);
    const result = await library.edit(action, input);
    return result.deleted ? result : this.#tag(result, library);
  }
}
