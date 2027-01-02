import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCaptureWriter } from './legacy-json-writer.mjs';
import { recoverCapture } from '../capture-recovery.mjs';
import { RecordingLibrary } from '../library.mjs';
import { openRecording } from '../input-reader.mjs';
import { assembleAndPublish } from '../capture-publish.mjs';
import { boundedJSON,atomicJSON,appendRecord } from '../capture-journal.mjs';
import { track,event,scratch,roundedFileIds,exitStorage } from './storage-fixtures.mjs';
import { main } from '../recover.mjs';
const candidate=e=>{const{clipSequence,...c}=e;return c;};
async function child(home,phase){const p=spawn(process.execPath,[fileURLToPath(new URL('./capture-crash.fixture.mjs',import.meta.url)),home,phase],{stdio:['ignore','pipe','pipe']});let error='';p.stderr.on('data',b=>error+=b);const code=await new Promise((resolve,reject)=>{p.once('error',reject);p.once('exit',resolve);});assert.equal(code,0,error);return(await fs.readFile(path.join(home,'take-id'),'utf8')).trim();}
async function manifest(dir){return(await boundedJSON(path.join(dir,'manifest.json'))).value;}

test('schema-invalid checksummed tails never cross the verified per-track byte frontier',async t=>{
  const home=await scratch(t),h=track(),m=track('mouse'),w=await createCaptureWriter(home,{tracks:[m,h]});
  w.enqueue(candidate(event(h)),1);w.enqueue(candidate(event(m,10,1)),2);await w.checkpoint(100);await w.abandon();
  const j=await fs.open(path.join(w.dir,'track-1.journal'),'a');const invalid=event(h,0,2,1);const added=await appendRecord(j,invalid);await j.close();
  const before=await manifest(w.dir);before.checkpoint.sizes[1]+=added;before.checkpoint.clipSequence=3;await atomicJSON(path.join(w.dir,'manifest.json'),before);
  const saved=await recoverCapture(home,w.id);assert.equal(saved.id,w.id);const r=await openRecording(path.join(home,'recordings',w.id+'.json'));const events=[];for await(const e of r.events())events.push(e);await r.close();
  assert.deepEqual(events.map(e=>e.clipSequence),[1,2]);assert.equal((await recoverCapture(home,w.id)).id,w.id);
  assert.equal((await fs.stat(path.join(w.dir,'track-1.journal'))).size,before.checkpoint.sizes[1]);
});

test('reconciliation checks immutable metadata while retaining legitimate name/range edits',async t=>{
  for(const corrupt of [false,true]){
    const home=await scratch(t),id=await child(home,'metadata-published'),library=new RecordingLibrary(home),dir=path.join(home,'recordings','.partial-'+id);
    let entry=await library.entry(id);entry=await library.edit('rename',{id,revision:entry.revision,name:'Renamed take'});entry=await library.edit('range',{id,revision:entry.revision,in:.1,out:.9});
    const m=await manifest(dir);
    if(corrupt){const value=JSON.parse(await fs.readFile(library.paths(id).meta,'utf8'));value.duration=600;await fs.writeFile(library.paths(id).meta,JSON.stringify(value));
      await assert.rejects(recoverCapture(home,id),/metadata conflict/);await assert.rejects(assembleAndPublish(home,dir,m),/metadata conflict/);
    }else{const recovered=await recoverCapture(home,id);assert.equal(recovered.name,'Renamed take');assert.equal(recovered.in,.1);assert.equal(recovered.out,.9);const retried=await assembleAndPublish(home,dir,m);assert.equal(retried.revision,recovered.revision);}
  }
});

test('real child exit recovers only checkpointed prefix, explicitly, exactly once',async t=>{
  const home=await scratch(t),id=await child(home,'checkpoint');assert.deepEqual(await new RecordingLibrary(home).list(),[]);
  const result=await recoverCapture(home,id);assert.equal(result.duration,.1);const again=await recoverCapture(home,id);assert.equal(again.id,id);assert.equal((await new RecordingLibrary(home).list()).length,1);
  const r=await openRecording(path.join(home,'recordings',id+'.json'));assert.equal(r.header.complete,false);assert.equal(r.header.integrity.reason,'recovered-prefix');await r.close();
  assert.ok((await fs.stat(path.join(home,'recordings','.partial-'+id,'track-0.journal'))).size>0);
});
test('torn/checksum-invalid durable tail trims global prefix; unsynced tail is ignored',async t=>{
  for(const damage of ['truncate','checksum','extra']){
    const home=await scratch(t),h=track(),w=await createCaptureWriter(home,{tracks:[h]});w.enqueue(candidate(event(h)),1);w.enqueue(candidate(event(h,150,2)),2);await w.checkpoint(200);await w.abandon();const journal=path.join(w.dir,'track-0.journal');
    if(damage==='truncate'){const s=await fs.stat(journal);await fs.truncate(journal,s.size-20);}else if(damage==='checksum'){const bytes=await fs.readFile(journal);bytes[bytes.length-2]=bytes[bytes.length-2]===97?98:97;await fs.writeFile(journal,bytes);}else await fs.appendFile(journal,'uncommitted torn tail');
    const result=await recoverCapture(home,w.id);assert.equal(result.duration,damage==='extra'?0.2:0.000001);
    const r=await openRecording(path.join(home,'recordings',w.id+'.json'));let n=0;for await(const e of r.events()){void e;n++;}assert.equal(n,damage==='extra'?2:1);await r.close();
  }
});
test('raw-before-meta resumes original immutable publication; metadata-before-cleanup is read-only',async t=>{
  for(const phase of ['raw-before-meta','metadata-published']){
    const home=await scratch(t),id=await child(home,phase),raw=path.join(home,'recordings',id+'.json'),before=await fs.readFile(raw);
    await recoverCapture(home,id);await recoverCapture(home,id);assert.deepEqual(await fs.readFile(raw),before);assert.equal((await new RecordingLibrary(home).list()).length,1);
  }
});
test('live/reused PID, unknown owner, foreign locks and changed generation refuse',async t=>{
  const home=await scratch(t),w=await createCaptureWriter(home,{tracks:[track()]});await w.checkpoint(100);await assert.rejects(recoverCapture(home,w.id),/alive/);
  const m=await manifest(w.dir);m.owner.startedAt='different-process-incarnation';await atomicJSON(path.join(w.dir,'manifest.json'),m);await atomicJSON(path.join(w.dir,'owner.json'),{generation:m.generation,...m.owner});await assert.rejects(recoverCapture(home,w.id,{offlineGeneration:m.generation}),/alive/);
  // Restore before the real owner releases its take.
  await w.abandon();await fs.writeFile(path.join(w.dir,'.recovery.lock'),'foreign');await assert.rejects(recoverCapture(home,w.id));assert.equal(await fs.readFile(path.join(w.dir,'.recovery.lock'),'utf8'),'foreign');await fs.unlink(path.join(w.dir,'.recovery.lock'));
  const unknown=await manifest(w.dir);unknown.released=false;unknown.owner.host='different-host';unknown.owner.pid=999999;await atomicJSON(path.join(w.dir,'manifest.json'),unknown);await assert.rejects(recoverCapture(home,w.id),/unverifiable/);await assert.rejects(recoverCapture(home,w.id,{offlineGeneration:'changed'}));
  const result=await recoverCapture(home,w.id,{offlineGeneration:unknown.generation});assert.equal(result.id,w.id);assert.ok((await manifest(w.dir)).recovery.confirmedGeneration);
});
test('explicit recovery releases legacy claims left by real process exits in recovery and journal cleanup', async t => {
  for (const phase of ['recover-journal', 'clean-journal']) {
    const home = await scratch(t), h = track(), library = new RecordingLibrary(home);
    let id;
    if (phase === 'recover-journal') {
      const writer = await createCaptureWriter(home, { tracks: [h] });
      writer.enqueue(candidate(event(h)), 1); await writer.checkpoint(100); await writer.abandon();
      id = writer.id;
    } else id = await child(home, 'metadata-published');
    const dir = path.join(library.root, '.partial-' + id), lock = path.join(dir, '.recovery.lock');
    const before = phase === 'clean-journal' ? await library.entry(id) : null;
    await exitStorage(home, phase, id);
    const note = await fs.readFile(lock, 'utf8');
    const ended = JSON.parse(note);
    assert.equal(ended.id, id);
    assert.equal(ended.owner.host, os.hostname());
    if (phase === 'recover-journal') {
      const generation = (await manifest(dir)).generation;
      for (const [bytes, reason] of [
        ['', /owner that cannot be checked/],
        [JSON.stringify({ ...ended, owner: { ...ended.owner, host: 'different-host' } }), /owner that cannot be checked/],
        [JSON.stringify({ ...ended, owner: { ...ended.owner, pid: process.pid } }), /busy/],
        [JSON.stringify({ ...ended, id: '00000000-0000-0000-0000-000000000000' }), /another take/],
      ]) {
        await fs.writeFile(lock, bytes);
        await assert.rejects(recoverCapture(home, id, { offlineGeneration: generation }), reason);
        assert.equal(await fs.readFile(lock, 'utf8'), bytes);
      }
      await fs.writeFile(lock, note);
    }
    const item = await recoverCapture(home, id);
    assert.equal(item.id, id);
    if (before) assert.deepEqual(item, before, 'a completed take is not republished');
    assert.deepEqual(await recoverCapture(home, id), item);
    assert.deepEqual((await library.list()).map(entry => entry.id), [id]);
    await assert.rejects(fs.access(lock), { code: 'ENOENT' });
  }
});

test('hardlinks, hash conflict, arbitrary paths and zero-duration prefixes refuse',async t=>{
  await assert.rejects(recoverCapture('unused','../outside'));await assert.rejects(main(['--home','unused','--id','../outside']));
  const home=await scratch(t),w=await createCaptureWriter(home,{tracks:[track()]});await w.abandon();await assert.rejects(recoverCapture(home,w.id),/No usable/);
  const home2=await scratch(t),w2=await createCaptureWriter(home2,{tracks:[track()]});await w2.checkpoint(100);await w2.abandon();await fs.link(path.join(w2.dir,'track-0.journal'),path.join(home2,'linked'));await assert.rejects(recoverCapture(home2,w2.id),/single-link/);
  const home3=await scratch(t),id=await child(home3,'raw-before-meta');await fs.appendFile(path.join(home3,'recordings',id+'.json'),' ');await assert.rejects(recoverCapture(home3,id),/hash conflict/);
  // A raw file with a second link and another file at the staging name: that file is not the raw's link and is left, even when the two files' 64-bit IDs read as the same number.
  const home4=await scratch(t),id4=await child(home4,'raw-before-meta'),dir4=path.join(home4,'recordings','.partial-'+id4),staging=path.join(dir4,'assembled.json');
  await fs.link(path.join(home4,'recordings',id4+'.json'),path.join(home4,'second-link'));await fs.writeFile(staging,'foreign');await roundedFileIds(t);
  await assert.rejects(assembleAndPublish(home4,dir4,await manifest(dir4)),/Foreign raw link/);assert.equal(await fs.readFile(staging,'utf8'),'foreign');
});
