import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONTROLLER_MAPPING, parseControllerMapping } from '../src/controller-mapping.ts';
import {
  appActionsErrors, BUILT_IN_SCHEMAS, builtInSchema, CONTROLLER_SLOTS, controllerSlot, isControllerSchemaId, schemaBindingsErrors,
  setSlotValue, slotAppActions, slotValue, toControllerMapping, type SchemaBindings,
} from '../src/controller-schemas.ts';

const empty = (): SchemaBindings => ({ left: {}, right: {} });
const slot = (hand: 'left' | 'right', id: string) => controllerSlot(hand, id)!;

test('schemas: the built-ins are valid mappings and Default is the runtime default', () => {
  assert.deepEqual(BUILT_IN_SCHEMAS.map((s) => s.id), ['default', 'left-handed', 'trigger-only']);
  for (const s of BUILT_IN_SCHEMAS) {
    assert.deepEqual(schemaBindingsErrors(s.bindings), [], s.id);
    assert.deepEqual(parseControllerMapping(JSON.parse(JSON.stringify(toControllerMapping(s)))), toControllerMapping(s));
  }
  assert.deepEqual(toControllerMapping(builtInSchema('default')!), DEFAULT_CONTROLLER_MAPPING);
  assert.ok(Object.isFrozen(builtInSchema('default')!.bindings.left));
});

test('schemas: the left-handed mirror swaps the hands and the face buttons', () => {
  const mirror = builtInSchema('left-handed')!.bindings;
  assert.deepEqual(mirror.left, DEFAULT_CONTROLLER_MAPPING.bindings.right);
  assert.deepEqual(mirror.right, DEFAULT_CONTROLLER_MAPPING.bindings.left);
  assert.equal(slotValue(mirror, slot('left', 'stick-vertical')), 'step');
  assert.equal(slotValue(mirror, slot('right', 'stick-vertical')), 'move-panel');
  assert.equal(slotValue(mirror, slot('right', 'stick-press')), 'recenter-panel');
});

test('schemas: user and built-in ids', () => {
  assert.ok(isControllerSchemaId('default'));
  assert.ok(isControllerSchemaId('c-5f0c7c64-1c1e-4f5e-9d0b-2a7c4b8e9f10'));
  for (const bad of ['Default', 'c-1', 'c-5F0C7C64-1C1E-4F5E-9D0B-2A7C4B8E9F10', '', 3]) assert.ok(!isControllerSchemaId(bad), String(bad));
});

test('schemas: each hand lists its slots, the right system button reserved', () => {
  const ids = (hand: string) => CONTROLLER_SLOTS.filter((s) => s.hand === hand).map((s) => s.id);
  assert.deepEqual(ids('left'), ['trigger', 'squeeze', 'stick-vertical', 'stick-horizontal', 'stick-press', 'face-upper', 'face-lower', 'menu']);
  assert.deepEqual(ids('right'), ['trigger', 'squeeze', 'stick-vertical', 'stick-horizontal', 'stick-press', 'face-upper', 'face-lower', 'system']);
  assert.equal(slot('right', 'system').kind, 'reserved');
  assert.throws(() => setSlotValue(empty(), slot('right', 'system'), 'press'), /reserved/);
  assert.deepEqual(slot('left', 'trigger').choices.map((c) => c.id), ['press', 'grab', 'step-up', 'step-down', 'recenter-panel', 'none']);
  assert.deepEqual(slot('left', 'stick-vertical').choices.map((c) => c.id), ['step', 'move-panel', 'none']);
  assert.deepEqual(slot('left', 'stick-horizontal').choices.map((c) => c.id), ['step', 'none']);
});

test('schemas: each editor choice writes the inputs of its slot and clears the others', () => {
  const v = slot('right', 'stick-vertical'), h = slot('right', 'stick-horizontal');
  let b = setSlotValue(empty(), v, 'step');
  assert.deepEqual(b.right, { 'thumbstick-up': 'step-up', 'thumbstick-down': 'step-down' });
  b = setSlotValue(b, v, 'move-panel');
  assert.deepEqual(b.right, { 'thumbstick-y': 'move-panel' });
  b = setSlotValue(b, h, 'turn');
  assert.deepEqual(b.right, { 'thumbstick-y': 'move-panel', 'thumbstick-x': 'turn' });
  assert.equal(slotValue(b, h), 'turn');
  b = setSlotValue(b, v, 'none');
  assert.deepEqual(b.right, { 'thumbstick-x': 'turn' });
  b = setSlotValue(b, slot('right', 'face-lower'), 'fire');
  assert.equal(b.right['button-a'], 'fire');
  assert.equal(slotValue(b, slot('right', 'face-lower')), 'fire');
  assert.throws(() => setSlotValue(b, v, 'press'), /not a choice/);
  assert.deepEqual(schemaBindingsErrors(b), []);
});

test('schemas: a slot whose inputs hold anything else reads as mixed', () => {
  const b: SchemaBindings = { left: {}, right: { 'thumbstick-up': 'step-up', 'thumbstick-down': 'grab' } };
  assert.equal(slotValue(b, slot('right', 'stick-vertical')), 'mixed');
  assert.equal(slotValue(empty(), slot('right', 'stick-vertical')), 'none');
});

test('schemas: bindings errors name the path, and the right system button is refused', () => {
  assert.deepEqual(schemaBindingsErrors({ left: { 'button-a': 'press' }, right: {} }), ['bindings.left.button-a: the left controller has no button-a']);
  assert.deepEqual(schemaBindingsErrors({ left: {}, right: { menu: 'press' } }), ['bindings.right.menu: the system button is reserved']);
  assert.deepEqual(schemaBindingsErrors({ left: { menu: 'press' }, right: {} }), []);
  assert.match(schemaBindingsErrors({ left: {}, right: { 'thumbstick-y': 'press' } })[0]!, /^bindings\.right\.thumbstick-y/);
});

test('schemas: app action declarations', () => {
  assert.deepEqual(appActionsErrors([{ id: 'fire', label: 'Fire', kind: 'button' }, { id: 'zoom', label: 'Zoom', kind: 'axis' }]), []);
  const errors = appActionsErrors([
    { id: 'fire', label: 'Fire', kind: 'button' }, { id: 'fire', label: 'Again', kind: 'button' },
    { id: 'press', label: 'Mine', kind: 'button' }, { id: 'step', label: 'Mine', kind: 'axis' },
    { id: '9x', label: '', kind: 'trigger' }, { id: 'ok', label: 'x'.repeat(41), kind: 'axis' },
  ]).map((e) => e.path);
  assert.deepEqual(errors, ['controllerActions[1].id', 'controllerActions[2].id', 'controllerActions[3].id', 'controllerActions[4].id', 'controllerActions[4].label', 'controllerActions[4].kind', 'controllerActions[5].label']);
  assert.deepEqual(appActionsErrors({}).map((e) => e.path), ['controllerActions']);
  const actions = [{ id: 'fire', label: 'Fire', kind: 'button' as const }, { id: 'zoom', label: 'Zoom', kind: 'axis' as const }];
  assert.deepEqual(slotAppActions(slot('right', 'face-lower'), actions).map((a) => a.id), ['fire']);
  assert.deepEqual(slotAppActions(slot('right', 'stick-vertical'), actions).map((a) => a.id), ['zoom']);
  assert.deepEqual(slotAppActions(slot('right', 'system'), actions), []);
});
