// Videos of a running app: where they are kept and what is known about each. They live in the person's own user profile
// (`.xrbuild/recordings/video/<app>/<id>.mp4` with `<id>.json` beside it), never in a workspace, so a clip is never
// committed by accident. A record is written when the clip starts, marked `recording` and naming the process that writes it;
// whatever finishes it (the host's answer, the run ending, the panel restarting) replaces it with `complete` or `partial` and,
// for a partial, the reason. Reading never changes a file: only `finish` and the recovery of a clip whose writer is gone do.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { isScreenshotPlatform, screenshotId, userProfileRoot, type ScreenshotLayout, type ScreenshotPlatform } from './screenshots.ts';
import { recoverFragments } from './mp4.ts';

export type VideoState = 'recording' | 'complete' | 'partial';
export interface VideoRecord {
  id: string;
  app: string;
  appName: string;
  platform: ScreenshotPlatform;
  /** `sbs`: both eyes side by side in every frame of one H.264 timeline, left eye first. */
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
  /** The panel process that writes a clip still marked `recording`. */
  owner?: number;
}

const ID = /^[0-9]{8}-[0-9]{6}-[a-z]+-[0-9a-f]{4}$/;
const STAGED = 'eye.mp4';
const LEASE = 'lease';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const APP = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; } };

export class VideoStore {
  readonly videoRoot: string;
  /** Which app folder holds each known clip, so a thumbnail or a seek reads one record and never the whole library. */
  private readonly where = new Map<string, string>();
  /** Claims this process holds, so two callers in one process are as exclusive as two processes. */
  private readonly claimed = new Set<string>();
  /** The token of each staging folder this store made, so only its own exports are read or removed. */
  private readonly leases = new Map<string, string>();
  constructor(userRoot: string = userProfileRoot()) { this.videoRoot = path.join(path.resolve(userRoot), 'recordings', 'video'); }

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
  async begin(entry: { app: string; appName: string; platform: ScreenshotPlatform; layout: ScreenshotLayout; width: number; height: number; takenAt?: number; owner?: number }): Promise<VideoRecord> {
    const directory = await this.library(entry.app);
    const takenAt = entry.takenAt ?? Date.now();
    for (let attempt = 0; attempt < 8; attempt++) {
      const id = screenshotId(entry.platform, new Date(takenAt));
      const record: VideoRecord = { id, app: entry.app, appName: entry.appName, platform: entry.platform, layout: entry.layout, width: entry.width, height: entry.height, takenAt, file: `${id}.mp4`, durationMs: 0, state: 'recording', owner: entry.owner ?? process.pid };
      if (await fs.lstat(path.join(directory, record.file)).then(() => true, () => false)) continue;
      if (await this.write(record, true)) return record;
    }
    throw new Error('A free video name could not be found.');
  }

  /** Writes the record under a temporary name of its own and moves it into place; `exclusive` refuses to replace a record that exists and says so by returning false. */
  async write(record: VideoRecord, exclusive = false): Promise<boolean> {
    await this.library(record.app);
    // Created exclusively under a name of its own: a leftover or planted file is never written through or reused.
    const temporary = `${this.sidecar(record.app, record.id)}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(record, null, 2), { flag: 'wx' });
      const target = this.sidecar(record.app, record.id);
      if (exclusive) {
        try { await fs.link(temporary, target); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false; throw error; }
      } else {
        const existing = await fs.lstat(target).catch(() => null);
        if (existing && !existing.isFile()) throw new Error('That video record is not a regular file.');
        await fs.rename(temporary, target);
      }
    } finally { await fs.rm(temporary, { force: true }); }
    this.where.set(record.id, record.app);
    return true;
  }

  /**
   * Ends a clip: `complete`, or `partial` with the reason it stopped early. A file with no fragment at all is removed and
   * null returned. A file that cannot be read is kept as it is, as a partial that says so; only a cut-short last fragment is trimmed.
   */
  async finish(record: VideoRecord, outcome: { durationMs?: number; width?: number; height?: number; stereo?: boolean; dropped?: number; reason?: string }): Promise<VideoRecord | null> {
    const release = await this.claim(record);
    // Another process holds the right to end this clip: it ends it once, and this call leaves what it finds.
    if (!release) return this.readRecord(record.app, record.id);
    try { return await this.complete(record, outcome); } finally { await release(); }
  }

  private async complete(record: VideoRecord, outcome: { durationMs?: number; width?: number; height?: number; stereo?: boolean; dropped?: number; reason?: string }): Promise<VideoRecord | null> {
    let file: string;
    try { file = await this.readablePath(record); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') { await this.remove(record); return null; }
      return this.keep(record, `The video file could not be checked (${(error as Error).message}).`);
    }
    let found;
    try { found = await recoverFragments(file); } catch (error) { return this.keep(record, `${outcome.reason ? `${outcome.reason} ` : ''}The video file could not be checked (${(error as Error).message}).`); }
    if (!found) { await this.remove(record); return null; }
    const done: VideoRecord = { ...record, layout: outcome.stereo ? 'sbs' : record.layout, durationMs: Math.round(found.durationMs > 0 ? found.durationMs : outcome.durationMs ?? 0), width: found.width || outcome.width || record.width, height: found.height || outcome.height || record.height, state: outcome.reason ? 'partial' : 'complete' };
    delete done.owner;
    if (outcome.dropped) done.dropped = outcome.dropped;
    if (outcome.reason) done.reason = outcome.reason; else delete done.reason;
    await this.write(done);
    return done;
  }

  private async keep(record: VideoRecord, reason: string): Promise<VideoRecord> {
    const kept: VideoRecord = { ...record, state: 'partial', reason };
    delete kept.owner;
    await this.write(kept);
    return kept;
  }

  private async readRecord(app: string, id: string): Promise<VideoRecord | null> {
    try {
      // A cached app folder is trusted no further than a scanned one: its ancestry is checked on every read.
      await this.realRoot();
      await this.realDirectory(this.appDir(app));
      const sidecar = await this.regularFile(this.sidecar(app, id));
      const record = JSON.parse(await fs.readFile(sidecar, 'utf8')) as VideoRecord;
      if (record.id !== id || record.app !== app || !isScreenshotPlatform(record.platform) || record.file !== `${id}.mp4` || !['recording', 'complete', 'partial'].includes(record.state)) return null;
      await this.regularFile(path.join(this.appDir(app), record.file));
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
        if (!name.endsWith('.json') || !ID.test(name.slice(0, -5))) continue;
        const record = await this.readRecord(app, name.slice(0, -5));
        if (record) { found.push(record); this.where.set(record.id, app); }
      }
    }
    return found;
  }

  /**
   * Keeps what a clip whose writer has ended finished. A clip still marked `recording` belongs to the process that writes it (the
   * display host): it is left alone while that process exists, and while `active()` names it, which is read again under the claim.
   * Only then is it cut to its last whole fragment, or removed when it is proven empty. It takes the same claim as `finish`.
   */
  async recover(active: () => string | null = () => null): Promise<void> {
    for (const record of await this.scan()) {
      if (record.state !== 'recording' || record.id === active()) continue;
      if (record.owner !== undefined && alive(record.owner)) continue;
      const release = await this.claim(record);
      if (!release) continue;
      try {
        // Re-read under the claim: another panel may have finished this clip, or this one begun it, since the scan.
        const current = await this.readRecord(record.app, record.id);
        if (current?.state === 'recording' && current.id !== active() && !(current.owner !== undefined && alive(current.owner))) await this.complete(current, { reason: 'The recording was interrupted before it finished.' }).catch(() => null);
      } finally { await release(); }
    }
  }

  /**
   * The one right to end a clip: a file `<id>.recovering` created exclusively and naming its holder's process, so exactly one
   * contender can hold it and a late one cannot slip in ahead of a winner. It ends with its holder: a claim whose process is gone
   * is moved aside by a single atomic rename (only one contender can win it) before the clip is claimed again. Settling a clip
   * and recovering an abandoned one take the same claim.
   */
  private async claim(record: Pick<VideoRecord, 'app' | 'id'>): Promise<(() => Promise<void>) | null> {
    const file = path.join(this.appDir(record.app), `${record.id}.recovering`);
    const key = file;
    if (this.claimed.has(key)) return null;
    this.claimed.add(key);
    const give = () => { this.claimed.delete(key); return null; };
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try { await fs.writeFile(file, String(process.pid), { flag: 'wx' }); break; } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
          const holder = Number(await fs.readFile(file, 'utf8').catch(() => '0'));
          if (attempt === 1 || (holder > 0 && alive(holder))) return give();
          const aside = `${file}.${randomUUID()}.stale`;
          if (!await fs.rename(file, aside).then(() => true, () => false)) continue;
          await fs.rm(aside, { force: true });
        }
      }
    } catch (error) { this.claimed.delete(key); throw error; }
    return async () => { this.claimed.delete(key); await fs.rm(file, { force: true }); };
  }

  /** Every finished clip, newest first. Reading changes nothing: a clip still marked `recording` is not listed until it has been finished or recovered. */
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

  /** Removes only the sidecar of a clip whose file this process never acquired: a start refusal must not delete a file it did not create. */
  async removeReservation(record: Pick<VideoRecord, 'app' | 'id'>): Promise<void> {
    this.where.delete(record.id);
    try { await this.realRoot(); await this.realDirectory(this.appDir(record.app)); } catch { return; }
    const file = this.sidecar(record.app, record.id), stats = await fs.lstat(file).catch(() => null);
    if (stats?.isFile()) await fs.rm(file, { force: true });
  }

  async remove(record: Pick<VideoRecord, 'app' | 'id' | 'file'>): Promise<void> {
    this.where.delete(record.id);
    try { await this.realRoot(); await this.realDirectory(this.appDir(record.app)); } catch { return; }
    for (const file of [this.filePath(record), this.sidecar(record.app, record.id)]) {
      const stats = await fs.lstat(file).catch(() => null);
      if (stats && !stats.isDirectory()) await fs.rm(file, { force: true });
    }
  }
}
