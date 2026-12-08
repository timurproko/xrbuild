// Running progress for the long package passes, modelled on the packager's archive lines: count of total, whole percent,
// MB done, MB/s, time left and the current item, on one line, once per whole percent. Display only: it never decides what
// is read or checked.
import { performance } from 'node:perf_hooks';

export type ProgressPhase = 'resolve' | 'stage' | 'verify' | 'target';
/** Receives one finished item of a pass. */
export interface ProgressSink { add(bytes: number, item: string): void }
export interface ProgressReport extends ProgressSink {
  /** Logs the closing `done:` line with the totals and the duration, once. */
  finish(): void;
}
export interface ProgressOptions {
  log: (line: string) => void;
  phase: ProgressPhase;
  /** Lowercase activity, such as `copying`; the page names it in the dialog subtitle. */
  activity: string;
  /** Totals known before the pass starts; a missing total shows the count alone, without percentage or time left. */
  files?: number | null;
  bytes?: number | null;
  /**
   * The quiet period: a pass still advancing writes a line for its current item when it wrote none this long, so many
   * small files under one percent of the bytes never look frozen. With no total at all it is the only cadence.
   */
  intervalMs?: number;
  now?: () => number;
}

const count = (value: number) => Math.round(value).toLocaleString('en-US');
const megabytes = (bytes: number) => count(bytes / (1024 * 1024));
// Column widths: `100%`; up to `9,999 MB/s`; up to `~99,999 s left`. A pass without a total pads its counter to
// `[999,999]` and its megabytes to `99,999`. A wider value only pushes its own line's later columns out.
const PERCENT_WIDTH = 4, RATE_WIDTH = 5, LEFT_WIDTH = 14, UNKNOWN_COUNT = 999999, UNKNOWN_BYTES = 99999 * 1024 * 1024;
const seconds = (ms: number) => ms < 10000 ? (ms / 1000).toFixed(1) : count(ms / 1000);

export function progressReport(options: ProgressOptions): ProgressReport {
  const now = options.now ?? (() => performance.now()), interval = options.intervalMs ?? 10000;
  const files = options.files && options.files > 0 ? options.files : null, bytes = options.bytes && options.bytes > 0 ? options.bytes : null;
  const started = now();
  const counterWidth = (files ? `[${count(files)}/${count(files)}]` : `[${count(UNKNOWN_COUNT)}]`).length;
  const megabytesWidth = megabytes(bytes ?? UNKNOWN_BYTES).length;
  // A line when the whole percent of the bytes (of the files when the bytes total is unknown) goes up, about 100 a pass,
  // or when the pass has written none for the quiet period.
  let at = 0, done = 0, printed = -Infinity, percent = -1, finished = false;
  const fraction = () => bytes ? Math.min(1, done / bytes) : files ? Math.min(1, at / files) : null;
  return {
    add(size, item) {
      if (finished) return;
      at++; done += Math.max(0, size);
      const time = now(), part = fraction(), whole = part === null ? null : Math.floor(part * 100);
      if (at !== 1 && (whole === null || whole <= percent) && time - printed < interval) return;
      if (whole !== null) percent = whole;
      printed = time;
      const elapsed = Math.max(1, time - started), rate = done / (1024 * 1024) / (elapsed / 1000);
      // Fixed columns, so the item always starts at the same column of a pass: the counter left-aligned and padded to
      // the width of its last value, every number after it right-aligned to its widest value.
      const fields = [`${options.phase}: ${options.activity} ${`[${count(at)}${files ? `/${count(files)}` : ''}]`.padEnd(counterWidth)}`];
      if (whole !== null) fields.push(`${whole}%`.padStart(PERCENT_WIDTH));
      fields.push(`${megabytes(done).padStart(megabytesWidth)} MB`, `${count(rate).padStart(RATE_WIDTH)} MB/s`);
      if (part !== null) fields.push(`~${count(part > 0 ? elapsed * (1 - part) / part / 1000 : 0)} s left`.padStart(LEFT_WIDTH));
      fields.push(item);
      options.log(fields.join('  '));
    },
    finish() {
      if (finished) return;
      finished = true;
      options.log(`${options.phase}: ${options.activity} done: ${count(at)} files, ${megabytes(done)} MB in ${seconds(now() - started)} s`);
    },
  };
}

/** Runs one named check of a pass and logs how long it took, or after how long it failed. */
export async function timedCheck<T>(log: (line: string) => void, name: string, check: () => Promise<T>, now = () => performance.now()): Promise<T> {
  const started = now();
  let ok = false;
  try { const result = await check(); ok = true; return result; }
  finally { log(`check ${name}: ${ok ? 'done in' : 'failed after'} ${seconds(now() - started)} s`); }
}
