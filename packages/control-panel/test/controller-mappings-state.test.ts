import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {
  CONTROLLER_MAPPINGS_FILE, controllerMappingsPayload, mutateControllerMappings, readControllerMappings, resolveAppControllerMapping, schemaRevision,
} from '../src/controller-mappings-state.ts';
import { DEFAULT_CONTROLLER_MAPPING } from '@app/runtime';

async function roots(t: test.TestContext) {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'controller-mappings-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { core, workspace, file: path.join(workspace, CONTROLLER_MAPPINGS_FILE) };
}

const SHIPPED = ['default', 'left-handed', 'trigger-only'];

test('controller mappings: a missing store lists the shipped presets', async t => {
  const { core, workspace } = await roots(t);
  const store = await readControllerMappings(core, workspace);
  assert.deepEqual(store.schemas.map(s => s.id), SHIPPED);
  assert.ok(store.schemas.every(s => s.owner === undefined));
  const payload = await controllerMappingsPayload(core, workspace, { default: 2 });
  assert.deepEqual(payload.schemas.map(s => s.id), SHIPPED);
  assert.deepEqual(payload.builtIns, [], 'shipped defaults are ordinary presets');
  assert.equal(payload.slots.length, 16);
  assert.equal(payload.problem, null);
  assert.deepEqual(payload.usedBy, { default: 2 });
});

test('controller mappings: duplicate, rename, edit, reorder and delete with revisions', async t => {
  const { core, workspace, file } = await roots(t);
  let store = await readControllerMappings(core, workspace);
  const byId = (state: { schemas: { id: string }[] }, id: string | undefined) => state.schemas.find(s => s.id === id) as typeof store.schemas[number];
  const first = await mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: 'default', revision: store.revision });
  assert.match(first.id!, /^c-[0-9a-f-]{36}$/);
  assert.equal(byId(first, first.id).name, 'Default copy');
  assert.equal(byId(first, first.id).basedOn, 'default');
  assert.deepEqual(byId(first, first.id).bindings, DEFAULT_CONTROLLER_MAPPING.bindings);
  const second = await mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: 'default', revision: first.revision });
  assert.equal(byId(second, second.id).name, 'Default copy 2', 'a copy gets a free name');
  const third = await mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: first.id, revision: second.revision });
  assert.equal(byId(third, third.id).name, 'Default copy copy');
  await assert.rejects(mutateControllerMappings(core, workspace, 'rename', first.id, { name: 'Default copy 2', revision: third.revision }), /already used/);
  await assert.rejects(mutateControllerMappings(core, workspace, 'rename', first.id, { name: 'trigger ONLY', revision: third.revision }), /already used/, 'shipped names are taken');
  store = await mutateControllerMappings(core, workspace, 'rename', first.id, { name: 'Seated demo', revision: third.revision });
  const bindings = { left: { trigger: 'press' }, right: { 'button-a': 'fire', 'thumbstick-x': 'turn' } };
  store = await mutateControllerMappings(core, workspace, 'bindings', first.id, { bindings, revision: store.revision });
  assert.deepEqual(byId(store, first.id).bindings, bindings);
  await assert.rejects(mutateControllerMappings(core, workspace, 'bindings', first.id, { bindings: { left: { 'button-a': 'press' }, right: {} }, revision: store.revision }), /bindings\.left\.button-a/);
  await assert.rejects(mutateControllerMappings(core, workspace, 'bindings', first.id, { bindings: { left: {}, right: { menu: 'press' } }, revision: store.revision }), /system button/);
  store = await mutateControllerMappings(core, workspace, 'reorder', undefined, { order: [third.id, second.id, first.id, ...SHIPPED], revision: store.revision });
  assert.deepEqual(store.schemas.map(s => s.name), ['Default copy copy', 'Default copy 2', 'Seated demo', 'Default', 'Left-handed mirror', 'Trigger only']);
  await assert.rejects(mutateControllerMappings(core, workspace, 'reorder', undefined, { order: [third.id], revision: store.revision }), /exactly once/);
  store = await mutateControllerMappings(core, workspace, 'delete', second.id, { revision: store.revision });
  assert.deepEqual(store.schemas.map(s => s.name), ['Default copy copy', 'Seated demo', 'Default', 'Left-handed mirror', 'Trigger only']);
  assert.deepEqual((await readControllerMappings(core, workspace)).schemas, store.schemas);
  const entries = await fs.readdir(path.dirname(file));
  assert.deepEqual(entries, ['mappings.json'], 'no lock or temp file is left');
});

test('controller mappings: shipped presets are editable and restorable, Custom is app-owned, stale revisions are refused', async t => {
  const { core, workspace } = await roots(t);
  let store = await readControllerMappings(core, workspace);
  store = await mutateControllerMappings(core, workspace, 'rename', 'default', { name: 'Mine', revision: store.revision });
  store = await mutateControllerMappings(core, workspace, 'bindings', 'trigger-only', { bindings: { left: {}, right: { trigger: 'fire' } }, revision: store.revision });
  store = await mutateControllerMappings(core, workspace, 'delete', 'left-handed', { revision: store.revision });
  assert.deepEqual(store.schemas.map(s => s.name), ['Mine', 'Trigger only']);
  store = await mutateControllerMappings(core, workspace, 'reset', undefined, { revision: store.revision });
  assert.deepEqual(store.schemas.map(s => s.id), SHIPPED, 'restoring defaults brings back the shipped presets');
  const custom = await mutateControllerMappings(core, workspace, 'custom', undefined, { owner: 'some-app', bindings: { left: {}, right: { trigger: 'fire' } }, revision: store.revision });
  assert.equal(byOwner(custom, 'some-app')?.id, custom.id);
  assert.equal(byOwner(custom, 'some-app')?.name, 'Custom');
  await assert.rejects(mutateControllerMappings(core, workspace, 'rename', custom.id, { name: 'X', revision: custom.revision }), /missing/, 'an app Custom is not a listed preset');
  await assert.rejects(mutateControllerMappings(core, workspace, 'rename', 'default', { name: 'Late', revision: store.revision }), (e: Error & { status?: number }) => /changed/.test(e.message) && e.status === 409);
  await assert.rejects(mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: 'c-00000000-0000-0000-0000-000000000000', revision: custom.revision }), /missing/);
});
const byOwner = (state: { schemas: { owner?: string; id: string; name: string }[] }, owner: string) => state.schemas.find(s => s.owner === owner);

test('controller mappings: an invalid store is reported and never rewritten', async t => {
  const { core, workspace, file } = await roots(t);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, '{"version":1,"schemas":[{"id":"nope"}]}');
  await assert.rejects(readControllerMappings(core, workspace), (e: Error & { status?: number }) => e.status === 409 && /invalid/.test(e.message));
  const payload = await controllerMappingsPayload(core, workspace, {});
  assert.match(payload.problem!, /config\/controllers\/mappings\.json/);
  assert.deepEqual(payload.schemas.map(s => s.id), SHIPPED, 'shipped presets stay usable');
  await assert.rejects(mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: 'default', revision: 'x' }), /invalid/);
  assert.equal(await fs.readFile(file, 'utf8'), '{"version":1,"schemas":[{"id":"nope"}]}');
});

test('controller mappings: an app resolves its schema, falling back to Default with notices', async t => {
  const { core, workspace } = await roots(t);
  const store = await readControllerMappings(core, workspace);
  const made = await mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: 'default', name: 'Shooter', revision: store.revision });
  await mutateControllerMappings(core, workspace, 'bindings', made.id, { bindings: { left: {}, right: { trigger: 'fire', 'button-a': 'zoom', 'thumbstick-y': 'zoom' } }, revision: made.revision });
  const resolved = await resolveAppControllerMapping(core, workspace, { controllerMapping: made.id, controllerActions: [{ id: 'zoom', label: 'Zoom', kind: 'axis' }] });
  assert.equal(resolved.name, 'Shooter');
  assert.equal(resolved.mapping.bindings.right.trigger, 'fire');
  assert.equal(resolved.revision, schemaRevision(resolved.mapping.bindings));
  assert.match(resolved.revision, /^[0-9a-f]{16}$/);
  assert.deepEqual(resolved.notices, ['right trigger is bound to fire, which this app does not declare', 'right button-a is bound to zoom, which this app declares as an axis action']);
  const fallback = await resolveAppControllerMapping(core, workspace, { controllerMapping: 'c-00000000-0000-0000-0000-000000000000' });
  assert.equal(fallback.id, 'default');
  assert.deepEqual(fallback.notices, ['Controller mapping c-00000000-0000-0000-0000-000000000000 is missing; using Default']);
  assert.deepEqual((await resolveAppControllerMapping(core, workspace, {})).mapping, DEFAULT_CONTROLLER_MAPPING);
  assert.equal(schemaRevision({ left: { squeeze: 'grab', trigger: 'press' }, right: {} }), schemaRevision({ left: { trigger: 'press', squeeze: 'grab' }, right: {} }), 'key order does not matter');
});
