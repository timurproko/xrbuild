import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HAND_ANGLE_LIMITS, HAND_PARENTS, constrainRefinerPose, defaultHandAnatomy, forwardHandKinematics,
  handBoneLengths, neutralRefinerPose, type HandAnatomy, type RefinedPose, type Point } from '@app/runtime/hand-refiner';

export const dist = (a: Point, b: Point): number => Math.hypot(...a.map((v, i) => v - b[i]));
export function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.freeze(value); for (const v of Object.values(value)) freeze(v); }
  return value;
}
export function exactBones(joints: readonly Point[], anatomy: HandAnatomy): void {
  const lengths = handBoneLengths(anatomy);
  assert.equal(joints.length, 21);
  for (let j = 1; j < 21; j++) assert.ok(Math.abs(dist(joints[j], joints[HAND_PARENTS[j]]) - lengths[j - 1]) < 1e-9, `bone ${j}`);
}

test('dedicated subpath exposes pure bilateral FK with exact lengths, no mutation and reproducibility', () => {
  const anatomy = freeze(defaultHandAnatomy(1.2));
  const poses: RefinedPose[] = [neutralRefinerPose(), { ...neutralRefinerPose(), fingers: Array.from({length:5}, () => [.2,1.2,1.5,1]) },
    { ...neutralRefinerPose(), fingers: [[1.4,.2,.6,.6],[0,0,0,0],[0,1.3,1.5,1],[0,1.3,1.5,1],[0,1.3,1.5,1]] }];
  for (const pose of poses) for (const side of ['left', 'right'] as const) {
    freeze(pose);
    const p = forwardHandKinematics(pose, anatomy, side);
    exactBones(p, anatomy);
    assert.deepEqual(p, forwardHandKinematics(pose, anatomy, side));
    const other = forwardHandKinematics(pose, anatomy, side === 'left' ? 'right' : 'left');
    p.forEach((v,j) => assert.ok(dist(v, [-other[j][0], other[j][1], other[j][2]]) < 1e-12));
  }
});

test('independent geometric checks exercise open, fist, pointing and full thumb opposition', () => {
  const open = forwardHandKinematics(neutralRefinerPose());
  assert.ok(open[8][1] > .13 && Math.abs(open[8][2]) < 1e-12);
  const fist = forwardHandKinematics({...neutralRefinerPose(), fingers: [[1.3,.4,.8,.7], ...Array.from({length:4}, () => [0,1.4,1.7,1.2] as const)]});
  assert.ok(dist(fist[8], fist[5]) < .05, 'fist folds index near its base');
  const pointing = forwardHandKinematics({...neutralRefinerPose(), fingers: [[0,0,0,0],[0,0,0,0],...[0,1,2].map(() => [0,1.4,1.7,1.2] as const)]});
  assert.ok(pointing[8][1] - pointing[12][1] > .06);
  const opposed = forwardHandKinematics({...neutralRefinerPose(), fingers: [[1.7,.2,0,0],...[0,1,2,3].map(() => [0,0,0,0] as const)]});
  assert.ok(opposed[4][0] > .025, 'thumb crosses palm to little-finger side, not generic 45-degree clipping');
  assert.ok(opposed[4][2] > .01);
  const limited = constrainRefinerPose({...neutralRefinerPose(), fingers: Array.from({length:5}, () => [100,-100,100,-100])});
  limited.fingers.forEach((a,f) => a.forEach((v,k) => assert.ok(v >= HAND_ANGLE_LIMITS[f][k][0] && v <= HAND_ANGLE_LIMITS[f][k][1])));
  assert.throws(() => defaultHandAnatomy(Infinity));
  assert.throws(() => forwardHandKinematics({...neutralRefinerPose(), wrist:[NaN,0,0]}));
});
