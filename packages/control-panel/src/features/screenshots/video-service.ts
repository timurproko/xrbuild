// Video of a running app: one clip at a time, owned by the run it was started in. The host writes the file as it goes, in
// whole fragments; this service reserves the clip, watches the disk, and ends it on Stop, when the run ends, or when the host
// cannot go on. The file decides what is kept: one whole fragment keeps the clip, none removes it, and the first reason a clip
// ends early is the one it keeps.
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from '../../http.ts';
import type { ScreenshotPlatform } from '../../screenshots.ts';
import { VideoStore, type VideoRecord } from '../../recordings-video.ts';
import type { ScreenshotRun } from './service.ts';
import { VIDEO_FORMATS, type VideoFormat } from '../../video-formats.ts';

export interface HostVideoStop { ok: boolean; frames?: number; dropped?: number; durationMs?: number; width?: number; height?: number; stereo?: boolean; reason?: string;
  /** The host refused to start and never owned the file, so whatever is at that path is not this clip's. */
  refused?: boolean }
/** One clip in the display host, from its start request to its one terminal outcome. */
export interface HostClip {
  /** Resolves once the host's encoder accepted a first real frame; rejects with why when the clip ended without one. */
  opened: Promise<{ width: number; height: number; stereo: boolean }>;
  /** Resolves once, never rejects, when the clip's writer is gone: the host answered the clip's end, or the host process ended. */
  closed: Promise<HostVideoStop>;
  /** Asks the host to close the clip, whatever state it is in; its outcome is `closed`. Repeating changes nothing. */
  stop(): void;
}
export interface VideoHostPort {
  /** Null when the running display host can record, else why it cannot. */
  availability(): string | null;
  /** Identity of the display host now running; a clip is bound to the one it began in and never touches a later run's. */
  owner(): object | null;
  /** Process id of the writer of a clip started now. */
  writerPid(): number | null;
  /** Throws why the host cannot take a clip now. */
  start(file: string, format: VideoFormat, owner: object | null, fileId: string): HostClip;
}
export interface VideoPorts {
  userRoot?: string;
  run(): ScreenshotRun;
  host: VideoHostPort;
  /** The video format chosen in the Recorder's settings, read each time a clip starts. */
  format(): Promise<VideoFormat>;
  /** The formats this PC's GPU records; a clip is refused in any other, whoever chose it. Left out, every format is tried. */
  offered?: () => Promise<VideoFormat[]>;
  /** When a process started; see `VideoStore`. Read from the system when left out. */
  processStart?: (pid: number) => Promise<number | null>;
  freeBytes(directory: string): Promise<number>;
  /** How often the disk is checked while recording. */
  pollMs?: number;
  /** How long Start waits for the first frame, and Stop for the clip to close, before answering that the clip is still being finished. */
  openMs?: number;
  closeMs?: number;
}

export type VideoPhase = 'idle' | 'starting' | 'recording' | 'stopping' | 'saving';
export interface VideoStatus { phase: VideoPhase; id: string | null; elapsedMs: number; available: boolean; reason: string | null; stereo: boolean }

export const START_FREE_BYTES = 1024 ** 3;
export const STOP_FREE_BYTES = 256 * 1024 ** 2;

const UNAVAILABLE: Partial<Record<ScreenshotPlatform, string>> = {
  browser: 'Browser video is off until recording the owned preview viewport is verified on this PC.',
  headset: 'Headset video is off until a wearer-view recording is verified on a headset.',
};

interface Active { record: VideoRecord; phase: VideoPhase; startedAt: number; stereo: boolean; handle: HostClip; done: Promise<VideoRecord>; timer?: ReturnType<typeof setInterval>; reason?: string; settling?: Promise<VideoRecord>; blind: number }

export class VideoService {
  readonly store: VideoStore;
  private readonly ports: VideoPorts;
  private current: Active | null = null;
  /** Set before Start's first await, so a second press while the first still checks the disk cannot begin another clip. */
  private reserved = false;

  constructor(ports: VideoPorts) { this.ports = ports; this.store = new VideoStore(ports.userRoot, ports.processStart); }

  get activeId(): string | null { return this.current?.record.id ?? null; }

  private unavailable(run: ScreenshotRun): string | null {
    if (run.phase !== 'running' || !run.projectId || !run.platform) return 'Start an app first: there is nothing to record.';
    return UNAVAILABLE[run.platform] ?? this.ports.host.availability();
  }

  status(): VideoStatus {
    const run = this.ports.run(), reason = this.current ? null : this.unavailable(run);
    return { phase: this.current?.phase ?? 'idle', id: this.current?.record.id ?? null, elapsedMs: this.current ? Date.now() - this.current.startedAt : 0, available: !reason, reason, stereo: this.current?.stereo ?? false };
  }

  /** Starts a clip in the Recorder's chosen format, or in `format` when a caller (the Debug Tests comparison) asks for one. */
  async start(format?: VideoFormat): Promise<VideoRecord> {
    const run = this.ports.run();
    if (this.current || this.reserved) throw new HttpError(409, 'A video is already being recorded');
    const reason = this.unavailable(run);
    if (reason) throw new HttpError(409, reason);
    this.reserved = true;
    try { return await this.begin(run, this.ports.host.owner(), format); } finally { this.reserved = false; }
  }

  private async begin(run: ScreenshotRun, owner: object | null, asked?: VideoFormat): Promise<VideoRecord> {
    const sameRun = () => { if (this.ports.host.owner() !== owner) throw new HttpError(409, 'The run ended before the recording started.'); };
    // Space that cannot be read is not space: recording that may fill the disk is not started.
    const free = await this.ports.freeBytes(this.store.videoRoot).catch(() => null);
    sameRun();
    if (free === null) throw new HttpError(409, 'The free space where videos are kept could not be read, so recording was not started.');
    if (free < START_FREE_BYTES) throw new HttpError(409, 'Less than 1 GB is free where videos are kept, so recording would soon stop.');
    const format = asked ?? await this.ports.format();
    const offered = await this.ports.offered?.();
    sameRun();
    if (offered && !offered.includes(format)) throw new HttpError(409, `This PC cannot record ${VIDEO_FORMATS.find(f => f.value === format)?.label ?? format}. Choose another video format in the Recorder settings.`);
    const app = run.projectId!.replace(/^bundled:/, 'bundled-').replaceAll('/', '-'), platform = run.platform!;
    // The record names the process that writes the clip (the display host) by id and start time, so a recovery waits for that writer, not for this panel.
    const writer = this.ports.host.writerPid();
    if (!writer) throw new HttpError(409, 'The display host is not running.');
    const writerStart = await this.store.startOf(writer);
    const record = await this.store.begin({ app, appName: run.projectName ?? run.projectId!, platform, layout: 'single', width: 0, height: 0, owner: writer, ...(writerStart ? { ownerStart: writerStart } : {}) });
    let handle: HostClip;
    try { sameRun(); handle = this.ports.host.start(this.store.filePath(record), format, owner, record.fileId!); } catch (error) {
      await this.store.removeReservation(record).catch(() => {});
      throw error instanceof HttpError ? error : new HttpError(409, (error as Error).message);
    }
    // The clip's one terminal outcome settles it, whatever else happens to this request.
    const current: Active = { record, phase: 'starting', startedAt: Date.now(), stereo: false, handle, blind: 0, done: undefined as unknown as Promise<VideoRecord> };
    current.done = handle.closed.then(answer => this.settle(current, answer));
    current.done.catch(() => {});
    this.current = current;
    let timer: ReturnType<typeof setTimeout> | undefined, started: Awaited<HostClip['opened']>;
    try {
      const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new HttpError(409, 'The display host did not start the video in time, so it was asked to close it.')), this.ports.openMs ?? 30_000); });
      started = await Promise.race([handle.opened, late]);
    } catch (error) {
      // What the host managed to write before it closed stays a clip: its outcome, read from the file, decides, never this refusal.
      current.reason ??= (error as Error).message;
      handle.stop();
      await Promise.race([current.done.catch(() => {}), new Promise(resolve => setTimeout(resolve, this.ports.closeMs ?? 20_000).unref?.())]);
      throw error instanceof HttpError ? error : new HttpError(409, (error as Error).message);
    } finally { clearTimeout(timer); }
    // A clip the host already closed is settled by that outcome.
    if (current.settling) return current.done;
    current.stereo = started.stereo;
    current.phase = 'recording';
    current.startedAt = Date.now();
    current.timer = setInterval(() => { void this.watchDisk(current); }, this.ports.pollMs ?? 2000);
    return { ...record, width: started.width, height: started.height, layout: started.stereo ? 'sbs' : 'single' };
  }

  private async watchDisk(current: Active): Promise<void> {
    if (this.current !== current || current.phase !== 'recording') return;
    const free = await this.ports.freeBytes(this.store.videoRoot).catch(() => null);
    if (this.current !== current || current.phase !== 'recording') return;
    // A space reading that keeps failing is as unsafe as a full disk: what is written so far is kept and the clip ends.
    current.blind = free === null ? current.blind + 1 : 0;
    if (current.blind >= 3) await this.stop('The free space could not be read, so the recording was stopped.').catch(() => {});
    else if (free !== null && free < STOP_FREE_BYTES) await this.stop('The disk was almost full.').catch(() => {});
  }

  /** Stops the clip and keeps it. `reason` marks it partial; without one a clean stop gives a complete clip. */
  async stop(reason?: string): Promise<VideoRecord> {
    const current = this.current;
    if (!current || current.phase !== 'recording') throw new HttpError(409, 'No video is being recorded');
    current.phase = 'stopping';
    current.reason ??= reason;
    current.handle.stop();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const slow = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new HttpError(409, 'The display host is still finishing the video. It appears in Recordings once it has finished.')), this.ports.closeMs ?? 20_000); });
      return await Promise.race([current.done, slow]);
    } finally { clearTimeout(timer); }
  }

  /** Ends `current` once its writer is gone. */
  private settle(current: Active, answer: HostVideoStop): Promise<VideoRecord> {
    current.settling ??= (async () => {
      current.phase = 'saving';
      if (current.timer) clearInterval(current.timer);
      try {
        if (answer.refused) { await this.store.removeReservation(current.record); throw new HttpError(409, `Nothing was recorded: ${answer.reason ?? 'the display host refused the video'}`); }
        const reason = current.reason || answer.reason || (answer.ok ? undefined : 'The recording ended unexpectedly.');
        const kept = await this.store.finish(current.record, { dropped: answer.dropped, reason });
        if (!kept) throw new HttpError(409, `Nothing was recorded${answer.reason ? `: ${answer.reason}` : ''}`);
        return kept;
      } finally { if (this.current === current) this.current = null; }
    })();
    return current.settling;
  }

  /** Recovers clips whose writer has ended, only while no clip is being started or recorded here. */
  async list(): Promise<VideoRecord[]> {
    if (!this.current && !this.reserved) await this.store.recover(() => this.activeId).catch(() => {});
    return this.store.list();
  }
}

/** Free bytes of the volume that holds `directory`, read from its nearest existing ancestor: asking never creates anything. */
export async function freeBytesOf(directory: string): Promise<number> {
  let at = directory;
  for (;;) {
    try { const stats = await fs.statfs(at); return Number(stats.bavail) * Number(stats.bsize); } catch (error) {
      const parent = path.dirname(at);
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || parent === at) throw error;
      at = parent;
    }
  }
}
