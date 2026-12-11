import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateManifest, headsetStartModeOf, headsetInputsOf, type Manifest } from '../src/projects.ts';
import { runPresetValues, withRunPresetValues } from '../src/run-presets-state.ts';

const app: Manifest = { name: 'Launch check', kind: 'app', target: 'webxr', platform: 'headset' };
const values = { display: 'desktop', monitor: 0, inputs: ['hand', 'controller'], fullscreen: false, flat: false };
test('Custom Headset mode is optional, validated and independent of Embedded', () => {
  assert.equal(headsetStartModeOf(app), 'immersive');
  for (const startMode of ['immersive', 'framed'] as const) for (const embed of ['true', 'false']) {
    const m = { ...app, headset: { startMode }, plugins: { headset: { embed } } };
    assert.deepEqual(validateManifest(m, '.'), []);
    assert.equal(headsetStartModeOf(withRunPresetValues(m, undefined)), startMode);
    assert.equal(Object.hasOwn(headsetInputsOf(m), 'startMode'), false);
  }
  for (const startMode of ['flat', null, 2, false]) assert.ok(validateManifest({ ...app, headset: { startMode } }, '.').some(e => e.field === 'headset.startMode'));
});
test('Headset presets retain mode and old input-only records default to Immersive', () => {
  const old = runPresetValues({ ...values, headset: { hands: true, controllers: true } });
  assert.equal(old.headset?.startMode, 'immersive');
  const preset = runPresetValues({ ...values, headset: { startMode: 'framed' } });
  assert.equal(runPresetValues(JSON.parse(JSON.stringify(preset))).headset?.startMode, 'framed');
  assert.equal(withRunPresetValues({ ...app, headset: { startMode: 'immersive', handRay: true } }, preset).headset?.startMode, 'framed');
  assert.throws(() => runPresetValues({ ...values, headset: { startMode: 'other' } }), /headset settings/);
  assert.throws(() => runPresetValues({ ...values, headset: { controllerModels: ['realistic'] } }), /headset settings/);
  assert.throws(() => withRunPresetValues({ ...app, target: 'host' }, preset), /Headset build/);
  assert.equal(withRunPresetValues(app, runPresetValues(values)), app, 'desktop presets cannot change headset settings');
  assert.equal(Object.hasOwn(runPresetValues(values), 'headset'), false);
});
