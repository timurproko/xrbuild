// Photos of a running app: where they are kept and what is known about each. New photos go to the person's own user
// profile (`.xrbuild/recordings/photo`), never into a workspace or checkout, so a capture (a headset shot shows the
// person's room) is never committed by accident. Photos a workspace's own `screenshots` folder already holds are read
// where they are: nothing is moved or rewritten for the sake of the new place.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

export const SCREENSHOT_PLATFORMS = ['browser', 'desktop', 'station', 'headset'] as const;
export type ScreenshotPlatform = typeof SCREENSHOT_PLATFORMS[number];
/** `sbs`: a stereo capture, the left eye in the left half and the right eye in the right half, as the display gets them. */
export type ScreenshotLayout = 'single' | 'sbs';

export interface ScreenshotRecord {
  id: string;
  app: string;
  appName: string;
  platform: ScreenshotPlatform;
  layout: ScreenshotLayout;
  /** The image's own size; a stereo capture is both eyes wide. */
  width: number;
  height: number;
  /** Epoch milliseconds. */
  takenAt: number;
  /** The image file beside its record. */
  file: string;
  /** Where it is kept: the person's user profile (new photos) or the workspace's `screenshots` folder (older ones). */
  origin: ScreenshotOrigin;
  /** `app`: the app's own scene drawn through each eye, without the room, the system's hands and menus or controller overlays. */
  scene?: 'app';
  /**
   * What the headset wearer saw: the app alone (`vr`, two app-drawn eyes), or the room behind it (`mr`, the headset's own single
   * photo). Older app-scene photos say `mr` for any passthrough session.
   */
  mode?: 'mr' | 'vr';
  /** The headset photo is the single system view, not two eyes; this says which case it was (see EYE_FALLBACKS). */
  mono?: string;
}
export type ScreenshotOrigin = 'user' | 'workspace';

/** The user profile's `.xrbuild`, always: a workspace with a `.xrbuild` of its own (XRB_HOME) is not the person's folder. */
export const userProfileRoot = (env: NodeJS.ProcessEnv = process.env): string => path.join(env.USERPROFILE || os.homedir(), '.xrbuild');

export const SCREENSHOTS_FOLDER = 'screenshots';
const ID = /^[0-9]{8}-[0-9]{6}-[a-z]+-[0-9a-f]{4}$/;
const APP = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const IMAGE = /^(?:png|jpg)$/;

export const isScreenshotPlatform = (value: unknown): value is ScreenshotPlatform => SCREENSHOT_PLATFORMS.includes(value as ScreenshotPlatform);

/** The stem of a new capture's files: sortable by time, with a short suffix so two captures in one second differ. */
export function screenshotId(platform: ScreenshotPlatform, at: Date, suffix = randomBytes(2).toString('hex')): string {
  const p = (n: number, width = 2) => String(n).padStart(width, '0');
  return `${p(at.getFullYear(), 4)}${p(at.getMonth() + 1)}${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}-${platform}-${suffix}`;
}

/** The size of a PNG or JPEG from its header, or null when the bytes are neither. */
export function imageSize(bytes: Uint8Array): { width: number; height: number; type: 'png' | 'jpg' } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    return { width: view.getUint32(16), height: view.getUint32(20), type: 'png' };
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) { at++; continue; }
      const marker = bytes[at + 1];
      if (marker === 0xff) { at++; continue; }
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { at += 2; continue; }
      const length = view.getUint16(at + 2);
      // SOF0..SOF15 carry the frame size, except DHT (c4), JPG (c8) and DAC (cc).
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: view.getUint16(at + 5), width: view.getUint16(at + 7), type: 'jpg' };
      at += 2 + length;
    }
  }
  return null;
}

/**
 * The photos of one person: new ones in `<user>/recordings/photo/<app>/<id>.png|jpg` with `<id>.json` beside each, and the
 * older ones of a workspace in `<workspace>/screenshots/<app>/` with the same layout, read in place.
 */
export class ScreenshotStore {
  /** The workspace's older folder: listed, shown and deleted on request, never written. */
  readonly root: string;
  /** Where new photos go. */
  readonly photoRoot: string;
  constructor(workspace: string, userRoot: string = userProfileRoot()) {
    this.root = path.join(path.resolve(workspace), SCREENSHOTS_FOLDER);
    this.photoRoot = path.join(path.resolve(userRoot), 'recordings', 'photo');
  }

  private rootOf(origin: ScreenshotOrigin): string { return origin === 'user' ? this.photoRoot : this.root; }

  private appDir(app: string, origin: ScreenshotOrigin = 'user'): string {
    if (!APP.test(app)) throw new Error(`not an app folder name: ${app}`);
    return path.join(this.rootOf(origin), app);
  }

  /** Reserves the files of a capture: the producer writes the image to `target`, then `commit` records it. */
  async begin(app: string, platform: ScreenshotPlatform, type: 'png' | 'jpg', at = new Date()): Promise<{ id: string; target: string }> {
    const dir = this.appDir(app);
    await fs.mkdir(dir, { recursive: true });
    const id = screenshotId(platform, at);
    return { id, target: path.join(dir, `${id}.${type}`) };
  }

  /** Records the capture whose image is at `target`; the image's own header gives its size. */
  async commit(entry: { id: string; target: string; app: string; appName: string; platform: ScreenshotPlatform; layout: ScreenshotLayout; takenAt: number; scene?: 'app'; mode?: 'mr' | 'vr'; mono?: string }): Promise<ScreenshotRecord> {
    const bytes = await fs.readFile(entry.target);
    const size = imageSize(bytes);
    if (!size) { await fs.rm(entry.target, { force: true }); throw new Error('The capture is not a PNG or JPEG image'); }
    const stored = { id: entry.id, app: entry.app, appName: entry.appName, platform: entry.platform, layout: entry.layout, width: size.width, height: size.height, takenAt: entry.takenAt, file: path.basename(entry.target), ...(entry.scene ? { scene: entry.scene } : {}), ...(entry.mode ? { mode: entry.mode } : {}), ...(entry.mono ? { mono: entry.mono } : {}) };
    await fs.writeFile(path.join(this.appDir(entry.app), `${entry.id}.json`), JSON.stringify(stored, null, 2));
    return { ...stored, origin: 'user' };
  }

  private async scan(origin: ScreenshotOrigin): Promise<ScreenshotRecord[]> {
    const root = this.rootOf(origin), found: ScreenshotRecord[] = [];
    for (const app of await fs.readdir(root).catch(() => [] as string[])) {
      if (!APP.test(app)) continue;
      for (const name of await fs.readdir(path.join(root, app)).catch(() => [] as string[])) {
        if (!name.endsWith('.json') || !ID.test(name.slice(0, -5))) continue;
        try {
          const record = JSON.parse(await fs.readFile(path.join(root, app, name), 'utf8')) as ScreenshotRecord;
          if (record.id !== name.slice(0, -5) || record.app !== app || !isScreenshotPlatform(record.platform) || !IMAGE.test(record.file.split('.').pop() ?? '') || !record.file.startsWith(record.id)) continue;
          const image = await fs.stat(path.join(root, app, record.file));
          // A record saved without its time is dated by its image file, so the drawer still shows when it was made.
          found.push({ ...record, takenAt: Number.isFinite(record.takenAt) ? record.takenAt : image.mtimeMs, origin });
        } catch { /* a half-written or hand-edited record is not listed */ }
      }
    }
    return found;
  }

  /** Every capture of both places, newest first. A record without its image, or with a record that does not read, is skipped. */
  async list(): Promise<ScreenshotRecord[]> {
    const found = [...await this.scan('user'), ...await this.scan('workspace')];
    return found.sort((a, b) => b.takenAt - a.takenAt || (a.id < b.id ? 1 : -1));
  }

  async find(id: string): Promise<ScreenshotRecord | null> {
    if (!ID.test(id)) return null;
    return (await this.list()).find(record => record.id === id) ?? null;
  }

  imagePath(record: ScreenshotRecord): string { return path.join(this.appDir(record.app, record.origin), record.file); }

  async remove(id: string): Promise<boolean> {
    const record = await this.find(id);
    if (!record) return false;
    await fs.rm(this.imagePath(record), { force: true });
    await fs.rm(path.join(this.appDir(record.app, record.origin), `${record.id}.json`), { force: true });
    return true;
  }
}
