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

/** Runs the host's one-shot eye export and resolves when it wrote a complete clip of only that eye's pixels. */
export function exportEye(request: EyeExportRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(request.exe, [...request.prefix ?? [], `--export-eye=${request.eye}`, `--export-in=${request.input}`, `--export-out=${request.output}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve();
    };
    const abort = () => { child.kill(); finish(new EyeExportError('The export was cancelled')); };
    const timer = setTimeout(() => { child.kill(); finish(new EyeExportError('The export took too long')); }, request.timeoutMs ?? FIVE_MINUTES);
    if (request.signal?.aborted) { abort(); return; }
    request.signal?.addEventListener('abort', abort, { once: true });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { out += chunk; });
    child.on('error', error => finish(new EyeExportError(`The export could not start: ${error.message}`)));
    child.on('close', () => {
      const line = out.split(/\r?\n/).find(row => row.startsWith('@video '));
      let answer: { ok?: boolean; reason?: string } = {};
      try { answer = line ? JSON.parse(line.slice('@video '.length)) : {}; } catch { /* an unreadable answer is a failed export */ }
      if (answer.ok) finish(); else finish(new EyeExportError(answer.reason || 'The export did not finish'));
    });
  });
}
