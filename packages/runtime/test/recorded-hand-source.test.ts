import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RecordedHandSource } from '../src/recorded-hand-source.ts';
import { HandFrameIngress } from '../src/hand-source.ts';
import { HandInput, type Hand } from '../src/hands.ts';
import { decodeMessage, type HandsMessage } from '../src/protocol.ts';
import { Interactor } from '../src/interaction/core/interactor.ts';
import { VolumeTarget, PokeTarget, PinchTarget } from '../src/interaction/core/targets.ts';
import { handsMessage } from './fixtures.ts';
import { recordedInputConformanceV1, createRecordedInputConformanceHarness } from './recorded-input-conformance.ts';
import type { HandCorrectionModule, CorrectionCaptureInput, CorrectionCaptureOutput } from '../src/hand-correction.ts';
import type { RecordedInputEvent, RecordedInputTrack } from '../src/recorded-input.ts';
const track: RecordedInputTrack = { ...recordedInputConformanceV1.tracks.find(t => t.kind === 'hands')!, stateRecords: 1 };
const event = (sequence: number, offsetMs = sequence * 16, ids = [1]): RecordedInputEvent => ({ trackId: track.trackId, trackSequence: sequence, clipSequence: sequence, offsetMs, sourceSequence: sequence, originalCaptureMs: offsetMs, originalPublishMs: offsetMs, arrivalMs: null, uncertaintyMs: 0, origin: 'source', data: { type: 'hands', frame: decodeMessage(handsMessage(ids.map(id => ({ id })), offsetMs, sequence)) as HandsMessage } });
const observations = () => ({ confidence: Array(21).fill(1), supported: Array(21).fill(true), ageMs: Array(21).fill(0) });
function setup() { const input = new HandInput(), ingress = new HandFrameIngress(input, 'native', () => 6000); let wall = 5000; const source = new RecordedHandSource(ingress, { wallNow: () => wall }); return { input, ingress, source, advance(n: number) { wall += n; } }; }
/**
 * Live frames arrive at their capture time, as the replay adapter feeds them. On the default clock the test process's
 * uptime decided whether a live arrival counted, and with it whether a new pose glides in from the last draw.
 */
function liveIngress() { const clock = { now: 0 }; return { live: new HandFrameIngress(new HandInput(), 'native', () => clock.now), clock }; }
test('current geometry/filtering are identical to live, with raw clocks separate and no global clock patch', () => {
  const f = setup(), { live, clock } = liveIngress();
  f.ingress.profile.sizeFactor = live.profile.sizeFactor = .8; f.ingress.profile.offsetMm.x = live.profile.offsetMm.x = 7;
  f.source.reset(0, 'timeline-1'); f.source.reconstructionComplete();
  for (let i = 1; i < 12; i++) { const e = event(i); const raw = structuredClone(e); clock.now = 5000 + e.offsetMs; live.push('native', (e.data as any).frame, 5000 + e.offsetMs); f.source.consume(e, track); assert.deepEqual(f.source.sample(e.offsetMs), live.sample(5000 + e.offsetMs)); assert.deepEqual(e, raw); }
  f.source.setPaused(true); const before = f.source.sample(176); f.advance(60000); assert.equal(f.source.sample(176), before); assert.throws(() => f.source.sample(177), /event-frontier/);
  f.source.release(); assert.equal(f.ingress.inputClock(), 6000); assert.equal(f.source.active, false);
});
test('current pre-filter/owns-smoothing policy and wall overrun fallback survive the replay adapter', () => {
  const output = (c: CorrectionCaptureInput): CorrectionCaptureOutput => ({ version: 1, token: c.token, hands: c.hands.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints, provenance: h.keypoints.map(() => ({ kind: 'unchanged', reason: 'observed', residualM: null })) })) });
  for (const filteringPolicy of ['pre-filter','owns-smoothing'] as const) {
    const module: HandCorrectionModule = { filteringPolicy, create: () => { let last: CorrectionCaptureInput; return { process(c) { last = c; return output(c); }, sample(r) { return { ...output(last), samplePageMs: r.samplePageMs }; }, reset() {}, dispose() {} }; } };
    const f = setup(), { live, clock } = liveIngress();
    f.ingress.configureCorrection(module, {}, () => 0); live.configureCorrection(module, {}, () => 0);
    f.source.reset(0, 'adopt'); f.source.reconstructionComplete();
    for (let n = 1; n <= 4; n++) { const e = event(n); clock.now = 5000 + e.offsetMs; live.push('native', (e.data as any).frame, 5000 + e.offsetMs); f.source.consume(e, track); assert.deepEqual(f.source.sample(e.offsetMs), live.sample(5000 + e.offsetMs)); }
    assert.equal(f.ingress.correctionStage!.policy, filteringPolicy); assert.equal(f.ingress.correctionState.state, 'active');
  }
  let wall = 0; const f = setup();
  f.ingress.configureCorrection({ filteringPolicy: 'pre-filter', create: () => ({ process(c) { wall += 3; return output(c); }, sample() { throw Error('unused'); }, reset() {}, dispose() {} }) }, {}, () => wall);
  f.source.reset(0, 'adopt'); f.source.reconstructionComplete();
  for (let n = 1; n <= 3; n++) f.source.consume(event(n), track);
  assert.equal(f.ingress.correctionState.state, 'failed'); assert.ok(f.source.sample(48).length, 'returned wall overruns bypass to current raw input');
});
test('external geometry/correction generation changes invalidate cached paused poses and contact evidence', () => {
  const f = setup(); f.source.reset(0, 'adopt'); f.source.reconstructionComplete(); f.source.consume(event(1), track);
  assert.ok(f.source.sample(16).length); assert.equal(f.source.visibleCapture, 1); f.source.setPaused(true);
  f.ingress.profile.appearance.opacity = .4; assert.ok(f.source.sample(16).length); assert.equal(f.source.visibleCapture, 1, 'appearance alone retains the current pose');
  f.ingress.profile.offsetMm.x = 9; f.ingress.reset(f.source.inputTime, 'geometry');
  assert.deepEqual(f.source.sample(16), []); assert.equal(f.source.visibleCapture, null, 'old visible evidence cannot survive an external reset');
  f.source.setPaused(false); f.source.consume(event(2), track); assert.ok(f.source.sample(32).length); assert.equal(f.source.visibleCapture, 2);
});
test('causal warm-up has no historical application events, contact evidence or future fitting', () => {
  const f = setup(), events: string[] = []; f.input.on(e => events.push(e.type)); f.source.reset(2000, 'seek');
  f.source.consume(event(1, 1000), track, true); f.source.consume(event(2, 1500), track, true);
  assert.deepEqual(events, []); assert.equal(f.source.visibleCapture, null); f.source.reconstructionComplete(); assert.deepEqual(events, []);
  assert.deepEqual(f.source.sample(2000), [], 'last pose beyond ordinary grace cannot become current');
  f.source.consume(event(3, 2000), track); assert.equal(f.source.visibleCapture, 3); assert.ok(f.source.sample(2000).length);
  const g = setup(); g.source.reset(2000, 'seek'); assert.throws(() => g.source.consume(event(1, 999), track, true), /event-frontier/); assert.throws(() => g.source.consume(event(1, 2000), track, true), /event-frontier/);
  g.advance(5001); assert.throws(() => g.source.reconstructionComplete(), /reconstruction-timeout/);
});
test('warm-up count and full observations are bounded; empty frames clear rather than coast', () => {
  const f = setup(); f.source.reset(1000, 'seek'); for (let n = 1; n <= 2000; n++) f.source.consume(event(n, .1 * n, []), track, true);
  assert.throws(() => f.source.consume(event(2001, 201, []), track, true), /reconstruction-bound/);
  const g = setup(); g.source.reset(0, 'adopt'); g.source.reconstructionComplete(); g.source.consume(event(1, 0, Array.from({ length: 255 }, (_, i) => i)), track); assert.equal(g.source.sample(0).length, 255);
  g.source.consume(event(2, 1, []), track); assert.deepEqual(g.source.sample(1), []);
});
test('checkpoint state is not a pose/gap and cancellation cannot activate a hand', () => {
  const f = setup(); f.source.reset(0, 'adopt'); f.source.reconstructionComplete(); f.source.consume(event(1, 0), track);
  f.source.consume({ ...event(2, 1), origin: 'boundary', data: { type: 'state', action: 'checkpoint', state: { known: false } } }, track);
  assert.ok(f.source.sample(1).length); assert.equal(f.source.visibleCapture, 1);
  f.source.consume({ ...event(3, 2), origin: 'cleanup', data: { type: 'state', action: 'cancel', reason: 'owned-cleanup' } }, track);
  assert.deepEqual(f.source.sample(2), []); assert.equal(f.source.visibleCapture, null);
});
test('closed pinch after reset and a reused identity need visible neutral before a new closing edge', () => {
  const ix = new Interactor(), target = ix.add(new PinchTarget(new THREE.Object3D(), { radius: .05 })); let starts = 0;
  target.on(e => { if (e.type === 'start') starts++; }); ix.resetRecordedInput();
  const update = (sequence: number, pinching: boolean, visible = true) => {
    const point = new THREE.Vector3(); const points = Array.from({ length: 21 }, () => point.clone());
    const hand: Hand = { id: 1, handedness: 'right', keypoints: [], rawKeypoints: [], observations: observations(), pinching, pinchStrength: 1, grabbing: false, tip: [0,0,0], pinchPoint: [0,0,0], coasting: false, lastSeen: 0 };
    ix.update([{ hand, points, tip: point, pinchPoint: point, palm: { position: point, quaternion: new THREE.Quaternion() } }], 1, { sequence, visible });
  };
  update(1, true); update(2, false, false); update(3, true); assert.equal(starts, 0);
  update(4, false); update(5, true); assert.equal(starts, 1);
  ix.update([], 1); update(6, true); assert.equal(starts, 1); update(7, false); update(8, true); assert.equal(starts, 2);
});
for (const kind of ['volume','poke'] as const) test(`${kind} re-arm/entry rejects missing, unsupported and stale measurement evidence`, () => {
  const ix = new Interactor(), object = new THREE.Object3D(); let starts = 0;
  const target = ix.add(kind === 'volume' ? new VolumeTarget(object, { radius: .05 }) : new PokeTarget(object, { inside: () => true, top: 0, travel: .01 }));
  target.on(e => { if (e.type === 'start') starts++; }); ix.resetRecordedInput();
  const update = (sequence: number, outside: boolean, support: 'valid' | 'missing' | 'unsupported' | 'stale' = 'valid') => {
    const point = outside ? new THREE.Vector3(0,0,.2) : new THREE.Vector3(0,0,-.02), points = Array.from({ length: 21 }, () => point.clone());
    const o = support === 'missing' ? undefined : observations(); if (o && support === 'unsupported') o.supported.fill(false); if (o && support === 'stale') o.ageMs.fill(251);
    const hand: Hand = { id: 1, handedness: 'right', keypoints: [], rawKeypoints: [], observations: o, pinching: false, grabbing: false, pinchStrength: 0, tip: [0,0,point.z], pinchPoint: [0,0,point.z], coasting: false, lastSeen: 0 };
    ix.update([{ hand, points, tip: point, pinchPoint: point, palm: { position: point, quaternion: new THREE.Quaternion() } }], 1, { sequence, visible: true });
  };
  update(1,false); update(2,true,'missing'); update(3,false); update(4,true,'unsupported'); update(5,false); update(6,true,'stale'); update(7,false); assert.equal(starts,0);
  update(8,true); update(9,false,'unsupported'); assert.equal(starts,0,'unsupported re-entry cannot activate even after a valid exit'); update(10,false); assert.equal(starts,1);
});
for (const trace of recordedInputConformanceV1.cases.filter(c => c.subset === 'hands')) for (const action of ['adopt','seek','range','return-live']) {
  test(`shared runtime contact oracle: ${trace.id}/${action}`, async () => {
    const ix = new Interactor(); let activations = 0;
    await createRecordedInputConformanceHarness({ dispatch(operation, payload: any) {
      if (operation === 'contact-reset') {
        const object = new THREE.Object3D(); if (payload.shape === 'modal-poke') ix.setModal(object);
        const target = ix.add(payload.shape === 'volume' ? new VolumeTarget(object, { radius: .05 }) : new PokeTarget(object, { inside: (x, y) => Math.abs(x) < .05 && Math.abs(y) < .05, top: 0, travel: .01 }));
        target.on(e => { if (e.type === 'start') activations++; }); ix.resetRecordedInput();
      } else {
        const point = new THREE.Vector3(...payload.point as [number,number,number]); const points = Array.from({ length: 21 }, () => point.clone());
        const hand: Hand = { id: 1, handedness: 'right', keypoints: points.map(p => [p.x,p.y,p.z]), rawKeypoints: [], observations: observations(), pinching: payload.pinching, pinchStrength: 0, grabbing: payload.grabbing, tip: payload.point, pinchPoint: payload.point, coasting: false, lastSeen: 0 };
        ix.update([{ hand, points, tip: point, pinchPoint: point, palm: { position: point, quaternion: new THREE.Quaternion() } }], 1, { sequence: payload.capture, visible: payload.visible });
      }
    }, drive() {}, snapshot() { return { activations }; } }).run(trace);
  });
}
