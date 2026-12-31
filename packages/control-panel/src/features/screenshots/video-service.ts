// Video of a running app: one clip at a time, owned by the run it was started in. The host writes the H.264 file as it
// goes, in whole fragments; this service reserves the clip, watches the disk, and ends it on Stop, when the run ends, or
// when the host cannot go on, always keeping what was finished and saying why a clip is shorter than asked.
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from '../../http.ts';
import type { ScreenshotPlatform } from '../../screenshots.ts';
import { VideoStore, type VideoRecord } from '../../recordings-video.ts';
import type { ScreenshotRun } from './service.ts';

export interface HostVideoStop { ok: boolean; frames?: number; durationMs?: number; width?: number; height?: number; stereo?: boolean; reason?: string;
  /** The host did not answer, so it may still be writing the clip. */
  writerMayBeLive?: boolean }
export interface VideoHostPort {
  /** Null when the running display host can record, else why it cannot. */
  availability(): string | null;
  /** Identity of the display host now running; a clip is bound to the one it began in and never touches a later run's. */
  owner(): object | null;
  /** Process id of the writer of a clip started now. */
  writerPid(): number | null;
  start(file: string, owner: object | null): Promise<{ width: number; height: number; stereo: boolean; bitrate: number }>;
  stop(owner: object | null): Promise<HostVideoStop>;
  /** The host ended the clip by itself (the page changed size, the disk filled, the app closed). */
  onStopped(listener: (answer: HostVideoStop) => void): () => void;
  /** Fires once `owner` is no longer the running host (its run ended or another run replaced it). */
  onRunEnded(listener: () => void, owner: object | null): () => void;
}
export interface VideoPorts {
  userRoot?: string;
  run(): ScreenshotRun;
  host: VideoHostPort;
  freeBytes(directory: string): Promise<number>;
  /** How often the disk is checked while recording. */
  pollMs?: number;
  /** How long a clip waits for the host's own answer after its run ends, before keeping what is on disk. */
  endGraceMs?: number;
}

export type VideoPhase = 'idle' | 'starting' | 'recording' | 'stopping' | 'saving';
export interface VideoStatus { phase: VideoPhase; id: string | null; elapsedMs: number; available: boolean; reason: string | null; stereo: boolean }

export const START_FREE_BYTES = 1024 ** 3;
export const STOP_FREE_BYTES = 256 * 1024 ** 2;

const UNAVAILABLE: Partial<Record<ScreenshotPlatform, string>> = {
  browser: 'Browser video is off until recording the owned preview viewport is verified on this PC.',
  headset: 'Headset video is off until a wearer-view recording is verified on a headset.',
};

interface Active { owner: object | null; record: VideoRecord; phase: VideoPhase; startedAt: number; stereo: boolean; timer?: ReturnType<typeof setInterval>; offs: (() => void)[]; settling?: Promise<VideoRecord>; early?: HostVideoStop; opened?: boolean }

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
    const current: Active = { owner, record, phase: 'starting', startedAt: Date.now(), stereo: false, offs: [] };
    this.current = current;
    // Listeners are in place before the request is sent, so an answer that comes straight after the start is never lost.
    current.offs.push(this.ports.host.onStopped(answer => { if (current.phase === 'starting') current.early = answer; else void this.settle(current, answer).catch(() => {}); }));
    try {
      sameRun();
      const started = await this.ports.host.start(this.store.filePath(record), owner);
      current.record = { ...record, width: started.width, height: started.height, layout: started.stereo ? 'sbs' : 'single' };
      current.stereo = current.record.layout === 'sbs';
      current.opened = true;
      await this.store.write(current.record);
    } catch (error) {
      this.current = null;
      for (const off of current.offs) off();
      // A host that cannot be shown to have closed the clip still owns it: the record stays, marked as written by it, for a later recovery.
      if (!current.opened && (error as { writerMayBeLive?: boolean }).writerMayBeLive) throw new HttpError(409, 'The display host did not confirm it had not started the video; any file it made is kept and recovered once the host has ended.');
      // A clip the host already opened is closed first, and only a clip with a closed writer is removed.
      // A host that was replaced, or that answers its stop with the writer still held, keeps the file for recovery.
      let live = current.opened === true && this.ports.host.owner() !== owner;
      if (current.opened && !live) live = await this.ports.host.stop(owner).then(answer => answer.writerMayBeLive === true, (stopError: { writerMayBeLive?: boolean }) => stopError.writerMayBeLive === true);
      if (!live) await (current.opened ? this.store.remove(record) : this.store.removeReservation(record)).catch(() => {});
      throw error instanceof HttpError ? error : new HttpError(409, (error as Error).message);
    }
    current.phase = 'recording';
    current.startedAt = Date.now();
    current.offs.push(this.ports.host.onRunEnded(() => {
      // The host answers its own shutdown first when it can; this keeps whatever is on disk when it could not.
      setTimeout(() => { void this.settle(current, { ok: false, reason: 'The app ended before the recording was stopped.' }).catch(() => {}); }, this.ports.endGraceMs ?? 1500);
    }, owner));
    current.timer = setInterval(() => { void this.watchDisk(current); }, this.ports.pollMs ?? 2000);
    // The run may have ended, or the host closed the clip, while the record was being written.
    if (current.early) void this.settle(current, current.early).catch(() => {});
    else if (this.ports.host.owner() !== owner) void this.settle(current, { ok: false, reason: 'The app ended before the recording was stopped.' }).catch(() => {});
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
    const answer = await this.ports.host.stop(current.owner).catch((error: Error & { writerMayBeLive?: boolean }): HostVideoStop => ({ ok: false, reason: error.message, writerMayBeLive: error.writerMayBeLive === true }));
    return this.settle(current, reason && !answer.writerMayBeLive ? { ...answer, reason } : answer);
  }

  /** Ends `current` only: a late answer or timer of an earlier clip never reaches the clip that replaced it. */
  private settle(current: Active, answer: HostVideoStop): Promise<VideoRecord> {
    current.settling ??= (async () => {
      current.phase = 'saving';
      if (current.timer) clearInterval(current.timer);
      for (const off of current.offs) off();
      try {
        // A writer that did not answer may still be writing: the file is neither trimmed nor listed until it has ended.
        if (answer.writerMayBeLive) throw new HttpError(409, `${answer.reason ?? 'The display host did not close the video.'} The clip is kept and appears in Recordings once the host has ended.`);
        const reason = answer.reason || (answer.ok ? undefined : 'The recording ended unexpectedly.');
        const kept = await this.store.finish(current.record, { durationMs: answer.durationMs, width: answer.width, height: answer.height, reason });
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
