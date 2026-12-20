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

test('with two hands in view, a hand whose finger was not measured keeps that finger when shown', () => {
  const side = (f: (typeof frames)[number]) => {
    const h = f.hands[0], mirrored = { ...h, id: 2, handedness: 0 as const, keypoints: h.keypoints.map(p => [-p[0], p[1], p[2]] as [number, number, number]) };
    const scores = [...h.scores]; scores[7] = 0;
    return { ...f, hands: [{ ...h, scores }, mirrored] };
  };
  const off = rig(null), on = rig(constraints), shownOff: number[][][] = [];
  const both = (r: ReturnType<typeof rig>, each: (shown: ReturnType<HandInput['sample']>) => void) => frames.forEach(f => {
    const t = f.captureTimeMs + 5; r.ingress.push('native', side(f), t); each(r.ingress.sample(t + 8));
  });
  both(off, shown => shownOff.push(...shown.map(keypoints)));
  let n = 0;
  both(on, shown => shown.forEach(h => {
    const base = shownOff[n++];
    if (h.id !== 2) for (const j of [5, 6, 7, 8]) assert.deepEqual(keypoints(h)[j], base[j], `index joint ${j}`);
  }));
  assert.ok(n > 100);
});

test('Smoothing then Constraints: the layer runs on the joints Smoothing made, at capture and when shown', async () => {
  const pose = (await import('../src/hand-correction-pose.ts')).default;
  const alone = rig(null), both = rig(constraints);
  alone.ingress.configureCorrection(pose, {}, () => 0); both.ingress.configureCorrection(pose, {}, () => 0); both.ingress.configureConstraints(constraints, {}, () => 0);
  const smoothed: number[][][] = [], appeared = { alone: [] as number[][][], both: [] as number[][][] };
  const watch = (r: ReturnType<typeof rig>, into: number[][][]) => r.input.on(e => { if (e.type === 'appear') into.push(keypoints({ keypoints: e.hand.rawKeypoints })); });
  watch(alone, appeared.alone); watch(both, appeared.both);
  run(alone, (_, shown) => shown.forEach(h => smoothed.push(keypoints(h))));
  let n = 0, changed = 0;
  const solver = new HandConstraintSolver(), settings = constraintsSettings({});
  run(both, (_, shown) => shown.forEach(h => {
    const base = smoothed[n++], got = keypoints(h);
    assert.deepEqual(got[0], base[0]);
    if (!near(got, base)) changed++;
    const again = solver.solve(got as [number, number, number][], h.handedness !== 'left', Array(21).fill(true), settings)!;
    assert.ok(Math.hypot(again.positions[24] - got[8][0], again.positions[25] - got[8][1], again.positions[26] - got[8][2]) < 5e-3, 'the shown fingertip already sits where the layer puts it');
  }));
  assert.ok(changed > 20, `${changed} frames changed`);
  assert.equal(both.ingress.constraintsStage!.state.state, 'active');
  assert.equal(appeared.alone.length, 1); assert.equal(appeared.both.length, 1);
  const atCapture = solver.solve(appeared.alone[0] as [number, number, number][], true, Array(21).fill(true), settings)!;
  assert.ok(near(appeared.both[0], Array.from({ length: 21 }, (_, j) => [atCapture.positions[3 * j], atCapture.positions[3 * j + 1], atCapture.positions[3 * j + 2]])), 'the joints events carry are Smoothing\'s, constrained');
});

test('the appear event carries the constrained joints', () => {
  const off = rig(null), on = rig(constraints), seen = (r: ReturnType<typeof rig>) => { const out: number[][][] = []; r.input.on(e => { if (e.type === 'appear') out.push(keypoints({ keypoints: e.hand.rawKeypoints })); }); run(r, () => {}); return out; };
  const a = seen(off), b = seen(on);
  assert.equal(a.length, 1); assert.equal(b.length, 1);
  assert.ok(!near(a[0], b[0]), 'the first capture differs from the unconstrained one');
  const solved = new HandConstraintSolver().solve(a[0] as [number, number, number][], true, Array(21).fill(true), constraintsSettings({}))!;
  assert.ok(near(b[0], Array.from({ length: 21 }, (_, j) => [solved.positions[3 * j], solved.positions[3 * j + 1], solved.positions[3 * j + 2]])));
});

test('with Constraints alone the viewer comparison pairs the provider joints with the constrained capture and the Off joints', () => {
  const on = rig(constraints), captured: number[][][] = [];
  on.input.on(e => { if (e.type === 'appear') captured.push(keypoints({ keypoints: e.hand.rawKeypoints })); });
  let first: ReturnType<HandFrameIngress['comparison']> = null, withOff = 0;
  run(on, (t) => {
    const c = on.ingress.comparison(t + 8);
    if (!c) return;
    first ??= c;
    if (c.hands.every(h => h.offKeypoints)) withOff++;
  });
  assert.equal(captured.length, 1);
  assert.ok(near(keypoints({ keypoints: first!.hands[0].correctedAdjustedKeypoints }), captured[0]), 'the corrected side is the capture the input events carried');
  assert.ok(!near(keypoints({ keypoints: first!.hands[0].rawAdjustedKeypoints }), captured[0]), 'and differs from the unconstrained provider joints');
  assert.ok(withOff > 40, `${withOff} comparisons carried the Off joints`);
});

test('after the three-failure latch the layer keeps no rotations or constrained capture from before it failed', () => {
  let calls = 0;
  const failing: HandCorrectionModule = { filteringPolicy: 'post-filter', create: (init) => {
    const inner = constraints.create(init);
    return { ...inner, process(c) { if (++calls > 4) throw new Error('late failure'); return inner.process(c); }, sample(c) { if (calls > 4) throw new Error('late failure'); return inner.sample(c); } };
  } };
  const r = rig(failing);
  run(r, () => {});
  const stage = r.ingress.constraintsStage!;
  assert.equal(stage.state.state, 'failed');
  assert.equal(stage.jointRotations(0), undefined);
  assert.equal(stage.constrainedCapture(0), null);
});

test('a hand whose tracker reports no side is shown as measured', () => {
  const unknown = frames.map(f => ({ ...f, hands: f.hands.map(h => ({ ...h, handedness: -1 as never })) }));
  const off = rig(null), on = rig(constraints), shownOff: number[][][] = [];
  const feed = (r: ReturnType<typeof rig>, each: (shown: ReturnType<HandInput['sample']>) => void) => unknown.forEach(f => { const t = f.captureTimeMs + 5; r.ingress.push('native', f, t); each(r.ingress.sample(t + 8)); });
  feed(off, shown => shownOff.push(...shown.map(keypoints)));
  let n = 0;
  feed(on, shown => shown.forEach(h => assert.deepEqual(keypoints(h), shownOff[n++])));
  assert.ok(n > 40);
});

// Intent: the mesh plugins' joint frames come from this layer's rotations for the joints actually shown, and only while it runs.
test('joint frames follow the layer: the shown sample\'s rotations, and none with the layer off', () => {
  const capture = Array.from({ length: 21 }, () => [0, 0, 0, 1] as [number, number, number, number]);
  const shown = Array.from({ length: 21 }, () => [1, 0, 0, 0] as [number, number, number, number]);
  const marked: HandCorrectionModule = { filteringPolicy: 'post-filter', create: () => ({
    process(c) { return { version: 1, token: c.token, hands: c.hands.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints,
      provenance: h.keypoints.map(() => ({ kind: 'unchanged' as const, reason: 'observed', residualM: 0 })), rotations: capture })) }; },
    sample({ token, samplePageMs, hands }) { return { version: 1, token, samplePageMs, hands: hands!.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints,
      provenance: h.keypoints.map(() => ({ kind: 'unchanged' as const, reason: 'observed', residualM: 0 })), rotations: shown })) }; },
    reset() {}, dispose() {} }) };
  const on = rig(marked), id = frames[0].hands[0].id;
  assert.equal(on.ingress.jointFrames(id), undefined);
  on.ingress.push('native', frames[0], frames[0].captureTimeMs + 5);
  assert.deepEqual(on.ingress.jointFrames(id), capture);
  on.ingress.sample(frames[0].captureTimeMs + 13);
  assert.deepEqual(on.ingress.jointFrames(id), shown);
  const off = rig(null); off.ingress.push('native', frames[0], frames[0].captureTimeMs + 5); off.ingress.sample(frames[0].captureTimeMs + 13);
  assert.equal(off.ingress.jointFrames(id), undefined);
  on.ingress.configureConstraints(null);
  assert.equal(on.ingress.jointFrames(id), undefined);
});

test('real joint frames are 21 unit quaternions per shown hand, and a hand with no side reported has none', () => {
  const on = rig(constraints); let seen = 0;
  run(on, (_, hands) => hands.forEach(h => {
    const q = on.ingress.jointFrames(h.id)!;
    assert.equal(q.length, 21); assert.ok(q.every(v => Math.abs(Math.hypot(...v) - 1) < 1e-9)); seen++;
  }));
  assert.ok(seen > 40);
  const side = rig(constraints);
  frames.forEach(f => { const t = f.captureTimeMs + 5; side.ingress.push('native', { ...f, hands: f.hands.map(h => ({ ...h, handedness: -1 as never })) }, t); side.ingress.sample(t + 8); });
  assert.equal(side.ingress.jointFrames(frames[0].hands[0].id), undefined);
});

// Intent: a hand the layer later leaves as measured must not keep an older capture's or sample's frames.
test('a later capture and a later shown sample that carry no rotations clear the hand\'s joint frames', () => {
  const q = Array.from({ length: 21 }, () => [0, 0, 0, 1] as [number, number, number, number]);
  let withRotations = true;
  const prov = (h: { keypoints: readonly unknown[] }) => h.keypoints.map(() => ({ kind: 'unchanged' as const, reason: 'observed', residualM: 0 }));
  const flaky: HandCorrectionModule = { filteringPolicy: 'post-filter', create: () => ({
    process(c) { return { version: 1, token: c.token, hands: c.hands.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints, provenance: prov(h), ...(withRotations ? { rotations: q } : {}) })) }; },
    sample({ token, samplePageMs, hands }) { return { version: 1, token, samplePageMs, hands: hands!.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints, provenance: prov(h), ...(withRotations ? { rotations: q } : {}) })) }; },
    reset() {}, dispose() {} }) };
  const r = rig(flaky), id = frames[0].hands[0].id, t = frames[0].captureTimeMs + 5;
  r.ingress.push('native', frames[0], t);
  assert.deepEqual(r.ingress.jointFrames(id), q);
  withRotations = false;
  r.ingress.push('native', frames[1], frames[1].captureTimeMs + 5);
  assert.equal(r.ingress.jointFrames(frames[1].hands[0].id), undefined);
  withRotations = true; r.ingress.sample(frames[1].captureTimeMs + 13);
  assert.deepEqual(r.ingress.jointFrames(frames[1].hands[0].id), q);
  withRotations = false; r.ingress.sample(frames[1].captureTimeMs + 21);
  assert.equal(r.ingress.jointFrames(frames[1].hands[0].id), undefined);
});

// Intent: a thumb roll reference belongs to the shown skeleton, including a mirrored hand and the transition to unsolved.
test('recorded thumbs carry a palm-relative rest basis only while each thumb is solved', async () => {
  const { Quaternion, Vector3 } = await import('three');
  const source = frames.find(f => f.hands[0].handedness === 1 && [0, 1, 2, 3, 4, 5, 9, 17].every(j => f.hands[0].scores[j] > 0))!;
  assert.ok(source, 'the rig recording contains a fully supported right thumb and palm');
  const right = source.hands[0], left = { ...right, id: right.id + 1, handedness: 0 as const, keypoints: right.keypoints.map(([x, y, z]) => [-x, y, z] as [number, number, number]) };
  const on = rig(constraints), start = source.captureTimeMs + 5;
  on.ingress.push('native', { ...source, hands: [right, left] }, start);
  const shown = on.ingress.sample(start + 8);
  assert.equal(shown.length, 2);
  const orientations = shown.map(h => {
    const sample = on.ingress.jointFrameSample(h.id);
    assert.ok(sample?.thumbRestFrame, `${h.handedness} thumb has a rest frame`);
    const { rotations, thumbRestFrame: rest } = sample;
    assert.ok(Math.abs(Math.hypot(...rest) - 1) < 1e-9);
    const base = new Quaternion().fromArray([...rotations[0]]).multiply(new Quaternion().fromArray([...rest]));
    const along = new Vector3(0, 1, 0).applyQuaternion(base);
    const palm = new Vector3(0, 1, 0).applyQuaternion(new Quaternion().fromArray([...rotations[0]]));
    assert.ok(along.angleTo(palm) > .5, 'the thumb rest direction is not the wrist fallback');
    const axes = [base, ...rotations.slice(1, 4).map(q => new Quaternion().fromArray([...q]))];
    for (let j = 1; j <= 3; j++) {
      const outgoing = new Vector3().fromArray(h.keypoints[j + 1]).sub(new Vector3().fromArray(h.keypoints[j])).normalize();
      assert.ok(new Vector3(0, 1, 0).applyQuaternion(axes[j]).distanceTo(outgoing) < 1e-6, `thumb bone ${j} follows the shown joint positions`);
    }
    assert.deepEqual(rotations[4], rotations[3]);
    return axes.map(q => [new Vector3(1, 0, 0).applyQuaternion(q), new Vector3(0, 1, 0).applyQuaternion(q)]);
  });
  orientations[0].forEach(([axis, direction], i) => {
    const [otherAxis, otherDirection] = orientations[1][i];
    assert.ok(axis.multiply(new Vector3(1, -1, -1)).distanceTo(otherAxis) < 1e-6, 'a mirrored hinge is an axial vector');
    assert.ok(direction.multiply(new Vector3(-1, 1, 1)).distanceTo(otherDirection) < 1e-6, 'a mirrored bone is a direction');
  });
  on.ingress.configureConstraints(constraints, { thumbHinges: false }, () => 0);
  on.ingress.sample(start + 16);
  for (const { id } of shown) {
    const sample = on.ingress.jointFrameSample(id);
    assert.ok(sample, 'other joint frames remain available');
    assert.equal(sample.thumbRestFrame, undefined);
    assert.deepEqual(sample.rotations[1], sample.rotations[0], 'the legacy wrist fallback remains');
  }
  const cold = constraints.create({ version: 1, settingsVersion: 1, settings: {} });
  const sampleWithoutCapture = cold.sample({ token: { provider: 'recording', epoch: 'start', sequence: 0, ingressGeneration: 0, geometryGeneration: 0, configurationGeneration: 0 },
    samplePageMs: start, hands: [right] });
  assert.ok(sampleWithoutCapture.hands[0].rotations);
  assert.equal(sampleWithoutCapture.hands[0].thumbRestFrame, undefined, 'an earlier capture must provide support for the thumb');
  cold.dispose();
  const solver = new HandConstraintSolver();
  assert.ok(solver.solve(right.keypoints, true, right.scores.map(score => score > 0), constraintsSettings())?.thumbRestFrame);
  const missing = solver.solve(right.keypoints, true, right.scores.map((score, j) => j !== 3 && score > 0), constraintsSettings());
  assert.ok(missing);
  assert.equal(missing.thumbRestFrame, undefined, 'an unsupported thumb cannot keep the preceding solution');
});
