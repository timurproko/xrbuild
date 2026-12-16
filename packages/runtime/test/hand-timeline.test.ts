import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandInput } from '../src/hands.ts';
import { HandFrameIngress } from '../src/hand-source.ts';
import { handTimeline } from '../src/hand-timeline.ts';
import type { HostInfo } from '../src/host.ts';
import { ALL_CAPABILITIES, type HandsMessage, type Vec3 } from '../src/protocol.ts';

function frame(seq: number, x: number, empty = false): HandsMessage {
  const zero: Vec3 = [0, 0, 0];
  return { type: 2, version: 2, seq, hostTimeMs: seq, captureTimeMs: seq, trackingHz: 60, capabilities: ALL_CAPABILITIES,
    hands: empty ? [] : [{ id: 1, handedness: 0, grabbing: false, pinch: [false, false, false, false],
      keypoints: Array.from({ length: 21 }, (_, i) => [x, i * .005, 0]), scores: Array(21).fill(1),
      pinchPositions: [zero, zero, zero, zero], grabPosition: zero, palm: [zero, zero, zero, zero] }] };
}

test('moving sample identifies its anchor and direct previous raw input, not full filter history', () => {
  const plain = new HandInput(), traced = new HandInput();
  for (const [seq, t, x] of [[10, 100, 0], [15, 120, .02], [36, 140, .04]]) {
    plain.push(frame(seq, x), t);
    traced.push(frame(seq, x), t, undefined, seq);
  }
  const observed: unknown[] = [];
  const atCapture = traced.sample(140)[0].tip[0];
  const predicted = traced.sample(154, (...ids) => observed.push(ids));
  assert.ok(predicted[0].tip[0] > atCapture, 'motion really was predicted');
  assert.deepEqual(predicted, plain.sample(154));
  assert.deepEqual(observed, [[36, 15, true]], 'old input 10 survives only through recursive state');

  traced.push(frame(40, 0, true), 155, undefined, 40);
  observed.length = 0;
  assert.ok(traced.sample(158, (...ids) => observed.push(ids))[0].coasting);
  assert.deepEqual(observed, [[36, 0, true]], 'empty admissions do not replace the held anchor');
  traced.reset(159);
  traced.push(frame(50, .1), 160);
  observed.length = 0;
  traced.sample(164, (...ids) => observed.push(ids));
  assert.deepEqual(observed, [], 'an untraced/retired input cannot inherit old provenance');
});

test('default-off SDK and admitted samples emit only clock readings and IDs', () => {
  const events: number[][] = [];
  const hostNow = () => performance.now() + 1000;
  let offClockReads = 0;
  assert.equal(handTimeline({ hostNow: () => ++offClockReads } as HostInfo), null);
  assert.equal(offClockReads, 0);
  const trace = handTimeline({ hostNow, handTimelineDeadline: 1e6, handTimeline: (...args: number[]) => events.push(args) } as HostInfo)!;
  const input = new HandFrameIngress(new HandInput(), 'native');
  const t = performance.now();
  assert.equal(input.push('webxr', frame(1, 0), t, input.generation, undefined, 1), false);
  assert.equal(input.push('native', frame(4, 0), t, input.generation, undefined, 4), true);
  trace.admit(4);
  const draw = trace.sample(t + 8, true);
  input.sample(t + 8, draw.observe);
  draw.drawn(draw.drawBegin());
  assert.deepEqual(events.map(values => values[0]), [11, 13, 14, 12]);
  assert.equal(events[2][2], 4);
  assert.equal(events[2][1], events[3][1]);
  assert.ok(events.every(values => values.every(Number.isFinite)));
});
