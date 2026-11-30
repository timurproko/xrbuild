import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { forwardHandKinematics, neutralRefinerPose, type Point } from '../../runtime/src/hand-refiner.ts';
import { readHandsRecording } from './recording.ts';
import { DEFAULT_RECORDINGS, benchmarkFiles } from './stability-bench.ts';
import { replayVariant } from './stability.ts';
import { makeRefinerVariant, variants } from './hand-refiner-variants.ts';
import { measureVariantCost } from './hand-refiner-cost.ts';

const template=readHandsRecording(DEFAULT_RECORDINGS[1]).find(f=>f.hands.length)!;
function message(time=0) {const frame=structuredClone(template);frame.captureTimeMs=time;frame.hands=[{...frame.hands[0],handedness:1,scores:Array(21).fill(1),keypoints:forwardHandKinematics(neutralRefinerPose()).map(p=>[...p])}];return frame;}
function freeze<T>(v:T):T {if(v && typeof v==='object') {Object.freeze(v);Object.values(v).forEach(freeze);}return v;}

test('refiner comparison preserves immutable raw scores, identity and clocks; reports support separately',()=>{
  const variant=makeRefinerVariant('test'), correction=variant.correction!;
  const raw=freeze(message()), first=correction.step(raw,freeze(correction.initialState()));
  assert.deepEqual(first.frame.hands[0].scores,raw.hands[0].scores);assert.equal(first.frame.hands[0].id,raw.hands[0].id);
  assert.equal(first.frame.captureTimeMs,raw.captureTimeMs);assert.equal(first.frame.seq,raw.seq);
  const spike=message(20);spike.hands[0].keypoints[8][0]+=.2;
  const out=correction.step(freeze(spike),freeze(first.state));
  assert.equal(out.frame.hands[0].scores[8],1);assert.equal(out.supported![raw.hands[0].id][8],false);
  assert.equal(replayVariant([raw,spike],variant)[1].hands[0].supported[8],false);
  assert.deepEqual(out,correction.step(spike,first.state));
  for(const changed of [message(-1),message(80),{...message(30),hands:message(30).hands.map(h=>({...h,id:999}))}]) {
    assert.deepEqual(correction.step(changed,out.state),correction.step(changed,correction.initialState()));
  }
  const gone=correction.step({...message(40),hands:[]},out.state);assert.deepEqual(gone.state.hands,{});
});

test('unavailable correction and unsupported cold palm never substitute raw coordinates',()=>{
  const variant=makeRefinerVariant<number>('unavailable',{graceMs:250},false,()=>({available:false,state:null}));
  assert.deepEqual(replayVariant([message()],variant)[0].hands,[]);
  const raw=message();raw.hands[0].scores.fill(0);
  assert.deepEqual(replayVariant([raw],variants[0])[0].hands,[]);
  const outside=freeze(message());
  const invalid=freeze({...outside,hands:outside.hands.map(h=>({...h,scores:h.scores.map((v,j)=>j===20 ? 1.04 : v)}))});
  const correction=makeRefinerVariant('domain').correction!;
  const rejected=correction.step(invalid,correction.initialState());
  assert.deepEqual(rejected.frame.hands,[]);assert.equal(rejected.state.rejections[0].reason,'score-outside-domain');assert.equal(invalid.hands[0].scores[20],1.04);
});

test('real variant CLI columns and identical fault schedules preserve original fixtures',()=>{
  const cli=fileURLToPath(new URL('./stability-bench.ts',import.meta.url));
  const module=fileURLToPath(new URL('./hand-refiner-variants.ts',import.meta.url));
  const result=spawnSync(process.execPath,[cli,DEFAULT_RECORDINGS[1],'--variants',module,'--json','-'],{encoding:'utf8',timeout:120000,maxBuffer:20*1024*1024});
  assert.equal(result.status,0,result.stderr);const report=JSON.parse(result.stdout);
  assert.equal(report.recordings[0].variants.length,7);assert.equal(report.recordings[0].schedules.length,13);
  assert.equal(report.recordings[0].variants[1].name,'SDK defaults');
  for(const v of report.recordings[0].variants) for(const fault of v.faults) {assert.ok(fault.metrics);assert.ok(fault.metrics.angleJumps.eligible>0);}
  assert.deepEqual(report.recordings[0].schedules,JSON.parse(JSON.stringify(benchmarkFiles([DEFAULT_RECORDINGS[1]],{},[variants[0]]).recordings[0].schedules)));
});

test('cost runner uses independent warm-up, hand-frame denominators and explicit phase coverage',()=>{
  const frames=[message(0),message(20),message(40),message(60),message(80)];freeze(frames);
  const cost=measureVariantCost(frames,variants[0]);
  assert.equal(cost.inputHandFrames,5);assert.equal(cost.perCallPerHand.calls,5);
  assert.equal(cost.sourceWindowPhases.startup.calls,3);assert.equal(cost.sourceWindowPhases.early.calls,2);assert.equal(cost.sourceWindowPhases.steady.meanMs,null);
  assert.ok(cost.elapsedMeanPerHandMs!>=0);assert.ok(cost.perCallPerHand.p95Ms!>=cost.perCallPerHand.p50Ms!);
});
