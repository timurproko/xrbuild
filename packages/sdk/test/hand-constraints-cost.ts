/** Explicit cost companion for the Constraints layer: the stage's capture and display calls on the rig recording. Prints JSON; nothing here gates a test. */
import { performance } from 'node:perf_hooks';
import constraints from '@app/runtime/hand-constraints';
import { HandCorrectionStage } from '@app/runtime/hand-correction-stage';
import { DEFAULT_RECORDINGS } from './stability-bench.ts';
import { readHandsRecording } from './recording.ts';

const frames = readHandsRecording(DEFAULT_RECORDINGS[0]).filter(f => f.hands.length);
const pass = () => {
  const stage = new HandCorrectionStage(constraints, {}, () => {}, () => performance.now());
  const capture: number[] = [], display: number[] = [];
  for (const f of frames) {
    for (const h of f.hands) {
      const t = performance.now(); stage.constrainCapture({ id: h.id, handedness: h.handedness, keypoints: h.keypoints, scores: h.scores }, f.captureTimeMs); capture.push(performance.now() - t);
    }
    const t = performance.now();
    stage.constrainSample(f.hands.map(h => ({ id: h.id, handedness: h.handedness as -1 | 0 | 1, keypoints: h.keypoints })), f.captureTimeMs + 8);
    display.push((performance.now() - t) / f.hands.length);
  }
  return { capture, display, state: stage.state };
};
pass();
const { capture, display, state } = pass();
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * .95)];
console.log(JSON.stringify({ hands: capture.length, captureMsPerHand: { mean: mean(capture), p95: p95(capture) }, displayMsPerHand: { mean: mean(display), p95: p95(display) }, state: state.state }, null, 1));
