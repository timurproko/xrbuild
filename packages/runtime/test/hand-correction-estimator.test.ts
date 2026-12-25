// Intent: the estimator's noise model is the tracker's wrist noise as measured on the PC on Dec 25, and its update doubts a measurement
// far outside what it expects ("measurement noise that grows with speed", "outlier rejection by innovation").
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { certainty, newCov, reach, update, wristNoiseM } from '../src/hand-correction-estimator.ts';

test('wrist noise follows the residuals measured per speed bin on the PC', () => {
  // [speed m/s at the bin, measured residual range mm]
  const measured: [number, number, number][] = [[.025, .5, .7], [.1, .9, 1.5], [.225, 1.6, 1.9], [.4, 2.4, 3.0], [.65, 3.3, 3.4], [1, 3.7, 3.9]];
  for (const [speed, lo, hi] of measured) {
    const mm = wristNoiseM(speed) * 1000;
    assert.ok(mm >= lo && mm <= hi, `${speed} m/s: ${mm.toFixed(2)} mm outside ${lo} to ${hi} mm`);
  }
});

test('an innovation far outside the expected one is doubted and moves the estimate a fraction of a clean one', () => {
  const cov = newCov(.002, .1), r = .002 ** 2;
  const clean = update(cov, 1 / 60, .05, r, [.002, 0, 0], true), glitch = update(cov, 1 / 60, .05, r, [.1, 0, 0], true), ungated = update(cov, 1 / 60, .05, r, [.1, 0, 0], false);
  assert.equal(clean.doubted, false); assert.equal(glitch.doubted, true);
  assert.ok(glitch.k0 < ungated.k0 / 3, `gated step ${(glitch.k0 * 100).toFixed(1)} mm, ungated ${(ungated.k0 * 100).toFixed(1)} mm of 100`);
});

test('the look-ahead stops where the predicted position is no longer certain to the cap', () => {
  const cov = newCov(.002, .05), q = .05;
  assert.equal(reach(cov, q, .02, .05), .02);
  const limited = reach(cov, q, 1, .008);
  assert.ok(limited > .03 && limited < .3, `${(limited * 1000).toFixed(0)} ms`);
  assert.equal(reach(cov, q, 0, .008), 0);
});

// Intent: "the estimate's uncertainty limits" the guess ahead, so a still hand's noisy velocity must not be carried on (the stability bench's still jitter).
test('a rate within its own uncertainty is mostly dropped and one several times it passes whole', () => {
  const cov = { p00: 1e-6, p01: 0, p11: .02 ** 2 };
  assert.ok(certainty([.01, 0, 0], cov, 2.5) < .02, 'a 1 cm/s rate with 2 cm/s of uncertainty');
  assert.ok(certainty([.5, 0, 0], cov, 2.5) > .98, 'a 0.5 m/s rate');
  assert.equal(certainty([0, 0, 0], { p00: 0, p01: 0, p11: 0 }, 2.5), 0);
});
