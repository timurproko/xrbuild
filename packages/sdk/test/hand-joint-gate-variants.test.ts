import { test } from 'node:test';
import assert from 'node:assert/strict';
import { providerFrame } from '../../runtime/test/hand-provider-fixtures.ts';
import { readHandsRecording } from './recording.ts';
import { DEFAULT_RECORDINGS, benchmarkRecording } from './stability-bench.ts';
import { replayVariant, BUILTIN_VARIANTS } from './stability.ts';
import { jointGateMetrics } from './joint-gate-metrics.ts';
import { variants } from './hand-joint-gate-variants.ts';
const template=readHandsRecording(DEFAULT_RECORDINGS[1]).find(f=>f.hands.length)!;
function message(t=0) {const f=structuredClone(template);f.seq=t+1;f.captureTimeMs=t;f.hands=[{...f.hands[0],handedness:1,scores:Array(21).fill(1),keypoints:providerFrame(t).joints.map(p=>[...p])}];return f;}
function freeze<T>(v:T):T {if(v && typeof v==='object') {Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
test('adapter preserves actual source sequence, clocks, scores, immutable state and supported descendants',()=>{
  const correction=variants[0].correction!,raw=freeze(message()),a=correction.step(raw,freeze(correction.initialState()));
  const lost=message(16);lost.hands[0].keypoints[6][0]+=2;lost.hands[0].scores[6]=0;
  const b=correction.step(freeze(lost),freeze(a.state));assert.equal(b.frame.seq,lost.seq);assert.equal(b.frame.captureTimeMs,lost.captureTimeMs);
  assert.deepEqual(b.frame.hands[0].scores,lost.hands[0].scores);assert.deepEqual(b.frame.hands[0].keypoints[7],lost.hands[0].keypoints[7]);
  assert.deepEqual(b.gate![raw.hands[0].id].heldFrom[6],{sequence:raw.seq,capturePageMs:0});assert.deepEqual(b,correction.step(lost,a.state));
  const gone=correction.step({...message(32),hands:[]},b.state);assert.deepEqual(gone.state.hands,{});
  const cold=correction.step(lost,gone.state);assert.equal(cold.frame.hands.length,0);assert.equal(cold.gate![raw.hands[0].id].available,false);
});
test('audit retains unsupported gates, unavailable coverage and exact capture-stage evidence before SDK',()=>{
  const frames=[0,16,32,48,64].map(message);frames[1].hands[0].scores[8]=0;frames[1].hands[0].keypoints[8][0]+=2;
  for(const variant of variants) {
    const shown=replayVariant(frames,variant,0),m=jointGateMetrics(frames,shown);
    assert.equal(m.gatedJointFrames,1);assert.equal(m.gatedEligibleJointFrames,0);assert.equal(m.events[0].sequence,17);
    assert.equal(m.events[0].reason,'unsupported');assert.equal(m.exactnessFailures,0);assert.equal(m.exactObservedJointFrames,104);
    const broken=structuredClone(shown),id=frames[0].hands[0].id;
    broken[0].gate={...broken[0].gate,[id]:{...broken[0].gate![id],exactObserved:Array(21).fill(false)}};
    assert.equal(jointGateMetrics(frames,broken).exactnessFailures,21,'audit cannot mask incorrect admitted output');
  }
  frames[0].hands[0].scores[0]=0;const cold=jointGateMetrics(frames,replayVariant(frames,variants[0]));
  assert.ok(cold.unavailableHandFrames>0);assert.ok(cold.unclassifiedJointFrames>0);
  const b=benchmarkRecording(frames,{},[...BUILTIN_VARIANTS,...variants]);assert.equal(b.variants.length,4);assert.equal(b.schedules.length,13);
});
for(const file of DEFAULT_RECORDINGS) test(`clean exactness and source-sequence audit: ${file.split(/[\\/]/).at(-1)}`,()=>{
  const frames=readHandsRecording(file),shown=replayVariant(frames,variants[0],0),m=jointGateMetrics(frames,shown);
  assert.ok(m.handFrames>0);assert.equal(m.exactnessFailures,0);assert.equal(m.unavailableHandFrames,0);assert.equal(m.gatedJointFrames,0);
  const sdk=replayVariant(frames,BUILTIN_VARIANTS[1],30),composed=replayVariant(frames,variants[1],30);
  assert.deepEqual(composed.map(f=>f.hands),sdk.map(f=>f.hands),'clean SDK composition must remain identical');
  if(file.includes('rig-')) {
    const i=frames.findIndex(f=>f.seq===4802);assert.ok(i>=0);assert.ok(frames[i].hands.length);
    for(const k of [i-1,i,i+1]) {
      assert.equal(shown[k].gate![frames[k].hands[0].id].sequence,frames[k].seq);
      for(const j of [13,14,15,16]) {
        assert.equal(shown[k].gate![frames[k].hands[0].id].accepted[j],true,`source ${frames[k].seq}, ring joint ${j}`);
        assert.deepEqual(shown[k].hands[0].keypoints[j],frames[k].hands[0].keypoints[j]);
      }
    }
  }
});
