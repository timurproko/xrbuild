import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { pathToFileURL,fileURLToPath } from 'node:url';
import { recoverCapture } from '../capture-recovery.mjs';
import { openRecording } from '../input-reader.mjs';
import { createCaptureWriter } from '../capture-writer.mjs';
import { playbackNormalizer } from '../playback-normalize.mjs';
import { RecordingPlayback } from '../playback.mjs';
import { RecordingLibrary } from '../library.mjs';
import { captureFixture,flush,pointer,mouseTarget } from './mouse-capture.fixture.mjs';
const apiFile=process.env.XRB_PLUGIN_API;
const pointers=s=>s.events.filter(e=>['move','down','up','wheel','lost-capture'].includes(e.data.type));
async function saved(t,f){const s=await f.read();t.after(()=>s.reader.close());return s;}

test('Mouse registration captures original dispatch mapping, buttons/wheel/boundaries and drops deferred records',async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit();await flush();
  f.emit({type:'text',text:'synthetic only'}, {inputKind:'keyboard'});await flush();
  for(const d of [pointer('down'),pointer('wheel',{buttons:1,wheel:{x:.5,y:1.25,z:0,unit:'pixel'}}),pointer('up'),pointer('lost-capture'),{type:'focus',focused:false},{type:'cancel',reason:'capture-lost'}]){f.advance(1);f.emit(d);await flush();}
  f.advance(10);await f.capture.finish();const s=await saved(t,f);
  assert.deepEqual(s.tracks.map(t=>t.kind),['mouse']);assert.equal(s.tracks[0].capture.stage,'accepted-app-input');assert.equal(s.tracks[0].source.id,'approved');assert.equal(s.tracks[0].source.trackEpoch,'doc');assert.deepEqual(s.tracks[0].initialState,{known:false});
  assert.deepEqual(pointers(s).map(e=>e.sourceSequence),[1,2,3,4,5]);assert.deepEqual(pointers(s).map(e=>e.offsetMs),[10,11,12,13,14]);assert.equal(pointers(s)[0].clocks.publishMs,110);assert.equal(pointers(s)[0].clocks.captureMs,77);assert.equal(pointers(s)[0].clocks.arrivalMs,1010);
  assert.ok(s.events.some(e=>e.data.type==='cancel'&&e.data.reason==='capture-lost'));assert.equal(JSON.stringify(s).includes('synthetic only'),false);assert.equal(f.releases,1);assert.equal(f.handles,0);
});
test('source and run replacements, unavailable digital controls and absent Hands cannot become eligible',async t=>{
  const f=await captureFixture(t,{kinds:['hands','mouse']});
  for(const patch of [{captureReady:false},{runEpoch:'old'},{targetId:'foreign'}]){const before={...f.source};Object.assign(f.source,patch);f.broadcast();await assert.rejects(f.start());Object.assign(f.source,before);}
  f.hand.eligible=false;await assert.rejects(f.start(),/fresh/);f.hand.eligible=true;
  f.target={...f.target,deliveredSources:[f.source,{...f.source,sourceId:'competitor',surfaceId:'foreign'}]};await assert.rejects(f.start(),/single/);
  assert.equal(f.reservations,0);
});
test('replacement during asynchronous writer construction abandons the old take with verified cleanup',async t=>{
  let release,entered;const started=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);
  const f=await captureFixture(t,{createWriter:async(...args)=>{const writer=await createCaptureWriter(...args);entered();await gate;return writer;}});
  const pending=f.start();await started;f.source.documentEpoch='next';f.broadcast();release();await assert.rejects(pending,/changed while arming/);assert.equal(f.releases,1);assert.equal(f.handles,0);
});
test('both uncertain edges exclude time and data, exclusive applied sequence equality never backfills',async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit();await flush();f.advance(10);f.intent(true);
  f.advance(30);f.emit(pointer('down'));await flush();f.applied(true);f.advance(60000);
  assert.equal(f.capture.status().take.elapsedMs,20);assert.equal(f.capture.status().phase,'recording');
  f.intent(false);f.advance(30);f.emit(pointer('down'));await flush();f.applied(false);f.advance(10);f.emit(pointer());await flush();f.advance(10);await f.capture.finish();
  const s=await saved(t,f);assert.equal(s.header.durationMs,40);assert.deepEqual(pointers(s).map(e=>e.sourceSequence),[1,4]);assert.deepEqual(pointers(s).map(e=>e.offsetMs),[10,30]);assert.equal(s.events.filter(e=>e.data.type==='clock-segment').length,2);
});
for(const delta of [-1,0,1])test(`mapped publication at pause frontier ${delta} obeys the half-open time/sequence fence`,async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit();await flush();f.advance(10);f.intent(true);
  // Late physical evidence after intent has an excluded document sequence even if its dispatch clock precedes the edge.
  f.emit(pointer(),{dispatch:120+delta});await flush();f.applied(true);await f.capture.finish();const s=await saved(t,f);assert.deepEqual(pointers(s).map(e=>e.sourceSequence),[1]);
});
test('event uncertainty overlapping either edge is excluded and state remains honest',async t=>{
  const f=await captureFixture(t);await f.start();f.advance(1);f.emit(pointer(),{uncertaintyMs:2});await flush();f.advance(9);f.emit();await flush();f.advance(10);f.intent(true);f.applied(true);f.advance(100);f.intent(false);f.applied(false);f.advance(1);f.emit(pointer(),{uncertaintyMs:2});await flush();f.advance(10);await f.capture.finish();const s=await saved(t,f);assert.deepEqual(pointers(s).map(e=>e.sourceSequence),[2]);
});
test('a mixed take excludes the document Resume clock uncertainty from Hands and active time too',async t=>{
  const f=await captureFixture(t,{kinds:['hands','mouse']});f.source.documentClock.uncertaintyMs=2;f.broadcast();await f.start();f.advance(10);f.handEvent();await flush();f.advance(10);f.intent(true);f.applied(true);f.advance(100);f.intent(false);f.applied(false);
  f.advance(1);f.handEvent();await flush();f.advance(4);f.handEvent();await flush();f.advance(5);await f.capture.finish();const s=await saved(t,f);
  assert.equal(s.header.durationMs,28);assert.deepEqual(s.events.filter(e=>e.data.type==='publication').map(e=>[e.sourceSequence,e.offsetMs]),[[1,10],[3,23]]);
});
test('idle Mouse reaches active Max once and has no fabricated physical input',async t=>{
  const f=await captureFixture(t);await f.start();f.advance(5000);const a=f.capture.finish(),b=f.capture.finish();assert.equal(a,b);await a;
  const s=await saved(t,f);assert.equal(s.header.durationMs,5000);assert.equal(pointers(s).length,0);assert.equal(f.finishes,1);assert.equal(f.reservations,1);assert.equal(f.releases,1);
});
test('unconfirmed edge and source retirement finish verified prefixes, never reattach',async t=>{
  for(const cause of ['control','terminal','replacement'])await t.test(cause,async t=>{
    const f=await captureFixture(t);await f.start();f.advance(10);f.emit();await flush();f.advance(10);
    if(cause==='control'){f.intent(true);f.advance(5000);}else if(cause==='terminal')f.terminal();else {f.source.documentEpoch='replacement';f.broadcast();}
    await flush();await f.capture.finish();const s=await saved(t,f);assert.equal(s.header.complete,false);assert.equal(f.releases,1);assert.equal(f.finishes,1);assert.equal(f.handles,0);assert.equal(pointers(s).length,1);
  });
});
test('mixed Mouse and Hands have separate files/track arrays, one timeline and deterministic equal-time order',async t=>{
  const f=await captureFixture(t,{kinds:['hands','mouse']});await f.start();f.advance(10);f.emit();await flush();f.handEvent();await flush();f.advance(10);await f.capture.finish();
  const s=await saved(t,f);assert.deepEqual(s.tracks.map(t=>t.kind),['hands','mouse']);assert.deepEqual(s.events.filter(e=>e.origin==='physical').map(e=>[e.trackId,e.offsetMs]),[['mouse-1',10],['hands-0',10]]);assert.ok(s.events.every((e,i)=>e.clipSequence===i+1));assert.equal(f.reservations,1);assert.equal(f.finishes,1);
});
test('capture admission bounds stop high-rate Mouse without dropping a later release or duplicating save',async t=>{
  const f=await captureFixture(t,{createWriter:(home,options)=>createCaptureWriter(home,{...options,limits:{queueRecords:8}})});await f.start();
  for(let i=0;i<20&&f.capture.status().phase==='recording';i++){f.advance(10);f.emit(pointer(i===0?'down':'move',{buttons:1}));await flush();}
  await f.capture.finish();const s=await saved(t,f);assert.equal(s.header.integrity.reason,'capture-overflow');assert.ok(s.events.length<=8);assert.equal(f.releases,1);assert.equal(f.capture.status().saveSerial,1);
});
test('actual capture-created mixed journals survive abrupt child exit and torn tail as one verified prefix',async t=>{
  const child=spawn(process.execPath,[fileURLToPath(new URL('./mouse-crash.fixture.mjs',import.meta.url))],{stdio:['ignore','pipe','pipe']});let output='',errors='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>errors+=b);
  t.after(()=>{if(child.exitCode===null)child.kill();});
  assert.equal(await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);}),0,errors);const {home,id}=JSON.parse(output);t.after(()=>fs.rm(home,{recursive:true,force:true,maxRetries:5}));
  const journal=path.join(home,'recordings','.partial-'+id,'track-1.journal');await fs.appendFile(journal,'unsynced torn tail');const entry=await recoverCapture(home,id);assert.deepEqual(entry.kinds,['hands','mouse']);assert.equal(entry.duration,.25);assert.equal((await recoverCapture(home,id)).id,id);
  const reader=await openRecording(path.join(home,'recordings',id+'.json'));try{const events=[];for await(const e of reader.events())events.push(e);assert.equal(reader.header.complete,false);assert.equal(reader.header.integrity.reason,'recovered-prefix');assert.deepEqual(events.filter(e=>e.origin==='physical').map(e=>e.trackId),['mouse-1','hands-0']);}finally{await reader.close();}
  const library=new RecordingLibrary(home);let renamed=await library.edit('rename',{...entry,name:'Recovered fixture'});renamed=await library.edit('range',{...renamed,in:.01,out:.09});assert.deepEqual(renamed.kinds,['hands','mouse']);assert.equal((await library.list()).length,1);
});
const rejected=[
  ['unsupported-pointer',pointer('move',{pointerId:2})],['unsupported-wheel-unit',pointer('wheel',{wheel:{x:0,y:1,z:0,unit:'line'}})],['unsupported-wheel-z',pointer('wheel',{wheel:{x:0,y:1,z:1,unit:'pixel'}})],
  ['unrepresentable-buttons',pointer('down',{buttons:0})],['unrepresentable-modifiers',pointer('down',{button:3,buttons:8,modifiers:16})],['unrepresentable-modifiers',pointer('wheel',{modifiers:16,wheel:{x:.5,y:0,z:0,unit:'pixel'}})],
];
for(const [reason,data]of rejected)test(`capture rejects ${reason} before persisting the event`,async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit();await flush();f.advance(10);f.emit(data);await flush();await f.capture.finish();const s=await saved(t,f);assert.equal(s.header.integrity.reason,reason);assert.equal(s.header.durationMs,20);assert.equal(pointers(s).length,1);
});
test('bounded Mouse checkpoints retain held state and become unknown across uncertainty',async t=>{
  const f=await captureFixture(t);await f.start();f.advance(10);f.emit(pointer('down'));await flush();f.advance(750);await flush();
  f.intent(true);f.applied(true);f.advance(100);f.intent(false);f.applied(false);f.advance(1);f.emit();await flush();f.advance(10);await f.capture.finish();const s=await saved(t,f);
  const checkpoints=s.events.filter(e=>e.data.type==='checkpoint');assert.ok(checkpoints.some(e=>e.data.state.known&&e.data.state.held.includes('button:0')));assert.ok(checkpoints.filter(e=>e.offsetMs>=760).some(e=>!e.data.state.known));
});
test('capture-created mixed clip passes the sole reader, Mouse normalizer and scheduler preflight', {skip:!apiFile},async t=>{
  const api=await import(pathToFileURL(apiFile).href),f=await captureFixture(t,{kinds:['hands','mouse']});await f.start();f.advance(10);f.emit();await flush();f.advance(10);f.emit(pointer('wheel',{wheel:{x:.5,y:-1.25,z:0,unit:'pixel'}}));await flush();f.advance(10);await f.capture.finish();const s=await saved(t,f),bridge=playbackNormalizer(api,s.reader,mouseTarget);
  assert.deepEqual(bridge.admitted,['mouse-1']);assert.deepEqual(bridge.unsupported,['hands-0']);for(const e of s.events.filter(e=>e.trackId==='mouse-1'))bridge.event(e);
  await s.reader.close();let state,adopts=0;const controls=[];
  const capability={async adopt(request){adopts++;return state={...request,leaseId:'lease',timelineEpoch:1,revision:1,phase:'reconstructing',paused:true,consumedSequence:0,commandId:0};},state:()=>state,async send(r){return state={...state,consumedSequence:r.deliverySequence,revision:state.revision+1};},async control(r){controls.push(r);return state={...state,commandId:r.commandId,revision:state.revision+1,phase:r.action==='release'?'realtime':'paused'};}};
  const library=new RecordingLibrary(f.home),player=new RecordingPlayback({api,library,capability,currentTarget:()=>mouseTarget,openRecording:async file=>(await import('../input-reader.mjs')).openRecording(file)});t.after(()=>player.close());
  const entry=await library.entry(f.capture.status().latestSavedId);await player.dispatch('select',entry);await player.dispatch('play',entry);assert.equal(adopts,1);assert.ok(controls.some(c=>c.action==='reconstructionComplete'));await player.dispatch('stop');
});
