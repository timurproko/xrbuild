// Hashing package files and the delivery gate's content scan are CPU work. On the panel's main thread they left every
// awaited file read of the panel waiting for a busy turn: plugin discovery ran 25 to 30 times slower while a large build
// copied and checked its files, and page reads waiting for discovery took up the browser's connections to the panel
// until the page could no longer confirm its session. Large files are hashed, copied and scanned on these worker threads
// instead, by the same code, so a digest or verdict cannot depend on where it ran.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { promisify } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { outsideTargetAccess } from './target-access.ts';
// Types only: a static import would close an import cycle through package-content.ts. Workers import it on first use.
import type { PinnedVendorScan, scanDeliveryFile } from './delivery-scan.ts';

/** Files and ranges above this size (four read chunks) go to the workers; smaller ones would mostly pay the hand-off. */
export const WORKER_BYTES = 4 * 1024 * 1024;
/** One core stays with the panel's thread; four is the widest file pass (PASS_WIDTH). */
const WIDTH = Math.max(1, Math.min(os.availableParallelism() - 1, 4));
/** Workers end after this long with nothing to do, so a panel between builds keeps no threads. */
const IDLE_MS = 10_000;
const CHUNK = 1024 * 1024;

export type ScanResult = Awaited<ReturnType<typeof scanDeliveryFile>>;
export interface ScanRequest { file: string; relative: string; strict: boolean; detailed: boolean; protectedRoots: readonly string[]; range?: { offset: number; size: number }; pinned?: PinnedVendorScan }
type Work =
  | { kind: 'hash'; fd: number; start: number; end: number }
  | { kind: 'copy'; input: number; output: number }
  | { kind: 'scan'; scan: ScanRequest };
type Reply = { id: number; value: unknown } | { id: number; error: string } | { id: number; aborted: true };
interface Entry { worker: Worker; replies: Map<number, (reply: Reply) => void> }

const workers: Entry[] = [];
let ids = 0, idle: ReturnType<typeof setTimeout> | undefined;
const pending = () => workers.reduce((sum, entry) => sum + entry.replies.size, 0);

function start(): Entry {
  // A target build's boundary refuses every worker started inside it, and a package target hashes and copies its large
  // files through this pool. The pool is panel work that outlives the build; a worker reads and writes only descriptors
  // the caller opened, or a path it stat'ed, under that boundary.
  const worker = outsideTargetAccess(() => new Worker(new URL(import.meta.url), { workerData: { role: 'byte-workers' } }));
  const entry: Entry = { worker, replies: new Map() };
  entry.worker.on('message', (reply: Reply) => { const settle = entry.replies.get(reply.id); entry.replies.delete(reply.id); settle?.(reply); });
  // A worker that fails or ends fails the work it holds, so a digest or a gate reports it rather than passing it.
  const stopped = (error: Error) => {
    if (!workers.includes(entry)) return;
    workers.splice(workers.indexOf(entry), 1);
    for (const [id, settle] of entry.replies) settle({ id, error: error.message });
    entry.replies.clear();
  };
  entry.worker.on('error', stopped);
  entry.worker.on('exit', () => stopped(new Error('A file worker stopped')));
  workers.push(entry);
  return entry;
}

function closeIdle() {
  if (pending()) return;
  for (const entry of workers.splice(0)) void entry.worker.terminate();
}

/**
 * A worker holding no work does not keep the process alive. An aborted piece still waits for its worker's reply, given
 * once the worker has stopped reading the caller's file, and then throws the abort reason.
 */
async function run<T>(work: Work, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  clearTimeout(idle);
  const entry = workers.find(next => !next.replies.size) ?? (workers.length < WIDTH ? start() : workers.reduce((least, next) => next.replies.size < least.replies.size ? next : least));
  const id = ++ids;
  entry.worker.ref();
  const reply = await new Promise<Reply>(resolve => {
    const abort = () => entry.worker.postMessage({ abort: id });
    entry.replies.set(id, answer => { signal?.removeEventListener('abort', abort); resolve(answer); });
    signal?.addEventListener('abort', abort, { once: true });
    entry.worker.postMessage({ id, work });
  });
  if (!entry.replies.size) entry.worker.unref();
  if (!pending()) { idle = setTimeout(closeIdle, IDLE_MS); idle.unref(); }
  signal?.throwIfAborted();
  if ('value' in reply) return reply.value as T;
  throw new Error('error' in reply ? reply.error : 'File work was stopped');
}

/** SHA-256 of an open file's bytes from `start` up to `end` or its end of file. `fd` must stay open until this settles. */
export const hashOnWorker = (fd: number, start: number, end: number, signal?: AbortSignal) => run<string>({ kind: 'hash', fd, start, end }, signal);
/**
 * Copies an open file from its start to an open empty file and returns the SHA-256 and size of the bytes read, which
 * are exactly the bytes written. Both must stay open until this settles.
 */
export const copyOnWorker = (input: number, output: number, signal?: AbortSignal) => run<{ hash: string; size: number }>({ kind: 'copy', input, output }, signal);
/** scanDeliveryFile with these arguments. */
export const scanOnWorker = (scan: ScanRequest, signal?: AbortSignal) => run<ScanResult>({ kind: 'scan', scan }, signal);

if (!isMainThread && workerData?.role === 'byte-workers') {
  const read = promisify(fs.read), write = promisify(fs.write);
  const perform = async (work: Work, signal: AbortSignal): Promise<unknown> => {
    if (work.kind === 'scan') {
      const { scanDeliveryFile } = await import('./delivery-scan.ts');
      const scan = work.scan;
      return scanDeliveryFile(scan.file, scan.relative, scan.strict, signal, scan.detailed, scan.protectedRoots, scan.range, scan.pinned);
    }
    const hash = createHash('sha256'), buffer = Buffer.allocUnsafe(CHUNK);
    if (work.kind === 'hash') {
      for (let position = work.start; position < work.end;) {
        signal.throwIfAborted();
        const { bytesRead } = await read(work.fd, buffer, 0, Math.min(CHUNK, work.end - position), position);
        if (!bytesRead) break;
        hash.update(buffer.subarray(0, bytesRead)); position += bytesRead;
      }
      return hash.digest('hex');
    }
    let size = 0;
    for (;;) {
      signal.throwIfAborted();
      const { bytesRead } = await read(work.input, buffer, 0, CHUNK, size);
      if (!bytesRead) break;
      hash.update(buffer.subarray(0, bytesRead));
      for (let written = 0; written < bytesRead;) written += (await write(work.output, buffer, written, bytesRead - written, size + written)).bytesWritten;
      size += bytesRead;
    }
    return { hash: hash.digest('hex'), size };
  };
  const running = new Map<number, AbortController>();
  parentPort!.on('message', async (message: { id: number; work: Work } | { abort: number }) => {
    if ('abort' in message) { running.get(message.abort)?.abort(); return; }
    const controller = new AbortController();
    running.set(message.id, controller);
    let reply: Reply;
    try { reply = { id: message.id, value: await perform(message.work, controller.signal) }; }
    catch (error) { reply = controller.signal.aborted ? { id: message.id, aborted: true } : { id: message.id, error: (error as Error)?.message ?? String(error) }; }
    finally { running.delete(message.id); }
    parentPort!.postMessage(reply);
  });
}
