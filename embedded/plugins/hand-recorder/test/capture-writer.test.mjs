import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCaptureWriter } from '../capture-writer.mjs';
import { openRecording } from '../input-reader.mjs';
import { recoverCapture } from '../capture-recovery.mjs';
import { RecordingLibrary } from '../library.mjs';
import { writeAll } from '../input-json.mjs';
import { rawJSON } from '../format.mjs';
import { track,event,scratch } from './storage-fixtures.mjs';
const candidate=e=>{const{clipSequence,...c}=e;return c;};
const all=async r=>{const out=[];for await(const e of r.events())out.push(e);return out;};

test('oversized rejection has bounded allocation; full admission and excessive tracks are checked before copying',async t=>{
  const child=spawn(process.execPath,['--expose-gc',fileURLToPath(new URL('./admission-bounds.fixture.mjs',import.meta.url)),await scratch(t)],{stdio:['ignore','pipe','pipe']});let output='',errors='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>errors+=b);assert.equal(await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);}),0,errors);console.log(output.trim());
  for(const limits of [{queueRecords:1},{events:1},{queueBytes:16}]){
    const w=await createCaptureWriter(await scratch(t),{tracks:[track()],limits});if(!limits.queueBytes)assert.equal(w.enqueue(candidate(event(track())),1),true);
    const next=candidate(event(track(),1,2));let accessed=false;Object.defineProperty(next,'data',{enumerable:true,get(){accessed=true;throw new Error('must not inspect exhausted input');}});
    assert.equal(w.enqueue(next,2),false);assert.equal(accessed,false);assert.equal(w.status.terminal.reason,'capture-overflow');await w.abandon();
  }
  const tracks=Array(17).fill(null);let accessed=false;Object.defineProperty(tracks,0,{get(){accessed=true;throw new Error('must not copy excessive tracks');}});
  await assert.rejects(createCaptureWriter(await scratch(t),{tracks}));assert.equal(accessed,false);
  await assert.rejects(createCaptureWriter(await scratch(t),{tracks:[track()],createdUtc:'x'.repeat(16*1024*1024)}));
});

test('orphan sidecars refuse before raw publication, even with plausible matching duration',async t=>{
  for(const duration of [600,1]){
    const home=await scratch(t),w=await createCaptureWriter(home,{tracks:[track()]});w.enqueue(candidate(event(track())),1);const files=new RecordingLibrary(home).paths(w.id);
    const foreign=JSON.stringify({version:1,id:w.id,name:'FOREIGN',duration,in:0,out:duration,createdUtc:'2026-12-11T12:00:00.000Z'});await fs.writeFile(files.meta,foreign);
    await assert.rejects(w.finish(1000),/metadata conflict/);await assert.rejects(fs.access(files.json),{code:'ENOENT'});await assert.rejects(new RecordingLibrary(home).entry(w.id),{code:'ENOENT'},'a foreign sidecar does not make the capture visible');assert.equal(await fs.readFile(files.meta,'utf8'),foreign);
  }
});

test('watermark merges delayed sources, stable ties and finish publishes once',async t=>{
  const home=await scratch(t),h=track(),m=track('mouse'); const w=await createCaptureWriter(home,{tracks:[h,m]});
  assert.ok(w.enqueue(candidate(event(m,20)),1)); assert.ok(w.enqueue(candidate(event(h,0)),2)); assert.ok(w.enqueue(candidate(event(h,20,2)),3));
  assert.deepEqual(await new RecordingLibrary(home).list(),[]); await w.advanceWatermark(100);
  const a=w.finish(1000),b=w.finish(500); assert.equal(a,b);const saved=await a;assert.equal(saved.duration,1);assert.equal((await new RecordingLibrary(home).list()).length,1);
  const r=await openRecording(path.join(home,'recordings',w.id+'.xrtake'));assert.deepEqual((await all(r)).map(e=>[e.trackId,e.clipSequence]),[['hands',1],['mouse',2],['hands',3]]);await r.close();
});
test('late event and queue/count/byte overflow produce explicit prefix, never silent thinning',async t=>{
  const h=track(),m=track('mouse');const home=await scratch(t),w=await createCaptureWriter(home,{tracks:[h,m]});w.enqueue(candidate(event(h)),1);await w.advanceWatermark(100);assert.equal(w.enqueue(candidate(event(m,50)),2),false);const saved=await w.finish(1000);assert.equal(saved.duration,.05);const r=await openRecording(path.join(home,'recordings',w.id+'.xrtake'));assert.equal(r.header.complete,false);assert.equal(r.header.integrity.reason,'late-event');await r.close();
  for(const limits of [{queueRecords:1},{events:1},{queueBytes:1200},{bytes:13000}]){
    const w=await createCaptureWriter(await scratch(t),{tracks:[h],limits});let seq=1;while(w.enqueue(candidate(event(h,seq,seq)),seq)&&seq<100)seq++;assert.equal(w.status.terminal.reason,'capture-overflow');assert.ok(w.status.peakBytes<=8*1024*1024);await w.abandon();
  }
});
test('1000-Hz movement remains bounded and 255-hand event sizing is measured',async t=>{
  const home=await scratch(t),m=track('mouse'),w=await createCaptureWriter(home,{tracks:[m]});
  for(let i=1;i<=1000;i++){assert.ok(w.enqueue(candidate(event(m,i,i)),i));if(i%100===0)await w.advanceWatermark(i);}
  const measurements=w.status;await w.finish(1001);assert.equal(measurements.peakRecords,100);assert.ok(measurements.peakBytes<8*1024*1024);
  const h=track(),large=event(h); const vector=[-0,0.125,-0.25];large.data.sample.frame.hands=Array.from({length:255},(_,id)=>({id,handedness:0,grabbing:false,pinch:[false,false,false,false],keypoints:Array.from({length:21},()=>vector),scores:Array(21).fill(.5),pinchPositions:Array.from({length:4},()=>vector),grabPosition:vector,palm:Array.from({length:4},()=>vector)}));
  const encoded=Buffer.byteLength(rawJSON(large));assert.ok(encoded<=h.bounds.eventBytes);const wh=await createCaptureWriter(await scratch(t),{tracks:[h]});assert.ok(wh.enqueue(candidate(large),1));await wh.finish(10);
  console.log(JSON.stringify({fixture:'synthetic-storage',mouseHz:1000,peakRecords:measurements.peakRecords,peakEncodedQueueBytes:measurements.peakBytes,maxHandEncodedBytes:encoded}));
});
test('short writes are retried; zero writes fail; foreign UUID bytes never overwritten',async t=>{
  let result='';await writeAll({async write(b,at,n){const size=Math.min(n,2);result+=b.subarray(at,at+size).toString();return{bytesWritten:size};}},Buffer.from('abcdef'));assert.equal(result,'abcdef');await assert.rejects(writeAll({async write(){return{bytesWritten:0};}},Buffer.from('a')));
  const home=await scratch(t),h=track(),w=await createCaptureWriter(home,{tracks:[h]});await w.abandon();const id='22222222-2222-4222-8222-222222222222',raw=path.join(home,'recordings',id+'.json');await fs.writeFile(raw,'foreign');await assert.rejects(createCaptureWriter(home,{tracks:[h],id}),/already exists/);assert.equal(await fs.readFile(raw,'utf8'),'foreign');assert.deepEqual(await new RecordingLibrary(home).list(),[]);
  const late=await createCaptureWriter(home,{tracks:[h]});late.enqueue(candidate(event(h)),1);const mine=new RecordingLibrary(home).paths(late.id).json;await fs.writeFile(mine,'foreign');await assert.rejects(late.finish(1000),/already exists/);assert.equal(await fs.readFile(mine,'utf8'),'foreign');assert.deepEqual(await new RecordingLibrary(home).list(),[],'a UUID taken after the capture began is never overwritten or listed');
});
test('writeAll retries short writes at the position it was given and fails on a write of nothing',async()=>{
  const seen=[];await writeAll({async write(b,at,n,position){const size=Math.min(n,3);seen.push([at,position]);return{bytesWritten:size};}},Buffer.from('abcdefg'),100);assert.deepEqual(seen,[[0,100],[3,103],[6,106]]);
  await assert.rejects(writeAll({async write(){return{bytesWritten:0};}},Buffer.from('a'),5),/Short storage write/);
});
test('maximum active duration, idle takes, descriptor isolation and disk errors are explicit',async t=>{
  const h=track(),home=await scratch(t),w=await createCaptureWriter(home,{tracks:[h],maxDurationSeconds:600});h.trackId='changed-after-arm';assert.ok(w.enqueue(candidate(event(track())),1));const entry=await w.finish(600000);assert.equal(entry.duration,600);
  const idle=await createCaptureWriter(await scratch(t),{tracks:[track('keyboard')]});assert.equal((await idle.finish(5000)).duration,5);
  await assert.rejects(writeAll({async write(){throw Object.assign(new Error('storage capacity exhausted'),{code:'ENOSPC'});}},Buffer.from('x')),{code:'ENOSPC'});
});

test('finish joins an in-flight checkpoint before sealing and bounds pending controls',async t=>{
  const w=await createCaptureWriter(await scratch(t),{tracks:[track()]});w.enqueue(candidate(event(track())),1);const cp=w.checkpoint(100);assert.throws(()=>w.checkpoint(101));const save=w.finish(1000);await cp;assert.equal((await save).duration,1);assert.deepEqual((await fs.readdir(path.dirname(w.file))).filter(n=>n.includes('partial')),[],'the take is its own journal');
});

test('storage errors retain journals and passive discovery does not recover',async t=>{
  const home=await scratch(t),h=track(),w=await createCaptureWriter(home,{tracks:[h]});w.enqueue(candidate(event(h)),1);await w.checkpoint(100);await fs.writeFile(path.join(home,'recordings','.library.lock'),'foreign-owner');await assert.rejects(w.finish(1000));assert.deepEqual(await new RecordingLibrary(home).list(),[]);assert.equal(await fs.readFile(path.join(home,'recordings','.library.lock'),'utf8'),'foreign-owner');
  // The whole finished file is kept, sealed and closed and no longer noted as held, so that recovery publishes exactly it.
  const kept=await openRecording(w.file);assert.equal(kept.stats.sealed,true);assert.equal(kept.header.complete,true);assert.equal(kept.stats.events,1);const hash=kept.hash;await kept.close();
  assert.equal(await fs.lstat(w.file+'.owner').then(()=>true,()=>false),false);
  await fs.rm(path.join(home,'recordings','.library.lock'));const entry=await recoverCapture(home,w.id);assert.equal(entry.sha256,hash);
});
