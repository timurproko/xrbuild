// The portable native verifier's rules: which runtime files are searched, the windows a file is searched in, and the
// verdict for one file. PORTABLE_VERIFIER names these rules; portable-verifier.test.ts records them.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { plainPath } from './package-content.ts';
import { scanDeliveryFile } from './delivery-scan.ts';
import { REVIEWED_RUNTIME_PATH_HASHES, REVIEWED_SUPPLIER_FILES, reviewedSupplierFile, supplierScanMatches, type ReviewedSupplierFile } from './delivery-gates.ts';
import { SCAN_WINDOW, scanOverlap, scanWindow, windowLeaks, type ScanReply, type ScanRequest } from './portable-scan-worker.ts';

/**
 * Raise when a verdict of the files below could differ: a runtime verified by another number is scanned again in full.
 * The roots and the reviewed supplier hashes are part of the verification key itself.
 */
export const PORTABLE_VERIFIER = 4;
export const PORTABLE_VERIFIER_FILES: readonly string[] = ['packages/control-panel/src/portable-scan.ts', 'packages/control-panel/src/portable-scan-worker.ts',
  'packages/control-panel/src/delivery-scan.ts', 'packages/control-panel/src/radiance-pixels.ts', 'packages/control-panel/src/vendor-path-reviews.ts', 'packages/control-panel/src/author-root-backstop.ts', 'packages/control-panel/src/delivery-gates.ts'];

/** The package-native selection: the files whose bytes are searched. */
export const isPortableNativeMember = (relative: string) => /\.(exe|dll)$/i.test(relative);

/**
 * What a file's verdict depends on besides its path and bytes; a receipt records it as `portableCheck`. Callers use the
 * defaults; the supplier records, reviewed table and verifier are parameters so tests can build keys from fixed inputs.
 */
export function portableVerificationKey(roots: readonly string[], suppliers: Readonly<Record<string, ReviewedSupplierFile>> = REVIEWED_SUPPLIER_FILES, reviewed: Readonly<Record<string, string>> = REVIEWED_RUNTIME_PATH_HASHES, verifier = PORTABLE_VERIFIER): string {
  return createHash('sha256').update(JSON.stringify({ verifier, roots: [...roots], reviewed: Object.entries(reviewed).sort(), suppliers: Object.entries(suppliers).sort() })).digest('hex');
}

/**
 * Files above this size (four windows) are searched on worker threads; smaller ones would mostly pay thread start-up.
 * A literal: a scan worker reaches this module through an import cycle before portable-scan-worker.ts is evaluated,
 * so nothing at this module's top level may read its bindings.
 */
export const PARALLEL_SCAN_BYTES = 4 * 1024 * 1024;
export const scanWorkerCount = () => Math.max(1, Math.min(os.availableParallelism() - 1, 12));

interface PoolWorker { worker: Worker; busy: boolean }

/**
 * Worker threads for one verification, started as windows need them and ended by close(). A scan hands out one window
 * at a time to an idle worker and settles like the sequential loop: the verdict of the first window, in file order,
 * that leaks or fails. Windows after it are not started; the scan returns only when every read it started has ended.
 */
export class RootScanPool {
  #workers: PoolWorker[] = [];
  #replies = new Map<number, (reply: ScanReply) => void>();
  #broken: ((error: Error) => void) | null = null;
  #ids = 0;
  readonly width: number;
  constructor(width = scanWorkerCount()) { this.width = width; }
  /** Workers currently started. */
  get workers() { return this.#workers.length; }

  #idle(): PoolWorker | undefined {
    const idle = this.#workers.find(entry => !entry.busy);
    if (idle || this.#workers.length >= this.width) return idle;
    const entry: PoolWorker = { worker: new Worker(new URL('./portable-scan-worker.ts', import.meta.url), { workerData: { role: 'portable-scan' } }), busy: false };
    entry.worker.on('message', (reply: ScanReply) => { entry.busy = false; const settle = this.#replies.get(reply.id); this.#replies.delete(reply.id); settle?.(reply); });
    entry.worker.on('error', error => this.#broken?.(error instanceof Error ? error : new Error(String(error))));
    // close() forgets its workers before ending them; any other exit fails the scan in progress and is replaced later.
    entry.worker.on('exit', () => {
      if (!this.#workers.includes(entry)) return;
      this.#workers.splice(this.#workers.indexOf(entry), 1);
      this.#broken?.(new Error('A portable scan worker stopped'));
    });
    this.#workers.push(entry);
    return entry;
  }

  /** `fd` must stay open until this settles. */
  scan(fd: number, size: number, roots: readonly string[], signal?: AbortSignal): Promise<boolean> {
    signal?.throwIfAborted();
    const overlap = scanOverlap(roots), count = Math.ceil(size / SCAN_WINDOW), outcomes = new Map<number, ScanReply>();
    return new Promise<boolean>((resolve, reject) => {
      let next = 0, first = Infinity, running = 0, settled = false;
      const done = (settle: () => void) => { settled = true; this.#broken = null; signal?.removeEventListener('abort', aborted); settle(); };
      const fail = (error: unknown) => { if (settled) return; settled = true; this.#replies.clear(); this.close().then(() => done(() => reject(error)), () => done(() => reject(error))); };
      const aborted = () => fail(signal!.reason);
      const step = () => { try { pump(); } catch (error) { fail(error); } };
      const pump = () => {
        if (settled) return;
        if (signal?.aborted) return fail(signal.reason);
        for (let entry; next < count && next < first && (entry = this.#idle());) {
          const window = next++, id = ++this.#ids;
          entry.busy = true; running++;
          this.#replies.set(id, reply => {
            running--; outcomes.set(window, reply);
            if ('error' in reply || reply.leaks) first = Math.min(first, window);
            step();
          });
          entry.worker.postMessage({ id, fd, window, size, overlap, roots: [...roots] } satisfies ScanRequest);
        }
        if (running) return;
        const decisive = outcomes.get(first);
        done(() => !decisive ? resolve(false) : 'error' in decisive ? reject(new Error(decisive.error)) : resolve(true));
      };
      this.#broken = fail;
      signal?.addEventListener('abort', aborted, { once: true });
      step();
    });
  }

  async close(): Promise<void> {
    const workers = this.#workers; this.#workers = [];
    await Promise.all(workers.map(entry => entry.worker.terminate()));
  }
}

/**
 * Full real roots, including encoded spellings and either UTF-16 alignment, in every window of the file. With a pool,
 * a file above PARALLEL_SCAN_BYTES is searched on its workers; the windows and the verdict are the same either way.
 */
export async function rootLeak(file: string, roots: readonly string[], signal?: AbortSignal, pool?: RootScanPool): Promise<boolean> {
  signal?.throwIfAborted();
  await plainPath(file);
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat();
    if (pool && size > PARALLEL_SCAN_BYTES) return await pool.scan(handle.fd, size, roots, signal);
    const overlap = scanOverlap(roots);
    for (let k = 0; k * SCAN_WINDOW < size; k++) {
      signal?.throwIfAborted();
      const { start, end } = scanWindow(k, size, overlap), bytes = Buffer.alloc(end - start);
      for (let read = 0; read < bytes.length;) {
        const { bytesRead } = await handle.read(bytes, read, bytes.length - read, start + read);
        if (!bytesRead) throw new Error('native output changed during portable verification');
        read += bytesRead;
      }
      if (windowLeaks(bytes, roots)) return true;
    }
    signal?.throwIfAborted();
    return false;
  } finally { await handle.close(); }
}

/**
 * A runtime file's verdict: a path the marker scan finds blocks it unless its exact supplier hash is reviewed (core-authored
 * host/helper bytes never qualify), and any actual author or build root blocks it, reviewed supplier files included.
 */
export async function portableFileLeaks(file: string, relative: string, hash: string, roots: readonly string[], signal?: AbortSignal, pool?: RootScanPool, reviewed: Readonly<Record<string, string>> = REVIEWED_RUNTIME_PATH_HASHES, suppliers: Readonly<Record<string, ReviewedSupplierFile>> = REVIEWED_SUPPLIER_FILES): Promise<boolean> {
  const supplier = reviewedSupplierFile(relative, hash, suppliers);
  const leaks = await scanDeliveryFile(file, relative, false, signal, !!supplier, supplier ? roots : []);
  const recorded = !!supplier && supplierScanMatches(supplier, leaks);
  return (leaks.author && reviewed[relative] !== hash && !recorded) || (!!supplier && !recorded) || await rootLeak(file, roots, signal, pool);
}
