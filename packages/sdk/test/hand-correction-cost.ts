/** Explicit cost companion for Smoothing: the stage clock follows the capture clock so its budget never trips and `framesWithAFailedCall` must read 0; the stage's capture and draw calls with one and with two hands, with Constraints after it. The allowance is charged per call for every hand, so this times whole calls. Prints JSON; nothing here gates a test. */
import { performance } from 'node:perf_hooks';
import constraints from '@app/runtime/hand-constraints';
import pose from '@app/runtime/hand-correction-pose';
import { HandCorrectionStage } from '@app/runtime/hand-correction-stage';
import type { HandsMessage } from '../src/protocol.ts';
import { DEFAULT_RECORDINGS } from './stability-bench.ts';
import { readHandsRecording } from './recording.ts';

// The rig recording holds tracker scores up to 1.04, which the stage's capture contract refuses (after three it latches Smoothing off), so they are clamped here to time the filter rather than the refusal.
const rig = readHandsRecording(DEFAULT_RECORDINGS[0]).map(f => ({ ...f, hands: f.hands.map(h => ({ ...h, scores: h.scores.map(s => Math.min(1, Math.max(0, s))) })) }));
const withHands = (count: 1 | 2): HandsMessage[] => rig.map(f => ({ ...f, hands: f.hands.length === 0 ? [] : count === 1 ? [f.hands[0]] : [f.hands[0], { ...f.hands[0], id: f.hands[0].id + 100, handedness: -f.hands[0].handedness }] }));

function pass(frames: HandsMessage[]) {
  let clock = 0;
  const smoothing = new HandCorrectionStage(pose, {}, () => {}, () => clock);
  const limits = new HandCorrectionStage(constraints, {}, () => {}, () => clock);
  const capture: number[] = [], draw: number[] = [];
  let refused = 0;
  for (const f of frames) {
    clock = f.captureTimeMs;
    let t = performance.now();
    const out = smoothing.process(f, f.captureTimeMs, { provider: 'offline-recording', epoch: '1', sequence: f.seq }, 0, 0);
    for (const h of (out === false ? f : out).hands) limits.constrainCapture({ id: h.id, handedness: h.handedness, keypoints: h.keypoints, scores: h.scores }, f.captureTimeMs);
    capture.push(performance.now() - t);
    if (smoothing.state.failures > 0) refused++;
    t = performance.now();
    const shown = smoothing.sample(f.captureTimeMs + 30) ?? f;
    limits.constrainSample(shown.hands.map(h => ({ id: h.id, handedness: h.handedness as -1 | 0 | 1, keypoints: h.keypoints })), f.captureTimeMs + 30);
    draw.push(performance.now() - t);
  }
  return { capture, draw, refused };
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const at = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))];
const summary = (xs: number[]) => ({ mean: mean(xs), p95: at(xs, .95), p99: at(xs, .99), max: Math.max(...xs) });
const report: Record<string, unknown> = { calls: rig.length };
for (const count of [1, 2] as const) {
  pass(withHands(count));
  const { capture, draw, refused } = pass(withHands(count));
  report[`${count} hand${count === 2 ? 's' : ''}`] = { captureMs: summary(capture), drawMs: summary(draw), framesWithAFailedCall: refused };
}
console.log(JSON.stringify(report, null, 1));
