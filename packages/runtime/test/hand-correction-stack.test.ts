import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readHandsRecording } from '@app/runtime/testing';
import { HandFrameIngress } from '../src/hand-source.ts';
import { HandInput } from '../src/hands.ts';
import constraints from '../src/hand-constraints.ts';
import pose from '../src/hand-correction-pose.ts';
import { correctionDescriptor, correctionStackKey } from '../src/hand-correction-loader.ts';

// Intent: Smoothing and Constraints run together in a fixed order and share one 2 ms allowance (XR2-50 layer-stack).
const frames = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url))).filter(f => f.hands.length).slice(400, 480);
const rig = (clock: () => number = () => 0) => {
  const input = new HandInput(), ingress = new HandFrameIngress(input, 'native');
  return { input, ingress, clock };
};
const run = (r: ReturnType<typeof rig>, each: (shown: ReturnType<HandInput['sample']>) => void = () => {}) => frames.forEach(f => {
  const t = f.captureTimeMs + 5; r.ingress.push('native', f, t); each(r.ingress.sample(t + 8));
});

test('the order given does not change the run order, and both layers run', () => {
  const a = rig(), b = rig();
  a.ingress.configureCorrectionLayers([{ module: pose }, { module: constraints }], () => 0);
  b.ingress.configureCorrectionLayers([{ module: constraints }, { module: pose }], () => 0);
  const shownA: number[][][] = [], shownB: number[][][] = [];
  run(a, shown => shown.forEach(h => shownA.push(h.keypoints.map(p => [...p]))));
  run(b, shown => shown.forEach(h => shownB.push(h.keypoints.map(p => [...p]))));
  assert.deepEqual(shownA, shownB);
  assert.ok(shownA.length > 40);
  assert.equal(a.ingress.correctionStage!.state.state, 'active');
  assert.equal(a.ingress.constraintsStage!.state.state, 'active');
});

test('taking a layer out of the list stops only that layer', () => {
  const r = rig();
  r.ingress.configureCorrectionLayers([{ module: pose }, { module: constraints }], () => 0);
  r.ingress.configureCorrectionLayers([{ module: constraints }], () => 0);
  assert.equal(r.ingress.correctionStage, null);
  assert.ok(r.ingress.constraintsStage);
  r.ingress.configureCorrectionLayers([{ module: pose }], () => 0);
  assert.ok(r.ingress.correctionStage);
  assert.equal(r.ingress.constraintsStage, null);
  r.ingress.configureCorrectionLayers([], () => 0);
  assert.equal(r.ingress.correctionStage, null); assert.equal(r.ingress.constraintsStage, null);
});

test('both layers spend one 2 ms allowance: 1.2 ms each is within it alone, over it together', () => {
  const alone = rig(), together = rig();
  // Each layer's timed call spans one clock step of 1.2 ms, so one layer fits the allowance and two do not.
  let clock = 0; const tick = () => (clock += 1.2);
  alone.ingress.configureCorrectionLayers([{ module: constraints }], tick);
  together.ingress.configureCorrectionLayers([{ module: pose }, { module: constraints }], tick);
  run(alone);
  assert.equal(alone.ingress.constraintsStage!.state.state, 'active');
  run(together);
  const states = [together.ingress.correctionStage!.state.state, together.ingress.constraintsStage!.state.state];
  assert.ok(states.includes('failed') || states.includes('bypassed'), `states ${states.join(', ')}`);
});

test('the viewer comparison with both layers draws the constrained joints and carries the joint rotations', () => {
  const r = rig();
  r.ingress.configureCorrectionLayers([{ module: pose }, { module: constraints }], () => 0);
  const smoothingOnly = rig();
  smoothingOnly.ingress.configureCorrectionLayers([{ module: pose }], () => 0);
  let compared = 0, differing = 0;
  frames.forEach(f => {
    const t = f.captureTimeMs + 5; r.ingress.push('native', f, t); smoothingOnly.ingress.push('native', f, t);
    const both = r.ingress.comparison(t + 1), one = smoothingOnly.ingress.comparison(t + 1);
    if (!both || !one) return;
    compared++;
    assert.equal(both.hands[0].jointRotations!.length, 21);
    if (JSON.stringify(both.hands[0].correctedAdjustedKeypoints) !== JSON.stringify(one.hands[0].correctedAdjustedKeypoints)) differing++;
  });
  assert.ok(compared > 40, `${compared} compared`);
  assert.ok(differing > 20, `${differing} frames differ from Smoothing alone`);
});

test('a format-1 descriptor reads as a stack of one and a stack keeps its keys in order', () => {
  const layer = { version: 1, key: 'core/experimental-refiner', provider: 'native', filteringPolicy: 'owns-smoothing', settingsVersion: 2, settings: { a: 1 } };
  const one = correctionDescriptor(layer)!;
  assert.equal(one.version, 2); assert.equal(one.key, 'core/experimental-refiner'); assert.equal(one.layers.length, 1);
  const second = { ...layer, key: 'core/constraints', filteringPolicy: 'post-filter', settingsVersion: 1 };
  const stack = { version: 2, key: correctionStackKey([layer, second]), provider: 'native', layers: [layer, second] };
  assert.deepEqual(correctionDescriptor(stack)!.layers.map(l => l.key), ['core/experimental-refiner', 'core/constraints']);
  assert.throws(() => correctionDescriptor({ ...stack, key: 'other' }));
  assert.throws(() => correctionDescriptor({ ...stack, layers: [layer, layer] }));
  assert.equal(correctionDescriptor(null), null);
});
