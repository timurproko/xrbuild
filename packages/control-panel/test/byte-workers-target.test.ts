// A package target hashes and copies its files inside its build boundary, which refuses any worker started there. Once
// large files went to worker threads, every Desktop and station package build stopped with "worker refused outside
// permitted tree". Its own file: workers live as long as the process, and the target's first large file must start one.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { checkedCopy, digest } from '../src/package-content.ts';
import { withTargetAccess } from '../src/target-access.ts';
import { largePlugin, sha256 } from './fixtures/large-plugin.ts';

test('a package target hashes and copies its large files on the file workers inside its boundary', async t => {
  const f = await largePlugin(t);
  const out = await temporaryDirectory(t, { prefix: 'byte-workers-target' }), copy = path.join(out, 'model.bin');
  const result = await withTargetAccess('desktop-package', f.root, [out], async () => ({
    digest: await digest(f.file),
    copied: await checkedCopy(f.file, copy, sha256(f.bytes)),
  }));
  assert.deepEqual(result, { digest: sha256(f.bytes), copied: f.bytes.length });
  assert.ok((await fs.readFile(copy)).equals(f.bytes));
});
