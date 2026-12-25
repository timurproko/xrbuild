import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readHandsRecording } from '@app/runtime/testing';
import { HandFrameIngress } from '../src/hand-source.ts';
import { HandInput } from '../src/hands.ts';
import pose from '../src/hand-correction-pose.ts';
import type { HandCorrectionModule } from '../src/hand-correction.ts';
import type { HandsMessage, Vec3 } from '../src/protocol.ts';

// Intent: Smoothing stays on after a slow two-hand start. A live two-hand run on the Hands page overran the 2 ms
// allowance on captures 1, 6 and 14 while the page drew nothing between them, and the third overrun latched Smoothing
// off for the rest of the session although every capture between them succeeded.

const mirror = (p: readonly number[]): Vec3 => [-p[0], p[1], p[2]];
// The rig recording holds one right hand; its mirror image is the left hand of a two-hand start.
const frames: HandsMessage[] = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url)))
  .filter(f => f.hands.length).slice(300, 330).map(f => {
    const right = f.hands[0];
    const left = { ...right, id: right.id + 1, handedness: 0 as const, keypoints: right.keypoints.map(mirror), pinchPositions: right.pinchPositions.map(mirror),
      grabPosition: mirror(right.grabPosition), palm: right.palm.map(mirror) as typeof right.palm };
    return { ...f, hands: [right, left] };
  });

/** Pushes every frame through Smoothing with no draw between them; `costMs` is how long the module takes on each capture. */
function start(costMs: (sequence: number) => number) {
  let clock = 0, calls = 0;
  const timed: HandCorrectionModule = { ...pose, create: request => {
    const instance = pose.create(request);
    return { ...instance, process: input => { calls++; const output = instance.process(input); clock += costMs(input.token.sequence); return output; } };
  } };
  let page = 0;
  const ingress = new HandFrameIngress(new HandInput(), 'native', () => page);
  ingress.configureCorrection(timed, {}, () => clock);
  const states = frames.map((f, i) => {
    page = f.captureTimeMs + 5;
    assert.ok(ingress.push('native', f, page, ingress.generation, { provider: 'core/test', epoch: 'one', sequence: i + 1 }), `capture ${i + 1} is admitted`);
    const { state, failures } = ingress.correctionState;
    return { sequence: i + 1, state, failures };
  });
  return { ingress, states, get calls() { return calls; } };
}

test('overruns on captures 1, 6 and 14 with good captures between them leave Smoothing on, with no frame drawn between', () => {
  // The live run's readings: 4.2, 2.5 and 4.8 ms on the slow captures, 0.9 ms on the others.
  const slow = new Map([[1, 4.2], [6, 2.5], [14, 4.8]]);
  const run = start(sequence => slow.get(sequence) ?? 0.9);
  assert.deepEqual(run.states.filter(s => s.state !== 'active'), [
    { sequence: 1, state: 'bypassed', failures: 1 }, { sequence: 6, state: 'bypassed', failures: 1 }, { sequence: 14, state: 'bypassed', failures: 1 }]);
  assert.equal(run.calls, frames.length, 'Smoothing ran on every capture');
  assert.equal(run.ingress.correctionStage?.output?.hands.length, 2, 'the last capture was smoothed for both hands');
});

test('three overruns in a row still latch Smoothing off until a recovery boundary', () => {
  const run = start(sequence => sequence <= 3 ? 4.2 : 0.9);
  assert.deepEqual(run.states.slice(0, 3).map(s => [s.state, s.failures]), [['bypassed', 1], ['bypassed', 2], ['failed', 3]]);
  assert.ok(run.states.slice(3).every(s => s.state === 'failed'), 'Smoothing stays off after the third overrun');
  assert.equal(run.calls, 3, 'no capture reaches Smoothing once it is latched');
  assert.equal(run.ingress.correctionStage?.output, null);
});
