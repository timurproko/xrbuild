// A large package build hashed, copied and scanned its files on the panel's own thread, so the open page stopped
// getting answers until it showed Session closed. Large files now go to worker threads: these tests hold that the
// panel's thread stays free while they are checked, and that digests and verdicts are the same as before.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { checkedCopy, digest } from '../src/package-content.ts';
import { deliveryFindings } from '../src/delivery-gates.ts';
import { rangeDigest } from '../src/mesh-archive.ts';
import { scanOnWorker, WORKER_BYTES } from '../src/byte-workers.ts';

const MiB = 1024 * 1024;
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/**
 * A plugin's model file well above WORKER_BYTES: bytes no decoding reads as text, an author path in UTF-16 at an odd
 * offset and the build tool's name across a 1 MiB read boundary.
 */
async function largePlugin(t: TestContext, size = 24 * MiB) {
  const root = await temporaryDirectory(t, { prefix: 'byte-workers' });
  const bytes = Buffer.alloc(size);
  for (let i = 0; i < size; i++) bytes[i] = 0x80 | (i * 31 & 0x7f);
  Buffer.from('C:\\Users\\author\\build\\tracker.pdb\0', 'utf16le').copy(bytes, 9 * MiB + 1);
  Buffer.from('xrb_tracker', 'latin1').copy(bytes, 17 * MiB - 4);
  const relative = 'plugins/tracker/model.bin', file = path.join(root, relative);
  await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, bytes);
  return { root, file, relative, bytes, declared: { [relative]: sha256(bytes) } };
}

test('large files hash, copy and scan to the same digests and findings as their bytes give', async t => {
  const f = await largePlugin(t);
  assert.ok(f.bytes.length > WORKER_BYTES);
  assert.equal(await digest(f.file), sha256(f.bytes));
  const offset = 3 * MiB + 5, size = 6 * MiB + 777;
  assert.equal(await rangeDigest(f.file, offset, size), sha256(f.bytes.subarray(offset, offset + size)));
  const copy = path.join(await temporaryDirectory(t, { prefix: 'byte-workers-copy' }), 'model.bin');
  assert.equal(await checkedCopy(f.file, copy, sha256(f.bytes)), f.bytes.length);
  assert.ok((await fs.readFile(copy)).equals(f.bytes));
  assert.deepEqual(await deliveryFindings(f.root, f.declared), [
    { path: f.relative, reason: 'build-tool marker (packages have no branding exceptions)' },
    { path: f.relative, reason: 'absolute author path' },
  ]);
  // A worker's failure is the gate's failure, never a clean verdict.
  await assert.rejects(scanOnWorker({ file: path.join(f.root, 'missing.bin'), relative: 'plugins/tracker/missing.bin', strict: true, detailed: false, protectedRoots: [] }), /ENOENT/);
});

test('checking a large file leaves the panel thread free to answer', async t => {
  const f = await largePlugin(t);
  const before = performance.eventLoopUtilization();
  await deliveryFindings(f.root, f.declared);
  // Scanned on this thread, the pass keeps it busy almost all the time (0.99 measured over a 3.2 GB tracker plugin).
  const { utilization } = performance.eventLoopUtilization(before);
  assert.ok(utilization < 0.5, `the panel thread was busy ${Math.round(utilization * 100)}% of the check`);
});

test('a cancelled check of a large file stops with the cancellation and the next check still answers', async t => {
  const f = await largePlugin(t);
  const controller = new AbortController();
  const scan = scanOnWorker({ file: f.file, relative: f.relative, strict: true, detailed: false, protectedRoots: [] }, controller.signal);
  controller.abort();
  await assert.rejects(scan, { name: 'AbortError' });
  assert.equal(await digest(f.file), sha256(f.bytes));
});
