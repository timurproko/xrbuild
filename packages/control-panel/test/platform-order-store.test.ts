// The shared platform slot order through the real panel server and its workspace file (moved out of the pure
// platform-order.test.ts so the timed `test:run-model` set reads no files and starts no server).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';

test('a failed plugin scan does not veto layout writes or bypass their revision check', async t => {
  const f = await componentSettingsFixture(t), route = '/api/layout/platform-slots';
  const dir = path.join(f.workspace, 'plugins/example');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', title: 'Example', version: '1.0.0' }));
  const source = path.join(dir, 'unused.mjs');
  await fs.writeFile(source, 'export const version = 1;');
  await fs.link(source, path.join(dir, 'another.mjs'));
  const before = (await f.request('GET', route)).json;
  assert.deepEqual(f.server.panel.pluginServiceStatus(), { pending: true, problem: null });
  const edit = { revision: before.revision, platformSlots: ['alt', 'headset', 'desktop'] };
  const saved = await f.request('PATCH', route, edit);
  assert.equal(saved.status, 200);
  assert.notEqual(saved.json.revision, before.revision);
  assert.deepEqual((await f.request('GET', route)).json.platformSlots, edit.platformSlots);
  assert.equal((await f.request('PATCH', route, edit)).status, 409);
  const blocked = await f.request('POST', '/api/projects/launcher/package', {});
  assert.equal(blocked.status, 503);
  assert.equal(blocked.json.details.code, 'plugin-discovery-pending');
  assert.match(blocked.json.error, /not started.*retry/i);
});

test('slot order reads do not migrate bytes; explicit saves replace old arrays without moving projects', async t => {
  const f = await componentSettingsFixture(t), route = '/api/layout/platform-slots';
  const initial = (await f.request('GET', '/api/projects')).json;
  const legacy = ['webxr:headset', 'host:', 'webxr:'];
  assert.equal((await f.request('PUT', '/api/layout', { ...initial.layout, platformOrder: legacy, platformOrders: { run: ['host:', 'webxr:headset', 'webxr:'], build: ['host:station', 'host:'] } })).status, 200);
  const before = (await f.request('GET', '/api/projects')).json, file = path.join(f.workspace, 'xrb-panel.json');
  const bytes = await fs.readFile(file, 'utf8'), inherited = (await f.request('GET', route)).json;
  assert.deepEqual(inherited.platformSlots, ['desktop', 'headset', 'alt']);
  assert.equal(await fs.readFile(file, 'utf8'), bytes, 'reads never rewrite older records');
  const slots = ['alt', 'headset', 'desktop'];
  const saved = await f.request('PATCH', route, { revision: before.layout.revision, platformSlots: slots });
  assert.equal(saved.status, 200); assert.deepEqual(saved.json.platformSlots, slots);
  const stored = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.deepEqual(stored.platformSlots, slots); assert.equal(stored.platformOrder, undefined); assert.equal(stored.platformOrders, undefined, 'only one active order remains');
  const after = (await f.request('GET', '/api/projects')).json;
  assert.equal(after.layout.revision, saved.json.revision); assert.deepEqual(after.layout.sections, before.layout.sections);
  const identity = (catalog: any) => catalog.projects.map((p: any) => ({ id: p.id, dir: p.dir, revision: p.manifestRevision, mtime: p.manifestMtimeMs }));
  assert.deepEqual(identity(after), identity(before));
  assert.equal((await f.request('PATCH', route, { revision: before.layout.revision, platformSlots: [] })).status, 409);
  for (const invalid of [['desktop', 'desktop'], ['../source'], ['x/../../source'], [4], null, undefined]) {
    assert.equal((await f.request('PATCH', route, { revision: saved.json.revision, platformSlots: invalid })).status, 400);
  }
  assert.equal((await f.request('PUT', '/api/layout', { ...after.layout, platformSlots: ['../source'] })).status, 400);
  assert.deepEqual((await f.request('GET', route)).json.platformSlots, slots);
});
