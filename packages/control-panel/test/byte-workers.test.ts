// A large package build hashed, copied and scanned its files on the panel's own thread, so the open page stopped
// getting answers until it showed Session closed. Large files now go to worker threads: these tests hold that the
// panel's thread stays free while they are checked, and that digests and verdicts are the same as before.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { checkedCopy, digest } from '../src/package-content.ts';
import { deliveryFindings } from '../src/delivery-gates.ts';
import { rangeDigest } from '../src/mesh-archive.ts';
import { scanOnWorker, WORKER_BYTES } from '../src/byte-workers.ts';
import { largePlugin, MiB, sha256 } from './fixtures/large-plugin.ts';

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
