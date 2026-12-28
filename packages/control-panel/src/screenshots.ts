// Screenshots of a running app: where they are kept and what is known about each. The folder lives in the workspace and
// holds its own `.gitignore`, so a capture (a headset shot shows the person's room) is never committed by accident.
import fs from 'node:fs/promises';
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
}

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

/** The screenshots of one workspace: `<workspace>/screenshots/<app>/<id>.png|jpg` with `<id>.json` beside each. */
export class ScreenshotStore {
  readonly root: string;
  constructor(workspace: string) { this.root = path.join(path.resolve(workspace), SCREENSHOTS_FOLDER); }

  private appDir(app: string): string {
    if (!APP.test(app)) throw new Error(`not an app folder name: ${app}`);
    return path.join(this.root, app);
  }

  private async ensureRoot(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
    await fs.writeFile(path.join(this.root, '.gitignore'), '*\n', { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'EEXIST') throw error; });
  }

  /** Reserves the files of a capture: the producer writes the image to `target`, then `commit` records it. */
  async begin(app: string, platform: ScreenshotPlatform, type: 'png' | 'jpg', at = new Date()): Promise<{ id: string; target: string }> {
    await this.ensureRoot();
    const dir = this.appDir(app);
    await fs.mkdir(dir, { recursive: true });
    const id = screenshotId(platform, at);
    return { id, target: path.join(dir, `${id}.${type}`) };
  }

  /** Records the capture whose image is at `target`; the image's own header gives its size. */
  async commit(entry: { id: string; target: string; app: string; appName: string; platform: ScreenshotPlatform; layout: ScreenshotLayout; takenAt: number }): Promise<ScreenshotRecord> {
    const bytes = await fs.readFile(entry.target);
    const size = imageSize(bytes);
    if (!size) { await fs.rm(entry.target, { force: true }); throw new Error('The capture is not a PNG or JPEG image'); }
    const record: ScreenshotRecord = { id: entry.id, app: entry.app, appName: entry.appName, platform: entry.platform, layout: entry.layout, width: size.width, height: size.height, takenAt: entry.takenAt, file: path.basename(entry.target) };
    await fs.writeFile(path.join(this.appDir(entry.app), `${entry.id}.json`), JSON.stringify(record, null, 2));
    return record;
  }

  /** Every capture, newest first. A record without its image, or with a record that does not read, is skipped. */
  async list(): Promise<ScreenshotRecord[]> {
    const found: ScreenshotRecord[] = [];
    for (const app of await fs.readdir(this.root).catch(() => [] as string[])) {
      if (!APP.test(app)) continue;
      for (const name of await fs.readdir(path.join(this.root, app)).catch(() => [] as string[])) {
        if (!name.endsWith('.json') || !ID.test(name.slice(0, -5))) continue;
        try {
          const record = JSON.parse(await fs.readFile(path.join(this.root, app, name), 'utf8')) as ScreenshotRecord;
          if (record.id !== name.slice(0, -5) || record.app !== app || !isScreenshotPlatform(record.platform) || !IMAGE.test(record.file.split('.').pop() ?? '') || !record.file.startsWith(record.id)) continue;
          await fs.access(path.join(this.root, app, record.file));
          found.push(record);
        } catch { /* a half-written or hand-edited record is not listed */ }
      }
    }
    return found.sort((a, b) => b.takenAt - a.takenAt || (a.id < b.id ? 1 : -1));
  }

  async find(id: string): Promise<ScreenshotRecord | null> {
    if (!ID.test(id)) return null;
    return (await this.list()).find(record => record.id === id) ?? null;
  }

  imagePath(record: ScreenshotRecord): string { return path.join(this.appDir(record.app), record.file); }

  async remove(id: string): Promise<boolean> {
    const record = await this.find(id);
    if (!record) return false;
    await fs.rm(this.imagePath(record), { force: true });
    await fs.rm(path.join(this.appDir(record.app), `${record.id}.json`), { force: true });
    return true;
  }
}
