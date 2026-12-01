import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refineHandStep, handBoneLengths, HAND_PARENTS, type RawRefinerFrame, type RefinerState, type AnatomyUpdate } from '../src/hand-refiner.ts';
import { providerFrame } from './hand-provider-fixtures.ts';

// Independent provider-convention reproductions of the two reviewed calibration lockups.
function middle(t:number,length:number,score:number):RawRefinerFrame {
  const raw=providerFrame(t), delta=length-.025;
  return {...raw,scores:raw.scores.map(()=>score),joints:raw.joints.map((p,j)=>j===11 || j===12 ? [p[0],p[1]+delta,p[2]] : p)};
}
function palm(t:number,wrong:boolean):RawRefinerFrame {
  const raw=providerFrame(t), joints=raw.joints.map(p=>[...p] as [number,number,number]);
  if(wrong) {
    const a=.45,b=joints[5],w=joints[0],x=b[0]-w[0],y=b[1]-w[1];
    const dx=x*Math.cos(a)-y*Math.sin(a)-x,dy=x*Math.sin(a)+y*Math.cos(a)-y;
    for(let j=5;j<=8;j++) {joints[j][0]+=dx;joints[j][1]+=dy;}
  }
  return {...raw,joints,scores:raw.scores.map(()=>wrong ? .4 : .9)};
}
function step(raw:RawRefinerFrame,state:RefinerState|null) {
  const r=refineHandStep(raw,state,{graceMs:250});assert.ok(r.available);
  handBoneLengths(r.state.anatomy).forEach((l,i)=>assert.ok(Math.abs(Math.hypot(...r.joints[i+1].map((v,k)=>v-r.joints[HAND_PARENTS[i+1]][k]))-l)<1e-9));
  return r;
}
function bounded(events:(AnatomyUpdate & {time:number})[]) {
  let last=-Infinity;
  for(const u of events) {
    assert.ok(u.time-last>=1000,'per-dimension cooldown');last=u.time;
    assert.ok(u.evidenceCount>=8 && u.evidenceSpanMs>=250,'new sustained evidence on every step');
    assert.ok(Math.abs(u.oldLengthM-u.newLengthM)<=u.oldLengthM*.25+1e-12);
    if(u.oldBase && u.newBase) assert.ok(Math.hypot(...u.oldBase.map((v,k)=>v-u.newBase![k]))<=u.oldLengthM*.25+1e-12);
  }
}
test('better-supported shrink completes multiple bounded steps toward one authorized target at unchanged confidence',t=>{
  let state:RefinerState|null=null;const events:(AnatomyUpdate & {time:number})[]=[];
  for(let i=0;i<500;i++) {
    const time=i*20,r=step(time<600 ? middle(time,.035,.4) : middle(time,.020,.9),state);state=r.state;
    for(const u of r.calibrationDiagnostics.updates) if(u.dimension===10 && u.kind==='reestimate') {
      events.push({time,...u});assert.ok(u.evidenceSpanMs>=500 && u.evidenceCount>=12);
      assert.equal(u.shrinkBaselineQuality,.4);assert.ok(Math.abs(u.targetLengthM-.020)<1e-12);
      // A pending target is readonly state, not permission to mutate previous evidence.
      if(state.calibrationShrinkTargets[10]) Object.freeze(state.calibrationShrinkTargets[10]);
    }
  }
  assert.ok(events.length>=2);bounded(events);
  const finalLength=handBoneLengths(state!.anatomy)[10];
  assert.ok(Math.abs(finalLength-.020)<.002,`stuck at ${finalLength*1000} mm`);
  assert.equal(state!.calibrationShrinkTargets[10],null,'completed authorization retires');
  assert.ok(state!.calibrationHighWaterM[10]>=.020-1e-12);
  t.diagnostic(JSON.stringify({finalLength,events}));
});
test('equal-length wrong-direction palm base recovers through sustained bounded vector steps',t=>{
  let state:RefinerState|null=null,correct:RefinerState|null=null,last:ReturnType<typeof step>|null=null;
  const events:(AnatomyUpdate & {time:number})[]=[];
  for(let i=0;i<500;i++) {
    const r=step(palm(i*20,i<30),state),c=step(palm(i*20,false),correct);
    state=r.state;correct=c.state;last=r;
    if(i>=30) for(const u of r.calibrationDiagnostics.updates) if(u.dimension===4 && u.kind==='reestimate') events.push({time:i*20,...u});
  }
  assert.ok(events.length>=2);bounded(events);
  assert.ok(events.some(u=>Math.abs(u.oldLengthM-u.newLengthM)<1e-12),'direction correction needs no radial discrepancy');
  assert.ok(last!.residualM[5]!<.003,`index MCP still ${last!.residualM[5]!*1000} mm off`);
  assert.ok(Math.hypot(...state!.anatomy.bases[1].map((v,k)=>v-correct!.anatomy.bases[1][k]))<.003);
  t.diagnostic(JSON.stringify({base:state!.anatomy.bases[1],desired:correct!.anatomy.bases[1],mcpErrorMm:last!.residualM[5]!*1000,events}));
});
test('pending shrink cannot authorize a different shorter view below its good-support high-water target',()=>{
  let state:RefinerState|null=null,started=false;
  for(let i=0;i<300;i++) {
    const t=i*20,length=t<600 ? .035 : started ? .012 : .020;
    const r=step(middle(t,length,t<600 ? .4 : .9),state);state=r.state;
    if(r.calibrationDiagnostics.updates.some(u=>u.dimension===10 && u.kind==='reestimate')) started=true;
    if(started) assert.ok(handBoneLengths(state.anatomy)[10]>=.020-1e-12);
  }
  assert.ok(started);assert.ok(state!.calibrationHighWaterM[10]>=.020-1e-12);
});
