import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTROLLER_MODEL_MODES, headsetInputs, withControllerModels, withHeadsetInput } from '../ui/shared/models/headset-inputs.js';
import { validateManifest } from '../src/projects.ts';

test('the Build tab shows both headset inputs on by default and stores only an explicit false', () => {
  const m = { name: 'App', kind: 'app', target: 'webxr', platform: 'headset' };
  assert.deepEqual(headsetInputs(m), { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' });
  const off = withHeadsetInput(m, 'controllers', false);
  assert.deepEqual(off.headset, { controllers: false });
  assert.deepEqual(headsetInputs(off), { hands: true, controllers: false, handRay: false, controllerModels: 'realistic' });
  const both = withHeadsetInput(off, 'hands', false);
  assert.deepEqual(both.headset, { controllers: false, hands: false });
  assert.deepEqual(validateManifest(both, '.'), [], 'what the panel writes is a valid manifest');
  const back = withHeadsetInput(withHeadsetInput(both, 'hands', true), 'controllers', true);
  assert.equal(Object.hasOwn(back, 'headset'), false, 'checking both again removes the setting');
  assert.deepEqual(m, { name: 'App', kind: 'app', target: 'webxr', platform: 'headset' }, 'the input manifest is not changed');
  assert.throws(() => withHeadsetInput(m, 'eyes' as never, false), /Invalid/);
});

test('the hand ray is off by default, stored only as true, and removed again when unchecked', () => {
  const m = { name: 'App', kind: 'app', target: 'webxr', platform: 'headset' };
  const on = withHeadsetInput(m, 'handRay', true);
  assert.deepEqual(on.headset, { handRay: true });
  assert.deepEqual(headsetInputs(on), { hands: true, controllers: true, handRay: true, controllerModels: 'realistic' });
  assert.deepEqual(validateManifest(on, '.'), [], 'what the panel writes is a valid manifest');
  const off = withHeadsetInput(on, 'handRay', false);
  assert.equal(Object.hasOwn(off, 'headset'), false, 'unchecking removes the setting');
  assert.deepEqual(headsetInputs(off), { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' });
  assert.deepEqual(withHeadsetInput(withHeadsetInput(m, 'hands', false), 'handRay', true).headset, { hands: false, handRay: true });
});

test('controller models are realistic by default, stored only as simple or off, and removed again for realistic', () => {
  assert.deepEqual(CONTROLLER_MODEL_MODES, ['off', 'realistic', 'simple'], 'Off leads the choices without changing the default');
  const m = { name: 'App', kind: 'app', target: 'webxr', platform: 'headset' };
  assert.equal(headsetInputs(m).controllerModels, 'realistic');
  assert.equal(headsetInputs({ headset: { controllerModels: 'unknown' } }).controllerModels, 'realistic');
  for (const mode of ['simple', 'off']) {
    const set = withControllerModels(m, mode);
    assert.deepEqual(set.headset, { controllerModels: mode });
    assert.equal(headsetInputs(set).controllerModels, mode);
    assert.deepEqual(validateManifest(set, '.'), [], 'what the panel writes is a valid manifest');
    assert.equal(Object.hasOwn(withControllerModels(set, 'realistic'), 'headset'), false, 'realistic removes the setting');
  }
  assert.deepEqual(withControllerModels(withHeadsetInput(m, 'hands', false), 'off').headset, { hands: false, controllerModels: 'off' });
  assert.throws(() => withControllerModels(m, 'models'), /Invalid/);
});
