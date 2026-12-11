import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { openRecording } from '../input-reader.mjs';
import { rawJSON } from '../format.mjs';
import { track, event, header, scratch, sample, ID } from './storage-fixtures.mjs';
const collect = async iterator => { const result = []; for await (const e of iterator) result.push(e); return result; };
async function file(t, doc) { const home = await scratch(t), raw = path.join(home, 'clip.json'); await fs.writeFile(raw, typeof doc === 'string' ? doc : rawJSON(doc)); return raw; }

test('single reader merges per-track streams and projects without changing clip order/duration', async t => {
  const h = track(), m = track('mouse'), k = track('keyboard');
  const raw = await file(t,{...header(),tracks:[{...k,events:[event(k,20,1,3)]},{...h,events:[event(h,0,1,1)]},{...m,events:[event(m,0,1,2)]}]});
  const r = await openRecording(raw); t.after(() => r.close());
  assert.deepEqual((await collect(r.events())).map(e=>e.clipSequence),[1,2,3]);
  assert.deepEqual((await collect(r.events({trackIds:['mouse']}))).map(e=>e.clipSequence),[2]);
  assert.equal(r.header.durationMs,1000); assert.equal(r.stats.maxDecodedPayloads,2); assert.equal(r.stats.frontierCount,3);
  assert.deepEqual(await r.checkpoint('mouse',300),{offsetMs:0,state:{known:false}});
});
test('partial finalized prefixes and idle tracks are valid', async t => {
  const h=track(), k=track('keyboard'); const raw=await file(t,{...header(1000,false),tracks:[{...h,events:[event(h)]},{...k,events:[]}]}); const r=await openRecording(raw); t.after(()=>r.close()); assert.equal(r.header.complete,false); assert.equal((await collect(r.events())).length,1);
});
test('large chunk-split UTF8, empty tracks and checkpoint lookup',async t=>{
  const k=track('keyboard'), m=track('mouse'); const e=event(k); e.data.text='文字'.repeat(10900);
  const cp=event(k,1,2,2,{type:'checkpoint',state:{known:true,held:['KeyA'],modifiers:0,focus:true,capture:null,composition:null}});
  const raw=await file(t,{...header(),tracks:[{...k,events:[e,cp]},{...m,events:[]}]}); const r=await openRecording(raw); t.after(()=>r.close()); assert.equal((await collect(r.events())).length,2); assert.deepEqual((await r.checkpoint(k.trackId,50)).state.held,['KeyA']);
});
test('global order, malformed/duplicate JSON, sequence gaps and changed files refuse',async t=>{
  const h=track(),m=track('mouse');
  for(const doc of [ {...header(),tracks:[{...h,events:[event(h,10,1,1)]},{...m,events:[event(m,0,1,2)]}]}, {...header(),tracks:[{...h,events:[event(h,0,2,1)]}]}, '{"kind":"a","kind":"b"}', '{"tracks":[', {...header(),tracks:[{...h,events:[event(h)]}],profile:{}} ]) await assert.rejects(openRecording(await file(t,doc)));
  const raw=await file(t,{...header(),tracks:[{...h,events:[event(h)]}]}); const r=await openRecording(raw); await fs.appendFile(raw,' '); await assert.rejects(collect(r.events())); await r.close();
});
test('v2 remains hand-only and normalizes without rewriting bytes',async t=>{
  const doc={kind:'xrbuild-hand-session',version:2,id:ID,source:{owner:'core:fixture',id:'native'},sessionId:'session-1',epoch:'source-1',frameSpace:'panel-metres',axes:'x-right,y-up,z-viewer',processing:'provider-published',globalAdjustmentsApplied:false,clockDomain:'windows-qpc-ms',samples:[sample(5),sample(6,10)]};
  const raw=await file(t,doc),before=await fs.readFile(raw); const r=await openRecording(raw); const events=await collect(r.events()); assert.equal(events.length,2); assert.equal(events[0].sourceSequence,5); assert.equal(events[1].offsetMs,10); assert.equal(r.tracks.length,1); await r.close(); assert.deepEqual(await fs.readFile(raw),before);
});
