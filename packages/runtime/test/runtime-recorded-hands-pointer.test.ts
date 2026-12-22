// Review regression: actual Runtime/native consumer/ingress/pointer and contact targets.
// Fake DOM/renderer/bridge only; this is not CEF or physical-device evidence.
import './dom-shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Runtime } from '../src/index.ts';
import { DEFAULT_DISPLAY } from '../src/host.ts';
import { advanceFrame, installFrameClock } from './frame-clock.ts';

installFrameClock();
import { decodeMessage } from '../src/protocol.ts';
import { PinchTarget, GrabTarget, VolumeTarget, PokeTarget } from '../src/interaction/core/targets.ts';
import { pointerProvenance } from '../src/pointer.ts';
import { handsMessage, openHand } from './fixtures.ts';
import type { Vec3 } from '../src/protocol.ts';
import { recordedInputConformanceV1, createRecordedInputConformanceHarness } from './recorded-input-conformance.ts';
const g = globalThis as any;
g.innerWidth = 640; g.innerHeight = 480;
g.document.addEventListener ??= () => {}; g.document.removeEventListener ??= () => {}; g.document.elementFromPoint = () => null;
class Pointer extends Event {
  constructor(type: string, init: any) { super(type, init); for (const [k,v] of Object.entries(init)) if (!(k in this)) Object.defineProperty(this, k, { value: v }); }
}
g.PointerEvent = g.MouseEvent = Pointer;
const flush = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
function fixture(t: any, options: ConstructorParameters<typeof Runtime>[1] = { hands: { nativePinch: true } }, pose?: (closed: boolean) => Vec3[]) {
  let receive!: (s: string) => void, socket: any;
  g.WebSocket = class {
    readyState = 1; onmessage: any; onopen: any; onclose: any;
    constructor() { socket = this; queueMicrotask(() => this.onopen?.()); } send() {} close() {}
  };
  const sent: any[] = [], dom: { type: string; cancelled: boolean }[] = [];
  const canvas = Object.assign(new EventTarget(), { style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }), setPointerCapture() {}, releasePointerCapture() {} });
  for (const type of ['pointerdown','pointerup','click']) canvas.addEventListener(type, e => dom.push({ type, cancelled: pointerProvenance(e)?.cancelled === true }));
  g.__APP_HOST__ = { version: 1, stereo: false, display: DEFAULT_DISPLAY, eye: { width: 640, height: 480 }, channel: { url: 'ws://127.0.0.1:1' }, hostNow: () => performance.now(),
    recordedInputListen(cb: any) { receive = cb; return true; }, recordedInputSend(text: string) {
      const p = JSON.parse(text); sent.push(p);
      if (p.type === 'hands' && p.release) queueMicrotask(() => receive(JSON.stringify({ version: 1, type: 'hands', seq: p.seq, slot: 'cancel', ok: true, resynced: false })));
      return true;
    } };
  const renderer = { domElement: canvas, xr: { enabled: false }, setPixelRatio() {}, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setClearColor() {}, render() {},
    getDrawingBufferSize(v: any) { return v.set(640, 480); }, info: { render: { frame: 0, calls: 0, triangles: 0, points: 0, lines: 0 }, memory: { geometries: 0, textures: 0 }, programs: [] }, getClearAlpha() { return 1; }, setClearAlpha() {} };
  const runtime = new Runtime(renderer as any, options);
  t.after(() => { runtime.dispose(); delete g.__APP_HOST__; });
  const track = { ...recordedInputConformanceV1.tracks.find(t => t.kind === 'hands')!, mode: 'raw', stage: 'provider-publication' };
  const permit = { targetId: 'target', targetEpoch: 'run', consumerEpoch: 'doc', surfaceId: 'main', enabledKinds: ['hands'] };
  receive(JSON.stringify({ version: 1, type: 'bind', permit }));
  const identity = { targetId: 'target', targetEpoch: 'run', consumerEpoch: 'doc', leaseId: 'lease', timelineEpoch: 1 };
  let id = 0, command = 0, sequence = 0, position = 0, liveSequence = 0;
  const request = async (role: string, fields: any = {}) => {
    const op = ++id;
    receive(JSON.stringify({ version: 1, type: 'request', id: op, request: { ...identity, role, sequence: role === 'adopt' ? 0 : role === 'consume' ? ++sequence : ++command,
      tracks: [track.trackId], positionMs: position, inMs: 0, outMs: 10000, nextInputOffsets: { hands: position }, ...fields } }));
    await flush(); const p = sent.find(p => p.type === 'reply' && p.id === op); assert.ok(p?.ack, JSON.stringify(p)); return p.ack;
  };
  const draw = () => runtime.render(new THREE.Scene(), new THREE.PerspectiveCamera());
  const consume = async (pinch: boolean, grabbing = false, offset = position, silent = false) => {
    const n = sequence + 1;
    const event = { trackId: track.trackId, trackSequence: n, clipSequence: n, offsetMs: offset, sourceSequence: n, originalCaptureMs: offset, originalPublishMs: offset + 5,
      arrivalMs: null, uncertaintyMs: 0, origin: 'source', data: { type: 'hands', frame: decodeMessage(handsMessage([{ id: 1, pinch, grabbing, ...(pose ? { keypoints: pose(pinch) } : {}) }], offset, n, 60, pose ? { capabilities: 0 } : {})) } };
    if (!silent) position = offset;
    await request('consume', { event, silent }); if (!silent) draw();
  };
  return { runtime, dom, draw, consume, sent,
    async adopt(at = 0, warmup?: () => Promise<void>) { position = at; await request('adopt', { trackDescriptors: [track] }); await warmup?.(); await request('control', { action: 'reconstructionComplete' }); },
    async control(action: string) {
      if (['seek','range','release'].includes(action)) identity.timelineEpoch++;
      if (['seek','range'].includes(action)) { sequence = 0; position = 2000; }
      await request('control', { action });
    },
    async live(pinch: boolean, grab = false) {
      advanceFrame();
      socket.onmessage({ data: handsMessage([{ id: 1, pinch, grabbing: grab, ...(pose ? { keypoints: pose(pinch) } : {}) }], performance.now(), ++liveSequence, 60, pose ? { capabilities: 0 } : {}) }); await flush(); draw();
    },
  };
}
for (const ending of ['adopt','seek','range','resume','release'] as const) for (const kind of ['pinch','grab'] as const) {
  test(`Runtime derived pointer/contact re-arm table: ${ending}/${kind}`, async t => {
    const f = fixture(t), object = new THREE.Object3D();
    const target = f.runtime.interaction.add(kind === 'pinch' ? new PinchTarget(object, { radius: 100 }) : new GrabTarget(object, { radius: 100 }));
    let starts = 0; target.on(e => { if (e.type === 'start') starts++; });
    await f.adopt();
    if (ending !== 'adopt') {
      await f.consume(false); await f.consume(true, kind === 'grab', 16);
      assert.equal(target.state.held, true, 'ordinary later closing edge can hold before the discontinuity');
      if (ending === 'resume') { await f.control('pause'); f.draw(); assert.equal(target.state.held, true, 'Pause retains continuous hold'); await f.control('resume'); }
      else if (ending === 'release') await f.control('release');
      else { await f.control(ending); await f.consume(false, false, 1990, true); await f.control('reconstructionComplete'); f.draw(); }
      f.draw(); assert.equal(target.state.held, false, 'discontinuity cancels the owned contact');
      assert.deepEqual(f.dom, [{ type: 'pointerdown', cancelled: false }, { type: 'pointerup', cancelled: true }], 'old pointer hold ends only as tagged cancellation, never click');
    }
    f.dom.length = 0; const before = starts;
    const input = ending === 'release' ? async (pinch: boolean, grab: boolean, _offset: number) => f.live(pinch, grab) : f.consume;
    const at = ['seek','range'].includes(ending) ? 2000 : ending === 'resume' ? 32 : 0;
    await input(true, kind === 'grab', at); f.draw(); f.draw();
    assert.equal(f.runtime.currentHands[0].pinching, true);
    assert.equal(starts, before); assert.deepEqual(f.dom, [], 'an initially held pinch cannot press even on repeated renders');
    await input(false, false, at + 16);
    assert.equal(starts, before); assert.deepEqual(f.dom, [], 'first neutral is evidence, not an inherited pointerup/click');
    await input(true, kind === 'grab', at + 32);
    assert.equal(starts, before + 1, 'a later ordinary pinch/grab re-arms normally');
    await input(false, false, at + 48);
    assert.deepEqual(f.dom.map(e => e.type), ['pointerdown','pointerup','click']);
    assert.ok(f.dom.every(e => !e.cancelled));
  });
}
test('Runtime Resume cannot use a repeated pre-Pause neutral pose to re-arm a pointer', async t => {
  const f = fixture(t); await f.adopt(); await f.consume(false);
  await f.control('pause'); await f.control('resume'); f.draw(); f.draw();
  await f.consume(true, false, 16); await f.consume(false, false, 32);
  assert.deepEqual(f.dom, [], 'neutral evidence must be from after Resume');
  await f.consume(true, false, 48); await f.consume(false, false, 64);
  assert.deepEqual(f.dom.map(e => e.type), ['pointerdown','pointerup','click']);
});
for (const trace of recordedInputConformanceV1.cases.filter(c => c.subset === 'hands')) for (const action of ['adopt','seek','range','return-live'] as const) {
  test(`managed Runtime shared contact oracle: ${trace.id}/${action}`, async t => {
    const center = new THREE.Vector3(4, -2, 3), rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), .4);
    let point: Vec3 = [1, 1, 1], activations = 0, position = 500;
    const f = fixture(t, { hands: { smoothing: false, prediction: false }, mapping: { mode: 'world', center, scale: 2, quaternion: rotation } }, () => {
      // Keep the index tip at the oracle's contact point, with straight fingers
      // and the thumb well outside the pinch release threshold.
      const points = openHand([point[0] + .015, point[1] - .11, point[2]]);
      points[4] = [point[0] + .1, point[1], point[2]];
      return points;
    });
    const seen = new Set<number>();
    await createRecordedInputConformanceHarness({ async dispatch(operation, payload: any) {
      if (operation === 'contact-reset') {
        const object = new THREE.Object3D(); object.position.copy(center); object.quaternion.copy(rotation); object.updateMatrixWorld(true);
        if (payload.shape === 'modal-poke') f.runtime.interaction.setModal(object);
        const target = f.runtime.interaction.add(payload.shape === 'volume' ? new VolumeTarget(object, { radius: .05 })
          : new PokeTarget(object, { inside: (x, y) => Math.abs(x) < .05 && Math.abs(y) < .05, top: 0, travel: .01 }));
        target.on(e => { if (e.type === 'start') activations++; });
        // The trace's hidden neutral history is fed through the actual consumer in its legal
        // causal prefix, before its first visible pose. It is not a fabricated visible observation.
        await f.adopt(500, () => f.consume(false, false, 400, true));
        if (action === 'seek' || action === 'range') { await f.control(action); position = 2000; await f.consume(false, false, 1990, true); await f.control('reconstructionComplete'); }
        if (action === 'return-live') await f.control('release');
      } else if (payload.visible && !seen.has(payload.capture)) {
        seen.add(payload.capture); point = payload.point;
        if (action === 'return-live') await f.live(false);
        else { await f.consume(false, false, position); position += 16; }
        // Open-finger evidence must hold after processing, not just in flags.
        assert.equal(f.runtime.currentHands[0].pinching, false);
        assert.equal(f.runtime.currentHands[0].grabbing, false);
      } else f.draw(); // hidden prefix/repeated capture cannot provide another publication
    }, drive() {}, snapshot() { return { activations }; } }).run(trace);
  });
}
function distancePose(closed: boolean): Vec3[] {
  const points = openHand([0, 0, .2]);
  if (closed) {
    for (const i of [8,12,16,20]) points[i] = [0, .04, .2];
    points[4] = [.005, .04, .2];
  } else points[4] = [.1, points[8][1], .2];
  return points;
}
for (const ending of ['adopt','seek','range','resume','release'] as const) for (const kind of ['pinch','grab'] as const) {
  test(`default distance debounce is not neutral evidence: ${ending}/${kind}`, async t => {
    const f = fixture(t, {}, distancePose), object = new THREE.Object3D();
    const target = f.runtime.interaction.add(kind === 'pinch' ? new PinchTarget(object, { radius: 100 }) : new GrabTarget(object, { radius: 100 }));
    let starts = 0; target.on(e => { if (e.type === 'start') starts++; }); await f.adopt();
    if (ending !== 'adopt') {
      await f.consume(false); await f.consume(false, false, 16); await f.consume(true, true, 32); await f.consume(true, true, 48);
      assert.equal(target.state.held, true);
      if (ending === 'resume') { await f.control('pause'); await f.control('resume'); }
      else if (ending === 'release') await f.control('release');
      else { await f.control(ending); await f.consume(false, false, 1990, true); await f.control('reconstructionComplete'); }
      f.draw(); assert.equal(target.state.held, false);
    }
    f.dom.length = 0; const before = starts;
    const input = ending === 'release' ? async (pinch: boolean, grab: boolean, _offset: number) => f.live(pinch, grab) : f.consume;
    const at = ['seek','range'].includes(ending) ? 2000 : ending === 'resume' ? 64 : 0;
    await input(true, true, at); await input(true, true, at + 16);
    assert.equal(f.runtime.currentHands[0].pinching, true); assert.equal(f.runtime.currentHands[0].grabbing, true);
    assert.equal(starts, before); assert.deepEqual(f.dom, [], 'debouncing the same initially closed pose must not create an edge');
    await input(false, false, at + 32); await input(false, false, at + 48);
    assert.equal(starts, before); assert.deepEqual(f.dom, [], 'opening the inherited pose is not a click');
    await input(true, true, at + 64); await input(true, true, at + 80);
    assert.equal(starts, before + 1); await input(false, false, at + 96); await input(false, false, at + 112);
    assert.deepEqual(f.dom.map(e => e.type), ['pointerdown','pointerup','click']);
  });
}
test('measured neutral uses configured release thresholds, not default constants', async t => {
  const intermediate = (closed: boolean) => { const points = distancePose(closed); if (!closed) points[4] = [.05, points[8][1], .2]; return points; };
  const f = fixture(t, { hands: { pinchEnterM: .02, pinchExitM: .07 } }, intermediate); await f.adopt();
  await f.consume(false); await f.consume(false, false, 16); // 5 cm is not neutral at the configured 7 cm release threshold
  await f.consume(true, false, 32); await f.consume(true, false, 48);
  assert.deepEqual(f.dom, []);
});
test('ordinary live Runtime pointer behavior is unchanged before any managed discontinuity', async t => {
  const f = fixture(t); await f.live(true); await f.live(false);
  assert.deepEqual(f.dom.map(e => e.type), ['pointerdown','pointerup','click']);
});
