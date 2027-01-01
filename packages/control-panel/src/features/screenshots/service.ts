import { EyeExportError, type Eye } from '../../eye-export.ts';
import fs, { type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from '../../http.ts';
import { ScreenshotStore, type ScreenshotLayout, type ScreenshotRecord, type ScreenshotPlatform } from '../../screenshots.ts';
import { EYE_FALLBACKS, type HeadsetPhoto } from '../../headset-eye-capture.ts';
import type { MediaSyncReading } from '../../headset-adb.ts';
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
  /** Both eyes of one headset frame, written to `target` as a side-by-side PNG; or the single system photo written to `file`, in MR or with the reason it is not two eyes. */
  captureHeadset(target: string): Promise<HeadsetPhoto>;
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
  /** Reads the Quest's log again for what became of the capture made at headset clock `since`; null while no headset has taken a photo. */
  mediaSyncWindow(window: { since: string; removedAfter: number | null; until: string | null }): Promise<MediaSyncReading | null>;
  /** The file of a Hands take the Recorder lists, or null when it lists none with this ID. */
  takeFile(id: string): Promise<string | null>;
}

/** What Recordings owes the person about the headset keeping a copy of its captures, kept on this PC. */
interface MediaSyncNoteState { seen: boolean; gotIt: boolean }

export class ScreenshotService implements ScreenshotRoutePort {
  readonly store: ScreenshotStore;
  readonly video: VideoService;
  private busy = false;
  private readonly noteFile: string;

  private readonly ports: ScreenshotPorts;

  constructor(ports: ScreenshotPorts) { this.ports = ports; this.store = new ScreenshotStore(ports.workspace, ports.userRoot);
    this.video = new VideoService({
      userRoot: ports.userRoot, run: ports.run, pollMs: ports.videoPollMs, format: ports.videoFormat ?? (async () => DEFAULT_VIDEO_FORMAT), offered: ports.videoFormats && (() => this.ports.videoFormats!()),
      host: ports.videoHost ?? { owner: () => null, writerPid: () => null, availability: () => 'This build cannot record video.', start: () => { throw new Error('This build cannot record video.'); } },
      freeBytes: ports.videoFreeBytes ?? freeBytesOf,
    });
    this.noteFile = path.join(this.store.photoRoot, '..', 'media-sync-note.json');
  }

  async capture({ waitForMediaSync = false } = {}): Promise<ScreenshotRecord & { mediaSync?: MediaSyncReading }> {
    const run = this.ports.run();
    if (run.phase !== 'running' || !run.projectId || !run.platform) throw new HttpError(409, 'Start an app first: there is nothing to capture');
    if (this.busy) throw new HttpError(409, 'A screenshot is being taken');
    this.busy = true;
    const { platform } = run;
    const app = run.projectId.replace(/^bundled:/, 'bundled-').replaceAll('/', '-');
    let target = '', pending: Promise<MediaSyncReading> | undefined;
    try {
      const { id, target: file } = await this.store.begin(app, platform, 'png');
      target = file;
      let layout: ScreenshotLayout = 'single', scene: 'app' | undefined, mode: 'mr' | 'vr' | undefined, mono: string | undefined;
      if (platform === 'browser') await fs.writeFile(file, await this.ports.capturePreviewPage());
      else if (platform === 'headset') {
        const shot = await this.ports.captureHeadset(file);
        if (shot.stereo) { mode = shot.mode; layout = 'sbs'; scene = 'app'; }
        else { target = shot.file; pending = shot.mediaSync; if ('why' in shot) mono = EYE_FALLBACKS[shot.why]; else mode = shot.mode; }
      }
      else {
        // Desktop and Station run the same display host, which answers whether its view was 3D (both eyes side by side).
        if ((await this.ports.captureHostPage(file)).stereo) layout = 'sbs';
      }
      const record = await this.store.commit({ id, target, app, appName: run.projectName ?? run.projectId, platform, layout, takenAt: Date.now(), ...(scene ? { scene } : {}), ...(mode ? { mode } : {}), ...(mono ? { mono } : {}) });
      // The photo is finished here. Only a caller that logs the reading (the Headset stereo photos test) waits for it; for everyone
      // else it arrives later and turns on the Recordings note.
      const noted = pending?.then(async reading => { await this.noteMediaSync(reading); return reading; }).catch(() => undefined);
      if (!waitForMediaSync) { void noted; return record; }
      const mediaSync = await noted;
      return mediaSync ? { ...record, mediaSync } : record;
    } catch (error) {
      if (target) await fs.rm(target, { force: true }).catch(() => {});
      throw error instanceof HttpError ? error : new HttpError(500, (error as Error).message);
    } finally { this.busy = false; }
  }

  async list(): Promise<{ screenshots: ScreenshotRecord[]; videos: VideoRecord[]; video: VideoStatus; capture: { available: boolean; platform: ScreenshotPlatform | null; busy: boolean }; mediaSyncNote: boolean }> {
    const run = this.ports.run();
    return { screenshots: await this.store.list(), videos: await this.video.list(), video: this.video.status(), capture: { available: run.phase === 'running' && !!run.platform, platform: run.phase === 'running' ? run.platform ?? null : null, busy: this.busy }, mediaSyncNote: await this.mediaSyncNote() };
  }

  exportEye(input: string | FileHandle, output: string, eye: Eye, signal: AbortSignal, maxBytes?: number, bytes?: number): Promise<void> {
    if (!this.ports.exportEye) throw new EyeExportError('This build cannot export one eye');
    return this.ports.exportEye(input, output, eye, signal, maxBytes, bytes);
  }

  openFolder(record: ScreenshotRecord | null): Promise<void> { return this.ports.openFolder(this.store.photoRoot, record ? this.store.imagePath(record) : undefined); }

  videoFormats(): Promise<VideoFormat[]> { return this.ports.videoFormats?.() ?? Promise.resolve([]); }

  async openVideoFolder(record: VideoRecord | null): Promise<void> { const store = this.video.store; return this.ports.openFolder(store.videoRoot, record ? await store.readablePath(record) : undefined); }

  private async noteState(): Promise<MediaSyncNoteState> {
    try {
      const saved = JSON.parse(await fs.readFile(this.noteFile, 'utf8')) as Partial<MediaSyncNoteState>;
      return { seen: saved.seen === true, gotIt: saved.gotIt === true };
    } catch { return { seen: false, gotIt: false }; }
  }
  private async saveNoteState(state: MediaSyncNoteState): Promise<void> {
    await fs.mkdir(path.dirname(this.noteFile), { recursive: true });
    await fs.writeFile(this.noteFile, JSON.stringify(state));
  }

  /** A headset capture read as sync on makes the Recordings note due; off and unread never do. Video capture calls this too. */
  async noteMediaSync(reading: MediaSyncReading): Promise<void> {
    if (reading.preference !== 'on') return;
    const state = await this.noteState();
    if (!state.seen) await this.saveNoteState({ ...state, seen: true });
  }
  /** Whether Recordings still owes the note: sync was read as on and Got it was not pressed on this PC. */
  async mediaSyncNote(): Promise<boolean> { const state = await this.noteState(); return state.seen && !state.gotIt; }
  async acknowledgeMediaSyncNote(): Promise<void> { await this.saveNoteState({ ...await this.noteState(), gotIt: true }); }
  mediaSyncWindow(window: { since: string; removedAfter: number | null; until: string | null }): Promise<MediaSyncReading | null> { return this.ports.mediaSyncWindow(window); }
  async openTakeFolder(id: string): Promise<void> {
    const file = await this.ports.takeFile(id);
    if (!file) throw new HttpError(404, 'That recording is no longer there');
    await this.ports.openFolder(path.dirname(file), file);
  }
}
