import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calibrationWindow, scalarEvidence, persistentEvidence, boundedLength, shrinkContinuation, shrinkBlocked, HAND_SEGMENTS } from '../src/hand-calibration.ts';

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
