import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSONCursor } from '../input-json.mjs';
import { openRecording } from '../input-reader.mjs';
import { rawJSON } from '../format.mjs';
import { track, event, header, scratch, sample, ID } from './storage-fixtures.mjs';
const collect = async iterator => { const result = []; for await (const e of iterator) result.push(e); return result; };
async function file(t, doc) { const home = await scratch(t), raw = path.join(home, 'clip.json'); await fs.writeFile(raw, typeof doc === 'string' ? doc : rawJSON(doc)); return raw; }

test('sparse range iteration skips payload history and preserves legacy normalized sequences',async t=>{
  const h=track(),n=10000;
  for(const legacy of [false,true]){
    const doc=legacy?{kind:'xrbuild-hand-session',version:2,id:ID,source:{owner:'core:fixture',id:'native',version:'1.0.0'},sessionId:'session-1',epoch:'source-1',frameSpace:'panel-metres',axes:'x-right,y-up,z-viewer',processing:'provider-published',globalAdjustmentsApplied:false,clockDomain:'windows-qpc-ms',samples:Array.from({length:n},(_,i)=>sample(i+10,i))}:{...header(n+1),tracks:[{...h,events:Array.from({length:n},(_,i)=>event(h,i,i+1))}]};
    const r=await openRecording(await file(t,doc));let parses=0;const original=JSONCursor.prototype.value;JSONCursor.prototype.value=async function(...args){parses++;return original.apply(this,args);};
    let events;try{events=await collect(r.events({fromMs:n-1}));}finally{JSONCursor.prototype.value=original;await r.close();}
    assert.equal(events.length,1);assert.equal(events[0].clipSequence,n);assert.equal(events[0].trackSequence,n);assert.equal(events[0].sourceSequence,legacy?n+9:n);assert.ok(parses<=130,`late seek parsed ${parses} values`);
  }
});
test('range index starts before equal-time groups across tracks',async t=>{
  const a=track('hands','a'),b=track('hands','b');const left=[event(a,0,1,1)],right=[];
  for(let i=1;i<=260;i++){left.push(event(a,10,i+1,2*i));right.push(event(b,10,i,2*i+1));}
  const r=await openRecording(await file(t,{...header(),tracks:[{...a,events:left},{...b,events:right}]}));t.after(()=>r.close());
  const events=await collect(r.events({fromMs:10}));assert.deepEqual(events.map(e=>e.clipSequence),Array.from({length:520},(_,i)=>i+2));
});
test('committed v2 reference retains provider version without rewriting bytes',async t=>{
  const root=process.env.XRB_CORE??fileURLToPath(new URL('../../../../',import.meta.url));
  const bytes=await fs.readFile(path.join(root,'openspec/changes/archive/2026-12-10-hand-recorder-capture-library/reference/recording-example.json'));
  const raw=await file(t,bytes.toString('utf8')),r=await openRecording(raw);assert.equal(r.tracks[0].source.providerVersion,'1.0.0');await r.close();assert.deepEqual(await fs.readFile(raw),bytes);
});

test('single reader merges per-track streams and projects without changing clip order/duration', async t => {
  const h = track(), m = track('mouse'), k = track('keyboard');
  const raw = await file(t,{...header(),tracks:[{...k,events:[event(k,20,1,3)]},{...h,events:[event(h,0,1,1)]},{...m,events:[event(m,0,1,2)]}]});
  const r = await openRecording(raw); t.after(() => r.close());
  assert.deepEqual((await collect(r.events())).map(e=>e.clipSequence),[1,2,3]);
  assert.deepEqual((await collect(r.events({trackIds:['mouse']}))).map(e=>e.clipSequence),[2]);
  assert.equal(r.header.durationMs,1000); assert.equal(r.stats.maxDecodedPayloads,2); assert.equal(r.stats.frontierCount,3);
  assert.deepEqual(await r.checkpoint('mouse',300),{offsetMs:0,state:{known:false}});
});
test('timing-only frontiers follow each admitted merge, equal-time group and range without retained payloads', async t => {
  const h = track(), m = track('mouse'), empty = track('keyboard');
  const r = await openRecording(await file(t, { ...header(), tracks: [
    { ...h, events: [event(h, 0, 1, 1), event(h, 16, 2, 5)] },
    { ...m, events: [event(m, 0, 1, 2), event(m, 4, 2, 3), event(m, 8, 3, 4)] },
    { ...empty, events: [] },
  ] }));
  t.after(() => r.close());
  const values = [], snapshots = [];
  for await (const e of r.events()) { values.push(e.clipSequence); snapshots.push(r.frontiers()); }
  assert.deepEqual(values, [1,2,3,4,5]);
  assert.deepEqual(snapshots, [{ hands: 0, mouse: 0 }, { hands: 16, mouse: 0 }, { hands: 16, mouse: 4 }, { hands: 16, mouse: 8 }, { hands: 16 }]);
  assert.ok(snapshots.every(s => Object.isFrozen(s) && Object.values(s).every(Number.isFinite)));
  assert.deepEqual(r.frontiers(), {}, 'end clears only the current snapshot, not callers\' owned snapshots');
  const range = r.events({ fromMs: 4, toMs: 16 })[Symbol.asyncIterator]();
  assert.equal((await range.next()).value.offsetMs, 4); assert.deepEqual(r.frontiers(), { mouse: 4 }, 'Out is half open');
  await assert.rejects(r.checkpoint('mouse', 4), /./, 'one iterator still owns the reader');
  await range.return(); assert.deepEqual(r.frontiers(), {});
  for await (const e of r.events({ trackIds: ['hands'], fromMs: 16 })) { assert.equal(e.offsetMs, 16); assert.deepEqual(r.frontiers(), { hands: 16 }); }
  assert.equal(r.stats.maxDecodedPayloads, 2); assert.equal(r.stats.frontierCount, 3);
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
test('an event whose pretty size is just over its track bound is refused, and one at the bound is accepted, when the ceiling cannot vouch for it', async t => {
  const build = bound => { const k = { ...track('keyboard'), bounds: { eventBytes: bound, stateItems: 256, textBytes: 65536 } }; return { k, e: event(k, 0, 1, 1) }; };
  const { e: probe } = build(131072); probe.data.text = 'a'.repeat(2000);
  const exact = Buffer.byteLength(rawJSON(probe)); // the ceiling of 6 bytes a character is far above this, so only the exact walk decides
  for (const [bound, accepted] of [[exact, true], [exact - 1, false]]) {
    const { k, e } = build(bound); e.data.text = 'a'.repeat(2000);
    // Written compact so its own bytes stay under the bound and only the pretty-size measure can refuse it.
    const raw = await file(t, JSON.stringify({ ...header(), tracks: [{ ...k, events: [e] }] }));
    if (accepted) { const r = await openRecording(raw); t.after(() => r.close()); assert.equal(r.stats.events, 1); }
    else await assert.rejects(openRecording(raw), /bound|unsupported structure/i);
  }
});
