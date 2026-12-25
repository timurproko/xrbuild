import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import test from 'node:test';
import {
  CONTROLLER_MAPPINGS_FILE, controllerMappingsPayload, readControllerMappings, resolveAppControllerMapping, schemaRevision,
} from '../src/controller-mappings-state.ts';
import { DEFAULT_CONTROLLER_MAPPING } from '@app/runtime';

// Intent: the panel serves controller schemas read-only; the store file is written by its owner, never by a panel route.

async function roots(t: test.TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'controller-mappings' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  return { core, workspace, file: path.join(workspace, CONTROLLER_MAPPINGS_FILE) };
}
async function seed(file: string, value: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value));
}

const SHIPPED = ['default', 'left-handed', 'trigger-only'];
const SEATED = { id: 'c-5f0c7c64-1c1e-4f5e-9d0b-2a7c4b8e9f10', name: 'Seated', bindings: { left: {}, right: { trigger: 'fire', 'button-a': 'zoom', 'thumbstick-y': 'zoom' } } };

test('controller mappings: a missing store lists the shipped presets and reading never creates it', async t => {
  const { core, workspace, file } = await roots(t);
  const store = await readControllerMappings(core, workspace);
  assert.deepEqual(store.schemas.map(s => s.id), SHIPPED);
  assert.ok(store.schemas.every(s => s.owner === undefined));
  const payload = await controllerMappingsPayload(core, workspace);
  assert.deepEqual(payload.schemas.map(s => s.id), SHIPPED);
  assert.deepEqual(payload.builtIns, [], 'shipped defaults are ordinary presets');
  assert.equal(payload.slots.length, 16);
  assert.equal(payload.problem, null);
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
});

test('controller mappings: a stored file is read as written and never rewritten', async t => {
  const { core, workspace, file } = await roots(t);
  await seed(file, { version: 2, schemas: [SEATED] });
  const before = await fs.readFile(file, 'utf8');
  const store = await readControllerMappings(core, workspace);
  assert.deepEqual(store.schemas.map(s => s.id), [SEATED.id]);
  assert.deepEqual(store.schemas[0].bindings, SEATED.bindings);
  assert.equal(store.revision, (await readControllerMappings(core, workspace)).revision, 'the revision holds while the file is unchanged');
  assert.equal(await fs.readFile(file, 'utf8'), before, 'the file is not rewritten');
  assert.deepEqual(await fs.readdir(path.dirname(file)), [path.basename(file)], 'no lock or temp file is left');
});

test('controller mappings: an invalid store is reported, shipped presets stay usable and the file is not rewritten', async t => {
  const { core, workspace, file } = await roots(t);
  await seed(file, '{"version":1,"schemas":[{"id":"nope"}]}');
  await assert.rejects(readControllerMappings(core, workspace), (e: Error & { status?: number }) => e.status === 409 && /invalid/.test(e.message));
  const payload = await controllerMappingsPayload(core, workspace);
  assert.match(payload.problem!, /config\/controllers\/mappings\.json/);
  assert.deepEqual(payload.schemas.map(s => s.id), SHIPPED, 'shipped presets stay usable');
  assert.equal(await fs.readFile(file, 'utf8'), '{"version":1,"schemas":[{"id":"nope"}]}');
});

test('controller mappings: an app resolves its stored schema, falling back to Default with notices', async t => {
  const { core, workspace, file } = await roots(t);
  await seed(file, { version: 2, schemas: [SEATED] });
  const resolved = await resolveAppControllerMapping(core, workspace, { controllerMapping: SEATED.id, controllerActions: [{ id: 'zoom', label: 'Zoom', kind: 'axis' }] });
  assert.equal(resolved.name, 'Seated');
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
