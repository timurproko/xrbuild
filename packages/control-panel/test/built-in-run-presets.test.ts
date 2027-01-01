// Intent: controller-mappings specifies that Headset always offers the shipped controller presets, even without a schema
// store. The request to save over Default allows workspace values without changing the shipped names or definitions.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { BUILT_IN_SCHEMAS } from '@app/runtime';
import { componentSettingsFixture } from './component-settings.fixture.ts';

const [DEFAULT, MIRROR, TRIGGER] = BUILT_IN_SCHEMAS;
const LIBRARY = 'config/run/portable-presets.json';

async function headset(t: TestContext) {
  const f = await componentSettingsFixture(t), base = '/api/projects/launcher/';
  const call = async (status: number, method: string, route: string, body?: unknown) => { const r = await f.request(method, route.startsWith('/') ? route : base + route, body); assert.equal(r.status, status, JSON.stringify(r.json)); return r.json; };
  const slot = await call(200, 'GET', 'active-run-slot');
  await call(200, 'PUT', 'active-run-slot', { platform: 'headset', revision: slot.revision });
  return { ...f, ok: (method: string, route: string, body?: unknown) => call(200, method, route, body), refused: call };
}

test('Headset lists Default, Left-handed mirror and Trigger only first without any store, and Browser and Desktop list none', async t => {
  const f = await headset(t), view = await f.ok('GET', 'portable-run');
  assert.deepEqual(view.presets.map(({ id, name, values, builtIn }: any) => [id, name, values, builtIn]), [
    ['builtin:default', 'Default', { controllers: DEFAULT.bindings }, true],
    ['builtin:left-handed', 'Left-handed mirror', { controllers: MIRROR.bindings }, true],
    ['builtin:trigger-only', 'Trigger only', { controllers: TRIGGER.bindings }, true],
  ]);
  assert.deepEqual(view.choice, { kind: 'custom' }, 'an app with no Run values has chosen no preset');
  await assert.rejects(fs.stat(path.join(f.workspace, LIBRARY)), { code: 'ENOENT' }, 'listing them writes no library');
  await assert.rejects(fs.stat(path.join(f.workspace, 'config/controllers')), { code: 'ENOENT' });
  const own = await f.ok('PUT', '/api/portable-presets', { platform: 'headset', revision: view.libraryRevision, edit: { action: 'add', name: 'Hands only', values: { general: { inputs: ['hand'] } } } });
  assert.deepEqual((await f.ok('GET', 'portable-run')).presets.map((preset: any) => preset.name), ['Default', 'Left-handed mirror', 'Trigger only', 'Hands only']);
  assert.deepEqual(own.lists.headset.map((preset: any) => preset.name), ['Hands only'], 'the library file holds only the workspace\'s own');
  for (const platform of ['desktop', 'browser']) {
    const slot = await f.ok('GET', 'active-run-slot'); await f.ok('PUT', 'active-run-slot', { platform, revision: slot.revision });
    assert.deepEqual((await f.ok('GET', 'portable-run')).presets, [], platform);
  }
});

test('choosing a built-in preset sets both controllers\' bindings with the block\'s defaults and stays chosen after a reload', async t => {
  const f = await headset(t), view = await f.ok('GET', 'portable-run');
  const edited = await f.ok('PUT', 'portable-run', { action: 'write', platform: 'headset', revision: view.workingRevision, values: { general: { handRay: true } } });
  const applied = await f.ok('PUT', 'portable-run', { action: 'apply', platform: 'headset', revision: edited.workingRevision, presetId: 'builtin:left-handed', libraryRevision: view.libraryRevision });
  assert.deepEqual(applied.values, { controllers: MIRROR.bindings }, 'a whole Run choice: the earlier Hand ray value is back to its default');
  assert.deepEqual(applied.choice, { kind: 'preset', id: 'builtin:left-handed', name: 'Left-handed mirror' });
  assert.deepEqual((await f.ok('GET', 'portable-run')).choice, applied.choice);
  await f.refused(404, 'PUT', 'portable-run', { action: 'apply', platform: 'headset', revision: applied.workingRevision, presetId: 'builtin:missing', libraryRevision: view.libraryRevision });
  await f.refused(409, 'PUT', 'portable-run', { action: 'apply', platform: 'headset', revision: edited.workingRevision, presetId: 'builtin:default', libraryRevision: view.libraryRevision });
  const reset = await f.ok('PUT', 'portable-run', { action: 'clear', platform: 'headset', revision: applied.workingRevision });
  assert.deepEqual([reset.values, reset.choice], [{}, { kind: 'custom' }], 'Reset to defaults leaves the app\'s own mapping, which no preset names');
});

test('overwriting a shipped preset stores only workspace values and guards its identity and revision', async t => {
  const f = await headset(t), view = await f.ok('GET', 'portable-run'), id = 'builtin:default';
  const edit = (change: object, revision = view.libraryRevision) => ({ platform: 'headset', revision, edit: change });
  const values = { general: { handRay: true }, controllers: { left: { trigger: 'press' }, right: { trigger: 'press' } } };
  const saved = await f.ok('PUT', '/api/portable-presets', edit({ action: 'overwrite', id, values }));
  const file = path.join(f.workspace, LIBRARY), bytes = await fs.readFile(file, 'utf8');
  const doc = JSON.parse(bytes);
  assert.deepEqual(doc.overrides.headset, { [id]: values });
  assert.deepEqual(doc.lists.headset, [], 'an override does not persist a second preset or the shipped definitions');
  await assert.rejects(fs.stat(path.join(f.workspace, 'config/controllers')), { code: 'ENOENT' });

  await f.refused(409, 'PUT', '/api/portable-presets', edit({ action: 'restore', id }));
  await f.refused(409, 'PUT', 'portable-run', { action: 'apply', platform: 'headset', revision: view.workingRevision, presetId: id, libraryRevision: view.libraryRevision });
  assert.equal((await f.ok('GET', 'portable-run')).workingRevision, view.workingRevision, 'a stale Apply did not change the app');
  for (const change of [{ action: 'rename', id, name: 'Mine' }, { action: 'delete', id }])
    assert.match((await f.refused(400, 'PUT', '/api/portable-presets', edit(change, saved.revision))).error, /built-in/i);
  assert.match((await f.refused(400, 'PUT', '/api/portable-presets', edit({ action: 'add', name: 'Trigger only', values: {} }, saved.revision))).error, /already used/);
  assert.equal(await fs.readFile(file, 'utf8'), bytes, 'the refused edits leave the override unchanged');

  const copy = await f.ok('PUT', '/api/portable-presets', edit({ action: 'add', name: 'Default copy', values }, saved.revision));
  assert.match((await f.refused(400, 'PUT', '/api/portable-presets', edit({ action: 'rename', id: copy.createdId, name: 'Default' }, copy.revision))).error, /already used/);
});

test('mixed Headset order persists, does not change equal-value selection, and appends entries absent from the saved order', async t => {
  const f = await headset(t), start = await f.ok('GET', 'portable-run');
  const saved = await f.ok('PUT', 'portable-run', { action: 'write', platform: 'headset', revision: start.workingRevision, values: { controllers: DEFAULT.bindings } });
  const change = (revision: string, edit: unknown) => ({ platform: 'headset', revision, edit });
  const custom = await f.ok('PUT', '/api/portable-presets', change(saved.libraryRevision, { action: 'add', name: 'Same values', values: saved.values }));
  const order = [custom.createdId, 'builtin:trigger-only', 'builtin:left-handed', 'builtin:default'];
  for (const bad of [order.slice(1), [...order.slice(1), 'builtin:made-up'], [...order.slice(1), 'builtin:default']]) {
    assert.match((await f.refused(400, 'PUT', '/api/portable-presets', change(custom.revision, { action: 'reorder', order: bad }))).error, /every preset/);
  }
  await f.ok('PUT', '/api/portable-presets', change(custom.revision, { action: 'reorder', order }));
  const after = await f.ok('GET', 'portable-run'), file = path.join(f.workspace, LIBRARY);
  assert.deepEqual(after.presets.map((preset: any) => preset.id), order);
  assert.deepEqual(after.choice, saved.choice, 'a duplicate moving to the top does not take selection');
  assert.deepEqual(after.values, saved.values);
  assert.equal(after.workingRevision, saved.workingRevision, 'a reorder writes no working copy');
  const doc = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.deepEqual(doc.lists.headset.map((preset: any) => preset.id), [custom.createdId]);
  assert.deepEqual(doc.order.headset, order);
  // Simulate an older saved order from before Trigger only shipped, with a since-retired built-in id.
  doc.order.headset = [custom.createdId, 'builtin:old', 'builtin:left-handed', 'builtin:default'];
  await fs.writeFile(file, JSON.stringify(doc));
  const updated = await f.ok('GET', 'portable-run');
  assert.deepEqual(updated.presets.map((preset: any) => preset.id), [custom.createdId, 'builtin:left-handed', 'builtin:default', 'builtin:trigger-only']);
  const added = await f.ok('PUT', '/api/portable-presets', change(updated.libraryRevision, { action: 'add', name: 'New', values: {} }));
  const removed = await f.ok('PUT', '/api/portable-presets', change(added.revision, { action: 'delete', id: custom.createdId }));
  assert.deepEqual(removed.order.headset, ['builtin:left-handed', 'builtin:default', 'builtin:trigger-only', added.createdId]);
});
