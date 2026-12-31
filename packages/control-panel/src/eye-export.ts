import { spawn } from 'node:child_process';

export type Eye = 'left' | 'right';

export class EyeExportError extends Error {}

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
}

const FIVE_MINUTES = 5 * 60_000;
const STOP_GRACE_MS = 5_000;

/** Runs the host's one-shot eye export and resolves when it wrote a complete clip of only that eye's pixels. */
export function exportEye(request: EyeExportRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    // A request already cancelled never starts the program.
    if (request.signal?.aborted) { reject(new EyeExportError('The export was cancelled')); return; }
    const child = spawn(request.exe, [...request.prefix ?? [], `--export-eye=${request.eye}`, `--export-in=${request.input}`, `--export-out=${request.output}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    let settled = false;
    let stopped: EyeExportError | null = null;
    let grace: ReturnType<typeof setTimeout> | undefined;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(grace);
      request.signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve();
    };
    // The program may still hold the output open after it is killed: the caller removes the output only once it has closed
    // (or, for a program that will not die, after a bounded wait, saying so).
    const stop = (error: EyeExportError) => {
      if (stopped) return;
      stopped = error;
      child.kill();
      grace = setTimeout(() => finish(new EyeExportError(`${error.message}, and the export program did not end`)), STOP_GRACE_MS);
    };
    const abort = () => stop(new EyeExportError('The export was cancelled'));
    const timer = setTimeout(() => stop(new EyeExportError('The export took too long')), request.timeoutMs ?? FIVE_MINUTES);
    request.signal?.addEventListener('abort', abort, { once: true });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { out += chunk; });
    child.on('error', error => finish(new EyeExportError(`The export could not start: ${error.message}`)));
    child.on('close', () => {
      if (stopped) { finish(stopped); return; }
      const line = out.split(/\r?\n/).find(row => row.startsWith('@video '));
      let answer: { ok?: boolean; reason?: string } = {};
      try { answer = line ? JSON.parse(line.slice('@video '.length)) : {}; } catch { /* an unreadable answer is a failed export */ }
      if (answer.ok) finish(); else finish(new EyeExportError(answer.reason || 'The export did not finish'));
    });
  });
}
