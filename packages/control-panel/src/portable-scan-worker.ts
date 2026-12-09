// One window of the portable native root search, on the calling thread or on a scan worker (portable-scan.ts).
// Part of the portable verifier's rules: a change here may change a verdict (PORTABLE_VERIFIER_FILES).
import fs from 'node:fs';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { containsProtectedAuthorPath } from './vendor-path-reviews.ts';

/** Bytes per window; each window also repeats the previous `overlap` bytes. */
export const SCAN_WINDOW = 1024 * 1024;

/** Enough to hold any complete encoded root spelling across a window edge, and at least 16 KiB of path. */
export function scanOverlap(roots: readonly string[]): number {
  return Math.max(16384, ...roots.map(root => Buffer.byteLength(root, 'utf8') * 12 + 16));
}

/** Window k of a file of `size` bytes: what the streaming loop built from the previous window's tail and chunk k. */
export function scanWindow(k: number, size: number, overlap: number): { start: number; end: number } {
  return { start: Math.max(0, k * SCAN_WINDOW - overlap), end: Math.min((k + 1) * SCAN_WINDOW, size) };
}

/** Full real roots in every decoding the search covers: UTF-8, latin1 and UTF-16LE at either alignment. */
export function windowLeaks(bytes: Buffer, roots: readonly string[]): boolean {
  for (const text of [bytes.toString('utf8'), bytes.toString('latin1'), bytes.toString('utf16le'), bytes.subarray(1).toString('utf16le')])
    if (containsProtectedAuthorPath(text, roots)) return true;
  return false;
}

/** Reads window k through an open descriptor; a short read means the file changed under the search. */
export function readWindow(fd: number, k: number, size: number, overlap: number): Buffer {
  const { start, end } = scanWindow(k, size, overlap), bytes = Buffer.alloc(end - start);
  let read = 0;
  while (read < bytes.length) {
    const count = fs.readSync(fd, bytes, read, bytes.length - read, start + read);
    if (!count) throw new Error('native output changed during portable verification');
    read += count;
  }
  return bytes;
}

export interface ScanRequest { id: number; fd: number; window: number; size: number; overlap: number; roots: readonly string[] }
export type ScanReply = { id: number; leaks: boolean } | { id: number; error: string };

if (!isMainThread && workerData?.role === 'portable-scan') {
  parentPort!.on('message', (request: ScanRequest) => {
    let reply: ScanReply;
    try { reply = { id: request.id, leaks: windowLeaks(readWindow(request.fd, request.window, request.size, request.overlap), request.roots) }; }
    catch (error) { reply = { id: request.id, error: (error as Error)?.message ?? String(error) }; }
    parentPort!.postMessage(reply);
  });
}
