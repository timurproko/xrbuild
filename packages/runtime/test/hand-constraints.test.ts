import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readHandsRecording } from '@app/runtime/testing';
import { HandConstraintSolver } from '../src/hand-constraints-solver.ts';
import { CONSTRAINTS_DEFAULTS, CONSTRAINTS_LIMITS, constraintsSettings } from '../src/hand-constraints-settings.ts';
import { CONSTRAINTS_SETTING_DECLARATIONS } from '../src/hand-correction-settings.ts';

// Intent: Constraints fixes bone orientations on measured joints: finger hinges, soft limits, a fixed palm and the incoming bone lengths.
type V3 = [number, number, number];
const recording = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url)));
const hands = recording.flatMap(m => m.hands).filter(h => h.keypoints.length === 21).map(h => ({ right: h.handedness !== 0, k: h.keypoints.map(p => [...p] as V3), supported: Array<boolean>(21).fill(true) }));
const settings = constraintsSettings({});
const solver = new HandConstraintSolver();
const points = (r: { positions: Float64Array }) => Array.from({ length: 21 }, (_, j) => [r.positions[3 * j], r.positions[3 * j + 1], r.positions[3 * j + 2]] as V3);
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(...a);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rotate = (q: number[], v: V3): V3 => {
  const [x, y, z, w] = q, t: V3 = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])];
};

test('the rig recording gives the solver real hands to work on', () => { assert.ok(hands.length > 3000); });

test('wrist, knuckles and thumb base stay bit-exact and every bone keeps its incoming length', () => {
  for (const h of hands) {
    const r = solver.solve(h.k, h.right, h.supported, settings)!, out = points(r);
    for (const j of [0, 1, 5, 9, 13, 17]) assert.deepEqual(out[j], h.k[j]);
    for (let j = 1; j < 21; j++) {
      const parent = j <= 4 ? j - 1 : j % 4 === 1 ? 0 : j - 1;
      if (j % 4 === 1 && j > 1) continue;
      assert.ok(Math.abs(len(sub(out[j], out[parent])) - len(sub(h.k[j], h.k[parent]))) < 1e-9, `bone ${parent}-${j}`);
    }
  }
});

test('no finger bends its end joint backward past 20 degrees or sideways past 15 degrees from the hinge plane', () => {
  let worstDipBack = 0;
  for (const h of hands) {
    const out = points(solver.solve(h.k, h.right, h.supported, settings)!);
    for (const b of [5, 9, 13, 17]) {
      const u2 = sub(out[b + 2], out[b + 1]), u3 = sub(out[b + 3], out[b + 2]), u1 = sub(out[b + 1], out[b]);
      const hinge = [u1[1] * u2[2] - u1[2] * u2[1], u1[2] * u2[0] - u1[0] * u2[2], u1[0] * u2[1] - u1[1] * u2[0]] as V3;
      if (len(hinge) < 1e-7) continue;
      const side = Math.abs(Math.asin(dot(u3, hinge) / (len(u3) * len(hinge)))) * 180 / Math.PI;
      assert.ok(side < 15, `DIP leaves the hinge plane by ${side} deg`);
      const bend = Math.atan2(len([u2[1] * u3[2] - u2[2] * u3[1], u2[2] * u3[0] - u2[0] * u3[2], u2[0] * u3[1] - u2[1] * u3[0]]) * (dot([u2[1] * u3[2] - u2[2] * u3[1], u2[2] * u3[0] - u2[0] * u3[2], u2[0] * u3[1] - u2[1] * u3[0]], hinge) >= 0 ? 1 : -1), dot(u2, u3)) * 180 / Math.PI;
      worstDipBack = Math.min(worstDipBack, bend);
    }
  }
  assert.ok(worstDipBack > -20, `worst DIP back ${worstDipBack}`);
});

test('a mirrored left hand gives the mirror of the right hand answer, the thumb included', () => {
  for (const h of hands.filter((_, i) => i % 40 === 0)) {
    const right = points(solver.solve(h.k, true, h.supported, settings)!);
    const left = points(solver.solve(h.k.map(p => [-p[0], p[1], p[2]] as V3), false, h.supported, settings)!);
    right.forEach((p, j) => { assert.ok(len(sub([-p[0], p[1], p[2]], left[j])) < 1e-9, `joint ${j}`); });
  }
});

test('each joint rotation, the knuckles and thumb base included, is a unit quaternion with its hinge axis square to its bone', () => {
  for (const h of hands.filter((_, i) => i % 40 === 0)) {
    const r = solver.solve(h.k, h.right, h.supported, settings)!, out = points(r);
    for (let j = 0; j < 21; j++) {
      const q = Array.from(r.rotations.slice(4 * j, 4 * j + 4));
      assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-6, `norm of joint ${j}`);
      if (j === 0 || j % 4 === 0) continue;
      const bone = rotate(q, [0, 1, 0]), hinge = rotate(q, [1, 0, 0]);
      assert.ok(Math.abs(dot(bone, hinge)) < 1e-6);
      const next = sub(out[j + 1], out[j]);
      assert.ok(dot(bone, next) / len(next) > .999, `joint ${j} bone axis follows its bone`);
    }
  }
});

test('a finger with an unmeasured joint stays as measured and an unmeasured palm returns nothing', () => {
  const h = hands[100], supported = h.supported.slice(); supported[7] = false;
  const r = solver.solve(h.k, h.right, supported, settings)!, out = points(r);
  for (const j of [5, 6, 7, 8]) assert.deepEqual(out[j], h.k[j]);
  assert.equal(r.solved[6], 0);
  assert.equal(solver.solve(h.k, h.right, h.supported.map((_, j) => j !== 9), settings), null);
});

test('settings are clamped to their declared limits and the declarations repeat the defaults', () => {
  const wild = constraintsSettings({ spreadLimit: 99, dipFollowsPip: -3, fingerHinge: 'x', jointLimits: 'yes', fingertipHold: NaN });
  assert.equal(wild.spreadLimit, CONSTRAINTS_LIMITS.spreadLimit[1]); assert.equal(wild.dipFollowsPip, 0);
  assert.equal(wild.fingerHinge, CONSTRAINTS_DEFAULTS.fingerHinge); assert.equal(wild.jointLimits, true); assert.equal(wild.fingertipHold, 1);
  assert.deepEqual(Object.fromEntries(CONSTRAINTS_SETTING_DECLARATIONS.map(d => [d.key, d.default])), { ...CONSTRAINTS_DEFAULTS });
  for (const d of CONSTRAINTS_SETTING_DECLARATIONS) if (d.type === 'number') assert.deepEqual([d.min, d.max], (CONSTRAINTS_LIMITS as Record<string, readonly number[]>)[d.key]);
});

// Intent: every joint frame is expressed against the same palm, so a straight finger's knuckle frame is the wrist's frame on both hands (q and -q are one rotation).
test('a straight finger\'s knuckle frame matches the wrist frame on a right and a left hand', () => {
  const flat = (): V3[] => {
    const k: V3[] = Array.from({ length: 21 }, () => [.01, 0, 0]);
    [[5, .03], [9, .01], [13, -.01], [17, -.03]].forEach(([b, x]) => { for (let i = 0; i < 4; i++) k[b + i] = [x, .09 + .035 * i, 0]; });
    [1, 2, 3, 4].forEach(j => { k[j] = [.03 + .02 * j, .02 * j, 0]; });
    return k;
  };
  for (const right of [true, false]) {
    const k = flat().map(p => (right ? p : [-p[0], p[1], p[2]]) as V3), r = solver.solve(k, right, Array(21).fill(true), settings)!;
    for (const j of [9, 10, 11, 12]) {
      const q = Array.from(r.rotations.slice(4 * j, 4 * j + 4)), w = Array.from(r.rotations.slice(0, 4));
      assert.ok(Math.abs(q[0] * w[0] + q[1] * w[1] + q[2] * w[2] + q[3] * w[3]) > .999, `${right ? 'right' : 'left'} joint ${j}`);
    }
  }
});
