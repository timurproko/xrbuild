// Video of a running app: one clip at a time, owned by the run it was started in. The host writes the H.264 file as it
// goes, in whole fragments; this service reserves the clip, watches the disk, and ends it on Stop, when the run ends, or
// when the host cannot go on, always keeping what was finished and saying why a clip is shorter than asked.
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from '../../http.ts';
import type { ScreenshotPlatform } from '../../screenshots.ts';
import { VideoStore, type VideoRecord } from '../../recordings-video.ts';
import type { ScreenshotRun } from './service.ts';

export interface HostVideoStop { ok: boolean; frames?: number; durationMs?: number; width?: number; height?: number; stereo?: boolean; reason?: string }
/** One clip in the display host, from its start request to its one terminal outcome. */
export interface HostClip {
  /** Resolves once the host's encoder accepted a first real frame; rejects with why when the clip ended without one. */
  opened: Promise<{ width: number; height: number; stereo: boolean; bitrate: number }>;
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
  start(file: string, owner: object | null): HostClip;
}
export interface VideoPorts {
  userRoot?: string;
  run(): ScreenshotRun;
  host: VideoHostPort;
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

interface Active { owner: object | null; record: VideoRecord; phase: VideoPhase; startedAt: number; stereo: boolean; handle: HostClip; done: Promise<VideoRecord>; timer?: ReturnType<typeof setInterval>; reason?: string; discard?: string; writing?: Promise<unknown>; opened?: boolean; settling?: Promise<VideoRecord> }

export class VideoService {
  readonly store: VideoStore;
  private readonly ports: VideoPorts;
  private current: Active | null = null;
  /** Set before Start's first await, so a second press while the first still checks the disk cannot begin another clip. */
  private reserved = false;

  constructor(ports: VideoPorts) { this.ports = ports; this.store = new VideoStore(ports.userRoot); }

  get activeId(): string | null { return this.current?.record.id ?? null; }

  private unavailable(run: ScreenshotRun): string | null {
    if (run.phase !== 'running' || !run.projectId || !run.platform) return 'Start an app first: there is nothing to record.';
    return UNAVAILABLE[run.platform] ?? this.ports.host.availability();
  }

  status(): VideoStatus {
    const run = this.ports.run(), reason = this.current ? null : this.unavailable(run);
    return { phase: this.current?.phase ?? 'idle', id: this.current?.record.id ?? null, elapsedMs: this.current ? Date.now() - this.current.startedAt : 0, available: !reason, reason, stereo: this.current?.stereo ?? false };
  }

  async start(): Promise<VideoRecord> {
    const run = this.ports.run();
    if (this.current || this.reserved) throw new HttpError(409, 'A video is already being recorded');
    const reason = this.unavailable(run);
    if (reason) throw new HttpError(409, reason);
    this.reserved = true;
    try { return await this.begin(run, this.ports.host.owner()); } finally { this.reserved = false; }
  }

  private async begin(run: ScreenshotRun, owner: object | null): Promise<VideoRecord> {
    const sameRun = () => { if (this.ports.host.owner() !== owner) throw new HttpError(409, 'The run ended before the recording started.'); };
    const free = await this.ports.freeBytes(this.store.videoRoot).catch(() => Infinity);
    sameRun();
    if (free < START_FREE_BYTES) throw new HttpError(409, 'Less than 1 GB is free where videos are kept, so recording would soon stop.');
    const app = run.projectId!.replace(/^bundled:/, 'bundled-').replaceAll('/', '-'), platform = run.platform!;
    // The record names the process that writes the clip (the display host), so a recovery waits for that writer, not for this panel.
    const record = await this.store.begin({ app, appName: run.projectName ?? run.projectId!, platform, layout: 'single', width: 0, height: 0, owner: this.ports.host.writerPid() ?? process.pid });
    let handle: HostClip;
    try { sameRun(); handle = this.ports.host.start(this.store.filePath(record), owner); } catch (error) {
      await this.store.removeReservation(record).catch(() => {});
      throw error instanceof HttpError ? error : new HttpError(409, (error as Error).message);
    }
    // The clip's one terminal outcome settles it, whatever else happens to this request.
    const current: Active = { owner, record, phase: 'starting', startedAt: Date.now(), stereo: false, handle, done: undefined as unknown as Promise<VideoRecord> };
    current.done = handle.closed.then(answer => this.settle(current, answer));
    current.done.catch(() => {});
    this.current = current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new HttpError(409, 'The display host did not start the video in time, so it was asked to close it.')), this.ports.openMs ?? 30_000); });
      const started = await Promise.race([handle.opened, late]);
      // A clip the host already closed is settled by that outcome; its record is not rewritten as still recording.
      if (current.settling) return await current.done;
      current.opened = true;
      current.record = { ...record, width: started.width, height: started.height, layout: started.stereo ? 'sbs' : 'single' };
      current.stereo = current.record.layout === 'sbs';
      current.writing = this.store.write(current.record);
      await current.writing;
    } catch (error) {
      // The clip is closed by its own outcome and then removed; a host that is slow to close it leaves that to happen on its own.
      current.discard = (error as Error).message;
      handle.stop();
      await Promise.race([current.done.catch(() => {}), new Promise(resolve => setTimeout(resolve, this.ports.closeMs ?? 20_000).unref?.())]);
      throw error instanceof HttpError ? error : new HttpError(409, (error as Error).message);
    } finally { clearTimeout(timer); }
    // The host may have closed the clip while its record was being written: that outcome already settled it.
    if (current.settling) return current.done;
    current.phase = 'recording';
    current.startedAt = Date.now();
    current.timer = setInterval(() => { void this.watchDisk(current); }, this.ports.pollMs ?? 2000);
    return current.record;
  }

  private async watchDisk(current: Active): Promise<void> {
    if (this.current !== current || current.phase !== 'recording') return;
    const free = await this.ports.freeBytes(this.store.videoRoot).catch(() => Infinity);
    if (free < STOP_FREE_BYTES && this.current === current && current.phase === 'recording') await this.stop('The disk was almost full.').catch(() => {});
  }

  /** Stops the clip and keeps it. `reason` marks it partial; without one a clean stop gives a complete clip. */
  async stop(reason?: string): Promise<VideoRecord> {
    const current = this.current;
    if (!current || current.phase !== 'recording') throw new HttpError(409, 'No video is being recorded');
    current.phase = 'stopping';
    current.reason = reason;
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
        await current.writing?.catch(() => {});
        // Playable footage the host closed is kept even when the request that asked for it gave up: the terminal outcome decides.
        const playable = answer.ok && (answer.frames ?? 0) > 0;
        if (current.discard && !playable) {
          await (current.opened ? this.store.remove(current.record) : this.store.removeReservation(current.record)).catch(() => {});
          throw new HttpError(409, current.discard);
        }
        const reason = current.reason || current.discard || answer.reason || (answer.ok ? undefined : 'The recording ended unexpectedly.');
        // The layout comes from the terminal answer, which the host sends in the same turn as its start acknowledgement.
        const kept = await this.store.finish(current.record, { durationMs: answer.durationMs, width: answer.width, height: answer.height, stereo: answer.stereo, reason });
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
