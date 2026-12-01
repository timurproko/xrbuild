import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refineHandStep, handBoneLengths, HAND_PARENTS, type Point, type RawRefinerFrame, type RefinerState } from '../src/hand-refiner.ts';
import { providerFrame } from './hand-provider-fixtures.ts';
const d=(a:Point,b:Point)=>Math.hypot(...a.map((v,k)=>v-b[k]));
function largerFrame(t:number):RawRefinerFrame {
  const raw=providerFrame(t), joints=raw.joints.map(p=>[...p] as [number,number,number]);
  for(let f=0;f<5;f++) for(let k=0;k<4;k++) {
    const j=1+f*4+k, parent=HAND_PARENTS[j], scale=k===0 ? 1.7 : [1.2,.8,1.3][k-1];
    joints[j]=joints[parent].map((v,a)=>v+(raw.joints[j][a]-raw.joints[parent][a])*scale) as [number,number,number];
  }
  return {...raw,joints};
}
function step(raw:RawRefinerFrame,state:RefinerState|null) {
  const r=refineHandStep(raw,state,{graceMs:250});assert.ok(r.available);
  handBoneLengths(r.state.anatomy).forEach((l,i)=>assert.ok(Math.abs(d(r.joints[i+1],r.joints[HAND_PARENTS[i+1]])-l)<1e-9));
  if(state && state.context.epoch===raw.epoch) {
    const changed=handBoneLengths(state.anatomy).flatMap((l,i)=>Math.abs(l-handBoneLengths(r.state.anatomy)[i])>1e-12 ? [i] : []);
    for(const i of changed) assert.ok(r.calibrationDiagnostics.changedDimensions.includes(i));
    if(!r.calibrationDiagnostics.changedDimensions.length) assert.deepEqual(r.state.anatomy,state.anatomy);
    assert.equal(r.state.anatomyRevision,state.anatomyRevision+(r.calibrationDiagnostics.changedDimensions.length ? 1 : 0));
  }
  for(const u of r.calibrationDiagnostics.updates) {
    assert.ok(u.evidenceCount>=4);
    assert.ok(Math.abs(u.newLengthM-handBoneLengths(r.state.anatomy)[u.dimension])<1e-12);
    const old=state && state.context.epoch===raw.epoch ? handBoneLengths(state.anatomy)[u.dimension] : u.oldLengthM;
    assert.ok(Math.abs(u.oldLengthM-old)<1e-12);
    const bound=u.kind==='reestimate' ? .25 : .5;
    assert.ok(Math.abs(u.newLengthM-u.oldLengthM)<=u.oldLengthM*bound+1e-12);
    if(u.oldBase && u.newBase) assert.ok(d(u.oldBase,u.newBase)<=u.oldLengthM*bound+1e-12);
  }
  return r;
}
test('partial moderate-score hands seed measured proportions early and finalize only observed dimensions',()=>{
  let state:RefinerState|null=null, seedTime=Infinity,events=0;
  for(let i=0;i<35;i++) {
    const raw=largerFrame(i*20), scores=raw.scores.map((_,j)=>j===8 ? 0 : .4);
    const joints=raw.joints.map((p,j)=>j===8 ? [99,-50,20] as Point : p);
    const r=step({...raw,scores,joints},state);state=r.state;
    if(r.calibrationDiagnostics.seededDimensions.length) seedTime=Math.min(seedTime,raw.captureTimeMs);
    if(r.calibrationDiagnostics.updateCaptureTimeMs!==null) events++;
    if(i===4) assert.ok(d(state.anatomy.bases[1],[0,0,0])>.08,'long palm must seed before 100 ms');
  }
  assert.ok(seedTime>=50 && seedTime<=80);assert.ok(events>=2);
  assert.equal(state!.calibrated,false);assert.equal(state!.calibrationStages[7],'fallback');
  const expected=largerFrame(0);
  handBoneLengths(state!.anatomy).forEach((l,i)=>{
    if(i===7) return;
    assert.equal(state!.calibrationStages[i],'calibrated');
    assert.ok(Math.abs(l-d(expected.joints[i+1],expected.joints[HAND_PARENTS[i+1]]))<1e-10,`dimension ${i}`);
  });
  // Unsupported coordinates never enter the window or update anatomy.
  const raw=largerFrame(720),scores=raw.scores.map((_,j)=>j===8 ? 0 : .4);
  const a=step({...raw,scores,joints:raw.joints.map((p,j)=>j===8 ? [-999,7,2] : p)},state);
  const b=step({...raw,scores,joints:raw.joints.map((p,j)=>j===8 ? [22,3,-8] : p)},state);
  assert.deepEqual(a.state,b.state);
});
test('bad first frame cannot freeze size; accepted dimensions survive later outliers and reset by context',()=>{
  let state:RefinerState|null=null;
  for(let i=0;i<30;i++) {
    const raw=largerFrame(i*20);
    const joints=i===0 ? raw.joints.map(p=>p.map((v,k)=>raw.joints[0][k]+(v-raw.joints[0][k])*1.5) as unknown as Point) : raw.joints;
    const r=step({...raw,joints},state);state=r.state;
  }
  assert.ok(state!.calibrated);
  const expected=largerFrame(0);
  handBoneLengths(state!.anatomy).forEach((l,i)=>assert.ok(Math.abs(l-d(expected.joints[i+1],expected.joints[HAND_PARENTS[i+1]]))<1e-10));
  const held=state!.anatomy;
  for(let i=30;i<40;i++) {
    const raw=largerFrame(i*20), joints=raw.joints.map((p,j)=>j===8 ? [p[0]+.1,p[1],p[2]] as Point : p);
    state=step({...raw,joints},state).state;assert.deepEqual(state.anatomy,held);
  }
  const reset=step({...largerFrame(800),epoch:2},state);
  assert.equal(reset.state.anatomyRevision,0);assert.ok(reset.state.calibrationStages.every(s=>s==='fallback'));
});
test('unstable and sparse dimensions do not finalize; alternating support can calibrate independent bones',()=>{
  for(const mode of ['unstable','sparse','alternating'] as const) {
    let state:RefinerState|null=null;
    for(let i=0;i<65;i++) {
      const raw=largerFrame(i*20),joints=raw.joints.map(p=>[...p] as [number,number,number]),scores=[...raw.scores];
      if(mode==='unstable') joints[8][1]+=(i%2 ? .012 : -.012);
      if(mode==='sparse') scores[8]=i%15===0 ? 1 : 0;
      if(mode==='alternating') scores[i%2 ? 8 : 12]=0;
      state=step({...raw,joints,scores},state).state;
      assert.ok(state.calibration.length<=64);
    }
    if(mode==='alternating') assert.ok(state!.calibrated);
    else {assert.notEqual(state!.calibrationStages[7],'calibrated');assert.equal(state!.calibrationStages[11],'calibrated');}
  }
});
function middleLengthFrame(t:number,length:number,score:number):RawRefinerFrame {
  const raw=providerFrame(t), delta=length-.025;
  return {...raw,scores:raw.scores.map(()=>score),joints:raw.joints.map((p,j)=>j===11 || j===12 ? [p[0],p[1]+delta,p[2]] : p)};
}
test('persistent best-supported length evidence recovers an undersized finalized dimension with cooldown and bounded diagnosed steps',()=>{
  let state:RefinerState|null=null,last=-Infinity,events=0;
  for(let i=0;i<230;i++) {
    const t=i*20;
    // Mixed views: best-supported evidence describes 25 mm; lower-quality shorter views must not dominate it.
    const raw=t<600 ? middleLengthFrame(t,.015,.4) : middleLengthFrame(t,i%2 ? .025 : .019,i%2 ? .9 : .4);
    const r=step(raw,state);state=r.state;
    for(const u of r.calibrationDiagnostics.updates) if(u.dimension===10 && u.kind==='reestimate') {
      assert.ok(t-last>=1000);assert.ok(u.evidenceSpanMs>=250);assert.ok(u.evidenceCount>=8);assert.ok(u.quality>=.8);
      assert.deepEqual(state.fingerVelocity[2],[0,0,0,0]);last=t;events++;
    }
  }
  assert.ok(events>=2);assert.ok(Math.abs(handBoneLengths(state!.anatomy)[10]-.025)<.002);
});
test('a longer good-support robust measurement cannot be shrunk by sustained foreshortening, even with high scores',()=>{
  let state:RefinerState|null=null;
  for(let i=0;i<190;i++) {
    const raw=middleLengthFrame(i*20,i<30 ? .025 : .015,i<30 ? .8 : .95),r=step(raw,state);state=r.state;
    if(i>=30) {assert.ok(Math.abs(handBoneLengths(state.anatomy)[10]-.025)<1e-12);assert.ok(!r.calibrationDiagnostics.changedDimensions.includes(10));}
  }
  assert.ok(state!.calibrationHighWaterM[10]>=.025-1e-12);
});
test('better sustained support may correct an unprotected overestimate, then protects the measured length',()=>{
  let state:RefinerState|null=null,shrink=false;
  for(let i=0;i<190;i++) {
    const raw=middleLengthFrame(i*20,i<30 ? .035 : .025,i<30 ? .4 : .9),r=step(raw,state);state=r.state;
    for(const u of r.calibrationDiagnostics.updates) if(u.dimension===10 && u.kind==='reestimate' && u.newLengthM<u.oldLengthM) {
      assert.ok(u.evidenceSpanMs>=500);assert.ok(u.evidenceCount>=12);assert.ok(u.quality>=.65);shrink=true;
    }
  }
  assert.ok(shrink);assert.ok(Math.abs(handBoneLengths(state!.anatomy)[10]-.025)<.002,'bounded recovery reaches its explicit 2-mm discrepancy deadband');
});
test('rejected isolated/translated-digit faults and unsupported coordinates never enter calibration evidence',()=>{
  let state:RefinerState|null=null;
  for(let i=0;i<40;i++) state=step(providerFrame(i*20),state).state;
  for(const kind of ['isolated','digit','unsupported'] as const) {
    let s=state;
    for(let i=0;i<3;i++) {
      const raw=providerFrame(800+i*20),scores=[...raw.scores],joints=raw.joints.map(p=>[...p] as [number,number,number]);
      if(kind==='digit') for(let j=9;j<=12;j++) joints[j][0]+=.08;
      else joints[11][0]+=.1;
      if(kind==='unsupported') scores[11]=0;
      const r=step({...raw,joints,scores},s);s=r.state;
      assert.equal(r.calibrationDiagnostics.admittedDimensions[10],false);
      assert.equal(s.calibration.at(-1)!.lengths[10],null);
      assert.ok(!r.calibrationDiagnostics.changedDimensions.length);
    }
  }
});
