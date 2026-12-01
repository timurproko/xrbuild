import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stabilizeHandStep, type StabilizerFrame, type StabilizerState } from '../src/hand-bone-stabilizer.ts';
import { HAND_SEGMENTS, HAND_PARENTS, HAND_ROOTS } from '../src/hand-calibration.ts';
import { learnBoneLengths, type LengthLearning } from '../src/hand-bone-lengths.ts';
import { providerFrame } from './hand-provider-fixtures.ts';
import { distance, sub, mul, norm } from '../src/hand-refiner-math.ts';
export const frame=(time=0,side:'left'|'right'='right'):StabilizerFrame=>({...providerFrame(time,side),sequence:Math.floor(time)+1});
function freeze<T>(value:T):T {if(value && typeof value==='object') {Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
for(const side of ['left','right'] as const) test(`${side}: immutable deterministic segments, roots and exact displacement sum`,()=>{
  const a=freeze(frame(0,side)), first=stabilizeHandStep(a);assert.ok(first.available);
  freeze(first.state);
  const b=frame(16,side), points=b.joints.map(p=>[...p] as [number,number,number]);points[8][1]+=.001;
  const input=freeze({...b,joints:points}), result=stabilizeHandStep(input,first.state);
  assert.ok(result.available); assert.deepEqual(result,stabilizeHandStep(input,first.state));
  for(const j of [0,...HAND_ROOTS]) assert.deepEqual(result.joints[j],input.joints[j]);
  HAND_SEGMENTS.forEach((j,i)=>{
    const p=HAND_PARENTS[j],length=result.state.learning.bones[i].length!;
    assert.ok(Math.abs(distance(result.joints[j],result.joints[p])-length)<1e-12);
    const d=mul(sub(input.joints[j],input.joints[p]),1/distance(input.joints[j],input.joints[p]));
    const y=mul(sub(result.joints[j],result.joints[p]),1/length);
    assert.ok(distance(d,y)<1e-12);assert.ok(result.residualM[j]!<=result.displacementBoundsM[j]+1e-12);
    assert.ok(distance(result.joints[j],result.joints[0])<=.54);
  });
});
test('all context generations reset, stale capture and sequence cannot advance state',()=>{
  const raw=frame(), a=stabilizeHandStep(raw);assert.ok(a.available);
  for(const change of [{handId:3},{handedness:'unknown' as const},{sourceId:'other'},{epoch:2},{geometryRevision:2},{configurationRevision:2},{clockRevision:2},{ingressRevision:2}]) {
    const b={...frame(16),...change};assert.deepEqual(stabilizeHandStep(b,a.state),stabilizeHandStep(b));
  }
  assert.equal(stabilizeHandStep(raw,a.state).state,a.state);
  assert.equal(stabilizeHandStep({...frame(16),sequence:raw.sequence},a.state).state,a.state);
  assert.throws(()=>stabilizeHandStep(raw,null,{graceMs:401}));
});
test('partial dimensions learn independently, active values only change on bounded diagnosed events',()=>{
  let state:LengthLearning|null=null;
  for(let t=0;t<=1000;t+=17) {
    const next=learnBoneLengths({timeMs:t,lengths:[t===0?.025:.03,null],quality:[.8,0]},state);
    if(state) for(const event of next.events) assert.ok(Math.abs(event.newLengthM-event.oldLengthM!)<=(state.bones[0].stage==='mature'?.001:.002)+1e-12);
    if(state && !next.events.length) assert.deepEqual(state.bones,next.state.bones);
    state=next.state;
  }
  assert.equal(state!.bones[1].length,null);assert.ok(state!.bones[0].length!>.025);assert.ok(state!.window.length<=64);
  assert.equal(state!.bones[0].stage,'mature','seed updates cannot restart the maturity window forever');
});
test('an authorized provisional shrink finishes after maturity without inventing another score gain',()=>{
  let state:LengthLearning|null=null;
  for(let t=0;t<=17000;t+=20) state=learnBoneLengths({timeMs:t,lengths:[t===0?.04:.03],quality:[.8]},state).state;
  assert.equal(state!.bones[0].stage,'mature');assert.ok(Math.abs(state!.bones[0].length!-.03)<1e-12);
});
for(const cadence of [[1000/30],[1000/60],[8,23,17,31]]) test(`known-geometry approach/reversal/stop is causal at ${cadence} ms`,()=>{
  let state:StabilizerState|null=null, maxTip=0,maxAperture=0;
  for(let t=0,k=0;t<1200;t+=cadence[k++%cadence.length]) {
    const a=frame(t), points=a.joints.map(p=>[...p] as [number,number,number]);
    // Independently rotate each index segment about its measured root: lengths stay exact.
    const angle=t<400?t/400*.4:t<800?(800-t)/400*.4:0, root=points[5];
    for(let j=6;j<=8;j++) {const p=sub(points[j],root);points[j]=[root[0]+p[0],root[1]+p[1]*Math.cos(angle),root[2]-p[1]*Math.sin(angle)];}
    const r=stabilizeHandStep({...a,joints:points},state);assert.ok(r.available);state=r.state;
    maxTip=Math.max(maxTip,distance(r.joints[8],points[8]));
    maxAperture=Math.max(maxAperture,Math.abs(distance(r.joints[4],r.joints[8])-distance(points[4],points[8])));
  }
  assert.ok(maxTip<1e-9);assert.ok(maxAperture<1e-9);assert.ok(norm([maxTip,maxAperture,0])<1e-9);
});
