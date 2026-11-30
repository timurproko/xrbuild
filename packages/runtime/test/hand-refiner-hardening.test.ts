import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refineHandStep, forwardHandKinematics, neutralRefinerPose, defaultHandAnatomy, HAND_PARENTS,
  type RawRefinerFrame, type RefinerResult, type RefinerState, type RefinedPose, type Point } from '../src/hand-refiner.ts';
import { fromRotationVector, distance } from '../src/hand-refiner-math.ts';

const options={graceMs:250};
const frame=(t:number,pose=neutralRefinerPose()):RawRefinerFrame=>({joints:forwardHandKinematics(pose),scores:Array(21).fill(1),captureTimeMs:t,handId:1,handedness:'right',sourceId:'test',epoch:1,geometryRevision:1});
function usable(r:RefinerResult):asserts r is Extract<RefinerResult,{available:true}> {assert.ok(r.available);}
function frozen<T>(v:T):T {if(v && typeof v==='object') {Object.freeze(v);Object.values(v).forEach(frozen);}return v;}
function bones(r:Extract<RefinerResult,{available:true}>) {const expected=forwardHandKinematics(r.state.pose,r.state.anatomy);for(let j=1;j<21;j++) assert.ok(Math.abs(distance(r.joints[j],r.joints[HAND_PARENTS[j]])-distance(expected[j],expected[HAND_PARENTS[j]]))<1e-10);}
const bent:RefinedPose={...neutralRefinerPose(),fingers:[[0,0,0,0],[.15,1.4,1.6,1],[0,0,0,0],[0,0,0,0],[0,0,0,0]]};

test('measurement recovery escapes a wrong accepted finger without resetting other fingers or anatomy',()=>{
  const first=refineHandStep(frame(0,bent),null,options);usable(first);
  let state=frozen({...first.state,calibrated:true,calibration:[]}), recovered=false;
  for(let t=20;t<=100;t+=20) {
    const input=frozen(frame(t)), r=refineHandStep(input,state,options);usable(r);bones(r);
    assert.deepEqual(r,refineHandStep(input,state,options));
    if(r.recovery.fingers[1]) {
      recovered=true;assert.deepEqual(r.state.fingerVelocity[1],[0,0,0,0]);
      assert.ok(r.recovery.scores[1]![1]<r.recovery.scores[1]![0]);
    }
    assert.deepEqual(r.state.anatomy,first.state.anatomy);
    for(const f of [0,2,3,4]) assert.deepEqual(r.state.pose.fingers[f],first.state.pose.fingers[f]);
    state=frozen(r.state);
  }
  assert.ok(recovered);assert.ok(distance(forwardHandKinematics(neutralRefinerPose())[8],forwardHandKinematics(state.pose,state.anatomy)[8])<.002);
});

test('missing articulation is local to moving palm, ages and decays by elapsed time',()=>{
  const first=refineHandStep(frame(0,bent),null,options);usable(first);
  const initial=frozen({...first.state,fingerVelocity:first.state.fingerVelocity.map(()=>[4,4,4,4] as const)});
  const run=(times:number[])=>{
    let state=initial;
    for(const t of times) {
      const raw=frame(t,{...bent,wrist:[t/1000,.1,.2],rotation:fromRotationVector([.2,t/200,.5])});
      const r=refineHandStep({...raw,scores:raw.scores.map((v,j)=>j>=6&&j<=8 ? 0 : v)},state,options);usable(r);bones(r);
      assert.deepEqual(r.state.pose.fingers[1],first.state.pose.fingers[1]);
      assert.equal(r.observationAgeMs[8],t);assert.equal(r.provenance[8],'held');
      assert.ok(distance(r.joints[8],first.joints[8])>.01);
      state=frozen(r.state);
    }
    return state;
  };
  const a=run([20,40,60,80,100,120]), b=run([30,75,120]);
  a.fingerVelocity[1].forEach((v,k)=>{assert.ok(Math.abs(v-b.fingerVelocity[1][k])<1e-12);assert.ok(Math.abs(v-4*Math.exp(-.12/.08))<1e-12);});
});

test('solver keeps best accepted costs, rolls back with damping and labels forced budgets',()=>{
  for(const budget of [0,1,4,60]) {
    const r=refineHandStep(frame(0,bent),null,{...options,maxIterations:budget});usable(r);bones(r);
    assert.ok(r.joints.every(p=>p.every(Number.isFinite)));assert.ok(r.solver.usedIterations<=budget);
    if(budget===0) assert.equal(r.status,'budget-exhausted');
    for(const fit of r.solver.fits) {
      assert.ok(fit.iterations<=6);assert.ok(fit.rejectedSteps<=18);
      fit.acceptedCosts.forEach((v,k)=>{assert.ok(Number.isFinite(v));if(k) assert.ok(v<fit.acceptedCosts[k-1]);});
      assert.equal(fit.acceptedCosts.at(-1),Math.min(...fit.acceptedCosts));
    }
  }
  const still=refineHandStep(frame(0),null,options);usable(still);
  assert.ok(still.solver.fits.some(f=>f.rejectedSteps>0 && f.maxDamping>1e-6),'nonimproving steps increase damping without replacing accepted pose');
  const held=refineHandStep({...frame(20),scores:Array(21).fill(0)},still.state,options);usable(held);
  assert.equal(held.status,'insufficient-measurements');assert.deepEqual(held.joints,still.joints);
  assert.ok(held.observationAgeMs.every(age=>age===20));
  assert.equal(refineHandStep({...frame(300),scores:Array(21).fill(0)},held.state,options).available,false);
  for(const bad of [-1,NaN,121,1.5]) assert.throws(()=>refineHandStep(frame(0),null,{...options,maxIterations:bad}));
});

test('diagnostics separate provider, geometry, whitening, robust influence and accepted age',()=>{
  const first=refineHandStep(frame(0),null,options);usable(first);
  const raw=frame(20), r=refineHandStep({...raw,joints:raw.joints.map((p,j)=>j===8 ? [p[0]+.1,p[1]-.1,p[2]+.1] as Point : p)},first.state,options);usable(r);
  const d=r.diagnostics[8];assert.equal(d.providerScore,1);assert.equal(d.robustWeight,0);
  assert.equal(d.supported,false);assert.equal(d.observationAgeMs,20);assert.ok(d.consistencyFlags.includes('isolated-jump'));
  assert.equal(d.normalizedResidual,r.residualM[8]!/d.noiseScaleM);
  const missing=refineHandStep({...frame(40),scores:raw.scores.map((v,j)=>j===8 ? 0 : v),joints:raw.joints.map((p,j)=>j===8 ? [NaN,0,0] as Point : p)},r.state,options);usable(missing);
  assert.equal(missing.diagnostics[8].normalizedResidual,null);assert.ok(missing.diagnostics[8].consistencyFlags.includes('missing'));assert.ok(missing.diagnostics[8].consistencyFlags.includes('nonfinite'));
});

test('causal scalar scales distinguish noisy anchors, fixed knee stays 8 mm and motion does not learn noise',()=>{
  let seed=33;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  let state:RefinerState|null=null,last:Extract<RefinerResult,{available:true}>|null=null;
  for(let i=0;i<240;i++) {
    const raw=frame(i*20), joints=raw.joints.map((p,j)=>p.map(v=>v+(random()*2-1)*(j===1 ? .012 : .0005)) as unknown as Point);
    const r=refineHandStep({...raw,joints},state,options);usable(r);state=r.state;last=r;
  }
  assert.ok(last!.diagnostics[1].noiseScaleM>last!.diagnostics[17].noiseScaleM,JSON.stringify(last!.diagnostics.map(d=>d.noiseScaleM)));
  assert.ok(state!.noiseHistory.every(h=>h.length<=31));
  const fixed=refineHandStep(frame(4800),state,{...options,noiseModel:'fixed-8mm'});usable(fixed);
  assert.ok(fixed.diagnostics.every(d=>d.noiseScaleM===.004));
  state=null;
  for(let i=0;i<50;i++) {const r=refineHandStep(frame(i*20,{...bent,wrist:[i*.005,0,0],rotation:fromRotationVector([0,0,i*.05])}),state,options);usable(r);state=r.state;assert.ok(r.diagnostics.every(d=>d.noiseScaleM===.004));}
});

test('coherent large rigid motion reacquires immediately, isolated displacement remains unsupported',()=>{
  const initial=refineHandStep(frame(0),null,options);usable(initial);
  const moved={...bent,wrist:[.15,-.1,.2] as Point,rotation:fromRotationVector([.7,.2,1])};
  let state:RefinerState=initial.state;
  for(let t=20;t<=100;t+=20) {
    const raw=frame(t,moved), r=refineHandStep(raw,state,options);usable(r);bones(r);
    assert.ok(distance(r.joints[0],raw.joints[0])<1e-8);
    if(t===20) {assert.equal(r.recovery.motion,'coherent');assert.deepEqual(r.state.linearVelocity,[0,0,0]);assert.deepEqual(r.state.angularVelocity,[0,0,0]);}
    state=r.state;
  }
  assert.ok(distance(forwardHandKinematics(state.pose,state.anatomy)[8],frame(100,moved).joints[8])<.002);
  const raw=frame(20), spike={...raw,joints:raw.joints.map((p,j)=>j===8 ? [p[0]+.15,p[1]-.1,p[2]+.2] as Point : p)};
  const r=refineHandStep(spike,initial.state,options);usable(r);
  assert.equal(r.provenance[8],'held');assert.equal(r.state.supportTimeMs[8],0);assert.equal(r.recovery.fingers[1],false);
});
