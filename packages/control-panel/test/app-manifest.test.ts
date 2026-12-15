import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { readProject, saveManifest, discoverAll, unregisteredApps, validateManifest, MANIFEST } from '../src/projects.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

test('neutral manifest wins, while legacy apps are read and saved without implicit migration', async t => {
  const root = await temporaryDirectory(t, { prefix: 'app-manifest' });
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

test('manifest validation checks the app-settings namespace independently of Render', () => {
  const base = { name: 'Example', kind: 'app', rendering: { antialias: 'fxaa' } };
  const toggle = { id: 'music', label: 'Music', type: 'toggle', default: true };
  for (const fields of [{}, { appSettings: [] }, { appSettings: [toggle], appSettingValues: { music: false } }])
    assert.deepEqual(validateManifest({ ...base, ...fields }, '.'), []);
  assert.deepEqual(validateManifest({ ...base, appSettings: [toggle, toggle] }, '.').map(x => x.field), ['appSettings.1.id']);
  assert.deepEqual(validateManifest({ ...base, appSettingValues: { music: true } }, '.').map(x => x.field), ['appSettingValues.music']);
  assert.deepEqual(validateManifest({ ...base, appSettings: [toggle], appSettingValues: { music: 'false' } }, '.').map(x => x.field), ['appSettingValues.music']);
});
