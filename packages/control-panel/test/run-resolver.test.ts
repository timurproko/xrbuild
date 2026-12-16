import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageRunRegistry, runFieldViews, runView } from '../ui/run-page-model.js';
import { resolveRun } from '../ui/run-resolver.js';

const registry = pageRunRegistry(null);

test('Run resolution is deterministic and keeps absent settings apart from explicit false and empty', () => {
  const defaults = runView(registry, { manifest: {} })!;
  assert.deepEqual(defaults.saved, {});
  assert.deepEqual(defaults.snapshot.effective.inputs, ['mouse', 'keyboard']);
  const manifest = Object.freeze({ inputs: Object.freeze([]), plugins: Object.freeze({ desktop: Object.freeze({ fullscreen: true }) }) });
  const preferences = Object.freeze({ fullscreen: false, flat: false });
  const source = { operation: 'view' as const, registry, manifest, preferences, runDefaults: { flat: true } };
  const view = resolveRun(source)!;
  assert.deepEqual(view, resolveRun(source));
  assert.deepEqual(view.saved, { inputs: [], fullscreen: false, flat: false });
  assert.deepEqual(view.snapshot.effective, { display: { display: 'desktop', monitor: 0 }, inputs: [], fullscreen: false, flat: false, dev: false });
  assert.equal(manifest.plugins.desktop.fullscreen, true);
  assert.equal(preferences.flat, false);
});

test('Desktop 3D preserves Perspective polarity and forced versus saved fullscreen', () => {
  const manifest = { display: 'stereo-panel', plugins: { desktop: { monitor: 2 } } };
  const preferences = { fullscreen: false, flat: false, dev: true };
  const source = { manifest, preferences };
  const view = runView(registry, source)!;
  assert.equal(view.saved.fullscreen, false);
  assert.deepEqual(view.forced, { fullscreen: true });
  const fields = runFieldViews(view);
  assert.equal(fields.find(field => field.id === 'flat')?.inverted, true);
  assert.equal(fields.find(field => field.id === 'fullscreen')?.forced, true);
  const launch = { operation: 'page-launch' as const, backend: 'native' as const, ...source, canDev: true };
  const perspective = { checked: true, inverted: true };
  assert.deepEqual(resolveRun({ ...launch, controls: { flat: perspective } }), { flat: false, fullscreen: true, monitor: 2, mode: 'dev' });
  assert.equal(resolveRun({ ...launch, controls: { flat: { ...perspective, checked: false } } }).flat, true);
  const disabled = runView(registry, { ...source, facts: { displayUnavailable: true } })!;
  assert.equal(disabled.snapshot.effective.fullscreen, true, 'summary still counts the external display');
  assert.equal(runFieldViews(disabled).find(field => field.id === 'fullscreen')?.value, false, 'field shows the saved choice');
  assert.deepEqual(resolveRun({ ...launch, displayDisabled: true, controls: {} }), { flat: false, fullscreen: false, monitor: 0, mode: 'dev' });
});

test('Browser keeps unavailable Hands saved but excludes it from offered and effective input', () => {
  const manifest = Object.freeze({ target: 'webxr', inputs: Object.freeze(['hand', 'mouse']) });
  const view = runView(registry, { manifest, facts: { handsAvailable: false } })!;
  assert.deepEqual(view.saved.inputs, ['hand', 'mouse']);
  assert.deepEqual(view.snapshot.values.inputs, ['mouse']);
  assert.deepEqual(view.snapshot.effective.inputs, ['mouse']);
  assert.deepEqual(view.unavailable, { inputs: ['hand'] });
  assert.deepEqual(manifest.inputs, ['hand', 'mouse']);
});
