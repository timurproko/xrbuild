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
  assert.deepEqual(observed, [[36, 15, true]], 'empty admissions do not replace the held anchor, and a coasting hand still predicts from its last two inputs while its look-ahead fades');
  traced.reset(159);
  traced.push(frame(50, .1), 160);
  observed.length = 0;
  traced.sample(164, (...ids) => observed.push(ids));
  assert.deepEqual(observed, [], 'an untraced/retired input cannot inherit old provenance');
});

test('unfiltered, unpredicted pose does not report unused recursive velocity state', () => {
  const input = new HandInput({ smoothing: false, prediction: false });
  input.push(frame(10, 0), 100, undefined, 10);
  input.push(frame(15, .02), 120, undefined, 15);
  const observed: unknown[] = [];
  const [pose] = input.sample(130, (...ids) => observed.push(ids));
  assert.deepEqual(pose.keypoints, pose.rawKeypoints);
  assert.deepEqual(observed, [[15, 0, false]]);
});

test('recursive velocity history does not require the older input to have a trace ID', () => {
  const predicted = (olderX: number) => {
    const input = new HandInput({ smoothing: false });
    input.push(frame(10, olderX), 100);
    input.push(frame(15, .02), 120, undefined, 15);
    input.push(frame(36, .04), 140, undefined, 36);
    const observed: unknown[] = [];
    const [pose] = input.sample(150, (...ids) => observed.push(ids));
    assert.deepEqual(observed, [[36, 15, true]]);
    return pose.tip[0];
  };
  assert.notEqual(predicted(-.02), predicted(.01));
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
  events.length = 0;
  const replayDraw = trace.sample(null, false);
  assert.equal(replayDraw.observe, undefined);
  replayDraw.drawn(replayDraw.drawBegin());
  assert.deepEqual(events.map(values => values[0]), [13, 12]);
  assert.equal(events[0][5], 0, 'an unavailable replay target is not mapped to the live clock');
});

// The PC checks measure how evenly the drawn wrist steps from the hand timeline (docs/pc-checks.md).
test('a traced draw sends each drawn wrist with its draw start and display target, and an admission each tracker wrist', () => {
  const events: number[][] = [];
  const trace = handTimeline({ hostNow: () => performance.now() + 1000, handTimelineDeadline: 1e12, handTimeline: (...args: number[]) => events.push(args) } as HostInfo)!;
  const input = new HandInput();
  const t = performance.now();
  const pose = frame(4, -0.0425);
  input.push(pose, t, undefined, 4);
  trace.admit(4, { captureTimeMs: 2000.5, hands: pose.hands });
  assert.deepEqual(events.slice(1), [[18, 4, 1, 0, 2000.5, 0, -0.0425, 0, 0]], 'the tracker put the wrist 42.5 mm left of the panel centre');

  events.length = 0;
  const draw = trace.sample(t + 8, true);
  const hands = input.sample(t + 8, draw.observe);
  const start = draw.drawBegin();
  draw.drawn(start, hands);
  const sample = events.find(e => e[0] === 13)!, drawn = events.find(e => e[0] === 12)!;
  assert.ok(sample[5] > 0, 'a live draw has a display target');
  assert.deepEqual(events.filter(e => e[0] === 17), [[17, drawn[1], 1, 0, start, sample[5], ...hands[0].keypoints[0]]]);

  input.push(frame(5, 0, true), t + 20, undefined, 5);
  events.length = 0;
  const next = trace.sample(t + 24, true);
  const coasting = input.sample(t + 24, next.observe);
  assert.ok(coasting[0].coasting);
  next.drawn(next.drawBegin(), [...coasting, { id: -2, keypoints: [[0.1, 0, 0]] }, { id: 6, keypoints: [[Number.NaN, 0, 0]] }]);
  assert.deepEqual(events.filter(e => e[0] === 17).map(e => [e[2], e[3]]), [[1, 1], [2 ** 32 - 2, 0]],
    'a coasting hand is marked, a negative hand id keeps its 32 bits and a wrist the host would refuse is not sent');
});
