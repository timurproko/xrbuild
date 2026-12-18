// Source: a pinch shorter than the render interval must still be one start and one end for per-frame readers
// (Interactor, pointer), while readers at the hand rate see exactly what they saw before.
import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HandInput, HandEdgeCursor, type Hand } from '../src/hands.ts';
import { Interactor } from '../src/interaction/core/interactor.ts';
import { PinchTarget } from '../src/interaction/core/targets.ts';
import { toSceneHand } from '../src/scene-hands.ts';
import { PanelFrame } from '../src/stereo.ts';
import { PointerEmulation } from '../src/pointer.ts';
import { DEFAULT_DISPLAY } from '../src/host.ts';
import { decodeMessage } from '../src/protocol.ts';
import { handsMessage } from './fixtures.ts';

const message = (pinch: boolean, at: number) => decodeMessage(handsMessage([{ id: 1, pinch }], at, 1, 60)) as Parameters<HandInput['push']>[0];

function rig() {
  const input = new HandInput({ nativePinch: true, smoothing: undefined, prediction: false } as never);
  const panel = new PanelFrame(), interactor = new Interactor();
  const target = new PinchTarget(new THREE.Group(), { position: new THREE.Vector3(-0.0225, 0.095, 0.2), radius: 0.05 });
  interactor.add(target);
  const seen: string[] = [];
  target.on(e => { if (e.type !== 'move') seen.push(e.type); });
  const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ top: 0, left: 0, width: 800, height: 450 }) });
  const dom: string[] = [];
  for (const type of ['pointerdown', 'pointerup']) canvas.addEventListener(type, () => dom.push(type));
  const pointer = new PointerEmulation({ element: canvas as never, hitTest: () => canvas as never, mouseEvents: false, createEvent: type => new Event(type) });
  const frame = (at: number) => {
    const hands = input.sample(at);
    interactor.update(hands.map(h => toSceneHand(h, panel)), 1);
    pointer.update(hands, [0, 0, 0.6], DEFAULT_DISPLAY);
  };
  return { input, frame, seen, dom };
}

test('a 33 ms pinch between two 66 ms render frames is one start and one end for the Interactor and the pointer', () => {
  const r = rig();
  r.input.push(message(false, 1000), 1000);
  r.frame(1000);
  r.input.push(message(true, 1020), 1020);
  r.input.push(message(false, 1053), 1053);
  r.frame(1066);
  r.frame(1132);
  r.frame(1198);
  assert.deepEqual(r.seen, ['start', 'end']);
  assert.deepEqual(r.dom, ['pointerdown', 'pointerup']);
});

test('a pinch held across render frames at 60 fps is still one start and one end', () => {
  const r = rig();
  for (let i = 0; i < 12; i++) {
    const at = 1000 + i * 16.7;
    r.input.push(message(i >= 3 && i < 9, at), at);
    r.frame(at);
  }
  assert.deepEqual(r.seen, ['start', 'end']);
  assert.deepEqual(r.dom, ['pointerdown', 'pointerup']);
});

test('edge counts are per reader and keep counting when a hand id is reused', () => {
  const input = new HandInput({ nativePinch: true, prediction: false } as never);
  const a = new HandEdgeCursor(), b = new HandEdgeCursor();
  const sample = (): Hand => input.sample(1060)[0];
  input.push(message(false, 1000), 1000);
  a.take(sample()); b.take(sample());
  input.push(message(true, 1020), 1020);
  input.push(message(false, 1050), 1050);
  assert.deepEqual(a.take(sample()), { pinchStart: 1, pinchEnd: 1, grabStart: 0, grabEnd: 0 });
  assert.deepEqual(a.take(sample()), { pinchStart: 0, pinchEnd: 0, grabStart: 0, grabEnd: 0 });
  assert.equal(b.take(sample()).pinchStart, 1);
  input.reset(3000);
  input.push(message(true, 3010), 3010);
  assert.deepEqual(a.take(input.sample(3010)[0]), { pinchStart: 1, pinchEnd: 0, grabStart: 0, grabEnd: 0 });
});
