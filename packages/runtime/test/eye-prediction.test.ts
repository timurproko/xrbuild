import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EyePredictor } from '../src/eye-prediction.ts';
import type { EyesMessage, Vec3 } from '../src/protocol.ts';

const POLL_MS = 1000 / 60, IPD = 0.064;
/** On a PC the pose was polled 49 to 66 ms before the vblank; with 8 ms of scan-out the frame lights the panel this long after its poll. */
const AHEAD_MS = 66;

function eyes(seq: number, centre: Vec3, stale = false): EyesMessage {
  return { type: 1, version: 2, seq, hostTimeMs: 5000 + seq * POLL_MS, left: [centre[0] - IPD / 2, centre[1], centre[2]], right: [centre[0] + IPD / 2, centre[1], centre[2]], stale };
}

/** Deterministic noise in [-1, 1]. */
const noise = (i: number) => Math.sin(i * 12.9898) * 43758.5453 % 1;

/** Polls at 60 Hz of a head at `x(t)` (metres along x, t in ms); returns the left eye predicted and only filtered, and the truth, at each poll's panel time. */
function follow(x: (t: number) => number, polls: number, noiseM = 0) {
  const predictor = new EyePredictor();
  const out: { predicted: number; filtered: number; truth: number }[] = [];
  for (let i = 0; i < polls; i++) {
    const t = 1000 + i * POLL_MS;
    predictor.push(eyes(i, [x(t) + noise(i) * noiseM, 0, 0.6]), t);
    const predicted = predictor.at(t + AHEAD_MS)!.left[0] + IPD / 2, filtered = predictor.at(t)!.left[0] + IPD / 2;
    out.push({ predicted, filtered, truth: x(t + AHEAD_MS) });
  }
  return out;
}

test('a head moving at 0.3 m/s: the eye pose is predicted to the panel time, far closer than the filtered pose alone', () => {
  const run = follow(t => (t - 1000) / 1000 * 0.3, 120).slice(60);
  const predicted = Math.max(...run.map(r => Math.abs(r.predicted - r.truth))), filtered = Math.max(...run.map(r => Math.abs(r.filtered - r.truth)));
  console.log(`0.3 m/s: worst error at the panel ${(predicted * 1000).toFixed(1)} mm predicted, ${(filtered * 1000).toFixed(1)} mm filtered only`);
  assert.ok(filtered > 0.02, `the filtered pose lags ${filtered * 1000} mm`);
  // What is left is the filter's own lag, which the page had before as well: prediction covers the poll's age.
  assert.ok(filtered - predicted > 0.3 * AHEAD_MS / 1000 * 0.9, `prediction gained ${(filtered - predicted) * 1000} mm`);
});

test('a still head with tracker noise of 0.5 mm stays where the filter puts it', () => {
  const run = follow(() => 0.01, 120, 0.0005).slice(30);
  for (const r of run) assert.ok(Math.abs(r.predicted - r.filtered) < 1e-4, `moved ${(r.predicted - r.filtered) * 1000} mm`);
});

test('a stale pose is not predicted, and the look-ahead is capped at 100 ms', () => {
  const predictor = new EyePredictor();
  for (let i = 0; i < 30; i++) predictor.push(eyes(i, [(i * POLL_MS) / 1000 * 0.3, 0, 0.6]), 1000 + i * POLL_MS);
  const last = 1000 + 29 * POLL_MS, at = (ms: number) => predictor.at(ms)!.left[0];
  assert.ok(at(last + 50) > at(last) + 0.01, 'moving and live: predicted');
  assert.ok(Math.abs((at(last + 300) - at(last)) - (at(last + 100) - at(last))) < 1e-12, 'no further than 100 ms');
  predictor.push(eyes(30, [0.15, 0, 0.6], true), last + POLL_MS);
  assert.equal(at(last + POLL_MS + 50), at(last + POLL_MS));
});

test('the same message read again on a later frame changes nothing', () => {
  const a = new EyePredictor(), b = new EyePredictor();
  for (let i = 0; i < 10; i++) {
    const m = eyes(i, [i * 0.005, 0, 0.6]);
    a.push(m, 1000 + i * POLL_MS);
    b.push(m, 1000 + i * POLL_MS);
    b.push(m, 1000 + i * POLL_MS + 8);
  }
  assert.deepEqual(b.at(1300), a.at(1300));
  assert.equal(new EyePredictor().at(1000), null);
});
