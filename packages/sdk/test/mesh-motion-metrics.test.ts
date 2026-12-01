import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rejectionReason, summarizeMotion, omitHand, workerDelay, type MotionRow } from './mesh-motion-metrics.ts';
import { measureRetention, legacyPolicies } from './mesh-motion-bench.ts';
import { HandMeshClient } from '../src/hand-mesh-client.ts';

test('motion attribution keeps overlapping rules and worker omission independent', () => {
  assert.equal(rejectionReason(101, .005, 100, .01), 'age-only');
  assert.equal(rejectionReason(90, .011, 100, .01), 'residual-only');
  assert.equal(rejectionReason(101, .011, 100, .01), 'age-and-residual');
  assert.equal(rejectionReason(null, null, 100, .01), 'no-geometry');
  assert.equal(rejectionReason(50, null, 100, .01), 'unsafe');
  const rows: MotionRow[] = [
    { at: 0, id: 1, shown: true, ageMs: 50, residualM: .005, attachmentErrorM: 0, workerOmitted: true, reason: null },
    { at: 10, id: 1, shown: false, ageMs: 101, residualM: .005, attachmentErrorM: null, workerOmitted: true, reason: 'age-only' },
  ];
  const result = summarizeMotion(rows);
  assert.equal(result.unavailableFraction, .5); assert.equal(result.reasons['age-only'], .5);
  assert.equal(result.workerOmittedRenderFraction, 1); assert.equal(result.unavailableWithWorkerOmissionFraction, .5);
  assert.equal(result.visibleResidualMm.p99, 5); assert.equal(result.transitions, 1);
  assert.equal(summarizeMotion([...rows, { ...rows[0], at: 20 }]).longestDropoutMs, 10, 'a one-render dropout lasts until recovery, not zero milliseconds');
});
test('worker profiles and independent omission bursts are deterministic', () => {
  assert.equal(workerDelay(1, 'light'), 1); assert.equal(workerDelay(1, 'heavy'), 1);
  assert.equal(omitHand(7, 1, 'mixed'), true); assert.equal(omitHand(7, 2, 'mixed'), false);
  assert.equal(omitHand(1, 1, 'all'), true); assert.equal(omitHand(7, 1, 'none'), false);
});
test('actual client bench distinguishes absent supply from ordinary still reuse', async () => {
  const normal = await measureRetention(HandMeshClient, 'still', 30, legacyPolicies[0], 'light', 'none', undefined, .2);
  assert.equal(normal.unavailableFraction, 0); assert.equal(normal.workerOmissionFraction, 0);
  const missing = await measureRetention(HandMeshClient, 'still', 30, legacyPolicies[0], 'light', 'all', undefined, .2);
  assert.equal(missing.unavailableFraction, 1); assert.equal(missing.reasons['no-geometry'], 1); assert.equal(missing.workerOmissionFraction, 1);
});
