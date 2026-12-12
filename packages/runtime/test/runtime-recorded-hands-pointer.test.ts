// Review regression: actual Runtime/native consumer/ingress/pointer and contact targets.
// Fake DOM/renderer/bridge only; this is not CEF or physical-device evidence.
import './dom-shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Runtime } from '../src/index.ts';
import { DEFAULT_DISPLAY } from '../src/host.ts';
import { decodeMessage } from '../src/protocol.ts';
import { PinchTarget, GrabTarget } from '../src/interaction/core/targets.ts';
import { pointerProvenance } from '../src/pointer.ts';
import { handsMessage } from './fixtures.ts';
import { recordedInputConformanceV1 } from './recorded-input-conformance.ts';
const g = globalThis as any;
g.innerWidth = 640; g.innerHeight = 480;
g.document.addEventListener ??= () => {}; g.document.removeEventListener ??= () => {}; g.document.elementFromPoint = () => null;
class Pointer extends Event {
  constructor(type: string, init: any) { super(type, init); for (const [k,v] of Object.entries(init)) if (!(k in this)) Object.defineProperty(this, k, { value: v }); }
}
g.PointerEvent = g.MouseEvent = Pointer;
const flush = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
function fixture(t: any) {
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
  const runtime = new Runtime(renderer as any, { hands: { nativePinch: true } });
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
      arrivalMs: null, uncertaintyMs: 0, origin: 'source', data: { type: 'hands', frame: decodeMessage(handsMessage([{ id: 1, pinch, grabbing }], offset, n)) } };
    if (!silent) position = offset;
    await request('consume', { event, silent }); if (!silent) draw();
  };
  return { runtime, dom, draw, consume, sent,
    async adopt() { await request('adopt', { trackDescriptors: [track] }); await request('control', { action: 'reconstructionComplete' }); },
    async control(action: string) {
      if (['seek','range','release'].includes(action)) identity.timelineEpoch++;
      if (['seek','range'].includes(action)) { sequence = 0; position = 2000; }
      await request('control', { action });
    },
    async live(pinch: boolean, grab = false) {
      socket.onmessage({ data: handsMessage([{ id: 1, pinch, grabbing: grab }], performance.now(), ++liveSequence) }); await flush(); draw();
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
test('ordinary live Runtime pointer behavior is unchanged before any managed discontinuity', async t => {
  const f = fixture(t); await f.live(true); await f.live(false);
  assert.deepEqual(f.dom.map(e => e.type), ['pointerdown','pointerup','click']);
});
