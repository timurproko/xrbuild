// The preset menu's pure decisions: order, names, Save and which background read shows.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CUSTOM_RUN, presetOrigin, readOutcome, reorderedPresetIds, saveDecision, saveStart, uniquePresetName } from '../ui/shared/models/run-preset-model.js';

test('reorder moves within the platform\'s list and keeps other platforms\' presets in place', () => {
  assert.deepEqual(reorderedPresetIds([{ id: 'a' }, { id: 'x' }, { id: 'b' }, { id: 'c' }], ['a', 'b', 'c'], 'c', 0), ['c', 'x', 'a', 'b']);
  assert.deepEqual(reorderedPresetIds([{ id: 'a' }, { id: 'b' }], ['a', 'b'], 'a', 1), ['b', 'a']);
});

test('Save preset: an empty new name keeps Save disabled; names are trimmed and unique', () => {
  const presets = [{ id: 'p1', name: 'Wall' }];
  assert.deepEqual(saveDecision({ target: '', name: '   ', presets, max: 40 }), { canSave: false, error: 'Enter a name.' });
  assert.deepEqual(saveDecision({ target: '', name: ' Wall ', presets, max: 40 }), { canSave: true, error: 'A preset with this name already exists.' });
  assert.deepEqual(saveDecision({ target: '', name: ' Desk ', presets, max: 4 }), { canSave: true, args: { name: 'Desk' } });
  assert.deepEqual(saveDecision({ target: 'p1', name: '', presets, max: 40 }), { canSave: true, args: { id: 'p1' } });
  assert.equal(uniquePresetName('Wall', [...presets, { id: 'p2', name: 'Wall 2' }], 40), 'Wall 3');
  assert.equal(uniquePresetName('Wallpaper', presets, 6), 'Wallpa');
  assert.equal(saveStart({ custom: true, origin: 'p1', selected: CUSTOM_RUN }), 'p1');
  assert.equal(saveStart({ custom: false, origin: null, selected: 'p2' }), 'p2');
  assert.equal(presetOrigin({ custom: false, origin: null, selected: 'p1', presets }), 'p1');
  assert.equal(presetOrigin({ custom: true, origin: 'p1', selected: CUSTOM_RUN, presets }), 'p1');
  assert.equal(presetOrigin({ custom: true, origin: 'gone', selected: CUSTOM_RUN, presets }), null);
});

test('only the latest background read applies, and it redraws an open idle menu only when data changed', () => {
  const s = { presets: [], revision: 'a' }, t = { presets: [], revision: 'b' };
  assert.deepEqual(readOutcome({ sequence: 1, latest: 2, current: s, next: t, open: true }), { apply: false, redraw: false });
  assert.deepEqual(readOutcome({ sequence: 2, latest: 2, current: s, next: t, open: true }), { apply: true, redraw: true });
  assert.deepEqual(readOutcome({ sequence: 2, latest: 2, current: s, next: s, open: true }), { apply: true, redraw: false });
  assert.deepEqual(readOutcome({ sequence: 2, latest: 2, current: s, next: t, open: true, interacting: true }), { apply: true, redraw: false });
  assert.deepEqual(readOutcome({ sequence: 2, latest: 2, current: s, next: t, open: false }), { apply: true, redraw: false });
  assert.deepEqual(readOutcome({ sequence: 2, latest: 2, disposed: true, current: s, next: t, open: true }), { apply: false, redraw: false });
});

// Literal menu traces first passed against main's mountRunPresets (run-preset-adapters.test.ts); no DOM/IO here.

// ---- Migration audit (task 3.6): run-effective-inputs- and package-fullscreen-browser ----

// Review CP3-B2: a plugin's preset is saved, loaded and applied in the checked owner's own namespace, without the caller
// naming the owner, and the next snapshot reads back what was applied.
import { runRegistryOf, admitRunDeclaration } from '../src/run-declarations.ts';

// Browser/headset preset and package-fullscreen state assertions, without their dialog/transport orchestration.
const ROUND_TRIPS: Array<{ name: string; kind: keyof typeof entry; manifest: any; preferences?: any; record: any; changed: any }> = [
  { name: 'Desktop windowed', kind: 'desktop', manifest: { inputs: [] },
    record: { display: 'desktop', monitor: 0, inputs: [], fullscreen: false, flat: false }, changed: { fullscreen: true } },
  { name: 'Desktop fullscreen 2D monitor', kind: 'desktop', manifest: { inputs: ['keyboard', 'mouse'], plugins: { desktop: { monitor: 1 } } }, preferences: { fullscreen: true, flat: true, dev: true },
    record: { display: 'desktop', monitor: 1, inputs: ['keyboard', 'mouse'], fullscreen: true, flat: true }, changed: { flat: false } },
  { name: 'Desktop forced fullscreen', kind: 'desktop', manifest: { display: 'sr-display', inputs: ['mouse'] }, preferences: { fullscreen: false },
    record: { display: 'sr-display', monitor: 0, inputs: ['mouse'], fullscreen: true, flat: false }, changed: { inputs: [] } },
  { name: 'Browser retains host display', kind: 'browser', manifest: { display: 'sr-display', inputs: ['mouse'], plugins: { desktop: { monitor: 1 } } }, preferences: { flat: true, dev: true },
    record: { platform: 'browser', display: 'desktop', monitor: 1, inputs: ['mouse'], fullscreen: false, flat: true }, changed: { fullscreen: true } },
  { name: 'Headset defaults', kind: 'headset', manifest: {},
    record: { display: 'desktop', monitor: 0, inputs: ['hand', 'controller'], fullscreen: false, flat: false, headset: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } }, changed: { handRay: true } },
  { name: 'Headset hands ray', kind: 'headset', manifest: { headset: { controllers: false, handRay: true, controllerModels: 'off' } },
    record: { display: 'desktop', monitor: 0, inputs: ['hand'], fullscreen: false, flat: false, headset: { hands: true, controllers: false, handRay: true, controllerModels: 'off' } }, changed: { handRay: false } },
  { name: 'Headset controllers ray models', kind: 'headset', manifest: { headset: { hands: false, controllerModels: 'simple' } },
    record: { display: 'desktop', monitor: 0, inputs: ['controller'], fullscreen: false, flat: false, headset: { hands: false, controllers: true, handRay: false, controllerModels: 'simple' } }, changed: { controllerModels: 'off' } },
  { name: 'Headset neither retains hidden settings', kind: 'headset', manifest: { headset: { hands: false, controllers: false, handRay: true, controllerModels: 'off' } },
    record: { display: 'desktop', monitor: 0, inputs: [], fullscreen: false, flat: false, headset: { hands: false, controllers: false, handRay: true, controllerModels: 'off' } }, changed: { inputs: ['hand'] } },
];

