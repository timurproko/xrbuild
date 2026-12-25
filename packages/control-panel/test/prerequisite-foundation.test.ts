import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { userPrerequisite } from '../src/user-prerequisite.ts';
import { prepareDelivery } from '../src/build-pipeline.ts';
import { panelSetupAdapter } from '../ui/features/hands/hands-mesh-setup.js';
import { packagedSetupAdapter } from '../ui/features/console/packaged-setup.js';
import { stageDesktopPackage } from '@xr-build/desktop-package/testing';
import { prerequisitePackageFixture, stagePrerequisiteFixture } from './prerequisite-package.fixture.ts';
import { surfacePrerequisite } from './user-prerequisite.fixture.ts';

test('one neutral plugin crosses declaration, adapters, checked staging and relocated Desktop readback', async t => {
  const f = await prerequisitePackageFixture(t), { staged } = await stagePrerequisiteFixture(f, path.join(f.root, 'checked'));
  const mesh = JSON.parse(await fs.readFile(path.join(staged.runtimeDir, 'hand-mesh/mesh.json'), 'utf8'));
  const { resources, ...raw } = mesh.prerequisite;
  assert.deepEqual(userPrerequisite(raw), surfacePrerequisite());
  const events: string[] = [];
  const host = packagedSetupAdapter(raw, { choose: async () => ({ token: 'chosen-one', name: 'surface.zip', size: 3 }),
    install: async () => { events.push('install'); return { state: 'available' }; }, cancel: async () => { events.push('cancel'); }, hide: () => { events.push('hide'); } });
  assert.equal((await host.plan()).input.label, raw.texts.fileLabel);
  assert.equal((await host.install(await host.choose(), () => {})).done, true);
  await host.cancel(); host.hide({ running: false, done: true }); assert.deepEqual(events, ['install', 'cancel', 'hide']);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ items: [], destination: 'home', downloadBytes: 0, installedBytes: 0,
    input: { label: raw.texts.fileLabel, accept: raw.accept.join(',') } }));
  const panel = panelSetupAdapter({ owner: 'workspace:surface', label: 'Surface' });
  assert.deepEqual((await panel.plan()).input, (await host.plan()).input);
  await stageDesktopPackage(staged, path.join(f.root, 'package'));
  await fs.rename(path.join(f.root, 'package'), path.join(f.root, 'relocated'));
  assert.deepEqual(await fs.readFile(path.join(f.root, 'relocated/hand-mesh/mesh.json')), await fs.readFile(path.join(staged.runtimeDir, 'hand-mesh/mesh.json')));
  assert.equal(await fs.readFile(path.join(f.root, 'relocated', resources.module), 'utf8'), await fs.readFile(path.join(staged.runtimeDir, resources.module), 'utf8'));
  assert.equal(JSON.parse(await fs.readFile(path.join(f.root, 'relocated/app.json'), 'utf8')).handMesh.prerequisite.view, resources.view);
  // No executable, model validator, native picker or real user store was used by this foundation fixture.
});
test('no Hand, None, disabled and ordinary packages retain previous behavior despite installed prerequisite metadata', async t => {
  const f = await prerequisitePackageFixture(t);
  for (const [name, options] of [
    ['no-hand', { ...f.options, handPolicy: 'off' as const }],
    ['none', { ...f.options, mesh: { ...f.options.mesh, choice: { version: 1, selected: null, settings: {} } } }],
    ['disabled', { ...f.options, mesh: { ...f.options.mesh, choice: { ...f.options.mesh.choice as object, enabled: false } } }],
  ] as const) {
    const staged = await prepareDelivery(options, path.join(f.root, name));
    assert.equal(staged.config?.handMesh, undefined);
    assert.equal(Object.keys(staged.stagedTree!.files).some(file => /prerequisites|hand-mesh|mesh-supervisor/.test(file)), false);
  }
  delete f.declaration.packagePolicy!.prerequisite; await f.receipt();
  const staged = await prepareDelivery(f.options, path.join(f.root, 'ordinary'));
  assert.deepEqual(staged.config!.handMesh, { version: 1, manifest: 'hand-mesh/mesh.json' });
  assert.equal(JSON.parse(await fs.readFile(path.join(staged.runtimeDir, 'hand-mesh/mesh.json'), 'utf8')).prerequisite, undefined);
});
test('the existing CPU-only packageability check still refuses without rewriting settings or trying another generation', async t => {
  const f = await prerequisitePackageFixture(t);
  f.declaration.settings.push({ key: 'compute', label: 'Compute', type: 'select', default: 'accelerated', options: [{ value: 'cpu', label: 'CPU' }, { value: 'accelerated', label: 'Accelerated' }] });
  f.declaration.packagePolicy!.execution = { setting: 'compute', values: ['cpu'] };
  await f.receipt(); const before = structuredClone(f.options.mesh.choice);
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'unsupported-mode')), /unless it runs on CPU/);
  assert.deepEqual(f.options.mesh.choice, before);
  assert.equal(f.declaration.settings[0].default, 'accelerated');
  await assert.rejects(fs.access(f.options.out));
});
