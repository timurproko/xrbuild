import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_POINTER_LOOK } from '@app/runtime';
import { controllerDotOn as runtimeControllerDot, controllerRayOn, handDotOn as runtimeHandDot, resolvePointerLook } from '@app/runtime/core';
import { controllerChoice, controllerDotOn, controllerStored, dotModePatch, handDotOn, POINTER_DEFAULTS, POINTER_DOT_SCALE, POINTER_DOT_STYLES, POINTER_FIELDS, pointerLook } from '../ui/shared/models/headset-pointer.ts';
import { POINTER_DOT_STYLES as RUNTIME_STYLES } from '@app/runtime';
import { MR_LOOK_DEFAULT, resolveEnvironment } from '@app/runtime/core';
import { MR_DEFAULTS, MR_PERCENT, savedMr, withMr } from '../ui/shared/models/environment-mr.ts';

// Intent: the Pointer tab starts at today's look. The page cannot import the runtime's TypeScript, so one test keeps its copy equal.
test('the Pointer tab defaults, styles and form fields are the runtime\'s', () => {
  assert.deepEqual(POINTER_DEFAULTS, DEFAULT_POINTER_LOOK);
  assert.deepEqual(POINTER_DOT_STYLES.map(style => style.value), [...RUNTIME_STYLES]);
  assert.deepEqual([...Object.values(POINTER_FIELDS), 'rayDot'].sort(), Object.keys(DEFAULT_POINTER_LOOK).sort(), 'Dot\'s Mode sets rayDot');
  assert.equal(POINTER_DOT_SCALE.default, DEFAULT_POINTER_LOOK.dotScale);
  assert.deepEqual(pointerLook({ dotScale: 3 }, undefined, { dotColor: undefined }), { ...DEFAULT_POINTER_LOOK, dotScale: 3 }, 'later layers win, undefined keeps the layer below');
});

// Intent: the Environment's MR look starts at the room as it is, and what the panel saves is what the page reads back.
test('the Environment MR defaults and saved values are the runtime\'s', () => {
  assert.deepEqual(MR_DEFAULTS, MR_LOOK_DEFAULT);
  assert.deepEqual(savedMr(undefined), MR_DEFAULTS);
  assert.deepEqual(withMr({ color: '#112233' }, { ...MR_DEFAULTS }), { color: '#112233' }, 'defaults are left out');
  const stored = withMr({ color: '#112233' }, { brightness: 60, tint: '#3366FF', strength: 40 });
  assert.deepEqual(stored, { color: '#112233', brightness: 60, tint: '#3366ff', tintStrength: 40 });
  assert.deepEqual(resolveEnvironment(stored), { color: '#112233', mr: { brightness: 60, tint: '#3366ff', strength: 40 } });
  assert.deepEqual(withMr(stored, { ...MR_DEFAULTS }), { color: '#112233' }, 'putting each back removes it');
  assert.deepEqual([MR_PERCENT.min, MR_PERCENT.max], [0, 100]);
});

// Intent: the Controller switch, Ray pointer's Mode and Dot's Mode show a saved app as the headset draws it, and saved apps keep
// their earlier Style (the approved Pointer tab design). The page cannot import the runtime's TypeScript, so this keeps its rules equal.
test('the Pointer tab reads and writes the controller and each dot as the headset page draws them', () => {
  assert.deepEqual([controllerStored(true, true), controllerStored(false, true), controllerStored(false, false), controllerStored(true, false)], [
    { controllerModels: 'realistic', controllerRay: null }, { controllerModels: 'simple', controllerRay: null },
    { controllerModels: 'off', controllerRay: null }, { controllerModels: 'realistic', controllerRay: false },
  ], 'Realistic, Simple ray and Off keep their stored values; only a model without its ray adds one');
  for (const models of ['realistic', 'simple', 'off'] as const) for (const ray of [undefined, true, false]) {
    assert.equal(controllerChoice(models, ray).ray, controllerRayOn(models, ray), `${models} ${ray}`);
    const shown = controllerChoice(models, ray), stored = controllerStored(shown.drawn, shown.ray);
    assert.equal(controllerRayOn(stored.controllerModels, stored.controllerRay ?? undefined), shown.ray, `${models} ${ray} saved again draws the same ray`);
  }
  for (const rayDot of [true, false]) for (const handDot of [undefined, true, false]) for (const controllerDot of [undefined, true, false]) for (const handRay of [true, false]) {
    const look = { ...DEFAULT_POINTER_LOOK, rayDot, handDot, controllerDot }, runtime = resolvePointerLook(look);
    assert.equal(handDotOn(look, handRay), runtimeHandDot(runtime, handRay), JSON.stringify({ look, handRay }));
    assert.equal(controllerDotOn(look), runtimeControllerDot(runtime), JSON.stringify(look));
  }
  for (const hand of [true, false]) for (const controller of [true, false]) {
    const look = resolvePointerLook({ ...DEFAULT_POINTER_LOOK, ...dotModePatch(hand, controller) });
    assert.deepEqual([runtimeHandDot(look, false), runtimeControllerDot(look)], [hand, controller], `Dot Mode ${hand} ${controller}`);
  }
});
