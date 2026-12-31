import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from '../../http.ts';
import { ScreenshotStore, type ScreenshotLayout, type ScreenshotRecord, type ScreenshotPlatform } from '../../screenshots.ts';
import { EYE_FALLBACKS, type EyeFallback } from '../../headset-eye-capture.ts';
import type { ScreenshotRoutePort } from './contracts.ts';

export interface ScreenshotRun { phase: string; projectId: string | null; projectName?: string; platform?: ScreenshotPlatform; }
export interface ScreenshotPorts {
  workspace: string;
  /** The user profile's `.xrbuild` that new photos go to. */
  userRoot?: string;
  run(): ScreenshotRun;
  capturePreviewPage(): Promise<Uint8Array>;
  captureHostPage(target: string): Promise<{ stereo: boolean }>;
  /** Both eyes of one headset frame, written to `target` as a side-by-side PNG; or, with the reason it could not, the single system photo written to `file`. */
  captureHeadset(target: string): Promise<{ stereo: true; mode: 'mr' | 'vr' } | { stereo: false; why: EyeFallback; file: string }>;
  openFolder(path: string, file?: string): Promise<void>;
  /** The file of a Hands take the Recorder lists, or null when it lists none with this ID. */
  takeFile(id: string): Promise<string | null>;
}

export class ScreenshotService implements ScreenshotRoutePort {
  readonly store: ScreenshotStore;
  private busy = false;

  private readonly ports: ScreenshotPorts;

  constructor(ports: ScreenshotPorts) { this.ports = ports; this.store = new ScreenshotStore(ports.workspace, ports.userRoot); }

  async capture(): Promise<ScreenshotRecord> {
    const run = this.ports.run();
    if (run.phase !== 'running' || !run.projectId || !run.platform) throw new HttpError(409, 'Start an app first: there is nothing to capture');
    if (this.busy) throw new HttpError(409, 'A screenshot is being taken');
    this.busy = true;
    const { platform } = run;
    const app = run.projectId.replace(/^bundled:/, 'bundled-').replaceAll('/', '-');
    let target = '';
    try {
      const { id, target: file } = await this.store.begin(app, platform, 'png');
      target = file;
      let layout: ScreenshotLayout = 'single', scene: 'app' | undefined, mode: 'mr' | 'vr' | undefined, mono: string | undefined;
      if (platform === 'browser') await fs.writeFile(file, await this.ports.capturePreviewPage());
      else if (platform === 'headset') {
        const shot = await this.ports.captureHeadset(file);
        if (shot.stereo) { mode = shot.mode; layout = 'sbs'; scene = 'app'; } else { mono = EYE_FALLBACKS[shot.why]; target = shot.file; }
      }
      else {
        // Desktop and Station run the same display host, which answers whether its view was 3D (both eyes side by side).
        if ((await this.ports.captureHostPage(file)).stereo) layout = 'sbs';
      }
      return await this.store.commit({ id, target, app, appName: run.projectName ?? run.projectId, platform, layout, takenAt: Date.now(), ...(scene ? { scene } : {}), ...(mode ? { mode } : {}), ...(mono ? { mono } : {}) });
    } catch (error) {
      if (target) await fs.rm(target, { force: true }).catch(() => {});
      throw error instanceof HttpError ? error : new HttpError(500, (error as Error).message);
    } finally { this.busy = false; }
  }

  async list(): Promise<{ screenshots: ScreenshotRecord[]; capture: { available: boolean; platform: ScreenshotPlatform | null; busy: boolean } }> {
    const run = this.ports.run();
    return { screenshots: await this.store.list(), capture: { available: run.phase === 'running' && !!run.platform, platform: run.phase === 'running' ? run.platform ?? null : null, busy: this.busy } };
  }

  openFolder(record: ScreenshotRecord | null): Promise<void> { return this.ports.openFolder(this.store.photoRoot, record ? this.store.imagePath(record) : undefined); }

  async openTakeFolder(id: string): Promise<void> {
    const file = await this.ports.takeFile(id);
    if (!file) throw new HttpError(404, 'That recording is no longer there');
    await this.ports.openFolder(path.dirname(file), file);
  }
}
