import assert from 'node:assert/strict';
import { test } from 'node:test';
import { providerDistances, anatomyMetrics, type PoseFrame } from './stability.ts';
const reference:PoseFrame[]=Array.from({length:3},(_,i)=>({t:i*20,hands:[{id:1,handedness:1,keypoints:Array.from({length:21},(_,j)=>[j*.01,0,0]),supported:Array(21).fill(true)}]}));
test('provider distances use capture time, raw evidence and explicit missing-output denominators',()=>{
  const shown=structuredClone(reference);
  for(const f of shown) for(const h of f.hands) {h.keypoints=h.keypoints.map(p=>[p[0],.003,.004]);h.supported.fill(false);}
  shown[1].hands=[];
  const m=providerDistances(reference,shown);
  assert.equal(m.all.eligible,63);assert.equal(m.all.samples,42);assert.equal(m.all.missing,21);
  assert.ok(Math.abs(m.all.rms!-.005)<1e-12);assert.equal(m.all.p95,.005);
  assert.equal(m.still.eligible,21);assert.equal(m.still.samples,21);assert.equal(m.still.missing,0);
  assert.equal(m.groups.wrist.still.samples,1);assert.equal(m.groups.thumb.still.samples,4);
  const absent=providerDistances(reference,reference.map(f=>({...f,hands:[]})));
  assert.equal(absent.all.rms,null);assert.equal(absent.all.missing,63);
  const raw=structuredClone(reference);raw[2].hands[0].supported[0]=false;
  assert.equal(providerDistances(raw,shown).all.eligible,62);
});
test('anatomy events and between-update CV distinguish accepted length changes from drift',()=>{
  const frames=structuredClone(reference);
  for(let i=0;i<frames.length;i++) frames[i].hands[0].anatomy={revision:i===0 ? 0 : 1,updateCaptureTimeMs:i===1 ? 20 : null,
    stages:Array(20).fill(i===0 ? 'fallback' : 'calibrated'),changedDimensions:i===1 ? [0] : []};
  const m=anatomyMetrics(frames);
  assert.deepEqual(m.phases,{fallback:1,partial:0,calibrated:2,unknown:0});assert.equal(m.events.length,1);
  assert.equal(m.events[0].timeMs,20);assert.equal(m.betweenUpdatesBoneCv.worst,0);
});
