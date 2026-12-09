import assert from 'node:assert/strict';
import { test } from 'node:test';
import { headsetInputs, withHeadsetInput } from '../ui/headset-inputs.js';
import { validateManifest } from '../src/projects.ts';

test('the Build tab shows both headset inputs on by default and stores only an explicit false', () => {
  const m = { name: 'App', kind: 'app', target: 'webxr', platform: 'headset' };
  assert.deepEqual(headsetInputs(m), { hands: true, controllers: true, handRay: false });
  const off = withHeadsetInput(m, 'controllers', false);
  assert.deepEqual(off.headset, { controllers: false });
  assert.deepEqual(headsetInputs(off), { hands: true, controllers: false, handRay: false });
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
  assert.deepEqual(headsetInputs(on), { hands: true, controllers: true, handRay: true });
  assert.deepEqual(validateManifest(on, '.'), [], 'what the panel writes is a valid manifest');
  const off = withHeadsetInput(on, 'handRay', false);
  assert.equal(Object.hasOwn(off, 'headset'), false, 'unchecking removes the setting');
  assert.deepEqual(headsetInputs(off), { hands: true, controllers: true, handRay: false });
  assert.deepEqual(withHeadsetInput(withHeadsetInput(m, 'hands', false), 'handRay', true).headset, { hands: false, handRay: true });
});
