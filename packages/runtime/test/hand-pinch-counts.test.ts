// Intent: a pinch the readers never saw start must not click (hand lost and found, seek warm-up), and two quick pinches
// between two render frames must click twice. Hand-input spec: "Readers count each pinch once".
import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HandInput, type Hand } from '../src/hands.ts';
import { HandFrameIngress } from '../src/hand-source.ts';
import { RecordedHandSource } from '../src/recorded-hand-source.ts';
import { Interactor } from '../src/interaction/core/interactor.ts';
import { PinchTarget } from '../src/interaction/core/targets.ts';
import { toSceneHand } from '../src/scene-hands.ts';
import { PanelFrame } from '../src/stereo.ts';
import { PointerEmulation } from '../src/pointer.ts';
import { DEFAULT_DISPLAY } from '../src/host.ts';
import { decodeMessage, type HandsMessage } from '../src/protocol.ts';
import { handsMessage } from './fixtures.ts';
import { recordedInputConformanceV1 } from './recorded-input-conformance.ts';
import type { RecordedInputEvent, RecordedInputTrack } from '../src/recorded-input.ts';

const message = (pinch: boolean, at: number, id = 1) => decodeMessage(handsMessage([{ id, pinch }], at, 1, 60)) as HandsMessage;

function readers() {
  let clock = 0;
  const panel = new PanelFrame(), interactor = new Interactor({ now: () => clock });
  const target = new PinchTarget(new THREE.Group(), { position: new THREE.Vector3(-0.0225, 0.095, 0.2), radius: 0.05 });
  interactor.add(target);
  const log: string[] = [];
  target.on(e => { if (e.type !== 'move') log.push(`target:${e.type}`); });
  const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ top: 0, left: 0, width: 800, height: 450 }) });
  for (const type of ['pointerdown', 'pointerup', 'click']) canvas.addEventListener(type, () => log.push(type));
  const pointer = new PointerEmulation({ element: canvas as never, hitTest: () => canvas as never, mouseEvents: false, createEvent: type => new Event(type) });
  const read = (at: number, hands: Hand[], capture?: { sequence: number; visible: boolean }) => {
    clock = at;
    interactor.update(hands.map(h => toSceneHand(h, panel)), 1, capture);
    pointer.update(hands, [0, 0, 0.6], DEFAULT_DISPLAY, capture);
  };
  return { interactor, pointer, read, log };
}

const live = () => new HandInput({ nativePinch: true, smoothing: undefined, prediction: false } as never);
const ONE_CLICK = ['target:start', 'pointerdown', 'pointerup', 'click', 'target:end'];

/** One real pinch on the button at 60 fps, then the hand open. Returns the events of that click. */
function clickOnce(input: HandInput, r: ReturnType<typeof readers>, id = 1) {
  for (let i = 0; i < 8; i++) { const at = 1000 + i * 16; input.push(message(i >= 2 && i < 5, at, id), at); r.read(at, input.sample(at)); }
  const out = [...r.log]; r.log.length = 0; return out;
}

test('bug 1: hand lost past the grace period, back open with the same id: no new click', () => {
  const input = live(), r = readers();
  const first = clickOnce(input, r);
  console.log('bug 1 real pinch:', JSON.stringify(first));
  for (let at = 1150; at <= 1700; at += 50) r.read(at, input.sample(at));  // no tracking: hand dropped after 400 ms grace
  assert.equal(input.count, 0, 'hand was dropped');
  for (let i = 0; i < 6; i++) { const at = 1800 + i * 16; input.push(message(false, at), at); r.read(at, input.sample(at)); }
  console.log('bug 1 after return, hand open, no pinch:', JSON.stringify(r.log));
  assert.deepEqual(r.log, [], 'no pinch happened after the hand came back');
});

test('bug 1 control: same loss but the hand comes back with a new id', () => {
  const input = live(), r = readers();
  clickOnce(input, r);
  for (let at = 1150; at <= 1700; at += 50) r.read(at, input.sample(at));
  for (let i = 0; i < 6; i++) { const at = 1800 + i * 16; input.push(message(false, at, 2), at); r.read(at, input.sample(at)); }
  console.log('bug 1 control (new id):', JSON.stringify(r.log));
  assert.deepEqual(r.log, []);
});

test('bug 1 control: a gap shorter than the grace period', () => {
  const input = live(), r = readers();
  clickOnce(input, r);
  for (let at = 1150; at <= 1300; at += 50) r.read(at, input.sample(at));
  for (let i = 0; i < 6; i++) { const at = 1320 + i * 16; input.push(message(false, at), at); r.read(at, input.sample(at)); }
  console.log('bug 1 control (short gap):', JSON.stringify(r.log));
  assert.deepEqual(r.log, []);
});

test('bug 1 variant: any earlier pinch on the id, then a fresh appearance elsewhere, also presses', () => {
  const input = live(), r = readers();
  clickOnce(input, r);
  for (let at = 1150; at <= 1700; at += 50) r.read(at, input.sample(at));
  // Comes back far from the 3D button, still open: only the DOM pointer can fire.
  const away = (at: number) => decodeMessage(handsMessage([{ id: 1, pinch: false, at: [0.05, -0.05, 0.2] }], at, 1, 60)) as HandsMessage;
  for (let i = 0; i < 6; i++) { const at = 1800 + i * 16; input.push(away(at), at); r.read(at, input.sample(at)); }
  console.log('bug 1 variant (back elsewhere):', JSON.stringify(r.log));
  assert.deepEqual(r.log, []);
});

const track: RecordedInputTrack = { ...recordedInputConformanceV1.tracks.find(t => t.kind === 'hands')!, stateRecords: 1 };
const event = (sequence: number, offsetMs: number, pinch: boolean): RecordedInputEvent => ({ trackId: track.trackId, trackSequence: sequence, clipSequence: sequence, offsetMs, sourceSequence: sequence, originalCaptureMs: offsetMs, originalPublishMs: offsetMs, arrivalMs: null, uncertaintyMs: 0, origin: 'source', data: { type: 'hands', frame: decodeMessage(handsMessage([{ id: 1, pinch }], offsetMs, sequence)) as HandsMessage } });

function replayRig() {
  const input = live(), ingress = new HandFrameIngress(input, 'native', () => 6000);
  const r = readers(); let wall = 5000;
  const source = new RecordedHandSource(ingress, { wallNow: () => wall, resetInteraction: () => {
    r.interactor.resetRecordedInput(h => input.activationNeutral(h));
    r.pointer.resetRecordedInput(h => input.activationNeutral(h).pinch);
  } });
  return { input, source, r };
}

/** Seek to 2000 ms; the 1 s warm-up window before it holds one pinch (silent reconstruction). */
function seekWithPinchInWarmUp(s: ReturnType<typeof replayRig>) {
  s.source.reset(0, 'adopt'); s.source.reconstructionComplete();
  // Some open-hand playback before the seek.
  for (let n = 1; n <= 4; n++) { s.source.consume(event(n, n * 16, false), track); s.r.read(n * 16, s.source.sample(n * 16), { sequence: n, visible: true }); }
  s.r.log.length = 0;
  s.source.reset(2000, 'seek');
  s.r.read(0, []);  // render frames during warm-up see no hands
  const warm: [number, boolean][] = [[1000, false], [1200, true], [1250, true], [1400, false], [1900, false]];
  warm.forEach(([at, pinch], i) => s.source.consume(event(i + 1, at, pinch), track, true));
  s.source.reconstructionComplete();
}

test('bug 2a: seek, first reader frame after warm-up is also the first visible frame: no replayed pinch', () => {
  const s = replayRig(); seekWithPinchInWarmUp(s);
  for (let k = 0; k < 6; k++) { const at = 2000 + k * 16, seq = 10 + k; s.source.consume(event(seq, at, false), track); s.r.read(at, s.source.sample(at), { sequence: s.source.visibleCapture!, visible: true }); }
  console.log('bug 2a after seek, open hand:', JSON.stringify(s.r.log));
  assert.deepEqual(s.r.log, [], 'the warm-up pinch is history, not a new click');
});

test('bug 2b: seek, one render frame with the reconstructed (not yet visible) hand comes first', () => {
  const s = replayRig(); seekWithPinchInWarmUp(s);
  s.r.read(2000, s.source.sample(2000), { sequence: 0, visible: false });
  for (let k = 0; k < 6; k++) { const at = 2000 + k * 16, seq = 10 + k; s.source.consume(event(seq, at, false), track); s.r.read(at, s.source.sample(at), { sequence: s.source.visibleCapture!, visible: true }); }
  console.log('bug 2b after seek, open hand:', JSON.stringify(s.r.log));
  assert.deepEqual(s.r.log, []);
});

test('bug 3: two quick pinches between two render frames give two clicks', () => {
  const input = live(), r = readers();
  input.push(message(false, 1000), 1000); r.read(1000, input.sample(1000));
  input.push(message(true, 1010), 1010); input.push(message(false, 1025), 1025);
  input.push(message(true, 1040), 1040); input.push(message(false, 1055), 1055);
  for (const at of [1100, 1200, 1300, 1400, 1500, 1600]) { input.push(message(false, at), at); r.read(at, input.sample(at)); }
  // The two readers run at different moments inside each frame, so each reader's own events are compared.
  assert.deepEqual(r.log.filter(e => e.startsWith('target:')), ['target:start', 'target:end', 'target:start', 'target:end']);
  assert.deepEqual(r.log.filter(e => !e.startsWith('target:')), ['pointerdown', 'pointerup', 'click', 'pointerdown', 'pointerup', 'click']);
});

test('bug 3 control: a pinch the hand cannot act on (away from every target) is not replayed later', () => {
  const input = live(), r = readers();
  const away = (pinch: boolean, at: number) => decodeMessage(handsMessage([{ id: 1, pinch, at: [0.4, -0.3, 0.2] }], at, 1, 60)) as HandsMessage;
  input.push(away(false, 1000), 1000); r.read(1000, input.sample(1000));
  input.push(away(true, 1010), 1010); input.push(away(false, 1025), 1025);
  input.push(away(true, 1040), 1040); input.push(away(false, 1055), 1055);
  for (const at of [1100, 1200, 1300, 1400]) { input.push(away(false, at), at); r.read(at, input.sample(at)); }
  const back = (at: number) => decodeMessage(handsMessage([{ id: 1, pinch: false }], at, 1, 60)) as HandsMessage;
  for (const at of [1500, 1600, 1700, 1800]) { input.push(back(at), at); r.read(at, input.sample(at)); }
  assert.deepEqual(r.log, [], 'pinches made away from the controls are history once the hand comes over them');
});
