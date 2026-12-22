import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stabilizeHandStep, stabilizerCaptureFrame, stabilizerCaptureOutput, type StabilizerFrame, type StabilizerState } from '../src/hand-bone-stabilizer.ts';
import { providerFrame } from './hand-provider-fixtures.ts';
import { add, rotate, fromRotationVector, distance, type Point } from '../src/hand-refiner-math.ts';
import { correctionCaptureInput } from '../src/hand-correction.ts';
const frame=(t=0):StabilizerFrame=>({...providerFrame(t),sequence:t+1});
const transform=(t:number):StabilizerFrame=>({...frame(t),joints:frame(t).joints.map(p=>add(rotate(fromRotationVector([.4,.7,-.3]),p),[.2,-.1,.3]))});
function corrupt(raw:StabilizerFrame,j=8,score:number|null=0,offset:Point=[2,0,0]):StabilizerFrame {
  return {...raw,scores:raw.scores.map((s,k)=>k===j?score:s),joints:raw.joints.map((p,k)=>k===j?add(p,offset):p)};
}
test('isolated positive-score spike is held, arbitrary unsupported/nonfinite values have zero geometric influence',()=>{
  const a=stabilizeHandStep(frame());assert.ok(a.available);
  const spike=corrupt(frame(16),8,1,[.08,0,0]), held=stabilizeHandStep(spike,a.state);assert.ok(held.available);
  assert.equal(held.provenance[8],'held');assert.equal(held.supported[8],false);assert.equal(spike.scores[8],1);
  assert.ok(held.residualM[8]!>.07);assert.equal(held.heldFrom[8]!.sequence,1);assert.equal(held.observationAgeMs[8],16);
  const cleanDrop=stabilizeHandStep(corrupt(frame(16),8,0,[0,0,0]),a.state);
  const garbage=stabilizeHandStep(corrupt(frame(16)),a.state);
  const nonfinite=stabilizeHandStep(corrupt(frame(16),8,0,[NaN,Infinity,-Infinity]),a.state);
  assert.ok(cleanDrop.available && garbage.available && nonfinite.available);
  assert.deepEqual(cleanDrop.joints,garbage.joints);assert.deepEqual(garbage.joints,nonfinite.joints);
  assert.deepEqual(garbage.state.learning,nonfinite.state.learning);assert.equal(nonfinite.residualM[8],null);
  const healthy=stabilizeHandStep(frame(32),held.state);assert.ok(healthy.available);assert.equal(healthy.accepted[8],true);
});
test('fast coherent translation/rotation is followed exactly, including palm-local missing-joint transport',()=>{
  const a=stabilizeHandStep(frame());assert.ok(a.available);
  const b=stabilizeHandStep(transform(16),a.state);assert.ok(b.available);assert.ok(b.accepted.every(Boolean));
  const q=fromRotationVector([.4,.7,-.3]);
  a.joints.forEach((p,j)=>assert.ok(distance(add(rotate(q,p),[.2,-.1,.3]),b.joints[j])<1e-9));
  const held=stabilizeHandStep(corrupt(transform(16)),a.state);assert.ok(held.available);
  assert.ok(distance(held.joints[8],b.joints[8])<1e-9);assert.equal(held.heldFrom[8]!.capturePageMs,0);
});
test('held ancestor dependencies stay inferred, not fresh output support',()=>{
  const a=stabilizeHandStep(frame());assert.ok(a.available);
  const r=stabilizeHandStep(corrupt(frame(16),6,0),a.state);assert.ok(r.available);
  assert.equal(r.provenance[6],'held');assert.equal(r.accepted[7],true);assert.equal(r.supported[7],false);assert.equal(r.reasons[7],'held-dependency');
});
test('consistent current articulation can release a wrong hold without a frame-buffer or score rewrite',()=>{
  let r=stabilizeHandStep(frame());assert.ok(r.available);let state=r.state;
  for(const t of [16,32,48]) {
    const raw=frame(t), joints=raw.joints.map(p=>[...p] as [number,number,number]);joints[8][1]-=.038;
    r=stabilizeHandStep({...raw,joints},state);assert.ok(r.available);state=r.state;
    assert.equal(r.accepted[8],t===48);
  }
  assert.ok(r.available);assert.equal(r.reasons[8],'persistent-recovery');
});
test('a consistent articulation is released after the same time at tracking 30 fps as at 60 (XR2-332: timers count time, not poses)',()=>{
  let r=stabilizeHandStep(frame());assert.ok(r.available);let state=r.state;
  for(const t of [33,66]) {
    const raw=frame(t), joints=raw.joints.map(p=>[...p] as [number,number,number]);joints[8][1]-=.038;
    r=stabilizeHandStep({...raw,joints},state);assert.ok(r.available);state=r.state;
    assert.equal(r.accepted[8],t===66);
  }
});
test('whole-digit corruption is rejected without learning its root shift',()=>{
  const a=stabilizeHandStep(frame());assert.ok(a.available);
  const raw=frame(16), joints=raw.joints.map((p,j)=>j>=5 && j<=8?add(p,[.08,0,0]):p);
  const r=stabilizeHandStep({...raw,joints},a.state);assert.ok(r.available);
  for(let j=5;j<=8;j++) {assert.equal(r.accepted[j],false);assert.equal(r.reasons[j],'translated-digit');}
});
test('wrist corruption is not hidden by relocating the palm frame',()=>{
  const a=stabilizeHandStep(frame());assert.ok(a.available);
  for(const score of [0,1]) assert.equal(stabilizeHandStep(corrupt(frame(16),0,score,[.08,0,0]),a.state).available,false);
});
test('cold partial observations learn other segments without synthesizing missing support',()=>{
  const a=stabilizeHandStep(corrupt(frame(),8,0));assert.equal(a.available,false);assert.ok(a.state);
  assert.equal(a.state.learning.bones.filter(b=>b.length===null).length,1);
  const b=stabilizeHandStep(frame(16),a.state);assert.ok(b.available);
});
test('staggered expiry does not restart joint deadlines; retired state is not reusable',()=>{
  let r=stabilizeHandStep(frame());assert.ok(r.available);let state:StabilizerState|null=r.state;
  for(const t of [50,100,150,200]) {r=stabilizeHandStep(corrupt(frame(t)),state);assert.ok(r.available);state=r.state;assert.equal(r.observationAgeMs[8],t);}
  r=stabilizeHandStep(corrupt(frame(250)),state);assert.equal(r.available,false);assert.equal(r.state,null);
  const fresh=stabilizeHandStep(frame(266),r.state);assert.ok(fresh.available);assert.equal(fresh.state.learning.window.length,1);
});
test('orientation support expiry, near-collinear cold palm and score unknowns are explicit',()=>{
  const a=stabilizeHandStep(frame());assert.ok(a.available);
  const unavailable={...frame(16),scores:frame().scores.map((s,j)=>[5,9,13,17].includes(j)?0:s)};
  const held=stabilizeHandStep(unavailable,a.state);assert.ok(held.available);assert.equal(held.state.gate!.palmSupportedMs,0);
  assert.equal(stabilizeHandStep({...unavailable,captureTimeMs:250,sequence:251},held.state).available,false);
  const line={...frame(),joints:frame().joints.map((_,j):Point=>[0,j*.004,0])};assert.equal(stabilizeHandStep(line).available,false);
  assert.equal(stabilizeHandStep({...frame(),scores:Array(21).fill(null)}).available,false);
  assert.equal(stabilizeHandStep({...frame(),supported:Array(21).fill(null)}).available,false,'explicit unknown support is not positive evidence');
  assert.equal(stabilizeHandStep({...frame(),scores:Array(21).fill(0),supported:Array(21).fill(true)}).available,false);
  assert.ok(stabilizeHandStep({...frame(),scores:Array(21).fill(1.2)}).available,'historical positive scores are not normalized');
});
test('capture output conversion validates tokens, wrist and real historical held references',()=>{
  function capture(t:number,drop=false) {const raw=frame(t);return correctionCaptureInput({version:1,token:{provider:raw.sourceId,epoch:'1',sequence:t+1,ingressGeneration:1,geometryGeneration:1,configurationGeneration:1},
    capturePageMs:t,arrivalPageMs:t+1,mappingUncertaintyMs:null,providerCaptureMs:t,providerPublicationMs:t,hands:[{id:raw.handId,handedness:1,keypoints:raw.joints,
      observations:raw.scores.map((s,j)=>({score:drop && j===6?0:s,supported:!(drop && j===6),supportedCapturePageMs:drop && j===6?0:t}))}]});}
  const a=capture(0), first=stabilizeHandStep(stabilizerCaptureFrame(a,0));assert.ok(first.available);
  const b=capture(16,true), second=stabilizeHandStep(stabilizerCaptureFrame(b,0),first.state);assert.ok(second.available);
  const checked=stabilizerCaptureOutput(b,[second]);assert.equal(checked.hands[0].provenance[6].kind,'held');
  assert.deepEqual(checked.hands[0].provenance[6].heldFrom,{sequence:1,capturePageMs:0});assert.equal(b.hands[0].observations[6].score,0);
  assert.equal(checked.hands[0].provenance[7].kind,'inferred');assert.deepEqual(checked.hands[0].keypoints[0],b.hands[0].keypoints[0]);
  assert.throws(()=>stabilizerCaptureOutput(b,[first]));assert.throws(()=>stabilizerCaptureOutput(b,[]));
});
