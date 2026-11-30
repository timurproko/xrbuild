import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HAND_ANGLE_LIMITS, HAND_PARENTS, constrainRefinerPose, defaultHandAnatomy, forwardHandKinematics,
  handBoneLengths, neutralRefinerPose, refineHandStep, type HandAnatomy, type RefinedPose, type Point,
  type RawRefinerFrame, type RefinerState, type RefinerResult } from '@app/runtime/hand-refiner';

export function frameAt(time = 0, anatomy = defaultHandAnatomy(), pose = neutralRefinerPose()): RawRefinerFrame {
  return {joints:forwardHandKinematics(pose,anatomy),scores:Array(21).fill(1),captureTimeMs:time,handId:1,handedness:'right',sourceId:'test-source',epoch:1,geometryRevision:1};
}
export function available(r: RefinerResult): asserts r is Extract<RefinerResult,{available:true}> { assert.ok(r.available, r.available ? '' : r.reason); }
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

test('stable personalized anatomy calibrates once, unsupported and unstable windows cannot calibrate', () => {
  const base = defaultHandAnatomy(1.2), anatomy = {...base,bases:base.bases.map(p => [p[0]*1.12,p[1],p[2]] as Point)};
  let state: RefinerState | null = null;
  for(let i=0;i<40;i++) {const r=refineHandStep(frameAt(i*20,anatomy),state,{graceMs:250}); available(r); state=r.state; exactBones(r.joints,state.anatomy);}
  assert.ok(state!.calibrated);
  handBoneLengths(state!.anatomy).forEach((l,j) => assert.ok(Math.abs(l-handBoneLengths(anatomy)[j]) < 1e-9));
  const held = state!.anatomy;
  for(let i=40;i<60;i++) {
    const f=frameAt(i*20,anatomy), points=f.joints.map(p => [...p] as [number,number,number]); points[8][0]+=.1;
    const r=refineHandStep({...f,joints:points},state,{graceMs:250}); available(r); state=r.state;
    assert.deepEqual(state.anatomy,held);
  }
  for (const partial of [true,false]) {
    let s: RefinerState | null=null;
    for(let i=0;i<45;i++) {
      const f=frameAt(i*20,defaultHandAnatomy(i%2 ? 1.2 : 1));
      const r=refineHandStep({...f,scores:f.scores.map((v,j) => partial && j===8 ? 0 : v)},s,{graceMs:250}); available(r); s=r.state;
    }
    assert.equal(s!.calibrated,false);
  }
});

test('pure transition preserves evidence and zero-score garbage has no influence', () => {
  const initial = refineHandStep(freeze(frameAt()),null,{graceMs:250}); available(initial); freeze(initial.state);
  const raw=frameAt(20), scores=raw.scores.map((s,j) => j===8 ? 0 : s);
  const frameA=freeze({...raw,scores,joints:raw.joints.map((p,j) => j===8 ? [99,-99,99] as Point : p)});
  const frameB={...frameA,joints:frameA.joints.map((p,j) => j===8 ? [-1,50,7] as Point : p)};
  const a=refineHandStep(frameA,initial.state,{graceMs:250}), b=refineHandStep(frameB,initial.state,{graceMs:250});
  available(a); available(b); assert.deepEqual(a.joints,b.joints); assert.deepEqual(a.state,b.state);
  assert.equal(a.provenance[8],'held'); assert.equal(a.state.supportTimeMs[8],0); assert.equal(frameA.scores[8],0);
  assert.deepEqual(a,refineHandStep(frameA,initial.state,{graceMs:250}));
  const bad=refineHandStep({...raw,joints:raw.joints.map((p,j) => j===8 ? [NaN,0,0] as Point : p)},initial.state,{graceMs:250});
  available(bad); assert.equal(bad.residualM[8],null); assert.equal(bad.provenance[8],'held');
  const moved=refineHandStep({...raw,joints:raw.joints.map((p,j) => j===8 ? [p[0]+.004,p[1],p[2]] as Point : p)},initial.state,{graceMs:250});
  available(moved); assert.equal(moved.provenance[8],'corrected'); assert.equal(moved.provenance[0],'observed');
});

test('context fences, capture ordering, finite validation and caller grace never refresh stale support', () => {
  const r=refineHandStep(frameAt(),null,{graceMs:250}); available(r); freeze(r.state);
  for (const time of [0,-1]) {const stale=refineHandStep(frameAt(time),r.state,{graceMs:250}); assert.equal(stale.available,false); assert.strictEqual(stale.state,r.state);}
  for(const change of [{handId:2},{handedness:'left' as const},{sourceId:'other'},{epoch:2},{geometryRevision:2}]) {
    const next=refineHandStep({...frameAt(1),...change},r.state,{graceMs:250}); available(next);
    assert.deepEqual(next.state.context,{...r.state.context,...change}); assert.equal(next.state.calibration.length,1);
    assert.ok(next.state.supportTimeMs.every(t => t===1));
  }
  const restart=refineHandStep({...frameAt(-10),epoch:2},r.state,{graceMs:250}); available(restart);
  const mode=refineHandStep(frameAt(1),r.state,{graceMs:250,limits:false}); available(mode);
  assert.equal(mode.state.limits,false); assert.equal(mode.state.calibration.length,1);
  const extreme={...neutralRefinerPose(),fingers:Array.from({length:5},()=>[2.8,2.8,2.8,2.8] as const)};
  const unbounded=forwardHandKinematics(extreme,defaultHandAnatomy(),'right',{limits:false});
  exactBones(unbounded,defaultHandAnatomy());
  assert.notDeepEqual(unbounded,forwardHandKinematics(extreme));
  for(const graceMs of [0,250,400]) {
    const first=refineHandStep(frameAt(),null,{graceMs}); available(first);
    let s=first.state;
    for(let t=10;t<graceMs;t+=10) {
      const hold=refineHandStep({...frameAt(t),scores:Array(21).fill(0)},s,{graceMs}); available(hold); s=hold.state;
      assert.ok(hold.provenance.every(p => p==='held')); assert.deepEqual(hold.joints,first.joints);
    }
    const end=refineHandStep({...frameAt(Math.max(1,graceMs)),scores:Array(21).fill(0)},s,{graceMs});
    assert.equal(end.available,false); assert.equal(end.state,null);
  }
  assert.equal(refineHandStep({...frameAt(),handedness:'unknown'},r.state,{graceMs:250}).available,false);
  assert.equal(refineHandStep({...frameAt(),scores:Array(21).fill(0)},null,{graceMs:250}).available,false);
  assert.equal(refineHandStep({...frameAt(),joints:Array.from({length:21},(_,i) => [i*.01,0,0] as Point)},null,{graceMs:250}).available,false);
  assert.throws(() => refineHandStep(frameAt(),null,{graceMs:401}));
  assert.throws(() => refineHandStep({...frameAt(),scores:Array(21).fill(NaN)},null,{graceMs:250}));
});
