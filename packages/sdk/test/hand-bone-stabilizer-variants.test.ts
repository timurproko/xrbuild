import { test } from 'node:test';
import assert from 'node:assert/strict';
import { providerFrame } from '../../runtime/test/hand-provider-fixtures.ts';
import { readHandsRecording } from './recording.ts';
import { DEFAULT_RECORDINGS, benchmarkRecording } from './stability-bench.ts';
import { replayVariant, BUILTIN_VARIANTS } from './stability.ts';
import { pinchMetrics, stabilizerMetrics, matchedAngles } from './stabilizer-metrics.ts';
import { makeBoneStabilizerVariant, variants } from './hand-bone-stabilizer-variants.ts';
import { measureVariantCost } from './hand-refiner-cost.ts';
const template=readHandsRecording(DEFAULT_RECORDINGS[1]).find(f=>f.hands.length)!;
function message(t=0) {const f=structuredClone(template);f.captureTimeMs=t;f.hands=[{...f.hands[0],handedness:1,scores:Array(21).fill(1),keypoints:providerFrame(t).joints.map(p=>[...p])}];return f;}
function freeze<T>(v:T):T {if(v && typeof v==='object') {Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
test('offline adapter preserves immutable scores, timestamps and identity with separate accepted/dependency evidence',()=>{
  const correction=variants[0].correction!, raw=freeze(message()), state=freeze(correction.initialState());
  const a=correction.step(raw,state);assert.deepEqual(a.frame.hands[0].scores,raw.hands[0].scores);assert.equal(a.frame.seq,raw.seq);
  const spike=message(16);spike.hands[0].keypoints[8][0]+=2;spike.hands[0].scores[8]=0;
  const b=correction.step(freeze(spike),freeze(a.state));assert.equal(b.frame.hands[0].scores[8],0);assert.equal(b.supported![raw.hands[0].id][8],false);
  assert.deepEqual(b,correction.step(spike,a.state));assert.equal(b.stabilizer![raw.hands[0].id].heldFrom[8]!.capturePageMs,0);
  const historical=message(32);historical.hands[0].scores[20]=1.04;
  assert.equal(correction.step(historical,b.state).frame.hands[0].scores[20],1.04);
  const gone=correction.step({...message(48),hands:[]},b.state);assert.deepEqual(gone.state.hands,{});
  const loss=message(64);loss.hands[0].scores.fill(0);const unavailable=correction.step(loss,gone.state);
  assert.deepEqual(unavailable.frame.hands,[]);assert.equal(unavailable.state.rejections[0].reason,'unsupported-or-expired');
  for(const time of [-1,100]) {const reset=correction.step(message(time),b.state);assert.equal(Object.values(reset.state.hands)[0].learning.window.length,1);}
});
test('replay retains four distinct columns, per-bone revisions, raw-denominator pinch and matched-angle support',()=>{
  const frames=[0,16,32,48,64].map(message), raw=replayVariant(frames,BUILTIN_VARIANTS[0]), capture=replayVariant(frames,variants[0],0);
  const metric=stabilizerMetrics(raw,capture);assert.equal(metric.attempts,5);assert.equal(metric.available,5);
  assert.ok(metric.maxLengthResidualM!<1e-12);assert.ok(metric.betweenUpdatesSegmentCv.worst!<1e-12);
  assert.equal(metric.perBoneRevisionCv.length,15);assert.equal(metric.pinch.eligible,5);
  const moved=structuredClone(capture);moved[1].hands[0].keypoints[8][0]+=.01;moved[1].hands[0].supported[8]=false;
  assert.ok(pinchMetrics(raw,moved).index.peak!>.009,'held support cannot mask error');
  const shared=matchedAngles(raw,moved);assert.equal(shared.sdk.eligible,shared.variant.eligible);
  const bench=benchmarkRecording(frames,{},[...BUILTIN_VARIANTS,...variants]);assert.equal(bench.variants.length,4);assert.equal(bench.schedules.length,13);
  assert.ok(bench.schedules.every(s=>s.status==='skipped'));assert.ok(bench.variants.every(v=>v.faults.every(f=>f.result===null)));
});
test('timing includes output assembly and distinguishes source-window and actual calibration phases',()=>{
  const cost=measureVariantCost([0,16,32,48,64].map(message),makeBoneStabilizerVariant('cost'));
  assert.equal(cost.inputHandFrames,5);assert.equal(cost.calibrationPhases.cold.calls,1);assert.equal(cost.calibrationPhases.provisional.calls,4);
  assert.equal(cost.sourceWindowPhases.startup.calls,4);assert.equal(cost.calibrationPhases.mature.meanMs,null);
});
