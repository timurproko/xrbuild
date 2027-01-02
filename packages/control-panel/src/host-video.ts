// The display host's video clip, seen from the panel: one clip from its start request to the host's terminal answer for that id,
// or the host process ending. A timeout, a dead pipe or a repeated stop never closes it, so a writer is never assumed gone while
// it may still run.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { isVideoFormat, type VideoFormat } from './video-formats.ts';

export interface HostVideoStop { ok: boolean; frames?: number; dropped?: number; durationMs?: number; width?: number; height?: number; reason?: string;
  /** The host refused to start and never owned the file, so whatever is at that path is not this clip's. */
  refused?: boolean }
export interface HostClip {
  /** Resolves once the host's encoder accepted a first real frame; rejects with why when the clip ended without one. */
  opened: Promise<{ width: number; height: number }>;
  /** Resolves once, never rejects, when the clip's writer is gone: the host answered the clip's end, or the host process ended. */
  closed: Promise<HostVideoStop>;
  /** Asks the host to close the clip, whatever state it is in; its outcome is `closed`. Repeating changes nothing. */
  stop(): void;
}
type Opened = { width: number; height: number };
interface Clip { id: string; opened: boolean; open(started: Opened): void; end(answer: Record<string, unknown>): void }

/** Why a display host cannot record video, or null when it can: `running` is whether one is up, `status` its latest status line. */
export function hostVideoAvailability(running: boolean, status: { videoCapture?: boolean; videoOff?: string } | null | undefined): string | null {
  if (!running) return 'The display host is not running.';
  if (status?.videoOff) return status.videoOff;
  return status?.videoCapture === true ? null : 'This display host was built before video recording. Rebuild it to record video.';
}

export class HostVideoClips {
  private clip?: Clip;

  /** An "@video {json}" answer from the host; answers for any clip but the current one are ignored. */
  answered(answer: Record<string, unknown>): void {
    const clip = this.clip;
    if (!clip || String(answer.id) !== clip.id) return;
    if (answer.event === 'started' && answer.ok === true) { clip.open({ width: Number(answer.width), height: Number(answer.height) }); return; }
    if (answer.event === 'started' || answer.event === 'stopped') clip.end(answer);
  }

  /** Writes the start command for `file`, the empty file known as `fileId`, in `format` to `child`; throws when a clip is still open or the path is not one line. */
  start(child: ChildProcess, file: string, format: VideoFormat, fileId: string): HostClip {
    const pipe = child.stdin;
    if (!pipe?.writable) throw new Error('The display host is not running');
    if (/[\r\n\0]/.test(file) || !/^\d+:\d+$/.test(fileId)) throw new Error('The video path is not valid');
    if (!isVideoFormat(format)) throw new Error('That video format is not known');
    if (this.clip) throw new Error('The previous video is still being finished.');
    const id = randomUUID().replaceAll('-', '').slice(0, 12);
    let open!: (started: Opened) => void, fail!: (error: Error) => void, close!: (answer: HostVideoStop) => void;
    const opened = new Promise<Opened>((resolve, reject) => { open = resolve; fail = reject; });
    const closed = new Promise<HostVideoStop>(resolve => { close = resolve; });
    opened.catch(() => {});
    const clip: Clip = {
      id, opened: false,
      open: started => { clip.opened = true; open(started); },
      end: answer => {
        if (this.clip !== clip) return;
        this.clip = undefined;
        child.off('close', ended);
        const reason = typeof answer.reason === 'string' && answer.reason ? answer.reason : undefined;
        // A clip stopped as soon as its first frame went in is answered "stopped" without a separate "started".
        if (!clip.opened) { if (answer.event === 'stopped' && answer.ok === true) open({ width: Number(answer.width) || 0, height: Number(answer.height) || 0 }); else fail(new Error(reason ?? 'The display host could not start the video')); }
        // The host's own refusal of a start means it never owned a file; its loss before a start may have left footage.
        close({ ok: answer.ok === true && answer.event === 'stopped', ...(answer.event === 'started' && answer.ok === false && answer.gone !== true ? { refused: true } : {}), frames: Number(answer.frames) || 0, dropped: Number(answer.dropped) || 0, durationMs: Number(answer.durationMs) || 0, width: Number(answer.width) || 0, height: Number(answer.height) || 0, ...(reason ? { reason } : {}) });
      },
    };
    const ended = () => clip.end(clip.opened ? { event: 'stopped', ok: false, reason: 'The app ended before the recording was stopped.' } : { event: 'started', ok: false, gone: true, reason: 'The run ended before the video started' });
    this.clip = clip;
    child.once('close', ended);
    pipe.write(`v${id},${format},${fileId},${file}\n`, () => {});
    return { opened, closed, stop: () => { if (this.clip === clip && pipe.writable) pipe.write(`x${id}\n`, () => {}); } };
  }
}
