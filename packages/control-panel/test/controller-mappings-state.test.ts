import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {
  CONTROLLER_MAPPINGS_FILE, controllerMappingsPayload, mutateControllerMappings, readControllerMappings, resolveAppControllerMapping, schemaRevision,
} from '../src/controller-mappings-state.ts';
import { DEFAULT_CONTROLLER_MAPPING } from '../../runtime/src/controller-mapping.ts';

async function roots(t: test.TestContext) {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'controller-mappings-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { core, workspace, file: path.join(workspace, CONTROLLER_MAPPINGS_FILE) };
}

test('controller mappings: a missing store has no user schemas', async t => {
  const { core, workspace } = await roots(t);
  const store = await readControllerMappings(core, workspace);
  assert.deepEqual(store.schemas, []);
  const payload = await controllerMappingsPayload(core, workspace, { default: 2 });
  assert.deepEqual(payload.builtIns.map(s => s.id), ['default', 'left-handed', 'trigger-only']);
  assert.equal(payload.slots.length, 16);
  assert.equal(payload.problem, null);
  assert.deepEqual(payload.usedBy, { default: 2 });
});

test('controller mappings: duplicate, rename, edit, reorder and delete with revisions', async t => {
  const { core, workspace, file } = await roots(t);
  let store = await readControllerMappings(core, workspace);
  const first = await mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: 'default', revision: store.revision });
  assert.match(first.id!, /^c-[0-9a-f-]{36}$/);
  assert.equal(first.schemas[0].name, 'Default copy');
  assert.equal(first.schemas[0].basedOn, 'default');
  assert.deepEqual(first.schemas[0].bindings, DEFAULT_CONTROLLER_MAPPING.bindings);
  const second = await mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: 'default', revision: first.revision });
  assert.equal(second.schemas[1].name, 'Default copy 2', 'a copy gets a free name');
  const third = await mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: first.id, revision: second.revision });
  assert.equal(third.schemas[2].name, 'Default copy copy');
  await assert.rejects(mutateControllerMappings(core, workspace, 'rename', first.id, { name: 'Default copy 2', revision: third.revision }), /already used/);
  await assert.rejects(mutateControllerMappings(core, workspace, 'rename', first.id, { name: 'trigger ONLY', revision: third.revision }), /already used/, 'built-in names are taken');
  store = await mutateControllerMappings(core, workspace, 'rename', first.id, { name: 'Seated demo', revision: third.revision });
  const bindings = { left: { trigger: 'press' }, right: { 'button-a': 'fire', 'thumbstick-x': 'turn' } };
  store = await mutateControllerMappings(core, workspace, 'bindings', first.id, { bindings, revision: store.revision });
  assert.deepEqual(store.schemas[0].bindings, bindings);
  await assert.rejects(mutateControllerMappings(core, workspace, 'bindings', first.id, { bindings: { left: { 'button-a': 'press' }, right: {} }, revision: store.revision }), /bindings\.left\.button-a/);
  await assert.rejects(mutateControllerMappings(core, workspace, 'bindings', first.id, { bindings: { left: {}, right: { menu: 'press' } }, revision: store.revision }), /system button/);
  store = await mutateControllerMappings(core, workspace, 'reorder', undefined, { order: [third.id, second.id, first.id], revision: store.revision });
  assert.deepEqual(store.schemas.map(s => s.name), ['Default copy copy', 'Default copy 2', 'Seated demo']);
  await assert.rejects(mutateControllerMappings(core, workspace, 'reorder', undefined, { order: [third.id], revision: store.revision }), /exactly once/);
  store = await mutateControllerMappings(core, workspace, 'delete', second.id, { revision: store.revision });
  assert.deepEqual(store.schemas.map(s => s.name), ['Default copy copy', 'Seated demo']);
  assert.deepEqual((await readControllerMappings(core, workspace)).schemas, store.schemas);
  const entries = await fs.readdir(path.dirname(file));
  assert.deepEqual(entries, ['mappings.json'], 'no lock or temp file is left');
});

test('controller mappings: built-ins are read-only and stale revisions are refused', async t => {
  const { core, workspace } = await roots(t);
  const store = await readControllerMappings(core, workspace);
  for (const action of ['rename', 'bindings', 'delete'] as const)
    await assert.rejects(mutateControllerMappings(core, workspace, action, 'default', { name: 'X', bindings: { left: {}, right: {} }, revision: store.revision }), (e: Error & { status?: number }) => /read-only/.test(e.message) && e.status === 409);
  const made = await mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: 'trigger-only', revision: store.revision });
  await assert.rejects(mutateControllerMappings(core, workspace, 'rename', made.id, { name: 'Late', revision: store.revision }), (e: Error & { status?: number }) => /changed/.test(e.message) && e.status === 409);
  await assert.rejects(mutateControllerMappings(core, workspace, 'duplicate', undefined, { from: 'c-00000000-0000-0000-0000-000000000000', revision: made.revision }), /missing/);
});

test('controller mappings: an invalid store is reported and never rewritten', async t => {
  const { core, workspace, file } = await roots(t);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, '{"version":1,"schemas":[{"id":"nope"}]}');
  await assert.rejects(readControllerMappings(core, workspace), (e: Error & { status?: number }) => e.status === 409 && /invalid/.test(e.message));
  const payload = await controllerMappingsPayload(core, workspace, {});
  assert.match(payload.problem!, /config\/controllers\/mappings\.json/);
  assert.equal(payload.builtIns.length, 3, 'built-ins stay usable');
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
