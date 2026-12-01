import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateHandStep, jointGateCaptureFrame, jointGateCaptureOutput, type JointGateFrame } from '../src/hand-joint-gate.ts';
import { correctionCaptureInput } from '../src/hand-correction.ts';
import { providerFrame } from './hand-provider-fixtures.ts';
import { add, rotate, fromRotationVector, distance, type Point } from '../src/hand-refiner-math.ts';
const frame=(t=0):JointGateFrame=>({...providerFrame(t),sequence:t+1});
function corrupt(t:number,j=8,score:number|null=0,offset:Point=[2,0,0]):JointGateFrame {
  const raw=frame(t);return {...raw,scores:raw.scores.map((s,k)=>k===j?score:s),joints:raw.joints.map((p,k)=>k===j?add(p,offset):p)};
}
function freeze<T>(v:T):T {if(v && typeof v==='object') {Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
function exact(a:readonly Point[],b:readonly Point[],mask:readonly boolean[]=Array(21).fill(true)) {a.forEach((p,j)=>{if(mask[j]) p.forEach((v,k)=>assert.ok(Object.is(v,b[j][k]),`joint ${j}/${k}`));});}
test('admitted coordinates and scores remain exact, including signed zero and non-anatomical lengths',()=>{
  const raw=frame(),joints=raw.joints.map(p=>[...p] as Point);joints[0]=[-0,joints[0][1],joints[0][2]];joints[8]=[.8,.4,.7];
  const input=freeze({...raw,joints,scores:raw.scores.map((s,j)=>j===8?1.04:s)}),a=gateHandStep(input);assert.ok(a.available);
  exact(a.joints,input.joints);assert.ok(a.provenance.every(p=>p==='observed'));assert.deepEqual(a,gateHandStep(input));
  assert.equal(input.scores[8],1.04);freeze(a.state);const b=gateHandStep(freeze({...frame(16),joints}),a.state);assert.ok(b.available);exact(b.joints,joints);
});
test('a held ancestor does not reconstruct or disqualify healthy supported descendants',()=>{
  const a=gateHandStep(frame());assert.ok(a.available);const raw=corrupt(16,6),b=gateHandStep(raw,freeze(a.state));assert.ok(b.available);
  assert.equal(b.provenance[6],'held');assert.equal(b.accepted[7],true);assert.equal(b.provenance[7],'observed');exact(b.joints,raw.joints,b.accepted);
  assert.deepEqual(b,gateHandStep(raw,a.state));assert.deepEqual(b.heldFrom[6],{sequence:1,capturePageMs:0});
});
test('spikes, unsupported garbage and nonfinite coordinates are held without refreshing support',()=>{
  const a=gateHandStep(frame());assert.ok(a.available);
  const spike=gateHandStep(corrupt(16,8,1,[.08,0,0]),a.state);assert.ok(spike.available);assert.equal(spike.reasons[8],'isolated-jump');
  const results=[corrupt(16,8,0,[0,0,0]),corrupt(16),corrupt(16,8,0,[NaN,Infinity,-Infinity]),corrupt(16,8,null)].map(raw=>gateHandStep(raw,a.state));
  for(const r of results) {assert.ok(r.available);assert.deepEqual(r.joints,results[0].available?results[0].joints:[]);assert.equal(r.observationAgeMs[8],16);}
  assert.ok(results[2].available);assert.equal(results[2].residualM[8],null);
  const b=gateHandStep(frame(32),spike.state);assert.ok(b.available);exact(b.joints,frame(32).joints);assert.equal(b.heldFrom[8],null);
});
test('fast coherent motion is exact and missing points follow palm rigid motion only',()=>{
  const a=gateHandStep(frame());assert.ok(a.available);
  const q=fromRotationVector([.4,.7,-.3]),joints=frame(16).joints.map(p=>add(rotate(q,p),[.2,-.1,.3]));
  const b=gateHandStep({...frame(16),joints},a.state);assert.ok(b.available);exact(b.joints,joints);assert.ok(b.accepted.every(Boolean));
  const held=gateHandStep({...corrupt(16),joints},a.state);assert.ok(held.available);
  assert.ok(distance(held.joints[8],joints[8])<1e-9);exact(held.joints,joints,held.accepted);
});
test('persistent plausible articulation releases after three observations over 30 ms',()=>{
  const a=gateHandStep(frame());assert.ok(a.available);let state=a.state;
  for(const t of [16,32,48]) {const raw=corrupt(t,8,1,[0,-.038,0]),r=gateHandStep(raw,state);assert.ok(r.available);state=r.state;
    assert.equal(r.accepted[8],t===48);if(t===48) exact(r.joints,raw.joints);}
});
test('cold partial history, unsupported wrist, expiry and palm-support loss are explicit',()=>{
  const cold=gateHandStep(corrupt(0));assert.equal(cold.available,false);assert.ok(cold.state);
  const recovered=gateHandStep(frame(16),cold.state);assert.ok(recovered.available);exact(recovered.joints,frame(16).joints);
  const a=gateHandStep(frame());assert.ok(a.available);let state=a.state;
  for(const t of [50,100,150,200]) {const r=gateHandStep(corrupt(t),state);assert.ok(r.available);state=r.state;assert.equal(r.observationAgeMs[8],t);}
  const expired=gateHandStep(corrupt(250),state);assert.equal(expired.available,false);assert.equal(expired.state,null);
  for(const score of [0,1]) assert.equal(gateHandStep(corrupt(16,0,score,[.08,0,0]),a.state).available,false);
  const missingPalm=(t:number)=>({...frame(t),scores:frame(t).scores.map((s,j)=>[5,9,13,17].includes(j)?0:s)});
  const held=gateHandStep(missingPalm(16),a.state);assert.ok(held.available);assert.equal(gateHandStep(missingPalm(250),held.state).available,false);
});
test('context, original per-joint deadlines and stale sequence/time cannot borrow evidence',()=>{
  const a=gateHandStep(frame());assert.ok(a.available);
  for(const patch of [{handId:99},{handedness:'left' as const},{sourceId:'other'},{epoch:2},{geometryRevision:2},{configurationRevision:2},{ingressRevision:2},{clockRevision:2}]) {
    assert.equal(gateHandStep({...corrupt(16),...patch},a.state).available,false);
  }
  for(const raw of [frame(),{...frame(16),sequence:1}]) {const r=gateHandStep(raw,a.state);assert.equal(r.available,false);assert.equal(r.state,a.state);}
  const b=gateHandStep(corrupt(100),a.state);assert.ok(b.available);
  const c=gateHandStep({...corrupt(240),scores:corrupt(240).scores.map((s,j)=>j===12?0:s)},b.state);assert.ok(c.available);
  assert.equal(gateHandStep(corrupt(250),c.state).available,false,'later losses must not restart joint 8 deadline');
  assert.throws(()=>gateHandStep(frame(),null,{graceMs:401}));assert.throws(()=>gateHandStep({...frame(),joints:[]}));
});
test('checked capture conversion preserves exact current descendants and authentic held sequence references',()=>{
  const capture=(t:number,drop=false)=>correctionCaptureInput({version:1,token:{provider:'authored-provider',epoch:'1',sequence:t+1,ingressGeneration:1,geometryGeneration:1,configurationGeneration:1},
    capturePageMs:t,arrivalPageMs:t+1,mappingUncertaintyMs:null,providerCaptureMs:t,providerPublicationMs:t,hands:[{id:2,handedness:1,keypoints:frame(t).joints,
      observations:frame(t).scores.map((s,j)=>({score:drop && j===6?0:s,supported:!(drop && j===6),supportedCapturePageMs:drop && j===6?0:t}))}]});
  const a=capture(0),first=gateHandStep(jointGateCaptureFrame(a,0));assert.ok(first.available);
  const b=capture(16,true),second=gateHandStep(jointGateCaptureFrame(b,0),first.state);assert.ok(second.available);
  const out=jointGateCaptureOutput(b,[second]);assert.equal(out.hands[0].provenance[6].kind,'held');
  assert.deepEqual(out.hands[0].provenance[6].heldFrom,{sequence:1,capturePageMs:0});assert.equal(out.hands[0].provenance[7].kind,'unchanged');
  assert.deepEqual(out.hands[0].keypoints[7],b.hands[0].keypoints[7]);assert.equal(b.hands[0].observations[6].score,0);
  assert.throws(()=>jointGateCaptureOutput(b,[first]));assert.throws(()=>jointGateCaptureOutput(b,[]));assert.throws(()=>jointGateCaptureFrame(b,1));
});
