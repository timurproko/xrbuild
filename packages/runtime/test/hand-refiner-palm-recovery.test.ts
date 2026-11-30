import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refineHandStep, handBoneLengths, HAND_PARENTS, type RawRefinerFrame, type RefinerState, type HandSide } from '../src/hand-refiner.ts';
import { providerFrame } from './hand-provider-fixtures.ts';

// Perturb provider-authored palm geometry, translating the whole digit so its segments stay intact.
// This includes the review's protected index radius with a 0.1-mm shorter later observation.
function frame(t:number,side:HandSide,finger:number,wrong:boolean,radialDeltaM:number,score=wrong ? .8 : .9):RawRefinerFrame {
  const raw=providerFrame(t,side),joints=raw.joints.map(p=>[...p] as [number,number,number]);
  const base=1+finger*4,w=joints[0],v=joints[base].map((p,k)=>p-w[k]),length=Math.hypot(...v),a=wrong ? .45 : 0;
  const scale=wrong ? 1 : (length+radialDeltaM)/length;
  const next=[(v[0]*Math.cos(a)-v[1]*Math.sin(a))*scale,(v[0]*Math.sin(a)+v[1]*Math.cos(a))*scale,v[2]*scale];
  const delta=next.map((p,k)=>p-v[k]);
  for(let j=base;j<base+4;j++) joints[j]=joints[j].map((p,k)=>p+delta[k]) as [number,number,number];
  return {...raw,joints,scores:raw.scores.map(()=>score)};
}
function step(raw:RawRefinerFrame,state:RefinerState|null) {
  const r=refineHandStep(raw,state,{graceMs:250});assert.ok(r.available);
  handBoneLengths(r.state.anatomy).forEach((l,i)=>assert.ok(Math.abs(Math.hypot(...r.joints[i+1].map((v,k)=>v-r.joints[HAND_PARENTS[i+1]][k]))-l)<1e-9));
  return r;
}
const fingers=['thumb','index','middle','ring','little'];
for(const side of ['left','right'] as const) for(let finger=0;finger<5;finger++) for(const radialDeltaM of [0,-.000001,-.0001]) {
  test(`${side} ${fingers[finger]}: protected direction recovery with radius delta ${radialDeltaM} m`,t=>{
    let state:RefinerState|null=null,control:RefinerState|null=null,last:ReturnType<typeof step>|null=null;
    let lastControl:ReturnType<typeof step>|null=null,held=0,updates=0;
    const times=Array(20).fill(-Infinity),dimension=finger*4;
    for(let i=0;i<500;i++) {
      const raw=frame(i*20,side,finger,i<30,radialDeltaM),r=step(raw,state),c=step(frame(i*20,side,finger,false,radialDeltaM),control);
      state=r.state;control=c.state;last=r;lastControl=c;
      if(i<30) continue;
      for(let f=0;f<5;f++) assert.ok(handBoneLengths(state.anatomy)[f*4]>=state.calibrationHighWaterM[f*4]-1e-12,'never shrink a protected palm radius');
      for(const u of r.calibrationDiagnostics.updates) if(u.dimension%4===0 && u.kind==='reestimate') {
        assert.ok(i*20-times[u.dimension]>=1000);times[u.dimension]=i*20;updates++;
        assert.ok(u.evidenceCount>=8 && u.evidenceSpanMs>=250);
        assert.ok(u.oldBase && u.newBase);
        assert.ok(Math.hypot(...u.oldBase.map((v,k)=>v-u.newBase![k]))<=u.oldLengthM*.25+1e-12);
        if(u.directionOnly) {
          held++;assert.ok(Math.abs(u.oldLengthM-u.newLengthM)<1e-12);
          assert.ok(Math.abs(u.targetLengthM-u.oldLengthM)<1e-12);
          assert.equal(u.shrinkBaselineQuality,null);
          assert.equal(state.calibrationQuality[u.dimension],.8,'direction cannot promote radial quality after a radius veto');
        }
      }
    }
    assert.ok(updates>0);
    // Middle defines canonical +Y, so perturbing it is corrected through the other palm vectors.
    if(finger!==2 && radialDeltaM<0) assert.ok(held>0,'shorter-radius case must exercise the direction-only path');
    const base=1+finger*4;
    assert.ok(last!.residualM[base]!<.003,`${fingers[finger]} base still ${last!.residualM[base]!*1000} mm off`);
    const controlError=Math.max(...last!.joints.map((p,j)=>Math.hypot(...p.map((v,k)=>v-lastControl!.joints[j][k]))));
    assert.ok(controlError<.003,'whole pose must converge close to a correct-start control');
    t.diagnostic(JSON.stringify({side,finger,radialDeltaM,updates,held,baseErrorMm:last!.residualM[base]!*1000,controlErrorMm:controlError*1000,
      radiusM:handBoneLengths(state!.anatomy)[dimension],protectedM:state!.calibrationHighWaterM[dimension]}));
  });
}
for(const side of ['left','right'] as const) for(let finger=0;finger<5;finger++) {
  test(`${side} ${fingers[finger]}: direction survives radial quality veto without stealing the later shrink baseline`,()=>{
    let state:RefinerState|null=null,oldRadius=0,shrink=0;
    const dimension=finger*4,length=Math.hypot(...providerFrame().joints[1+finger*4].map((v,k)=>v-providerFrame().joints[0][k]));
    for(let i=0;i<500;i++) {
      const raw=frame(i*20,side,finger,i<30,-length*.2,i<30 ? .6 : i<240 ? .65 : .9),r=step(raw,state);state=r.state;
      if(i===29) oldRadius=handBoneLengths(state.anatomy)[dimension];
      if(i>=30 && i<240) {
        assert.ok(Math.abs(handBoneLengths(state.anatomy)[dimension]-oldRadius)<1e-12);
        assert.equal(state.calibrationQuality[dimension],.6,'radial evidence baseline stays unpromoted');
      }
      for(const u of r.calibrationDiagnostics.updates) if(u.dimension===dimension && u.kind==='reestimate' && !u.directionOnly && u.newLengthM<u.oldLengthM-1e-12) {
        assert.ok(i>=240);assert.equal(u.shrinkBaselineQuality,.6);shrink++;
      }
    }
    assert.ok(shrink>0,'later genuinely improved evidence must still authorize shrink');
    assert.ok(Math.abs(handBoneLengths(state!.anatomy)[dimension]-length*.8)<.002);
  });
}
