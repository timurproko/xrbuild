import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import fs, { type FileHandle } from 'node:fs/promises';
import { bitrateFor, type VideoFormat } from './video-formats.ts';

export type Eye = 'left' | 'right';

export class EyeExportError extends Error {
  /** Settles once the program has really ended: an error that came early, because it would not stop, still names when its output is safe to remove. */
  closed: Promise<void> = Promise.resolve();
}

export interface EyeExportRequest {
  /** The `ffmpeg` program shipped beside the display host, which crops one eye of a side-by-side clip and encodes it again. */
  exe: string;
  /** The clip's format and its encoder's name (from the host's format probe): the eye is saved in the same format. */
  format: VideoFormat;
  encoder: string;
  /** The clip's own size, both eyes wide; the eye is half of it. */
  width: number;
  height: number;
  /** Arguments that come before the host's own, so a test can stand a script in for the program. */
  prefix?: readonly string[];
  input: string | FileHandle;
  /** The bytes of `input` that are the clip: what is served to the viewer, so a saved eye never reads a cut-off tail. */
  bytes?: number;
  output: string;
  eye: Eye;
  /** Ends the export early, as a closed download does; the host is stopped and the caller removes the partial output. */
  signal?: AbortSignal;
  timeoutMs?: number;
  /** The most bytes the output may reach; a re-encode is not assumed to be smaller than its input. Past it the export is stopped. */
  maxBytes?: number;
  /** How often the output's size is read against `maxBytes`. */
  pollMs?: number;
  /** How long a program that was asked to stop may take before the export gives up waiting and answers; its output is released only when it has ended. */
  killGraceMs?: number;
  /** Replaces the process launcher, so a test can make a program that cannot be stopped. */
  spawn?: typeof spawn;
}

const FIVE_MINUTES = 5 * 60_000;

/** The program's arguments: the chosen half of every frame, encoded again in the clip's format and written as the host writes clips. */
export function eyeArguments(request: Pick<EyeExportRequest, 'eye' | 'input' | 'bytes' | 'output' | 'format' | 'encoder' | 'width' | 'height'>): string[] {
  const options: Record<string, string[]> = { _nvenc: ['-preset', 'p4'], _amf: ['-usage', 'lowlatency'], _mf: ['-hw_encoding', '1'] };
  const extra = Object.entries(options).find(([suffix]) => request.encoder.endsWith(suffix))?.[1] ?? [];
  const crop = `crop=iw/2:ih:${request.eye === 'left' ? '0' : 'iw/2'}:0`;
  return ['-v', 'error', '-nostdin', '-n', '-i', request.bytes === undefined ? request.input as string : 'pipe:0', '-an', '-vf', `${crop},format=nv12`, '-c:v', request.encoder, ...extra,
    '-b:v', String(bitrateFor(request.width / 2, request.height, request.format)), '-g', '30', '-bf', '0', ...(request.format === 'hevc' ? ['-tag:v', 'hvc1'] : []),
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', request.output];
}

/** Runs the shipped `ffmpeg` once and resolves when it exits having written the eye's clip. */
export function exportEye(request: EyeExportRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    // A request already cancelled never starts the program.
    if (request.signal?.aborted) { reject(new EyeExportError('The export was cancelled')); return; }
    const child = (request.spawn ?? spawn)(request.exe, [...request.prefix ?? [], ...eyeArguments(request)], { windowsHide: true, stdio: [request.bytes === undefined ? 'ignore' : 'pipe', 'ignore', 'pipe'] });
    // A clip with a cut-off tail is read through a pipe, so the program sees exactly the bytes the viewer plays and no more.
    // The program may reach end of input after a failed read and still exit 0 with a shorter clip, so the export succeeds only once the
    // whole prefix was fed.
    let fed = request.bytes === undefined, readFailure = '', read = 0;
    if (request.bytes !== undefined && child.stdin) (typeof request.input === 'string' ? createReadStream(request.input, { start: 0, end: request.bytes - 1 }) : request.input.createReadStream({ start: 0, end: request.bytes - 1, autoClose: false })).on('data', chunk => { read += chunk.length; }).on('end', () => { if (read !== request.bytes) readFailure = 'the file ends before its playable part does'; }).on('error', error => { readFailure = error.message; child.stdin?.destroy(); }).pipe(child.stdin).on('finish', () => { fed = true; }).on('error', () => {});
    let out = '';
    let settled = false;
    let ended!: () => void;
    const closed = new Promise<void>(resolve => { ended = resolve; });
    const fail = (message: string) => Object.assign(new EyeExportError(message), { closed });
    let stopped: EyeExportError | null = null;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(budget);
      clearTimeout(grace);
      request.signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve();
    };
    // The program may still hold the output open after it is killed: this settles only when it has closed, so the caller never
    // removes an output a live program still writes.
    let grace: ReturnType<typeof setTimeout> | undefined;
    const stop = (error: EyeExportError) => {
      if (stopped) return;
      stopped = error;
      // A program that cannot be stopped must not leave the caller's response pending for ever: it is answered after a grace.
      grace = setTimeout(() => finish(stopped ?? error), request.killGraceMs ?? 10_000);
      try { child.kill(); } catch { /* the grace answers for a program that cannot be stopped */ }
    };
    const budget = setInterval(() => {
      if (request.maxBytes === undefined) return;
      void fs.stat(request.output).then(stats => { if (stats.size > request.maxBytes!) stop(fail('The saved eye grew past the free space reserved for it.')); }, () => {});
    }, request.pollMs ?? 250);
    const abort = () => stop(fail('The export was cancelled'));
    const timer = setTimeout(() => stop(fail('The export took too long')), request.timeoutMs ?? FIVE_MINUTES);
    request.signal?.addEventListener('abort', abort, { once: true });
    child.stderr!.setEncoding('utf8');
    child.stderr!.on('data', chunk => { out = (out + chunk).slice(-4000); });
    // An 'error' after the program started can mean it could not be stopped: it may still hold the output, so only its exit ends this.
    child.on('error', error => {
      if (child.pid === undefined) { ended(); finish(fail(`The export could not start: ${error.message}`)); return; }
      stopped ??= fail(`The export could not be stopped: ${error.message}`);
    });
    child.on('close', async code => {
      ended();
      if (stopped) { finish(stopped); return; }
      if (readFailure) { finish(fail(`The video could not be read: ${readFailure}`)); return; }
      if (code !== 0) { finish(fail(out.trim().split(/\r?\n/).at(-1) || 'The export did not finish')); return; }
      if (!fed) { finish(fail('The export did not read the whole video')); return; }
      if (!await fs.stat(request.output).then(stats => stats.size > 0, () => false)) { finish(fail('The export did not finish')); return; }
      // The size is read once more at the end: an export can pass its budget and finish between two polls.
      const size = request.maxBytes === undefined ? 0 : await fs.stat(request.output).then(stats => stats.size, () => 0);
      if (request.maxBytes !== undefined && size > request.maxBytes) finish(fail('The saved eye grew past the free space reserved for it.')); else finish();
    });
  });
}
