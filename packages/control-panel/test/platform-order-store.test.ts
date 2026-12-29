import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';

// Platform targets spec: a scoped save leaves the other tab's inherited or saved order intact on disk.
test('workspace layout persists each tab order without migrating on read or moving projects', async t => {
  const f = await componentSettingsFixture(t), route = '/api/layout/platform-slots';
  const initial = (await f.request('GET', '/api/projects')).json;
  const legacy = { platformOrder: ['webxr:headset', 'host:', 'webxr:'], platformOrders: { run: ['host:', 'webxr:headset', 'webxr:'], build: ['host:station', 'host:'] } };
  assert.equal((await f.request('PUT', '/api/layout', { ...initial.layout, ...legacy })).status, 200);
  const file = path.join(f.workspace, 'xrb-panel.json');
  const bytes = await fs.readFile(file, 'utf8');
  const before = (await f.request('GET', '/api/projects')).json;
  const inherited = (await f.request('GET', route)).json;
  assert.deepEqual(inherited.platformSlots, ['desktop', 'headset', 'alt']);
  assert.deepEqual(inherited.platformTabOrders, {});
  assert.equal(await fs.readFile(file, 'utf8'), bytes, 'reads never rewrite older records');

  const build = ['host:station', 'host:', 'webxr:headset'];
  const savedBuild = await f.request('PATCH', route, { revision: before.layout.revision, surface: 'build', order: build });
  assert.equal(savedBuild.status, 200);
  assert.deepEqual(savedBuild.json.platformTabOrders, { build });
  assert.equal((await f.request('PATCH', route, { revision: before.layout.revision, surface: 'run', order: [] })).status, 409);

  const run = ['host:', 'webxr:', 'webxr:headset'];
  const savedRun = await f.request('PATCH', route, { revision: savedBuild.json.revision, surface: 'run', order: run });
  assert.equal(savedRun.status, 200);
  const after = (await f.request('GET', '/api/projects')).json;
  assert.equal(after.layout.revision, savedRun.json.revision);
  assert.deepEqual(after.layout.sections, before.layout.sections);
  const identity = (catalog: any) => catalog.projects.map((p: any) => ({ id: p.id, dir: p.dir, revision: p.manifestRevision, mtime: p.manifestMtimeMs }));
  assert.deepEqual(identity(after), identity(before));

  assert.equal((await f.request('PUT', '/api/layout', { revision: after.layout.revision, sections: after.layout.sections, colors: { launcher: 'blue' } })).status, 200);
  const stored = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.deepEqual(stored.platformTabOrders, { build, run });
  assert.deepEqual(stored.platformOrder, legacy.platformOrder);
  assert.deepEqual(stored.platformOrders, legacy.platformOrders);
  assert.deepEqual((await f.request('GET', route)).json.platformTabOrders, { build, run });
});

test('platform order writes reject invalid surfaces and choice lists', async t => {
  const f = await componentSettingsFixture(t), route = '/api/layout/platform-slots';
  const { revision } = (await f.request('GET', route)).json;
  for (const order of [['host:', 'host:'], ['../source'], ['webxr:../source'], [4], null, undefined]) {
    assert.equal((await f.request('PATCH', route, { revision, surface: 'build', order })).status, 400);
  }
  assert.equal((await f.request('PATCH', route, { revision, surface: 'publish', order: ['host:'] })).status, 400);
  assert.equal((await f.request('PUT', '/api/layout', { revision, sections: [], platformTabOrders: { build: ['../source'] } })).status, 400);
  assert.equal((await f.request('GET', route)).json.revision, revision);
});
