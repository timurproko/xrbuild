import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readHandsRecording } from '@app/runtime/testing';
import { calibrationWindow, scalarEvidence, persistentEvidence, boundedLength, shrinkContinuation, shrinkBlocked, quantile, HAND_SEGMENTS } from '../src/hand-calibration.ts';
import { median } from '../src/hand-refiner-math.ts';

test('partial dimensions, robust central evidence and bounded fresh windows',()=>{
  let window:readonly {timeMs:number;lengths:(number|null)[];quality:number[]}[]=[];
  for(let t=0;t<=1000;t+=10) window=calibrationWindow(window,{timeMs:t,lengths:[.03+(t%30===0?.0002:0),null],quality:[.8,0]});
  assert.ok(window.length<=64); assert.equal(window[0].timeMs,400);
  const e=scalarEvidence(window,0,true,500,1000);
  assert.ok(e.center<.0302); assert.equal(persistentEvidence(e,.03,1000,true,500),false,'cooldown');
  assert.equal(persistentEvidence(e,.03,1600,true,500),false,'stale window');
  assert.equal(scalarEvidence(window,1,false,null).samples.length,0);
  assert.equal(boundedLength(.04,.03,.05,.001),.031);
  assert.equal(HAND_SEGMENTS.length,15);
});
test('upper-tail noise cannot replace median discrepancy and shrink baseline survives bounded steps',()=>{
  const window=Array.from({length:31},(_,i)=>({timeMs:i*17,lengths:[i%4===0?.034:.03],quality:[.8]}));
  assert.equal(scalarEvidence(window,0,true,null).center,.03);
  const pending={lengthM:.02,baselineQuality:.6,evidenceQuality:.8};
  assert.ok(shrinkContinuation(pending,.021,.02,.02,.001,.78));
  assert.equal(shrinkBlocked(.02,0,true,31,510,.78,pending.baselineQuality),false);
  assert.equal(shrinkBlocked(.02,.025,true,31,510,.9,pending.baselineQuality),true);
  assert.equal(boundedLength(.02,.021,.05,.001),.02);
});
// Intent: the bone-length learner got cheaper without learning anything different. Its medians and quantiles now come
// from in-place selection instead of a sort, so on the windows it sees they must pick exactly the values a sort picks.
test('median and quantile pick the sorted values on recorded bone-length and quality windows',()=>{
  const hands=readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands',import.meta.url))).flatMap(f=>f.hands);
  const series={length:hands.map(h=>Math.hypot(...h.keypoints[8].map((v,k)=>v-h.keypoints[7][k]))),quality:hands.map(h=>Math.min(h.scores[8],h.scores[7]))};
  let windows=0;
  for(const values of Object.values(series)) for(let n=1;n<=64;n++) for(let start=0;start+n<=values.length;start+=811) {
    const recorded=values.slice(start,start+n);
    // A provider that sends a frame twice repeats its readings, so each window is also checked with every value doubled.
    for(const window of [recorded,recorded.flatMap(v=>[v,v])]) {
      const sorted=[...window].sort((a,b)=>a-b), m=sorted.length;
      assert.equal(median(window),(sorted[(m-1)>>1]+sorted[m>>1])/2,`median of ${m} values from ${start}`);
      assert.equal(quantile(window,.75),sorted[Math.min(m-1,Math.floor(m*.75))],`upper quartile of ${m} values from ${start}`);
      windows++;
    }
  }
  assert.ok(windows>1000,`${windows} windows`);
});
