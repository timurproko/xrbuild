import { EyeExportError, type Eye } from '../../eye-export.ts';
import fs, { type FileHandle } from 'node:fs/promises';
import { HttpError } from '../../http.ts';
import { ScreenshotStore, type ScreenshotLayout, type ScreenshotRecord, type ScreenshotPlatform } from '../../screenshots.ts';
import { EYE_FALLBACKS, type EyeFallback } from '../../headset-eye-capture.ts';
import type { ScreenshotRoutePort } from './contracts.ts';
import { VideoService, freeBytesOf, type VideoHostPort, type VideoStatus } from './video-service.ts';
import type { VideoRecord } from '../../recordings-video.ts';
import { DEFAULT_VIDEO_FORMAT, type VideoFormat } from '../../video-formats.ts';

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
  /** The display host's video recorder; without it video is unavailable on every platform. */
  videoHost?: VideoHostPort;
  /** The Recorder's Video format setting. */
  videoFormat?: () => Promise<VideoFormat>;
  /** The formats this PC's GPU records, for callers that choose one per clip. */
  videoFormats?: () => Promise<VideoFormat[]>;
  videoPollMs?: number;
  videoFreeBytes?(directory: string): Promise<number>;
  /** Re-encodes one eye of a recorded clip with the display host; absent when this build has no host to do it. */
  exportEye?(input: string | FileHandle, output: string, eye: Eye, signal: AbortSignal, maxBytes?: number, bytes?: number): Promise<void>;
}

export class ScreenshotService implements ScreenshotRoutePort {
  readonly store: ScreenshotStore;
  readonly video: VideoService;
  private busy = false;

  private readonly ports: ScreenshotPorts;

  constructor(ports: ScreenshotPorts) { this.ports = ports; this.store = new ScreenshotStore(ports.workspace, ports.userRoot);
    this.video = new VideoService({
      userRoot: ports.userRoot, run: ports.run, pollMs: ports.videoPollMs, format: ports.videoFormat ?? (async () => DEFAULT_VIDEO_FORMAT), offered: ports.videoFormats && (() => this.ports.videoFormats!()),
      host: ports.videoHost ?? { owner: () => null, writerPid: () => null, availability: () => 'This build cannot record video.', start: () => { throw new Error('This build cannot record video.'); } },
      freeBytes: ports.videoFreeBytes ?? freeBytesOf,
    });
  }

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

  async list(): Promise<{ screenshots: ScreenshotRecord[]; videos: VideoRecord[]; video: VideoStatus; capture: { available: boolean; platform: ScreenshotPlatform | null; busy: boolean } }> {
    const run = this.ports.run();
    return { screenshots: await this.store.list(), videos: await this.video.list(), video: this.video.status(), capture: { available: run.phase === 'running' && !!run.platform, platform: run.phase === 'running' ? run.platform ?? null : null, busy: this.busy } };
  }

  exportEye(input: string | FileHandle, output: string, eye: Eye, signal: AbortSignal, maxBytes?: number, bytes?: number): Promise<void> {
    if (!this.ports.exportEye) throw new EyeExportError('This build cannot export one eye');
    return this.ports.exportEye(input, output, eye, signal, maxBytes, bytes);
  }

  openFolder(record: ScreenshotRecord | null): Promise<void> { return this.ports.openFolder(this.store.photoRoot, record ? this.store.imagePath(record) : undefined); }

  videoFormats(): Promise<VideoFormat[]> { return this.ports.videoFormats?.() ?? Promise.resolve([]); }

  async openVideoFolder(record: VideoRecord | null): Promise<void> { const store = this.video.store; return this.ports.openFolder(store.videoRoot, record ? await store.readablePath(record) : undefined); }
}
