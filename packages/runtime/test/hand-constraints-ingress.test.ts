import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readHandsRecording } from '@app/runtime/testing';
import { HandFrameIngress } from '../src/hand-source.ts';
import { HandInput } from '../src/hands.ts';
import constraints from '../src/hand-constraints.ts';
import { HandConstraintSolver } from '../src/hand-constraints-solver.ts';
import { constraintsSettings } from '../src/hand-constraints-settings.ts';
import type { HandCorrectionModule } from '../src/hand-correction.ts';

// Intent: Constraints runs after the SDK filter at capture, so gestures and apps see it, and again on every shown frame; the contract's bypass and latch apply to it.
const frames = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url))).filter(f => f.hands.length).slice(400, 480);
const rig = (module: HandCorrectionModule | null, now: () => number = () => 0) => {
  const input = new HandInput(), ingress = new HandFrameIngress(input, 'native');
  if (module) ingress.configureConstraints(module, {}, now);
  return { input, ingress };
};
const run = (r: ReturnType<typeof rig>, each: (t: number, shown: ReturnType<HandInput['sample']>) => void) => frames.forEach((f, i) => {
  const t = f.captureTimeMs + 5; r.ingress.push('native', f, t); each(t, r.ingress.sample(t + 8));
});
const keypoints = (h: { keypoints: readonly (readonly number[])[] }) => h.keypoints.map(p => [...p]);
const near = (a: number[][], b: number[][]) => a.every((p, j) => p.every((v, c) => Math.abs(v - b[j][c]) < 1e-9));

test('gestures and apps read the constrained joints, the wrist is untouched and the joint rotations are kept in the runtime', () => {
  const off = rig(null), on = rig(constraints), solver = new HandConstraintSolver(), settings = constraintsSettings({});
  const seen: boolean[] = [];
  const offRaw: number[][][] = [];
  run(off, (_, shown) => offRaw.push(...shown.map(h => keypoints({ keypoints: h.rawKeypoints }))));
  let n = 0;
  run(on, (_, shown) => {
    for (const h of shown) {
      const baseline = offRaw[n++], solved = solver.solve(baseline as [number, number, number][], h.handedness !== 'left', Array(21).fill(true), settings)!;
      const expected = Array.from({ length: 21 }, (_, j) => [solved.positions[3 * j], solved.positions[3 * j + 1], solved.positions[3 * j + 2]]);
      seen.push(near(keypoints({ keypoints: h.rawKeypoints }), expected));
      assert.deepEqual(h.rawKeypoints[0], baseline[0]);
      assert.equal(on.ingress.constraintsStage!.jointRotations(h.id)!.length, 21);
    }
  });
  assert.ok(seen.length > 40); assert.ok(seen.every(Boolean));
});

test('every shown frame goes through the layer\'s sample call, with the shown joints as its input', () => {
  const calls: number[] = [];
  const shifting: HandCorrectionModule = { filteringPolicy: 'post-filter', create: () => ({
    process(c) { return { version: 1, token: c.token, hands: c.hands.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints, provenance: h.keypoints.map(() => ({ kind: 'unchanged' as const, reason: 'observed', residualM: null })) })) }; },
    sample({ token, samplePageMs, hands }) {
      calls.push(samplePageMs);
      return { version: 1, token, samplePageMs, hands: hands!.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints.map(p => [p[0] + .25, p[1], p[2]] as [number, number, number]),
        provenance: h.keypoints.map(() => ({ kind: 'constrained' as const, reason: 'joint-limits', residualM: .25 })) })) };
    }, reset() {}, dispose() {} }) };
  const off = rig(null), on = rig(shifting), shownOff: number[][][] = [], rawOn: number[][][] = [], rawOff: number[][][] = [];
  run(off, (_, shown) => shown.forEach(h => { shownOff.push(keypoints(h)); rawOff.push(keypoints({ keypoints: h.rawKeypoints })); }));
  let n = 0;
  run(on, (_, shown) => shown.forEach(h => {
    keypoints(h).forEach((p, j) => assert.ok(Math.abs(p[0] - shownOff[n][j][0] - .25) < 1e-9 && Math.abs(p[1] - shownOff[n][j][1]) < 1e-9));
    rawOn.push(keypoints({ keypoints: h.rawKeypoints })); n++;
  }));
  assert.equal(calls.length, frames.length); assert.deepEqual(rawOn, rawOff);
});

test('a layer that throws is bypassed, the hand shows as if it were Off, and three failures latch it off', () => {
  const broken: HandCorrectionModule = { filteringPolicy: 'post-filter', create: () => ({ process() { throw new Error('boom'); }, sample() { throw new Error('boom'); }, reset() {}, dispose() {} }) };
  const off = rig(null), bad = rig(broken), shownOff: number[][][] = [];
  run(off, (_, shown) => shownOff.push(...shown.map(keypoints)));
  let n = 0;
  run(bad, (_, shown) => shown.forEach(h => assert.deepEqual(keypoints(h), shownOff[n++])));
  assert.equal(bad.ingress.constraintsStage!.state.state, 'failed');
  assert.equal(bad.ingress.constraintsStage!.state.failures, 3);
});

test('a layer slower than the 2 ms allowance is bypassed', () => {
  let clock = 0;
  const off = rig(null), slow = rig(constraints, () => (clock += 5)), shownOff: number[][][] = [];
  run(off, (_, shown) => shownOff.push(...shown.map(keypoints)));
  let n = 0;
  run(slow, (_, shown) => shown.forEach(h => assert.deepEqual(keypoints(h), shownOff[n++])));
  assert.equal(slow.ingress.constraintsStage!.state.state, 'failed');
});
