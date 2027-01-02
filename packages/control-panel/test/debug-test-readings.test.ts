import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brokenResult, missingResult, shareReading, stageOf } from '../src/debug-test-readings.ts';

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
  // A reading from before the question's window (XR2-1282) has none, and reads as it always did.
  assert.equal(shared.window, null);
});

// XR2-1282: the report keeps what the page showed while each question was open, beside its reading at the answer.
test('a Hands and Controllers reading carries what the page showed while its question was open, in the report\'s words', () => {
  const shared = shareReading({ label: 'Realistic: dot look', document: 'doc-1', answer: 'Sharp', hands: 0, controllers: 0, tracked: 1, diagnostic: 'diagnostic:14:aatx:realistic:none:0:-1:-1',
    window: { reads: 31, diagnostics: 7, counts: [{ hands: 0, controllers: 1, tracked: 0 }, { hands: 0, controllers: 0, tracked: 1 }], sides: { hands: { left: 'active', right: 'active' }, controllers: { left: 'active', right: 'absent' } },
      models: ['realistic'], loads: ['loaded', 'none', 'made-up'], hit: true, dotToAimMm: [0, 3], dotToTipMm: [1, 'far'] } });
  assert.equal(shared.label, 'Realistic: dot look');
  assert.deepEqual(shared.window, { reads: 31, diagnostics: 7, counts: [{ hands: 0, controllers: 1, trackedControllers: 0 }, { hands: 0, controllers: 0, trackedControllers: 1 }],
    sides: { hands: { left: 'active', right: 'active' }, controllers: { left: 'active', right: 'absent' } }, effectiveControllerModels: ['realistic'], modelLoads: ['loaded', 'none'], hit: true, dotToAimMm: [0, 3], dotToTipMm: null });
  assert.equal('answer' in shared, false, 'the answer stays in the report\'s own question and answer');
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
    hands:2, controllers:2, tracked:0, diagnostic:'diagnostic:118:aaaa:realistic:loaded:1:4', verdict:{ state:'wrong', answer:'No', expectedSeen:true } });
  assert.equal(change.label, 'Dot Style Ring');
  assert.deepEqual(change.live, { dotStyle:'ring' });
  assert.deepEqual(change.verdict, { state:'wrong', answer:'No', expectedSeen:true });
  assert.deepEqual([change.hands, change.controllers, change.diagnostic?.modelLoad, change.diagnostic?.dotToAimMm], [2, 2, 'loaded', 4]);
  // The page adds how far the dot is drawn from its ray's tip after the distance from the aim.
  const onTip = shareReading({ lane:'XR Build Dev', mode:'mr', document:'doc-2', label:'Hand ray dot on tip', hands:2, controllers:0, tracked:2, diagnostic:'diagnostic:121:aatt:realistic:none:1:0:475' });
  assert.deepEqual([onTip.label, onTip.diagnostic?.dotToAimMm, onTip.diagnostic?.dotToTipMm], ['Hand ray dot on tip', 0, 475]);
  assert.equal(onTip.verdict, undefined, 'older readings have no verdict');
  assert.deepEqual(shareReading({ verdict:{ state:'unconfirmed', answer:'custom observation', expectedSeen:null } }).verdict,
    { state:'unconfirmed', answer:null, expectedSeen:null });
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
  assert.deepEqual(shared.renderBefore, { width:3360, height:1760, scale:1, antialias:true, foveation:0.5, layer:'projection', layerAntialias:true, ignoreDepthValues:null, multisampledRenderToTexture:null, drawPath:null });
  assert.deepEqual(shared.renderAfter?.map(r => r && [r.layer, r.layerAntialias, r.scale]),
    [['projection', false, 1], ['projection', false, 1.5], null, ['base', null, 1], [null, null, 1]]);
});

// XR2-1151 part foveation-readings: whether Foveation reaches the Quest's drawing is in report.json: the layer's ignoreDepthValues,
// the multisample extension, how three.js draws into the layer, and the GPU profiler's eye surface per Foveation step.
test('a Rendering reading keeps the draw path and the GPU profiler traces, and drops anything else', () => {
  const readback = { contextAntialias:true, layer:'projection', width:3360, height:1760, foveation:0, foveationSupported:true, framebufferScale:1, ignoreDepthValues:false,
    multisampledRenderToTexture:true, drawPath:'copy', chosen:{ antialias:'auto', renderScale:1, foveation:0 } };
  const shared = shareReading({ label:'Rendering', before:readback, after:[{ ...readback, ignoreDepthValues:'no', drawPath:'blit' }],
    gpu:[{ step:'Foveation 0', surface:{ width:3360, height:1760, msaa:4, bins:60, ms:6.12, stages:[{ name:'Render', ms:5.1 }] }, tracedBins:60, foveatedBins:0, device:'private' }, null] });
  assert.deepEqual([shared.renderBefore?.ignoreDepthValues, shared.renderBefore?.multisampledRenderToTexture, shared.renderBefore?.drawPath], [false, true, 'copy']);
  assert.deepEqual([shared.renderAfter?.[0]?.ignoreDepthValues, shared.renderAfter?.[0]?.drawPath], [null, null]);
  assert.deepEqual(shared.gpuTraces, [{ step:'Foveation 0', width:3360, height:1760, msaa:4, bins:60, ms:6.12, stages:[{ name:'Render', ms:5.1 }], foveatedBins:0, tracedBins:60 }, null]);
});

// The ask: Desktop > Recorder photo and Hands writes its results into report.json, not only its log: whether the photo and
// the take were stored and opened again, the size or length, and the reason Hands was skipped; a missing one makes the
// outcome incomplete, and (XR2-1204) one stored that does not open again makes it failed. The rows are those the checks emit
// for a real run: an 842617-byte 1920x1080 photo and a 5.0633 s take the viewer read back as 48 preview samples.
test('a Recorder photo and Hands take reach the report with their size and length, and count as results', () => {
  const photo = shareReading({ label:'Photo', stored:true, opened:true, bytes:842617, width:1920, height:1080, layout:'single', platform:'desktop' });
  const take = shareReading({ label:'Hands recording', stored:true, opened:true, seconds:5.0633, platform:'desktop', previewSamples:48 });
  assert.deepEqual([photo.label, photo.recorder?.stored, photo.recorder?.opened, photo.recorder?.bytes, photo.recorder?.width, photo.recorder?.height], ['Photo', true, true, 842617, 1920, 1080]);
  assert.deepEqual([take.label, take.recorder?.stored, take.recorder?.opened, take.recorder?.seconds, take.recorder?.previewSamples], ['Hands recording', true, true, 5.06, 48]);
  assert.equal(missingResult(photo) || missingResult(take), false);
  assert.equal(brokenResult(photo) ?? brokenResult(take), null);
});

test('a stored photo or take that does not open again is a broken result with its reason, and one not stored is a missing result', () => {
  const unopened = shareReading({ label:'Hands recording', stored:true, opened:false, seconds:5.0633, platform:'desktop',
    reason:String.raw`POST /api/panel-extensions/bundled%3Ahand-recorder/skeleton answered 409: Recorder is closed at C:\Users\Field Tester\Recordings\take-1.xrhands` });
  assert.equal(unopened.recorder?.reason, 'POST /api/panel-extensions/bundled%3Ahand-recorder/skeleton answered 409: Recorder is closed at [path omitted]');
  assert.deepEqual([brokenResult(unopened), missingResult(unopened)], ['Hands take did not open again.', false]);
  assert.equal(brokenResult(shareReading({ label:'Photo', stored:true, opened:false, bytes:0, width:1920, height:1080, layout:'single', platform:'desktop' })), 'Photo did not open again.');
  // The WebXR Hands recording test names the step the take belongs to.
  assert.equal(brokenResult(shareReading({ label:'Hands recording', step:'Cable VR', ending:'stopped', stored:true, opened:false, seconds:4.0183, platform:'headset', reason:'Recorder is closed' })), 'Cable VR: Hands take did not open again.');
  const unlisted = shareReading({ label:'Photo', stored:false, opened:true, bytes:842617 });
  assert.deepEqual([brokenResult(unlisted), missingResult(unlisted)], [null, true]);
  const ended = shareReading({ label:'Hands recording', stored:false, opened:false, reason:'The recording ended before it was stopped.' });
  assert.deepEqual([brokenResult(ended), missingResult(ended)], [null, true]);
});

test('Hands the app does not offer is a missing result, while a Hands source that refused is a result', () => {
  const skipped = shareReading({ label:'Hands recording', stored:false, opened:false, skipped:true, reason:'This app does not read hands' });
  assert.deepEqual([skipped.skipped, skipped.recorder?.reason, missingResult(skipped)], [true, 'This app does not read hands', true]);
  const refused = shareReading({ label:'Hands recording', step:'Browser', stored:false, opened:false, refused:true, reason:'Hands are turned off for this run' });
  assert.deepEqual([refused.recorder?.step, refused.recorder?.refused, missingResult(refused)], ['Browser', true, false]);
});

// The same gap in other tests: a WebXR Hands lane that drew nothing and a hand timeline that was not exported were only in the log.
test('a Hands lane that drew nothing and a hand timeline that was not exported are missing results', () => {
  const lane = shareReading({ label:'Hands lane', step:'Cable', drawn:false, skipped:true, reason:'no Quest is ready over the cable' });
  assert.deepEqual([lane.handsLane, missingResult(lane)], [{ step:'Cable', drawn:false, reason:'no Quest is ready over the cable' }, true]);
  assert.equal(missingResult(shareReading({ label:'Hands lane', step:'Wi-Fi', drawn:true })), false);
  const timeline = shareReading({ label:'Hand timeline', stored:false, opened:false, reason:'No hand timeline export (unavailable).' });
  assert.deepEqual([timeline.timeline, missingResult(timeline), brokenResult(timeline)], [{ stored:false, opened:false, reason:'No hand timeline export (unavailable).' }, true, null]);
  const opened = shareReading({ label:'Hand timeline', stored:true, opened:true });
  assert.deepEqual([missingResult(opened), brokenResult(opened)], [false, null]);
});

// XR2-1204: a hand timeline the panel made ready that then did not download was made and lost, so the run fails.
test('a ready hand timeline that did not download is a broken result, not a missing one', () => {
  const unopened = shareReading({ label:'Hand timeline', stored:true, opened:false,
    reason:'GET /api/projects/pc-headset-1/hand-timeline/9f2c4b7e1a0d3c5f8e6b2a4d1c7e9f03 answered 404: No completed hand timeline for this run' });
  assert.deepEqual([unopened.timeline?.stored, unopened.timeline?.opened, missingResult(unopened), brokenResult(unopened)], [true, false, false, 'Hand timeline did not open again.']);
});
