// Videos of a running app: where they are kept and what is known about each. They live in the person's own user profile
// (`.xrbuild/recordings/video/<app>/<id>.mp4` with `<id>.json` beside it), never in a workspace, so a clip is never
// committed by accident. A record is written when the clip starts, marked `recording`; whatever finishes it (the host's
// answer, the run ending, the panel restarting) replaces it with `complete` or `partial` and, for a partial, the reason.
import fs from 'node:fs/promises';
import path from 'node:path';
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
  /** Why a partial clip ends where it does. */
  reason?: string;
}

const ID = /^[0-9]{8}-[0-9]{6}-[a-z]+-[0-9a-f]{4}$/;
const APP = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export class VideoStore {
  readonly videoRoot: string;
  constructor(userRoot: string = userProfileRoot()) { this.videoRoot = path.join(path.resolve(userRoot), 'recordings', 'video'); }

  private appDir(app: string): string {
    if (!APP.test(app)) throw new Error(`not an app folder name: ${app}`);
    return path.join(this.videoRoot, app);
  }
  filePath(record: Pick<VideoRecord, 'app' | 'file'>): string { return path.join(this.appDir(record.app), record.file); }
  private sidecar(app: string, id: string): string { return path.join(this.appDir(app), `${id}.json`); }

  /** Reserves a clip: its record is written at once, so a clip the panel never finished is found and kept next time. */
  async begin(entry: { app: string; appName: string; platform: ScreenshotPlatform; layout: ScreenshotLayout; width: number; height: number; takenAt?: number }): Promise<VideoRecord> {
    await fs.mkdir(this.appDir(entry.app), { recursive: true });
    const takenAt = entry.takenAt ?? Date.now(), id = screenshotId(entry.platform, new Date(takenAt));
    const record: VideoRecord = { id, app: entry.app, appName: entry.appName, platform: entry.platform, layout: entry.layout, width: entry.width, height: entry.height, takenAt, file: `${id}.mp4`, durationMs: 0, state: 'recording' };
    await this.write(record);
    return record;
  }

  async write(record: VideoRecord): Promise<void> {
    const temporary = `${this.sidecar(record.app, record.id)}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(record, null, 2));
    await fs.rename(temporary, this.sidecar(record.app, record.id));
  }

  /** Ends a clip: `complete`, or `partial` with the reason it stopped early. A file with no playable fragment is removed and null returned. */
  async finish(record: VideoRecord, outcome: { durationMs?: number; width?: number; height?: number; reason?: string }): Promise<VideoRecord | null> {
    const file = this.filePath(record);
    const found = await recoverFragments(file).catch(() => null);
    if (!found) { await this.remove(record); return null; }
    const done: VideoRecord = { ...record, durationMs: Math.round(outcome.durationMs && outcome.durationMs > 0 ? outcome.durationMs : found.durationMs), width: outcome.width || record.width, height: outcome.height || record.height, state: outcome.reason ? 'partial' : 'complete' };
    if (outcome.reason) done.reason = outcome.reason; else delete done.reason;
    await this.write(done);
    return done;
  }

  private async scan(): Promise<VideoRecord[]> {
    const found: VideoRecord[] = [];
    for (const app of await fs.readdir(this.videoRoot).catch(() => [] as string[])) {
      if (!APP.test(app)) continue;
      for (const name of await fs.readdir(path.join(this.videoRoot, app)).catch(() => [] as string[])) {
        if (!name.endsWith('.json') || !ID.test(name.slice(0, -5))) continue;
        try {
          const record = JSON.parse(await fs.readFile(path.join(this.videoRoot, app, name), 'utf8')) as VideoRecord;
          if (record.id !== name.slice(0, -5) || record.app !== app || !isScreenshotPlatform(record.platform) || record.file !== `${record.id}.mp4` || !['recording', 'complete', 'partial'].includes(record.state)) continue;
          await fs.access(path.join(this.videoRoot, app, record.file));
          found.push(record);
        } catch { /* a half-written or hand-edited record is not listed */ }
      }
    }
    return found;
  }

  /**
   * Every clip, newest first. A clip still marked `recording` that `active` does not name was cut short (the panel or the
   * PC stopped under it): it is kept as a partial up to its last whole fragment, or removed when it holds none.
   */
  async list(active: string | null = null): Promise<VideoRecord[]> {
    const records: VideoRecord[] = [];
    for (const record of await this.scan()) {
      if (record.state !== 'recording') { records.push(record); continue; }
      if (record.id === active) continue;
      const kept = await this.finish(record, { reason: 'The recording was interrupted before it finished.' }).catch(() => null);
      if (kept) records.push(kept);
    }
    return records.sort((a, b) => b.takenAt - a.takenAt || (a.id < b.id ? 1 : -1));
  }

  async find(id: string, active: string | null = null): Promise<VideoRecord | null> {
    if (!ID.test(id)) return null;
    return (await this.list(active)).find(record => record.id === id) ?? null;
  }

  async remove(record: Pick<VideoRecord, 'app' | 'id' | 'file'>): Promise<void> {
    await fs.rm(this.filePath(record), { force: true });
    await fs.rm(this.sidecar(record.app, record.id), { force: true });
  }
}
