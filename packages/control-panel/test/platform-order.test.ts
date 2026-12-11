import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { horizontalDropSlot, unchangedHorizontalDrop } from '../ui/horizontal-drop.js';
import { platformOrderFor } from '../ui/platform-order.js';

test('shared drop geometry accepts gaps, vertical-independent positions and both ends, with no-op neighbours', () => {
  const items = [0, 1, 2].map(index => ({ getBoundingClientRect: () => ({ left: index * 90, right: index * 90 + 80, width: 80 }) }));
  assert.deepEqual(horizontalDropSlot(items, -200), { tab: items[0], where: 'before' });
  assert.deepEqual(horizontalDropSlot(items, 1000), { tab: items[2], where: 'after' });
  assert.deepEqual(horizontalDropSlot(items, 85), { tab: items[0], where: 'after' });
  assert.equal(unchangedHorizontalDrop(items, items[1], horizontalDropSlot(items, 100)), true);
  assert.equal(unchangedHorizontalDrop(items, items[1], horizontalDropSlot(items, 85)), true);
  assert.equal(unchangedHorizontalDrop(items, items[0], horizontalDropSlot(items, 1000)), false);
});

test('surface orders inherit legacy without read writes; scoped saves are isolated, revisioned and cannot move projects', async t => {
  const f = await componentSettingsFixture(t), route = '/api/layout/platform-orders';
  const initial = (await f.request('GET', '/api/projects')).json;
  const legacy = ['webxr:headset', 'host:', 'webxr:'];
  assert.equal((await f.request('PUT', '/api/layout', { ...initial.layout, platformOrder: legacy })).status, 200);
  const before = (await f.request('GET', '/api/projects')).json, file = path.join(f.workspace, 'xrb-panel.json');
  const bytes = await fs.readFile(file, 'utf8');
  const inherited = (await f.request('GET', route)).json;
  for (const surface of ['run', 'display', 'build', 'publish']) assert.deepEqual(platformOrderFor(inherited, surface), legacy);
  assert.equal(await fs.readFile(file, 'utf8'), bytes, 'reads do not migrate the file');
  const run = ['host:', 'webxr:', 'webxr:headset'], build = ['host:station', 'webxr:headset', 'host:'];
  const saved = await f.request('PATCH', route, { surface: 'run', revision: before.layout.revision, platformOrder: run });
  assert.equal(saved.status, 200); assert.deepEqual(saved.json.platformOrders.run, run);
  assert.deepEqual(saved.json.platformOrder, legacy, 'new saves never rewrite the legacy shared order');
  assert.deepEqual(platformOrderFor(saved.json, 'build'), legacy);
  const second = await f.request('PATCH', route, { surface: 'build', revision: saved.json.revision, platformOrder: build });
  assert.equal(second.status, 200); assert.deepEqual(second.json.platformOrders, { run, build });
  const after = (await f.request('GET', '/api/projects')).json;
  assert.equal(after.layout.revision, second.json.revision); assert.deepEqual(after.layout.sections, before.layout.sections);
  const identity = (catalog: any) => catalog.projects.map((p: any) => ({ id: p.id, dir: p.dir, revision: p.manifestRevision, mtime: p.manifestMtimeMs }));
  assert.deepEqual(identity(after), identity(before));
  assert.equal((await f.request('PATCH', route, { surface: 'run', revision: before.layout.revision, platformOrder: [] })).status, 409);
  for (const invalid of [['host:', 'host:'], ['../source'], ['webxr:../../source'], [4], undefined]) {
    assert.equal((await f.request('PATCH', route, { surface: 'run', revision: second.json.revision, platformOrder: invalid })).status, 400);
  }
  assert.equal((await f.request('PATCH', route, { surface: 'other', revision: second.json.revision, platformOrder: [] })).status, 400);
  assert.equal((await f.request('PUT', '/api/layout', { ...after.layout, platformOrders: { other: [] } })).status, 400);
  const reset = await f.request('PATCH', route, { surface: 'run', revision: second.json.revision, platformOrder: null });
  assert.equal(reset.status, 200); assert.deepEqual(reset.json.platformOrders, { build });
  assert.deepEqual(platformOrderFor(reset.json, 'run'), legacy); assert.deepEqual(platformOrderFor(reset.json, 'build'), build);
});
