// Videos of a running app: where they are kept and what is known about each. They live in the person's own user profile
// (`.xrbuild/recordings/video/<app>/<id>.mp4` with `<id>.json` beside it), never in a workspace, so a clip is never
// committed by accident. A record marked `recording` is written at Start; whatever finishes the clip links one `complete` or
// `partial` outcome file beside it, which stands in its place, and the reservation stays as the owner token. Listing only drops
// orphaned outcomes. Recovery can also complete an interrupted Delete whose local holder has ended.
import fs from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import { isScreenshotPlatform, screenshotId, userProfileRoot, type ScreenshotPlatform } from './screenshots.ts';
import { inspectFragments, type Fragments } from './mp4.ts';
import { readProcessStart } from './process-start.ts';

export type VideoState = 'recording' | 'complete' | 'partial';
export interface VideoRecord {
  id: string;
  app: string;
  appName: string;
  platform: ScreenshotPlatform;
  /** The picture's own size; a stereo run's clip is its left eye alone. */
  width: number;
  height: number;
  takenAt: number;
  file: string;
  durationMs: number;
  state: VideoState;
  dropped?: number;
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
/** The one published outcome of a clip: created exclusively, so whoever ends the clip first decides it for everyone. */
const ENDED = '.final.json';
const DELETE_LOCK = '.delete.lock';
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const missing = (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; };
const BIG = { bigint: true } as const;
type DeleteClaim = { version: 1; id: string; token: string; fileId: string; stage: string; pid: number; host: string };
const endedHere = (claim: DeleteClaim) => {
  if (claim.host !== hostname() || !Number.isSafeInteger(claim.pid) || claim.pid <= 0) return false;
  try { process.kill(claim.pid, 0); return false; } catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH'; }
};
const APP = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; } };

export class VideoStore {
  readonly videoRoot: string;
  /** Which app folder holds each known clip, so a thumbnail or a seek reads one record and never the whole library. */
  private readonly where = new Map<string, string>();
  /** The reserved file, held open for reading until its clip ends, so its device and file number cannot be reused while the host is handed it. */
  private readonly pins = new Map<string, FileHandle>();
  private readonly processStart: (pid: number) => Promise<number | null>;
  constructor(userRoot: string = userProfileRoot(), processStart: (pid: number) => Promise<number | null> = readProcessStart) { this.processStart = processStart; this.videoRoot = path.join(path.resolve(userRoot), 'recordings', 'video'); }

  private appDir(app: string): string {
    if (!APP.test(app)) throw new Error(`not an app folder name: ${app}`);
    return path.join(this.videoRoot, app);
  }
  filePath(record: Pick<VideoRecord, 'app' | 'file'>): string { return path.join(this.appDir(record.app), record.file); }
  private sidecar(app: string, id: string): string { return path.join(this.appDir(app), `${id}.json`); }
  private ended(app: string, id: string): string { return path.join(this.appDir(app), `${id}${ENDED}`); }
  private deleteLock(app: string, id: string): string { return path.join(this.appDir(app), `${id}${DELETE_LOCK}`); }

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
  async begin(entry: { app: string; appName: string; platform: ScreenshotPlatform; width: number; height: number; takenAt?: number; owner?: number; ownerStart?: number }): Promise<VideoRecord> {
    const directory = await this.library(entry.app);
    const takenAt = entry.takenAt ?? Date.now();
    for (let attempt = 0; attempt < 8; attempt++) {
      const id = screenshotId(entry.platform, new Date(takenAt));
      const record: VideoRecord = { id, app: entry.app, appName: entry.appName, platform: entry.platform, width: entry.width, height: entry.height, takenAt, file: `${id}.mp4`, durationMs: 0, state: 'recording', token: randomUUID(), owner: entry.owner ?? process.pid, ...(entry.ownerStart ? { ownerStart: entry.ownerStart } : {}) };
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
   * says why it ends early. The host's answer adds only that reason and its drop count; width, height and length
   * are read from the file. The record is published once, exclusively: a clip already ended by anyone is returned as it is,
   * so every finisher, however it interleaves with another or with a delete, returns the one record.
   */
  async finish(record: VideoRecord, outcome: { dropped?: number; reason?: string }): Promise<VideoRecord | null> {
    const kept = await this.readRecord(record.app, record.id);
    if (!kept) return null;
    if (kept.token !== record.token) return null;
    if (kept.state !== 'recording') return kept;
    await this.unpin(kept.id);
    // The file is read through the handle that was checked to be the reserved one. A name that holds nothing, or another file, ends
    // the reservation alone and touches no file; bytes this panel cannot tell are kept for the next recovery and never listed.
    let handle: FileHandle;
    try { handle = await this.openClip(kept); } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if ((code === 'ENOENT' || code === 'NOTCLIP') && !await fs.lstat(this.deleteLock(kept.app, kept.id)).catch(missing)) await this.dropReservation(kept);
      return null;
    }
    let found: Fragments | null;
    try { found = await inspectFragments(handle); } catch (error) {
      if ((error as NodeJS.ErrnoException).code) return null;
      await this.dropReservation(kept);
      return null;
    } finally { await handle.close(); }
    if (!found || found.fragments === 0) { await (!found || found.empty ? this.remove(kept) : this.dropReservation(kept)); return null; }
    const done: VideoRecord = { ...kept, durationMs: Math.round(found.durationMs), width: found.width, height: found.height, state: outcome.reason ? 'partial' : 'complete', playableBytes: found.indexEnd };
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

  private async reservation(app: string, id: string): Promise<VideoRecord | 'missing' | 'unreadable'> {
    try { return JSON.parse(await fs.readFile(await this.regularFile(this.sidecar(app, id)), 'utf8')) as VideoRecord; } catch (error) { return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unreadable'; }
  }

  private async readRecord(app: string, id: string): Promise<VideoRecord | null> {
    try {
      await this.realRoot();
      await this.realDirectory(this.appDir(app));
      // The reservation is the clip's one owner token: an outcome without it belongs to a deleted clip and is never read.
      const reserved = await this.reservation(app, id);
      const ended = await fs.lstat(this.ended(app, id)).then(() => true, () => false);
      if (typeof reserved === 'string') return null;
      const record = ended ? JSON.parse(await fs.readFile(await this.regularFile(this.ended(app, id)), 'utf8')) as VideoRecord : reserved;
      if (record.id !== id || record.app !== app || !isScreenshotPlatform(record.platform) || record.file !== `${id}.mp4` || !['recording', 'complete', 'partial'].includes(record.state)) return null;
      if (!reserved.fileId || !reserved.token || record.token !== reserved.token || record.fileId !== reserved.fileId) return null;
      if (record.state !== 'recording') await (await this.openClip(record)).close();
      return record;
    } catch { return null; /* a half-written, linked or hand-edited record is not listed */ }
  }

  private async scan(recoverDeletes = false): Promise<VideoRecord[]> {
    const found: VideoRecord[] = [];
    try { await this.realRoot(); } catch { return found; }
    for (const app of await fs.readdir(this.videoRoot).catch(() => [] as string[])) {
      if (!APP.test(app)) continue;
      try { await this.realDirectory(path.join(this.videoRoot, app)); } catch { continue; }
      const names = await fs.readdir(this.appDir(app)).catch(() => [] as string[]);
      if (recoverDeletes) for (const name of names) {
        const id = name.slice(0, -DELETE_LOCK.length);
        if (name.endsWith(DELETE_LOCK) && ID.test(id)) await this.recoverDelete(app, id).catch(() => {});
      }
      for (const name of names) {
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
    for (const record of await this.scan(true)) {
      if (record.state !== 'recording' || record.id === active() || await this.writing(record)) continue;
      await this.finish(record, { reason: 'The recording was interrupted before it finished.' }).catch(() => null);
    }
  }

  /** Every finished clip, newest first. A clip still marked `recording` is not listed until it has been finished or recovered. Reading deletes only an outcome whose reservation is already gone. */
  async list(): Promise<VideoRecord[]> {
    const records = (await this.scan()).filter(record => record.state !== 'recording');
    return records.sort((a, b) => b.takenAt - a.takenAt || (a.id < b.id ? 1 : -1));
  }

  async find(id: string, active: string | null = null): Promise<VideoRecord | null> {
    if (!ID.test(id)) return null;
    let app = this.where.get(id);
    if (!app) { await this.scan(); app = this.where.get(id); }
    const record = app ? await this.readRecord(app, id) : null;
    if (!record) { this.where.delete(id); return null; }
    if (record.state === 'recording') return record.id === active ? record : null;
    return record;
  }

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
  private async takeFile(record: Pick<VideoRecord, 'app' | 'id' | 'file' | 'fileId'>, emptyOnly: boolean, grave = `${this.filePath(record)}.${randomUUID()}.del`): Promise<void> {
    const name = this.filePath(record);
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

  private async removeEmpty(record: Pick<VideoRecord, 'app' | 'id' | 'file' | 'fileId'>): Promise<void> {
    await this.unpin(record.id);
    await this.takeFile(record, true).catch(() => {});
  }
  /** Ends a clip that was never written: the reserved file goes while it is still empty, and its reservation with it. */
  async removeReservation(record: Pick<VideoRecord, 'app' | 'id' | 'file' | 'fileId'>): Promise<void> {
    await this.removeEmpty(record);
    await this.dropReservation(record);
  }

  private matchesDelete(record: VideoRecord | 'missing' | 'unreadable', app: string, claim: DeleteClaim): boolean {
    return typeof record !== 'string' && record.app === app && record.id === claim.id && record.token === claim.token && record.fileId === claim.fileId;
  }

  private async removeDeleteRecords(app: string, claim: DeleteClaim): Promise<void> {
    const reserved = await this.reservation(app, claim.id);
    if (this.matchesDelete(reserved, app, claim)) await fs.rm(this.sidecar(app, claim.id), { force: true });
    else if (reserved !== 'missing') throw new Error('The video reservation changed during Delete.');
    const outcome = this.ended(app, claim.id);
    const record = await this.regularFile(outcome).then(file => fs.readFile(file, 'utf8')).then(text => JSON.parse(text) as VideoRecord).catch(missing);
    if (record && this.matchesDelete(record, app, claim)) await fs.rm(outcome, { force: true });
  }

  private async recoverDelete(app: string, id: string): Promise<void> {
    const lock = this.deleteLock(app, id), held = await fs.lstat(lock, BIG);
    if (!held.isFile() || held.nlink !== 1n || held.size > 4096n) return;
    const handle = await fs.open(lock, 'r');
    let claim: DeleteClaim;
    try {
      const stat = await handle.stat(BIG);
      if (stat.dev !== held.dev || stat.ino !== held.ino || stat.nlink !== 1n || stat.size > 4096n) return;
      const buffer = Buffer.alloc(4097), { bytesRead } = await handle.read(buffer);
      if (bytesRead > 4096) return;
      claim = JSON.parse(buffer.toString('utf8', 0, bytesRead)) as DeleteClaim;
    } finally { await handle.close(); }
    if (claim?.version !== 1 || claim.id !== id || !UUID.test(claim.stage) || !UUID.test(claim.token) || !/^\d+:\d+$/.test(claim.fileId) || !endedHere(claim)) return;
    const assertHeld = async () => {
      const now = await fs.lstat(lock, BIG);
      if (now.dev !== held.dev || now.ino !== held.ino || now.ctimeNs !== held.ctimeNs) throw new Error('The video Delete lock changed during recovery.');
    };
    const media = this.filePath({ app, file: `${id}.mp4` }), staged = `${media}.${claim.stage}.del`;
    const raw = await fs.lstat(media, BIG).catch(missing), grave = await fs.lstat(staged, BIG).catch(missing);
    const reserved = await this.reservation(app, id);
    if (reserved !== 'missing' && !this.matchesDelete(reserved, app, claim)) return;
    if (grave) {
      if (!grave.isFile() || `${grave.dev}:${grave.ino}` !== claim.fileId || grave.nlink !== (raw ? 2n : 1n)) return;
      if (raw && (raw.dev !== grave.dev || raw.ino !== grave.ino || reserved === 'missing')) return;
      await assertHeld();
      const now = await fs.lstat(staged, BIG), mediaNow = await fs.lstat(media, BIG).catch(missing);
      if (now.dev !== grave.dev || now.ino !== grave.ino || now.ctimeNs !== grave.ctimeNs ||
          mediaNow?.dev !== raw?.dev || mediaNow?.ino !== raw?.ino) return;
      await fs.unlink(staged);
    }
    if (!raw) {
      await assertHeld();
      await this.removeDeleteRecords(app, claim);
      this.where.delete(id);
    }
    await assertHeld();
    await fs.unlink(lock);
  }

  /** The Delete claim records the exact reserved file and staged name before the first move. */
  async remove(record: Pick<VideoRecord, 'app' | 'id' | 'file' | 'fileId' | 'token'>): Promise<void> {
    try { await this.realRoot(); await this.realDirectory(this.appDir(record.app)); } catch { return; }
    const { app, id, file, token, fileId } = record;
    if (!ID.test(id) || file !== `${id}.mp4` || !token || !fileId) throw new Error('That video has no valid reservation.');
    const claim: DeleteClaim = { version: 1, id, token, fileId, stage: randomUUID(), pid: process.pid, host: hostname() };
    const reserved = await this.reservation(app, id);
    if (reserved === 'missing') return;
    if (!this.matchesDelete(reserved, app, claim)) throw new Error('The video reservation changed before Delete.');
    const lock = this.deleteLock(app, id), handle = await fs.open(lock, 'wx');
    let held;
    try {
      held = await handle.stat(BIG);
      await handle.writeFile(JSON.stringify(claim));
      const again = await this.reservation(app, id);
      if (!this.matchesDelete(again, app, claim)) throw new Error('The video reservation changed before Delete.');
      // A file the host still holds leaves both metadata records intact.
      try { await this.takeFile(record, false, `${this.filePath(record)}.${claim.stage}.del`); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      await this.unpin(id);
      await this.removeDeleteRecords(app, claim);
      this.where.delete(id);
    } finally {
      await handle.close();
      const now = await fs.lstat(lock, BIG).catch(missing);
      if (held && now?.dev === held.dev && now.ino === held.ino) await fs.unlink(lock);
    }
  }
}
