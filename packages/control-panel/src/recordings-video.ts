// Videos of a running app: where they are kept and what is known about each. They live in the person's own user profile
// (`.xrbuild/recordings/video/<app>/<id>.mp4` with `<id>.json` beside it), never in a workspace, so a clip is never
// committed by accident. A record is written when the clip starts, marked `recording` and naming the process that writes it;
// whatever finishes it (the host's answer, the run ending, the panel restarting) links one outcome file beside it, `complete` or
// `partial` with the reason, which stands in its place. The reservation stays as the clip's owner token. Reading never changes a
// file: only `finish` and the recovery of a clip whose writer is gone do.
import fs from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { isScreenshotPlatform, screenshotId, userProfileRoot, type ScreenshotLayout, type ScreenshotPlatform } from './screenshots.ts';
import { inspectFragments, type Fragments } from './mp4.ts';
import { readProcessStart } from './process-start.ts';

export type VideoState = 'recording' | 'complete' | 'partial';
export interface VideoRecord {
  id: string;
  app: string;
  appName: string;
  platform: ScreenshotPlatform;
  /** `sbs`: both eyes side by side in every frame of one timeline, left eye first. */
  layout: ScreenshotLayout;
  /** The picture's own size; a stereo clip is both eyes wide. */
  width: number;
  height: number;
  takenAt: number;
  file: string;
  durationMs: number;
  state: VideoState;
  /** Frames the host had to leave out while recording because the encoder was busy. */
  dropped?: number;
  /** Why a partial clip ends where it does. */
  reason?: string;
  /** The process that writes a clip still marked `recording`: its id and its start time, since an id is reused. */
  owner?: number;
  ownerStart?: number;
  /** Where the last whole fragment ends: the clip plays up to here, and anything after it is a cut-short fragment that is never served. */
  playableBytes?: number;
  /** The device and file number of the empty file the panel created for this clip, read from the handle it was created through: a file at the name that is not it is not the clip. */
  fileId?: string;
  /** Written with the reservation and again in the outcome: an outcome whose token is not the reservation's belongs to another clip. */
  token?: string;
}

const ID = /^[0-9]{8}-[0-9]{6}-[a-z]+-[0-9a-f]{4}$/;
const STAGED = 'eye.mp4';
const LEASE = 'lease';
/** The one published outcome of a clip: created exclusively, so whoever ends the clip first decides it for everyone. */
const ENDED = '.final.json';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const APP = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; } };

export class VideoStore {
  readonly videoRoot: string;
  /** Which app folder holds each known clip, so a thumbnail or a seek reads one record and never the whole library. */
  private readonly where = new Map<string, string>();
  /** The token of each staging folder this store made, so only its own exports are read or removed. */
  private readonly leases = new Map<string, string>();
  /** The reserved file, held open for reading until its clip ends, so its device and file number cannot be reused while the host is handed it. */
  private readonly pins = new Map<string, FileHandle>();
  private readonly processStart: (pid: number) => Promise<number | null>;
  constructor(userRoot: string = userProfileRoot(), processStart: (pid: number) => Promise<number | null> = readProcessStart) { this.processStart = processStart; this.videoRoot = path.join(path.resolve(userRoot), 'recordings', 'video'); }

  private appDir(app: string): string {
    if (!APP.test(app)) throw new Error(`not an app folder name: ${app}`);
    return path.join(this.videoRoot, app);
  }
  /** Where eye exports are staged: beside the library, in the user's own folder, never in the shared temp folder. */
  get exportRoot(): string { return path.join(path.dirname(this.videoRoot), '.export'); }
  /**
   * Reserves a private folder for one export, created exclusively before anything else happens, and returns the file name inside
   * it that the exporter writes. A name that is already taken is never reused, and nothing planted is ever written through.
   */
  async exportPath(): Promise<string> {
    await this.ensureDirectory(this.exportRoot, this.libraryBase);
    const directory = path.join(this.exportRoot, randomUUID()), token = randomUUID();
    await fs.mkdir(directory);
    // The lease names this store's own export: a folder it did not stage, or one that was replaced since, is never read or removed.
    await fs.writeFile(path.join(directory, LEASE), token, { flag: 'wx' });
    this.leases.set(directory, token);
    return path.join(directory, STAGED);
  }
  /** The staged file of `exportPath` once it is known to be a regular file in a real staging folder of the library: reading and sending go through it. */
  async stagedFile(file: string): Promise<string> {
    await this.leasedFolder(file);
    return this.regularFile(file);
  }
  /** Removes a staged export once its writer has ended; the caller has waited for that. A path that is not one this store staged is refused and left alone. */
  async releaseExport(file: string): Promise<void> {
    if (!file) return;
    let directory: string;
    try { directory = await this.leasedFolder(file); } catch { return; }
    this.leases.delete(directory);
    await fs.rm(directory, { recursive: true, force: true });
  }
  /** The staging folder of `file` once the whole chain above it is real folders and its lease is this store's own. */
  private async leasedFolder(file: string): Promise<string> {
    const directory = this.stagingFolder(file), token = this.leases.get(directory);
    await this.realDirectory(this.libraryBase);
    await this.realDirectory(path.dirname(this.videoRoot));
    await this.realDirectory(this.exportRoot);
    await this.realDirectory(directory);
    if (!token || await fs.readFile(await this.regularFile(path.join(directory, LEASE)), 'utf8') !== token) throw new Error('That is not an export this store staged.');
    return directory;
  }
  private stagingFolder(file: string): string {
    const directory = path.dirname(file);
    if (path.basename(file) !== STAGED || path.dirname(directory) !== this.exportRoot || !UUID.test(path.basename(directory))) throw new Error('That is not a staged export.');
    return directory;
  }
  filePath(record: Pick<VideoRecord, 'app' | 'file'>): string { return path.join(this.appDir(record.app), record.file); }
  private sidecar(app: string, id: string): string { return path.join(this.appDir(app), `${id}.json`); }
  private ended(app: string, id: string): string { return path.join(this.appDir(app), `${id}${ENDED}`); }

  /** A real directory of the library: a link, however it points, is never followed out of it. */
  private async realDirectory(directory: string): Promise<void> {
    const stats = await fs.lstat(directory);
    if (!stats.isDirectory()) throw new Error('The video library holds a link where a folder belongs.');
  }
  /** Makes `directory` one level at a time, checking each level before it is entered, so a link planted at any ancestor is refused before anything is created through it. */
  private async ensureDirectory(directory: string, below: string): Promise<void> {
    await fs.mkdir(below, { recursive: true });
    await this.realDirectory(below);
    let current = below;
    for (const part of path.relative(below, directory).split(path.sep).filter(Boolean)) {
      current = path.join(current, part);
      const stats = await fs.lstat(current).catch(() => null);
      if (!stats) await fs.mkdir(current).catch(error => { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; });
      await this.realDirectory(current);
    }
  }
  private get libraryBase(): string { return path.dirname(path.dirname(this.videoRoot)); }
  private async library(app: string): Promise<string> {
    const directory = this.appDir(app);
    await this.ensureDirectory(directory, this.libraryBase);
    return directory;
  }
  /** The library's own folders, from the recordings folder down: each is checked before anything inside is read, written or removed. */
  private async realRoot(): Promise<void> {
    await this.realDirectory(this.libraryBase);
    await this.realDirectory(path.dirname(this.videoRoot));
    await this.realDirectory(this.videoRoot);
  }
  private async regularFile(file: string): Promise<string> {
    const stats = await fs.lstat(file);
    if (!stats.isFile()) throw new Error('That video is not a regular file.');
    return file;
  }
  /** The clip's file once it is known to be a regular file in a real folder of the library; reading, serving and exporting go through it. */
  async readablePath(record: Pick<VideoRecord, 'app' | 'file'>): Promise<string> {
    await this.realRoot();
    await this.realDirectory(this.appDir(record.app));
    return this.regularFile(this.filePath(record));
  }

  /** Reserves a clip: its record is written at once, so a clip the panel never finished is found and kept next time. An id that is already taken is never reused. */
  async begin(entry: { app: string; appName: string; platform: ScreenshotPlatform; layout: ScreenshotLayout; width: number; height: number; takenAt?: number; owner?: number; ownerStart?: number }): Promise<VideoRecord> {
    const directory = await this.library(entry.app);
    const takenAt = entry.takenAt ?? Date.now();
    for (let attempt = 0; attempt < 8; attempt++) {
      const id = screenshotId(entry.platform, new Date(takenAt));
      const record: VideoRecord = { id, app: entry.app, appName: entry.appName, platform: entry.platform, layout: entry.layout, width: entry.width, height: entry.height, takenAt, file: `${id}.mp4`, durationMs: 0, state: 'recording', token: randomUUID(), owner: entry.owner ?? process.pid, ...(entry.ownerStart ? { ownerStart: entry.ownerStart } : {}) };
      // The empty file is created here, exclusively, and handed to the host to adopt: the name is the panel's from this line on.
      const media = path.join(directory, record.file);
      let created: FileHandle;
      try { created = await fs.open(media, 'wx'); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue; throw error; }
      // The host opens the file without sharing write access, so the creating handle goes and a read-only one stays. The pin is opened while
      // the creating handle is still held and must be the same file; a file that fails that check is not ours, and is never removed.
      let pin: FileHandle | undefined;
      try {
        record.fileId = await this.handleId(created);
        pin = await fs.open(media, 'r');
        if (await this.handleId(pin) !== record.fileId) throw new Error('The reserved video file was replaced.');
      } catch (error) { await created.close().catch(() => {}); await pin?.close().catch(() => {}); throw error; }
      await created.close();
      this.pins.set(record.id, pin);
      let stored = false;
      try { stored = await this.write(record); } finally { if (!stored) await this.removeEmpty(record); }
      if (stored) return record;
    }
    throw new Error('A free video name could not be found.');
  }

  /** The file an open handle is: its device and file number, in the form the host reads from its own handle. */
  private async handleId(handle: FileHandle): Promise<string> {
    const stats = await handle.stat({ bigint: true });
    if (!stats.isFile()) throw new Error('That video is not a regular file.');
    return `${stats.dev}:${stats.ino}`;
  }
  /**
   * Opens the clip's file for reading and checks the handle, not the path, to be the reserved file. Fails with ENOENT when the name holds
   * nothing, with `NOTCLIP` when it holds another file, and with what the system said when that cannot be told; nothing is touched.
   */
  async openClip(record: Pick<VideoRecord, 'app' | 'file' | 'fileId'>): Promise<FileHandle> {
    const handle = await fs.open(await this.readablePath(record), 'r');
    try {
      if (!record.fileId || await this.handleId(handle) !== record.fileId) throw Object.assign(new Error('That file is not the one reserved for this video.'), { code: 'NOTCLIP' });
      return handle;
    } catch (error) { await handle.close(); throw error; }
  }
  private async unpin(id: string): Promise<void> {
    const pin = this.pins.get(id);
    this.pins.delete(id);
    await pin?.close().catch(() => {});
  }

  /** Links the record into place under a temporary name of its own; false when a record already holds the id. */
  private async write(record: VideoRecord): Promise<boolean> {
    await this.library(record.app);
    const temporary = `${this.sidecar(record.app, record.id)}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(record, null, 2), { flag: 'wx' });
      try { await fs.link(temporary, this.sidecar(record.app, record.id)); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false; throw error; }
    } finally { await fs.rm(temporary, { force: true }); }
    this.where.set(record.id, record.app);
    return true;
  }

  /** When `pid` started, for naming a clip's writer in its record. */
  startOf(pid: number): Promise<number | null> { return this.processStart(pid); }

  /** Whether the process that writes a clip still runs: its id and its start time must both match, since an id is reused. */
  private async writing(record: Pick<VideoRecord, 'owner' | 'ownerStart'>): Promise<boolean> {
    if (record.owner === undefined || !alive(record.owner)) return false;
    if (record.ownerStart === undefined) return true;
    const start = await this.processStart(record.owner);
    return start === null || start === record.ownerStart;
  }

  /**
   * Ends a clip by what its file holds: one whole fragment or more keeps it, none removes it. It is `complete` unless a reason
   * says why it ends early. The host's answer adds only that reason and its drop count; width, height, length and eye layout
   * are read from the file. The record is published once, exclusively: a clip already ended by anyone is returned as it is,
   * so every finisher, however it interleaves with another or with a delete, returns the one record.
   */
  async finish(record: VideoRecord, outcome: { dropped?: number; reason?: string }): Promise<VideoRecord | null> {
    const kept = await this.readRecord(record.app, record.id);
    if (!kept) return null;
    // An id deleted and taken again is another clip: a finisher of the first one never ends or returns it.
    if (kept.token !== record.token) return null;
    if (kept.state !== 'recording') return kept;
    // Whatever ends here ends the pin too: the writer is gone, so the file's number can no longer be handed on.
    await this.unpin(kept.id);
    // The file is read through the handle that was checked to be the reserved one. A name that holds nothing, or another file, ends
    // the reservation alone and touches no file; bytes this panel cannot tell are kept for the next recovery and never listed.
    let handle: FileHandle;
    try { handle = await this.openClip(kept); } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'NOTCLIP') await this.dropReservation(kept);
      return null;
    }
    let found: Fragments | null;
    try { found = await inspectFragments(handle); } catch (error) {
      // Bytes that cannot be read decide nothing; a header that is not one this panel reads is no clip of this panel's.
      if ((error as NodeJS.ErrnoException).code) return null;
      await this.dropReservation(kept);
      return null;
    } finally { await handle.close(); }
    if (!found || found.fragments === 0) { await (!found || found.empty ? this.remove(kept) : this.dropReservation(kept)); return null; }
    const done: VideoRecord = { ...kept, layout: found.stereo ? 'sbs' : 'single', durationMs: Math.round(found.durationMs), width: found.width, height: found.height, state: outcome.reason ? 'partial' : 'complete', playableBytes: found.indexEnd };
    delete done.owner;
    delete done.ownerStart;
    if (outcome.dropped) done.dropped = outcome.dropped;
    if (outcome.reason) done.reason = outcome.reason; else delete done.reason;
    return this.publish(done);
  }

  /** Publishes a clip's outcome unless one is already published, and returns whichever stands. A clip deleted meanwhile leaves nothing behind. */
  private async publish(record: VideoRecord): Promise<VideoRecord | null> {
    await this.library(record.app);
    const temporary = `${this.ended(record.app, record.id)}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(record, null, 2), { flag: 'wx' });
      try { await fs.link(temporary, this.ended(record.app, record.id)); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') { const standing = await this.readRecord(record.app, record.id); return standing?.token === record.token ? standing : null; }
        throw error;
      }
    } finally { await fs.rm(temporary, { force: true }); }
    // The outcome stands only beside the reservation that issued its token. A reservation that is gone or another one's means the clip
    // was deleted meanwhile, and only this outcome is taken back; one that cannot be read decides nothing, and nothing is announced.
    const reservation = await this.reservation(record.app, record.id);
    if (reservation === 'missing' || (reservation !== 'unreadable' && reservation.token !== record.token)) { await fs.rm(this.ended(record.app, record.id), { force: true }); return null; }
    if (reservation === 'unreadable') return null;
    // The media is checked once more beside the reservation: success is announced only for a file that is still the reserved one.
    try { await (await this.openClip(record)).close(); return record; } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'NOTCLIP') await fs.rm(this.ended(record.app, record.id), { force: true });
      return null;
    }
  }

  /** The clip's reservation: the owner token every outcome, deletion and recovery is checked against. */
  private async reservation(app: string, id: string): Promise<VideoRecord | 'missing' | 'unreadable'> {
    try { return JSON.parse(await fs.readFile(await this.regularFile(this.sidecar(app, id)), 'utf8')) as VideoRecord; } catch (error) { return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unreadable'; }
  }

  private async readRecord(app: string, id: string): Promise<VideoRecord | null> {
    try {
      // A cached app folder is trusted no further than a scanned one: its ancestry is checked on every read.
      await this.realRoot();
      await this.realDirectory(this.appDir(app));
      // The reservation is the clip's one owner token: an outcome without it belongs to a deleted clip and is never read.
      const reserved = await this.reservation(app, id);
      const ended = await fs.lstat(this.ended(app, id)).then(() => true, () => false);
      if (typeof reserved === 'string') return null;
      const record = ended ? JSON.parse(await fs.readFile(await this.regularFile(this.ended(app, id)), 'utf8')) as VideoRecord : reserved;
      if (record.id !== id || record.app !== app || !isScreenshotPlatform(record.platform) || record.file !== `${id}.mp4` || !['recording', 'complete', 'partial'].includes(record.state)) return null;
      // A clip made before a file was named by its number and token is not this panel's to list, change or remove.
      if (!reserved.fileId || !reserved.token || record.token !== reserved.token || record.fileId !== reserved.fileId) return null;
      if (record.state !== 'recording') await (await this.openClip(record)).close();
      return record;
    } catch { return null; /* a half-written, linked or hand-edited record is not listed */ }
  }

  private async scan(): Promise<VideoRecord[]> {
    const found: VideoRecord[] = [];
    try { await this.realRoot(); } catch { return found; }
    for (const app of await fs.readdir(this.videoRoot).catch(() => [] as string[])) {
      if (!APP.test(app)) continue;
      try { await this.realDirectory(path.join(this.videoRoot, app)); } catch { continue; }
      for (const name of await fs.readdir(path.join(this.videoRoot, app)).catch(() => [] as string[])) {
        // An outcome whose reservation is gone belongs to a clip deleted while its finisher was still linking: nothing reads it, so it goes.
        if (name.endsWith(ENDED) && ID.test(name.slice(0, -ENDED.length)) && await this.reservation(app, name.slice(0, -ENDED.length)) === 'missing') { await fs.rm(path.join(this.videoRoot, app, name), { force: true }); continue; }
        if (!name.endsWith('.json') || !ID.test(name.slice(0, -5))) continue;
        const record = await this.readRecord(app, name.slice(0, -5));
        if (record) { found.push(record); this.where.set(record.id, app); }
      }
    }
    return found;
  }

  /**
   * Keeps what a clip whose writer has ended finished. A clip still marked `recording` belongs to the display host process that
   * writes it, named by process id and start time: it is left alone while that process runs, and while `active()` names it.
   * Anyone may finish the others, and finishing reads the file, so every contender reaches the same record.
   */
  async recover(active: () => string | null = () => null): Promise<void> {
    for (const record of await this.scan()) {
      if (record.state !== 'recording' || record.id === active() || await this.writing(record)) continue;
      await this.finish(record, { reason: 'The recording was interrupted before it finished.' }).catch(() => null);
    }
  }

  /** Every finished clip, newest first. A clip still marked `recording` is not listed until it has been finished or recovered. Reading deletes only an outcome whose reservation is already gone. */
  async list(): Promise<VideoRecord[]> {
    const records = (await this.scan()).filter(record => record.state !== 'recording');
    return records.sort((a, b) => b.takenAt - a.takenAt || (a.id < b.id ? 1 : -1));
  }

  /** One clip by id: its own record is read, not the library. */
  async find(id: string, active: string | null = null): Promise<VideoRecord | null> {
    if (!ID.test(id)) return null;
    let app = this.where.get(id);
    if (!app) { await this.scan(); app = this.where.get(id); }
    const record = app ? await this.readRecord(app, id) : null;
    if (!record) { this.where.delete(id); return null; }
    if (record.state === 'recording') return record.id === active ? record : null;
    return record;
  }

  /** Drops a clip's reservation and nothing else: no file is touched. */
  private async dropReservation(record: Pick<VideoRecord, 'app' | 'id'>): Promise<void> {
    this.where.delete(record.id);
    try { await this.realRoot(); await this.realDirectory(this.appDir(record.app)); } catch { return; }
    await fs.rm(this.sidecar(record.app, record.id), { force: true });
  }

  /**
   * Removes the reserved file, and only that file. The name is moved to one of its own first, since a name cannot be unlinked through a
   * handle: what was moved is then checked to be the reserved file (and, for `emptyOnly`, to be empty) before it is deleted. A file
   * confirmed not to be the reserved one is put back under its name, and so is one that could not be checked, which then fails the
   * call: an unreadable file is not a deleted clip. When it cannot be put back it is kept under its new name and the call fails too.
   * A host still writing the file makes the move fail, and nothing has changed.
   */
  private async takeFile(record: Pick<VideoRecord, 'app' | 'id' | 'file' | 'fileId'>, emptyOnly: boolean): Promise<void> {
    const name = this.filePath(record), grave = `${name}.${randomUUID()}.del`;
    if (!(await fs.lstat(name)).isFile()) throw Object.assign(new Error('That is not a regular file.'), { code: 'NOTCLIP' });
    await fs.rename(name, grave);
    let ours = false, unchecked: unknown = null;
    try {
      const handle = await this.openClip({ ...record, file: path.basename(grave) });
      let empty = false;
      try { empty = !emptyOnly || (await handle.stat()).size === 0; } finally { await handle.close(); }
      ours = empty;  // only after the close succeeded: a handle that did not close is not a checked file
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'NOTCLIP') unchecked = error; }
    if (ours) { await fs.rm(grave, { force: true }); return; }
    try { await fs.link(grave, name); } catch { throw Object.assign(new Error(`The file could not be put back and is kept as ${path.basename(grave)}.`), { code: 'KEPT' }); }
    await fs.rm(grave, { force: true });
    // Not the original's absence (ENOENT before the move, which remove() accepts): after the move every failure is uncertainty.
    if (unchecked) throw Object.assign(new Error(`The file could not be checked, so it was kept: ${(unchecked as Error).message}`), { code: 'UNCHECKED', cause: unchecked });
  }

  /** Removes the reserved file while it is still empty; anything else is left alone. */
  private async removeEmpty(record: Pick<VideoRecord, 'app' | 'id' | 'file' | 'fileId'>): Promise<void> {
    await this.unpin(record.id);
    await this.takeFile(record, true).catch(() => {});
  }
  /** Ends a clip that was never written: the reserved file goes while it is still empty, and its reservation with it. */
  async removeReservation(record: Pick<VideoRecord, 'app' | 'id' | 'file' | 'fileId'>): Promise<void> {
    await this.removeEmpty(record);
    await this.dropReservation(record);
  }

  /**
   * Deletes a clip. The file goes first and only when it is the reserved one: while a host still writes it the system refuses,
   * and then nothing has changed. The reservation goes next, since it is the token every finisher checks, and the outcome last.
   */
  async remove(record: Pick<VideoRecord, 'app' | 'id' | 'file' | 'fileId'>): Promise<void> {
    try { await this.realRoot(); await this.realDirectory(this.appDir(record.app)); } catch { return; }
    // A file that the system will not let go of (a host still holds it) leaves everything as it was: no metadata goes first.
    try { await this.takeFile(record, false); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    await this.unpin(record.id);
    this.where.delete(record.id);
    for (const file of [this.sidecar(record.app, record.id), this.ended(record.app, record.id)]) {
      const stats = await fs.lstat(file).catch(() => null);
      if (stats && !stats.isDirectory()) await fs.rm(file, { force: true });
    }
  }
}
