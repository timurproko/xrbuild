import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';

export type Eye = 'left' | 'right';

export class EyeExportError extends Error {
  /** Settles once the program has really ended: an error that came early, because it would not stop, still names when its output is safe to remove. */
  closed: Promise<void> = Promise.resolve();
}

export interface EyeExportRequest {
  /** The display host program, which re-encodes one eye of a side-by-side clip when started with --export-eye. */
  exe: string;
  /** Arguments that come before the host's own, so a test can stand a script in for the program. */
  prefix?: readonly string[];
  input: string;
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

/** Runs the host's one-shot eye export and resolves when it wrote a complete clip of only that eye's pixels. */
export function exportEye(request: EyeExportRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    // A request already cancelled never starts the program.
    if (request.signal?.aborted) { reject(new EyeExportError('The export was cancelled')); return; }
    const child = (request.spawn ?? spawn)(request.exe, [...request.prefix ?? [], `--export-eye=${request.eye}`, `--export-in=${request.input}`, `--export-out=${request.output}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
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
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { out += chunk; });
    // An 'error' after the program started can mean it could not be stopped: it may still hold the output, so only its exit ends this.
    child.on('error', error => {
      if (child.pid === undefined) { ended(); finish(fail(`The export could not start: ${error.message}`)); return; }
      stopped ??= fail(`The export could not be stopped: ${error.message}`);
    });
    child.on('close', async () => {
      ended();
      if (stopped) { finish(stopped); return; }
      const line = out.split(/\r?\n/).find(row => row.startsWith('@video '));
      let answer: { ok?: boolean; reason?: string } = {};
      try { answer = line ? JSON.parse(line.slice('@video '.length)) : {}; } catch { /* an unreadable answer is a failed export */ }
      if (!answer.ok) { finish(fail(answer.reason || 'The export did not finish')); return; }
      // The size is read once more at the end: an export can pass its budget and finish between two polls.
      const size = request.maxBytes === undefined ? 0 : await fs.stat(request.output).then(stats => stats.size, () => 0);
      if (request.maxBytes !== undefined && size > request.maxBytes) finish(fail('The saved eye grew past the free space reserved for it.')); else finish();
    });
  });
}
