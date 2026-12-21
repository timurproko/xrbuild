import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readHandsRecording } from '@app/runtime/testing';
import { HandFrameIngress } from '../src/hand-source.ts';
import { HandInput } from '../src/hands.ts';
import constraints from '../src/hand-constraints.ts';
import pose from '../src/hand-correction-pose.ts';
import { correctionDescriptor, correctionStackKey } from '../src/hand-correction-loader.ts';

// Intent: Smoothing and Constraints run together in the order the stack lists them and share one 2 ms allowance (XR2-50 layer-stack).
const frames = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url))).filter(f => f.hands.length).slice(400, 480);
const rig = (clock: () => number = () => 0) => {
  const input = new HandInput(), ingress = new HandFrameIngress(input, 'native');
  return { input, ingress, clock };
};
const run = (r: ReturnType<typeof rig>, each: (shown: ReturnType<HandInput['sample']>) => void = () => {}) => frames.forEach(f => {
  const t = f.captureTimeMs + 5; r.ingress.push('native', f, t); each(r.ingress.sample(t + 8));
});
// Constraints with its instance calls counted: process solves one capture, sample solves the joints a frame shows.
const counted = () => {
  const calls = { process: 0, sample: 0 };
  const module: typeof constraints = { ...constraints, create: (...args: Parameters<typeof constraints.create>) => {
    const instance = constraints.create(...args);
    return { ...instance, process: (input: Parameters<typeof instance.process>[0]) => { calls.process++; return instance.process(input); },
      sample: (request: Parameters<typeof instance.sample>[0]) => { calls.sample++; return instance.sample(request); } };
  } };
  return { calls, module };
};

test('the order listed is the run order: Constraints before Smoothing shows other joints than Smoothing before Constraints', () => {
  const a = rig(), b = rig();
  a.ingress.configureCorrectionLayers([{ module: pose }, { module: constraints }], () => 0);
  b.ingress.configureCorrectionLayers([{ module: constraints }, { module: pose }], () => 0);
  const shownA: number[][][] = [], shownB: number[][][] = [];
  run(a, shown => shown.forEach(h => shownA.push(h.keypoints.map(p => [...p]))));
  run(b, shown => shown.forEach(h => shownB.push(h.keypoints.map(p => [...p]))));
  assert.ok(shownA.length > 40);
  assert.equal(shownA.length, shownB.length);
  const differing = shownA.filter((hand, i) => JSON.stringify(hand) !== JSON.stringify(shownB[i])).length;
  assert.ok(differing > shownA.length / 2, `${differing} of ${shownA.length} shown hands differ between the two orders`);
  for (const r of [a, b]) { assert.equal(r.ingress.correctionStage!.state.state, 'active'); assert.equal(r.ingress.constraintsStage!.state.state, 'active'); }
});

test('Constraints listed first solves each capture that Smoothing then works on, and Smoothing gives the final joints', () => {
  const r = rig(), spy = counted();
  r.ingress.configureCorrectionLayers([{ module: spy.module }, { module: pose }], () => 0);
  let checked = 0;
  frames.forEach(f => {
    const t = f.captureTimeMs + 5; r.ingress.push('native', f, t);
    const input = r.ingress.correctionStage!.captureInput;
    if (input) for (const hand of input.hands) {
      const solved = r.ingress.constraintsStage!.constrainedCapture(hand.id);
      assert.ok(solved, `Constraints solved hand ${hand.id} of this capture`);
      assert.deepEqual(hand.keypoints.map(p => [...p]), solved.keypoints, 'Smoothing gets the joints Constraints made of the capture');
      checked++;
    }
    const shown = r.ingress.sample(t + 8);
    // Smoothing is the last layer: nothing, hand meshes included, reads joint frames from Constraints for the final joints.
    for (const hand of shown) { assert.equal(r.ingress.jointFrames(hand.id), undefined); assert.equal(r.ingress.jointFrameSample(hand.id), undefined); }
    const compared = r.ingress.comparison(t + 1);
    if (compared) {
      assert.equal(compared.hands[0].jointRotations, null);
      assert.deepEqual(compared.hands[0].providerKeypoints.map(p => [...p]), f.hands.find(h => h.id === compared.hands[0].id)!.keypoints.map(p => [...p]), 'the uncorrected row is the provider frame, not the constrained one');
    }
  });
  assert.ok(checked > 40, `${checked} captures checked`);
  assert.ok(spy.calls.process > 40);
  assert.equal(spy.calls.sample, 0, 'Constraints never solves the joints shown after Smoothing');
  assert.equal(r.ingress.correctionStage!.state.state, 'active');
});

test('moving Constraints from last to first keeps both running stages, restarts tracked hands once and stops solving the shown joints', () => {
  const r = rig(), spy = counted();
  r.ingress.configureCorrectionLayers([{ module: pose }, { module: spy.module }], () => 0);
  run(r);
  const smoothing = r.ingress.correctionStage, solver = r.ingress.constraintsStage, generation = r.ingress.generation, solvedShown = spy.calls.sample;
  assert.ok(solvedShown > 40, 'Constraints last solves the shown joints');
  const tracked = frames.at(-1)!.hands.map(h => h.id);
  assert.ok(tracked.some(id => r.ingress.jointFrames(id)), 'Constraints last gives joint frames');
  r.ingress.configureCorrectionLayers([{ module: spy.module }, { module: pose }], () => 0);
  assert.equal(r.ingress.correctionStage, smoothing); assert.equal(r.ingress.constraintsStage, solver);
  assert.equal(r.ingress.generation, generation + 1, 'one restart of tracked hands');
  r.ingress.configureCorrectionLayers([{ module: spy.module }, { module: pose }], () => 0);
  assert.equal(r.ingress.generation, generation + 1, 'the same order again restarts nothing');
  run(r);
  assert.equal(spy.calls.sample, solvedShown);
  assert.ok(tracked.every(id => r.ingress.jointFrames(id) === undefined && r.ingress.jointFrameSample(id) === undefined), 'Smoothing last gives no joint frames');
  assert.equal(r.ingress.correctionStage!.state.state, 'active'); assert.equal(r.ingress.constraintsStage!.state.state, 'active');
});

test('with Constraints first, Smoothing is the later layer and the one bypassed when the shared allowance runs out', () => {
  // Every timed call spans one clock step of 0.4 ms; Constraints also burns 1.5 ms inside its call, which leaves Smoothing 0.1 ms.
  const single = frames.filter(f => f.hands.length === 1).slice(0, 8);
  let clock = 0; const tick = () => (clock += 0.4);
  const slowConstraints: typeof constraints = { ...constraints, create: (...args: Parameters<typeof constraints.create>) => {
    const instance = constraints.create(...args);
    return { ...instance, process: (input: Parameters<typeof instance.process>[0]) => { clock += 1.5; return instance.process(input); } };
  } };
  const r = rig();
  r.ingress.configureCorrectionLayers([{ module: slowConstraints }, { module: pose }], tick);
  const states: string[] = [];
  single.slice(0, 4).forEach(f => {
    r.ingress.push('native', f, f.captureTimeMs + 5); states.push(r.ingress.correctionStage!.state.state);
    assert.equal(r.ingress.constraintsStage!.state.state, 'active', 'Constraints, the first layer, is not charged for the overrun');
  });
  assert.deepEqual(states, ['bypassed', 'bypassed', 'failed', 'failed']);
});

test('taking a layer out of the list stops only that layer', () => {
  const r = rig();
  r.ingress.configureCorrectionLayers([{ module: pose }, { module: constraints }], () => 0);
  const kept = r.ingress.constraintsStage;
  r.ingress.configureCorrectionLayers([{ module: constraints }], () => 0);
  assert.equal(r.ingress.constraintsStage, kept, 'the surviving layer is the same running stage');
  assert.equal(r.ingress.correctionStage, null);
  assert.ok(r.ingress.constraintsStage);
  r.ingress.configureCorrectionLayers([{ module: pose }], () => 0);
  assert.ok(r.ingress.correctionStage);
  assert.equal(r.ingress.constraintsStage, null);
  r.ingress.configureCorrectionLayers([], () => 0);
  assert.equal(r.ingress.correctionStage, null); assert.equal(r.ingress.constraintsStage, null);
});

test('both layers spend one 2 ms allowance: Constraints, the later layer, is bypassed, then latched, while Smoothing stays active', () => {
  // Every timed call spans one clock step of 0.4 ms. Smoothing also burns 1.5 ms inside its call (1.9 ms in all, within the
  // allowance alone), which leaves Constraints 0.1 ms: its calls fit alone (0.4 ms each) and overrun after Smoothing.
  const single = frames.filter(f => f.hands.length === 1).slice(0, 8);
  assert.ok(single.length >= 6);
  let clock = 0; const tick = () => (clock += 0.4);
  const slowSmoothing: typeof pose = { ...pose, create: (...args: Parameters<typeof pose.create>) => {
    const instance = pose.create(...args);
    return { ...instance, process: (input: Parameters<typeof instance.process>[0]) => { clock += 1.5; return instance.process(input); } };
  } };
  const push = (r: ReturnType<typeof rig>, n: number) => { const f = single[n]!; r.ingress.push('native', f, f.captureTimeMs + 5); };
  const alone = rig(), together = rig(), smoothingAlone = rig();
  alone.ingress.configureCorrectionLayers([{ module: constraints }], tick);
  smoothingAlone.ingress.configureCorrectionLayers([{ module: slowSmoothing }], tick);
  together.ingress.configureCorrectionLayers([{ module: slowSmoothing }, { module: constraints }], tick);
  single.forEach((_, n) => {
    push(alone, n); push(smoothingAlone, n);
    assert.equal(alone.ingress.constraintsStage!.state.state, 'active', `Constraints alone, push ${n}`);
    assert.equal(smoothingAlone.ingress.correctionStage!.state.state, 'active', `Smoothing alone, push ${n}`);
  });
  const states: string[] = [];
  single.slice(0, 4).forEach((_, n) => {
    push(together, n); states.push(together.ingress.constraintsStage!.state.state);
    assert.equal(together.ingress.correctionStage!.state.state, 'active', `Smoothing is not charged for the overrun, push ${n}`);
  });
  assert.deepEqual(states, ['bypassed', 'bypassed', 'failed', 'failed']);
});

// Intent: with both layers on, the joints a person sees keep to the Constraints limits, and Smoothing alone does not.
test('the joints out of both layers keep to the Constraints limits that Smoothing alone breaks', () => {
  const both = rig(), smoothed = rig(), solvedAlone = rig();
  solvedAlone.ingress.configureCorrectionLayers([{ module: constraints }], () => 0);
  both.ingress.configureCorrectionLayers([{ module: pose }, { module: constraints }], () => 0);
  smoothed.ingress.configureCorrectionLayers([{ module: pose }], () => 0);
  // Solving joints that already keep to the limits moves them little, so how far the solver still moves a joint measures its limit violation.
  const solver = constraints.create({ version: 1, settingsVersion: 1, settings: {} });
  const solve = (hand: { id: number; handedness: -1 | 0 | 1; keypoints: readonly (readonly number[])[] }) => {
    const out = solver.sample!({ token: 't', samplePageMs: 0, hands: [{ id: hand.id, handedness: hand.handedness, keypoints: hand.keypoints }] } as never) as { hands: { keypoints: number[][] }[] };
    return Math.max(...out.hands[0].keypoints.flatMap((p, i) => [0, 1, 2].map(axis => Math.abs(p[axis]! - hand.keypoints[i]![axis]!))));
  };
  let checked = 0, brokenAlone = 0, worstBoth = 0, worstAlone = 0, worstSolo = 0;
  frames.filter(f => f.hands.length === 1).forEach(f => {
    const t = f.captureTimeMs + 5;
    both.ingress.push('native', f, t); smoothed.ingress.push('native', f, t); solvedAlone.ingress.push('native', f, t);
    const sa = solvedAlone.ingress.comparison(t + 1); if (sa) worstSolo = Math.max(worstSolo, solve({ id: 1, handedness: f.hands[0].handedness as 0 | 1, keypoints: sa.hands[0].correctedAdjustedKeypoints }));
    const full = both.ingress.comparison(t + 1), one = smoothed.ingress.comparison(t + 1);
    if (!full || !one) return;
    checked++;
    worstBoth = Math.max(worstBoth, solve({ id: 1, handedness: f.hands[0].handedness as 0 | 1, keypoints: full.hands[0].correctedAdjustedKeypoints }));
    const alone = solve({ id: 1, handedness: f.hands[0].handedness as 0 | 1, keypoints: one.hands[0].correctedAdjustedKeypoints }); worstAlone = Math.max(worstAlone, alone); if (alone > 3e-3) brokenAlone++;
  });
  assert.ok(checked > 20, `${checked} frames checked`);
  assert.ok(brokenAlone > 5, `${brokenAlone} frames where Smoothing alone breaks a limit`);
  // The solver is not exactly idempotent (about 1.7 mm on this recording even alone), so the stack is held to Constraints alone, not to zero.
  assert.ok(worstBoth <= worstSolo + 5e-4, `both layers leave ${worstBoth} m of limit violation, Constraints alone ${worstSolo} m`);
  assert.ok(worstBoth < worstAlone / 3, `both layers ${worstBoth} m against Smoothing alone ${worstAlone} m`);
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

// Intent (owner's ask): with Smoothing and Constraints both on, the viewer lists and draws both layers, not only the last one.
test('with Smoothing first, the viewer\'s first-layer skeleton is exactly what Smoothing alone gives, which Constraints then changes', () => {
  const r = rig(), smoothingOnly = rig();
  r.ingress.configureCorrectionLayers([{ module: pose }, { module: constraints }], () => 0);
  smoothingOnly.ingress.configureCorrectionLayers([{ module: pose }], () => 0);
  const joints = (hands: ReturnType<HandInput['sample']>) => hands.map(h => h.keypoints.map(p => [...p]));
  let drawn = 0, changed = 0;
  frames.forEach(f => {
    const t = f.captureTimeMs + 5; r.ingress.push('native', f, t); smoothingOnly.ingress.push('native', f, t);
    const final = joints(r.ingress.sample(t + 8)), first = joints(r.ingress.layerSample(t + 8)), alone = joints(smoothingOnly.ingress.sample(t + 8));
    if (!first.length) return;
    drawn++;
    assert.deepEqual(first, alone, 'the first-layer skeleton is Smoothing\'s own output');
    if (JSON.stringify(first) !== JSON.stringify(final)) changed++;
  });
  assert.ok(drawn > 40, `${drawn} frames drawn`);
  assert.ok(changed > drawn / 2, `${changed} of ${drawn} frames differ from the final, constrained skeleton`);
});

test('with Constraints first, the viewer\'s first-layer skeleton is drawn beside the final one, and a single layer draws none', () => {
  const r = rig(), single = rig();
  r.ingress.configureCorrectionLayers([{ module: constraints }, { module: pose }], () => 0);
  single.ingress.configureCorrectionLayers([{ module: pose }], () => 0);
  let drawn = 0, changed = 0;
  frames.forEach(f => {
    const t = f.captureTimeMs + 5; r.ingress.push('native', f, t); single.ingress.push('native', f, t);
    const final = r.ingress.sample(t + 8), first = r.ingress.layerSample(t + 8);
    single.ingress.sample(t + 8);
    assert.deepEqual(single.ingress.layerSample(t + 8), [], 'one layer has no first-layer skeleton');
    if (!first.length) return;
    drawn++;
    assert.deepEqual(first.map(h => h.id), final.map(h => h.id), 'the same hands as the final skeleton');
    assert.ok(first.every(h => h.keypoints.length === 21));
    if (JSON.stringify(first.map(h => h.keypoints)) !== JSON.stringify(final.map(h => h.keypoints))) changed++;
  });
  assert.ok(drawn > 40, `${drawn} frames drawn`);
  assert.ok(changed > drawn / 2, `${changed} of ${drawn} frames differ from Smoothing's final skeleton`);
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
