import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shareReading, stageOf } from '../src/debug-test-readings.ts';

// XR2-993: a step the person moved on from with Next must read as moved on in the report and name the readings it lacks.
test('a reading moved on before the first frame names the frame and the input readings it lacks', () => {
  const shared = shareReading({ label: 'Hands only', lane: null, mode: 'mr', document: null, hands: null, controllers: null, tracked: null, diagnostic: null, movedOn: true });
  assert.equal(shared.movedOn, true);
  assert.deepEqual(shared.missing, ['immersive frame', 'hands drawn', 'active controllers', 'controllers only tracked', 'input diagnostic']);
});

test('a reading moved on after measuring names only what the measuring did not give', () => {
  const shared = shareReading({ label: 'After pickup', mode: 'mr', document: 'doc-1', hands: 1, controllers: 1, tracked: 0, diagnostic: null, movedOn: true });
  assert.equal(shared.movedOn, true);
  assert.deepEqual(shared.missing, ['input diagnostic']);
});

test('a Render or Mode step moved on before its readback names the reading it lacks', () => {
  assert.deepEqual(shareReading({ label: 'Rendering', movedOn: true }).missing, ['immersive frame', 'active-layer readback']);
  assert.deepEqual(shareReading({ label: 'Output', document: 'doc-1', lane: 'XR Build Dev', movedOn: true }).missing, ['mode reading']);
});

test('a measured reading is not marked moved on', () => {
  const shared = shareReading({ label: 'Hands only', document: 'doc-1', hands: 1, controllers: 0, tracked: 0, diagnostic: 'diagnostic:7:atxx:realistic:loaded:1:12' });
  assert.equal(shared.movedOn, false);
  assert.deepEqual(shared.missing, []);
});

test('the waiting stage texts keep their report stages', () => {
  assert.equal(stageOf('Put on the headset'), 'immersive-frame');
  assert.equal(stageOf('Put on the headset so it can track you'), 'immersive-frame');
  assert.equal(stageOf('Opening the app on the headset'), 'launch');
  assert.equal(stageOf('Press Enter in Meta Browser'), 'manual-enter');
  assert.equal(stageOf('Stopping the app on the headset.'), 'cleanup');
});

// The ask: one shareable report covers every part of the live Pointer and Input test, so report.json carries each live
// change it made and the saved readback after Stop, in the shareable vocabulary only.
test('a live Pointer and Input reading carries its change, its page reading and the saved readback after Stop', () => {
  const change = shareReading({ lane:'XR Build Dev', mode:'mr', document:'doc-2', label:'Dot Style Ring', live:{ pointer:{ dotStyle:'ring' } },
    hands:2, controllers:2, tracked:0, diagnostic:'diagnostic:118:aaaa:realistic:loaded:1:4' });
  assert.equal(change.label, 'Dot Style Ring');
  assert.deepEqual(change.live, { dotStyle:'ring' });
  assert.deepEqual([change.hands, change.controllers, change.diagnostic?.modelLoad, change.diagnostic?.dotToAimMm], [2, 2, 'loaded', 4]);
  // The page adds how far the dot is drawn from its ray's tip after the distance from the aim.
  const onTip = shareReading({ lane:'XR Build Dev', mode:'mr', document:'doc-2', label:'Hand ray dot on tip', hands:2, controllers:0, tracked:2, diagnostic:'diagnostic:121:aatt:realistic:none:1:0:475' });
  assert.deepEqual([onTip.label, onTip.diagnostic?.dotToAimMm, onTip.diagnostic?.dotToTipMm], ['Hand ray dot on tip', 0, 475]);
  const input = shareReading({ lane:'XR Build Dev', mode:'mr', document:'doc-3', label:'Controllers removed', live:{ controllers:false }, hands:2, controllers:0, tracked:0 });
  assert.deepEqual([input.label, input.live], ['Controllers removed', { controllers:false }]);
  const saved = shareReading({ label:'Saved after Stop', saved:{ changed:['pointer.rayColor'], temporaryCleared:false } });
  assert.equal(saved.label, 'Saved after Stop');
  assert.deepEqual(saved.saved, { changed:['pointer.rayColor'], temporaryCleared:false });
});

// The ask: the shared Headset Render variants report shows whether each Anti-aliasing change while running reached the
// session's layer, as the local log's closing line does, so each reading keeps the layer kind and its multisampling.
test('a Rendering reading keeps the layer kind and its multisampling before and after each change', () => {
  const readback = (layerAntialias: boolean | undefined, renderScale: number, extra: Record<string, unknown> = {}) => ({ contextAntialias:true, layer:'projection',
    width:3360 * renderScale, height:1760 * renderScale, foveation:0.5, foveationSupported:true, framebufferScale:renderScale, ...(layerAntialias === undefined ? {} : { layerAntialias }),
    chosen:{ antialias:'auto', renderScale, foveation:0.5 }, ...extra });
  const shared = shareReading({ label:'Rendering', document:'doc-4', lane:'XR Build Dev', before:readback(true, 1),
    after:[readback(false, 1), readback(false, 1.5), null, readback(undefined, 1, { layer:'base' }), readback(true, 1, { layer:'quad', layerAntialias:'yes' })] });
  assert.deepEqual(shared.renderBefore, { width:3360, height:1760, scale:1, antialias:true, foveation:0.5, layer:'projection', layerAntialias:true });
  assert.deepEqual(shared.renderAfter?.map(r => r && [r.layer, r.layerAntialias, r.scale]),
    [['projection', false, 1], ['projection', false, 1.5], null, ['base', null, 1], [null, null, 1]]);
});
