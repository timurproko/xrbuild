import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { verifyDelivery } from '../src/delivery-gates.ts';
// @ts-expect-error plain JavaScript module without type declarations
import { NOTICE, stageVendored } from '../../../tools/vendored/stage.mjs';

// A made-up vendored package staged into a package tree: the unchanged package leak gate must accept it.
test('vendored files staged with their licence and notice pass the package leak gate', async t => {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'vendored-staging-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const repo = path.join(root, 'core'), pkg = path.join(root, 'package');
  const files: Record<string, Buffer> = {
    'LICENSE.md': Buffer.from('Copyright (c) Example Authors\nPermission is hereby granted...\n'),
    'profiles/sample/profile.json': Buffer.from('{ "id": "sample-profile" }\r\n'),
    'profiles/sample/left.glb': Buffer.from([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]),
  };
  const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
  const dir = path.join(repo, 'third_party', 'sample-assets');
  for (const [p, b] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, 'files', p)), { recursive: true });
    await fs.writeFile(path.join(dir, 'files', p), b);
  }
  await fs.writeFile(path.join(dir, 'vendored.json'), JSON.stringify({
    version: 1, id: 'sample-assets',
    upstream: { name: 'example', url: 'https://example.org/', version: '1.0.0',
      archive: { url: 'https://registry.npmjs.org/example/-/example-1.0.0.tgz', sha256: 'a'.repeat(64), root: 'package/' } },
    licence: { id: 'MIT', file: 'LICENSE.md' },
    files: Object.fromEntries(Object.entries(files).map(([p, b]) => [p, { size: b.length, sha256: sha(b) }])),
  }));
  await fs.mkdir(path.join(pkg, 'app'), { recursive: true });
  await fs.writeFile(path.join(pkg, 'app', 'index.html'), '<!doctype html><title>App</title>\n');
  const staged: { path: string; sha256: string }[] = await stageVendored('sample-assets', path.join(pkg, 'app', 'models'), { repo });
  assert.deepEqual(staged.map(f => f.path), ['LICENSE.md', 'profiles/sample/left.glb', 'profiles/sample/profile.json', NOTICE]);
  const declared: Record<string, string> = { 'app/index.html': sha(await fs.readFile(path.join(pkg, 'app', 'index.html'))) };
  for (const f of staged) declared[`app/models/${f.path}`] = f.sha256;
  await verifyDelivery(pkg, declared);
});
