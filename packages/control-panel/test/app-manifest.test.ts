import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readProject, saveManifest, discoverAll, unregisteredApps, MANIFEST } from '../src/projects.ts';

test('neutral manifest wins, while legacy apps are read and saved without implicit migration', async t => {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'app-manifest-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dir = path.join(root, 'projects/unsorted/example'); await fs.mkdir(dir, { recursive: true });
  const legacy = JSON.stringify({ name: 'Legacy', kind: 'app' });
  await fs.writeFile(path.join(dir, 'xrb-project.json'), legacy);
  await fs.writeFile(path.join(dir, 'package.json'), '{}');
  let p = (await readProject(dir, 'example', 'unsorted'))!;
  assert.equal(p.manifest?.name, 'Legacy'); assert.equal(p.manifestFile, 'xrb-project.json');
  await saveManifest(dir, { ...p.manifest!, name: 'Edited' }, p.manifestMtimeMs);
  assert.equal(await fs.access(path.join(dir, MANIFEST)).then(() => true, () => false), false);
  assert.deepEqual(await unregisteredApps(root), []);
  await fs.writeFile(path.join(dir, MANIFEST), JSON.stringify({ name: 'Neutral', kind: 'app' }));
  p = (await discoverAll(root))[0]; assert.equal(p.manifest?.name, 'Neutral'); assert.equal(p.manifestFile, MANIFEST);
  await fs.writeFile(path.join(dir, MANIFEST), '{');
  assert.equal((await readProject(dir, 'example', 'unsorted'))!.manifest, null, 'invalid preferred file must not fall back');
});
