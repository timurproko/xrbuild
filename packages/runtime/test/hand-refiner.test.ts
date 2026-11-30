import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromRotationVector, rigidFit, rotate, add } from '../src/hand-refiner-math.ts';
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
  const moved=refineHandStep({...raw,joints:raw.joints.map((p,j) => j===8 ? [p[0],p[1]+.006,p[2]] as Point : p)},initial.state,{graceMs:250});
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

test('closed-form registration recovers proper rotations, reflections are explicit and degeneracy is rejected', () => {
  const source: Point[]=[[0,0,0],[.03,.05,0],[-.03,.05,0],[0,.07,0]], shift:Point=[.1,-.2,.3];
  for(const axis of [[.3,.7,.2],[0,0,Math.PI],[Math.PI,0,0]] as Point[]) {
    const rotation=fromRotationVector(axis), target=source.map(p=>add(shift,rotate(rotation,p)));
    const fit=rigidFit(source,target,[1,.8,1,.6]); assert.ok(fit);
    source.forEach((p,j)=>assert.ok(dist(add(fit.translation,rotate(fit.rotation,p)),target[j])<1e-9));
  }
  assert.equal(rigidFit(source,source.map((_,j)=>[j*.01,0,0]),[1,1,1,1]),null);
});

test('cold and warm robust solves recover strongly articulated bilateral poses and full thumb opposition', () => {
  const configs: RefinedPose['fingers'][]=[
    [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]],
    [[1.4,.3,.7,.6],[.1,1.4,1.7,1.2],[0,1.4,1.7,1.2],[-.1,1.4,1.7,1.2],[-.1,1.4,1.7,1.2]],
    [[1.9,.2,.5,.4],[0,.5,.9,.3],[0,1.2,1.7,1],[0,1.2,1.7,1],[0,1.2,1.7,1]],
    [[1.7,.2,0,0],[0,0,0,0],[0,1.4,1.7,1.2],[0,1.4,1.7,1.2],[0,1.4,1.7,1.2]],
  ];
  for(const side of ['left','right'] as const) for(const limits of [true,false]) for(const fingers of configs) {
    const pose={wrist:[.1,.2,.3] as Point,rotation:fromRotationVector([.6,.8,1.2]),fingers};
    const truth=forwardHandKinematics(pose,defaultHandAnatomy(),side,{limits});
    let state:RefinerState|null=null;
    for(let i=0;i<8;i++) {
      const raw={...frameAt(i*20),handedness:side,joints:truth};
      const result=refineHandStep(raw,state,{graceMs:250,limits}); available(result); state=result.state;
      exactBones(result.joints,state.anatomy);
      const error=Math.sqrt(truth.reduce((s,p,j)=>s+dist(p,result.joints[j])**2,0)/21);
      assert.ok(error<.001,`exact recovery ${side} ${limits}: ${error}`);
    }
  }
});

test('isolated tip faults do not move a coherent palm, corrupt anchors are robust and expired fingers forget priors', () => {
  const f=frameAt(), init=refineHandStep(f,null,{graceMs:250}); available(init);
  const bad={...frameAt(20),joints:f.joints.map((p,j)=>j===8 ? [p[0]+.2,p[1]-.1,p[2]+.1] as Point : p)};
  const refined=refineHandStep(bad,init.state,{graceMs:250}); available(refined);
  assert.equal(refined.provenance[8],'held'); assert.equal(refined.state.supportTimeMs[8],0);
  assert.ok(dist(refined.joints[8],f.joints[8])<.001); assert.ok(dist(refined.joints[0],f.joints[0])<1e-9);
  const anchor={...frameAt(20),joints:f.joints.map((p,j)=>j===5 ? [p[0]+.2,p[1]+.1,p[2]] as Point : p)};
  const palm=refineHandStep(anchor,init.state,{graceMs:250}); available(palm);
  assert.ok(dist(palm.joints[0],f.joints[0])<.001); assert.equal(palm.provenance[5],'held');
  const bent={...neutralRefinerPose(),fingers:[[0,0,0,0],[0,1.2,1.4,1],[0,0,0,0],[0,0,0,0],[0,0,0,0]] as RefinedPose['fingers']};
  const first=refineHandStep(frameAt(0,defaultHandAnatomy(),bent),null,{graceMs:250}); available(first);
  let state=first.state;
  for(let i=1;i<=20;i++) {
    const raw=frameAt(i*20,defaultHandAnatomy(),bent), r=refineHandStep({...raw,scores:raw.scores.map((s,j)=>j>=6&&j<=8 ? 0 : s)},state,{graceMs:250});
    available(r); state=r.state;
  }
  assert.ok(state.pose.fingers[1].every(v=>Math.abs(v)<1e-8),'expired unsupported articulation is not held indefinitely');
});

test('shape consistency is separately switchable, rigid-aligned and never a typical-pose penalty', () => {
  const p={...neutralRefinerPose(),fingers:[[1.6,.3,.5,.6],[.1,.6,.9,.4],[0,.7,.8,.5],[0,.7,.8,.5],[0,.7,.8,.5]] as RefinedPose['fingers']};
  const first=refineHandStep(frameAt(0,defaultHandAnatomy(),p),null,{graceMs:250}); available(first);
  const rotated={...p,wrist:[.2,-.1,.4] as Point,rotation:fromRotationVector([.8,1.2,.5])};
  for(const shapeConsistency of [true,false]) {
    const raw=frameAt(20,defaultHandAnatomy(),rotated), r=refineHandStep(raw,first.state,{graceMs:250,shapeConsistency}); available(r);
    assert.ok(r.residualM.every(e=>e!==null&&e<1e-8),'shape alignment must not resist rigid motion');
  }
  const newPose={...p,fingers:p.fingers.map(a=>[a[0],a[1]+.25,a[2],a[3]] as const)};
  const raw=frameAt(20,defaultHandAnatomy(),newPose);
  const on=refineHandStep(raw,first.state,{graceMs:250,shapeConsistency:true,temporalPrior:false});
  const off=refineHandStep(raw,first.state,{graceMs:250,shapeConsistency:false,temporalPrior:false});
  available(on); available(off); assert.notDeepEqual(on.joints,off.joints);
  assert.ok(Math.max(...off.residualM.map(e=>e??0))<1e-8,'without temporal/shape priors observations alone recover articulation');
  const wrong=freeze({...first.state,fingerVelocity:Array.from({length:5},()=>[20,20,20,20] as const)});
  const recovered=refineHandStep(frameAt(20,defaultHandAnatomy(),p),wrong,{graceMs:250}); available(recovered);
  assert.ok(Math.sqrt(recovered.residualM.reduce<number>((s,r)=>s+(r??0)**2,0)/21)<.001,'fresh coherent observations override bad prediction');
  let high:RefinerState|null=null;
  for(let i=0;i<100;i++) {const r=refineHandStep(frameAt(i*1000/120),high,{graceMs:250});available(r);high=r.state;}
  assert.ok(high!.calibrated,'bounded calibration works above 60 Hz');
});
