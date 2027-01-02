import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { UUID } from './format.mjs';
import { demand, INPUT_LIMITS, progress, validateTrack, validateEvent, validateInputHeader } from './input-format.mjs';
import { ordinaryDirectory, regular } from './input-json.mjs';
import { boundedJSON, validateManifest, journalPath, journalRecord, JOURNAL_MAX } from './capture-journal.mjs';
import { assembleAndPublish, persistManifest } from './capture-publish.mjs';
import { openRecording } from './input-reader.mjs';
import { RecordingLibrary, handsPlace, LIBRARY_LOCK, deleteStages } from './library.mjs';
import { publishTake } from './capture-writer.mjs';
import { claimJournal, endedJournalClaim, endedLock, processIsAlive as alive } from './owner-lock.mjs';
async function prefix(dir,m) {
  const streams=[];let total=0;
  try {
    for(let i=0;i<m.tracks.length;i++){
      const file=journalPath(dir,i);await regular(file,JOURNAL_MAX);const h=await fs.open(file,'r');const stream={h,end:m.checkpoint.sizes[i],validEnd:0,at:0,head:null};streams.push(stream);const p=progress();
      try {while(stream.validEnd<stream.end){const record=await journalRecord(h,stream.validEnd,stream.end);validateEvent(m.tracks[i],record.event,p,m.maxDurationSeconds*1000);demand(++total<=INPUT_LIMITS.events);stream.validEnd=record.end;}}catch{ /* Only a checksum/schema-verified prefix survives. */ }
    }
    const verifiedSizes=streams.map(s=>s.validEnd);
    const advance=async s=>{if(s.at>=s.validEnd){s.head=null;return;}const r=await journalRecord(s.h,s.at,s.validEnd);s.head={clipSequence:r.event.clipSequence,offsetMs:r.event.offsetMs};s.at=r.end;};
    for(const s of streams)await advance(s);let sequence=0,offset=-1;
    for(;;){streams.sort((a,b)=>!a.head?1:!b.head?-1:a.head.clipSequence-b.head.clipSequence);const s=streams[0];if(!s?.head)break;const e=s.head;if(e.clipSequence!==sequence+1||e.offsetMs<offset)break;sequence=e.clipSequence;offset=e.offsetMs;await advance(s);}
    const intact=sequence===m.checkpoint.clipSequence&&streams.every(s=>s.validEnd===s.end);
    const durationMs=intact?m.checkpoint.durationMs:sequence>0?Math.min(m.checkpoint.durationMs,offset+0.001):0;
    return {durationMs,maxClipSequence:sequence,verifiedSizes};
  } finally {await Promise.all(streams.map(s=>s.h.close()));}
}
/**
 * A binary take is its own journal, so recovery only publishes what is already in the file. The file is opened once, and the
 * checks of who may still be writing it are made on that same opened file. While a writer holds a take it keeps an owner note
 * beside it, removed only once the file is sealed and verifiably closed: a take with the note is refused while its owner may be
 * alive or is on another computer, sealed or not; one without it that is sealed has no writer left, and one that is neither
 * sealed nor noted is judged by the owner in its head.
 */
async function recoverTake(library,files,id,offlineGeneration) {
  const pinned=await regular(files.take),marker=files.take+'.owner';
  // A note that is absent is no note; one that is there but unreadable or not a note is an owner that cannot be known.
  const readNote=async()=>{
    let found; try{found=await boundedJSON(marker);}catch(e){if(e.code==='ENOENT')return null;throw e;}
    const v=found.value; demand(v&&typeof v==='object'&&!Array.isArray(v)&&typeof v.id==='string'&&v.owner&&typeof v.owner==='object','Recording owner note is unreadable');
    return {value:v,hash:found.hash};
  };
  // Only the note that was read and judged is removed, and only while it is still that note.
  const dropNote=async read=>{if(!read)return;const now=await readNote().catch(()=>null);if(now&&now.hash===read.hash)await fs.rm(marker,{force:true});};
  const read=await readNote(),note=read?.value??null;
  const mayWrite=owner=>{
    if(owner.host===os.hostname())demand(!alive(owner.pid),'Recording owner is alive (including possible PID reuse)');
    else demand(offlineGeneration===id,'Owner is unverifiable; explicit offline generation required');
  };
  const meta=await fs.lstat(files.meta).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(meta){
    // A visible take is returned only when its metadata describes this very file, by the digest it was committed with.
    const entry=await library.entry(id);demand(entry.format==='xrtake'&&entry.sha256,'Published recording metadata conflict');
    const reader=await openRecording(files.take);
    try{demand(reader.header.id===id&&entry.createdUtc===reader.header.createdUtc&&entry.duration===reader.header.durationMs/1000&&entry.sha256===reader.hash,'Published recording metadata conflict');if(note){demand(note.id===id&&JSON.stringify(note.owner)===JSON.stringify(reader.origin.owner),'Recording owner note conflict');mayWrite(note.owner);}}finally{await reader.close();}
    await dropNote(read);
    return entry;
  }
  const authorize=async reader=>{
    demand(reader.header.id===id,'Recording ID conflict');
    const owner=reader.origin.owner;
    if(note){demand(note.id===id&&JSON.stringify(note.owner)===JSON.stringify(owner),'Recording owner note conflict');mayWrite(owner);return;}
    if(reader.stats.sealed)return;
    mayWrite(owner);
  };
  // At the metadata boundary the note must be exactly the one that was judged (or still none), and its owner still unable to write.
  const recheck=async seen=>{
    const now=await readNote();demand((now?.hash??null)===(read?.hash??null),'Recording owner changed during recovery');
    await authorize(seen);
  };
  const entry=await publishTake(library,files,{id,pinned,authorize,recheck});
  await dropNote(read);
  return entry;
}
/**
 * A process that ends inside an operation under the library lock leaves the lock behind, and every Save, edit and Play then refuses.
 * Explicit recovery of the take the lock names releases it, but only a lock held on this computer by a process that has ended: a
 * live lock, one held from another computer and one whose holder cannot be named or checked stay exactly as they are. Before the
 * lock goes, a metadata copy its holder staged for this take is removed: one already linked as the take's metadata, which completes
 * that link, and one never linked, which was never visible. Nothing else can be in that stage while the lock is held.
 */
async function releaseEndedLock(library,id) {
  const file=path.join(library.root,LIBRARY_LOCK);
  const lock=await endedLock(file,'Recording library',take=>{
    demand(take===id,`The recording library lock was left by an operation on recording ${take}; recover that recording to release it`);
  });
  if(!lock)return null;
  const names=await fs.readdir(library.root), result=await library.reconcileDelete(id,names,lock.value.deleteToken,lock.check);
  const staged=path.basename(library.paths(id).meta)+'.partial-';
  for(const name of names)if(name.startsWith(staged)){const copy=path.join(library.root,name),s=await fs.lstat(copy);demand(s.isFile()&&!s.isSymbolicLink(),'Staged recording metadata is not a file');await lock.check();await fs.unlink(copy);}
  await lock.release();
  return {result};
}
const missing=e=>{if(e.code==='ENOENT')return null;throw e;};
/** The library that holds `id`, including a Delete whose visible files are both gone. */
async function locate(home,id) {
  const places=typeof home==='string'?[handsPlace(home),home]:[home];
  let held=null;
  for(const place of places){
    const library=new RecordingLibrary(place);
    if(!await library.ensure())continue;
    for(const name of [id+'.xrtake',id+'.meta.json',id+'.json','.partial-'+id])if(await fs.lstat(path.join(library.root,name)).catch(missing))return place;
    const note=await boundedJSON(path.join(library.root,LIBRARY_LOCK),4096).catch(()=>null);
    if(note?.value?.id===id){
      if(deleteStages(id,await fs.readdir(library.root)).length)return place;
      held??=place;
    }
  }
  return held??places.at(-1);
}
export async function recoverCapture(home,id,{offlineGeneration=null}={}) {
  demand(typeof id==='string'&&UUID.test(id),'Recovery requires a UUID');
  home=await locate(home,id);
  const library=new RecordingLibrary(home);
  return library.serializeStillAndDelete(()=>recoverLockedPath(home,library,id,offlineGeneration));
}
async function recoverLockedPath(home,library,id,offlineGeneration) {
  const dir=path.join(library.root,'.partial-'+id);
  const released=await releaseEndedLock(library,id);
  if(released?.result?.deleted)return released.result;
  // The committed metadata names the file a take is in; without it a binary take is the one with no legacy journal beside it.
  const binary=library.paths(id),committed=await boundedJSON(binary.meta).then(r=>r.value,()=>null),exists=file=>fs.lstat(file).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;});
  if(committed?committed.format==='xrtake':await exists(binary.take)&&!await exists(dir))return recoverTake(library,binary,id,offlineGeneration);
  // An older saved take whose journal is gone has nothing left to publish once the lock its edit or Play left is released.
  if(released&&committed&&!await exists(dir))return library.entry(id);
  // Match Delete: serialize with stills first, take the library lock, then claim the journal.
  return library.locked(()=>recoverLegacy(home,library,id,dir,offlineGeneration,released?.result),false,id);
}
async function recoverLegacy(home,library,id,dir,offlineGeneration,reconciled) {
  await ordinaryDirectory(dir);
  const ended=await endedJournalClaim(dir,id);
  if(ended)await ended.release();
  if(reconciled)return reconciled;
  const manifestFile=path.join(dir,'manifest.json'),snapshot=await boundedJSON(manifestFile),m=validateManifest(snapshot.value,id);m.tracks.forEach(validateTrack);
  // Returning an already visible matching item is read-only, not owner takeover.
  const files=library.paths(id),meta=await fs.lstat(files.meta).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(meta){demand(m.final?.hash&&['raw-published','metadata-published'].includes(m.final.stage),'Unknown committed recording');const r=await openRecording(files.raw);try{demand(r.hash===m.final.hash,'Published recording hash conflict');}finally{await r.close();}const entry=await library.entry(id);demand(entry.duration===m.final.header.durationMs/1000&&entry.createdUtc===m.createdUtc,'Published recording metadata conflict');return entry;}
  const ownerFile=path.join(dir,'owner.json');let owner=null;
  try{owner=(await boundedJSON(ownerFile)).value;}catch(e){if(e.code!=='ENOENT')throw e;}
  if(m.released) demand(owner===null,'Released take still has an owner lock');
  else {
    if(owner) demand(owner.generation===m.generation&&owner.pid===m.owner.pid&&owner.startedAt===m.owner.startedAt&&owner.host===m.owner.host,'Owner identity conflict');
    const local=m.owner.host===os.hostname();
    if(local) demand(!alive(m.owner.pid),'Recording owner is alive (including possible PID reuse)');
    demand((local&&owner)||offlineGeneration===m.generation,'Owner is unverifiable; explicit offline generation required');
  }
  if(offlineGeneration!==null)demand(offlineGeneration===m.generation,'Offline generation changed');
  const claim=await claimJournal(dir,id);
  try{
    demand((await boundedJSON(manifestFile)).hash===snapshot.hash,'Manifest changed before recovery');
    if(owner){const now=(await boundedJSON(ownerFile)).value;demand(JSON.stringify(now)===JSON.stringify(owner),'Owner changed before recovery');}
    if(offlineGeneration)m.recovery={confirmedGeneration:offlineGeneration,confirmedUtc:new Date().toISOString()};
    const raw=await fs.lstat(files.raw).catch(e=>{if(e.code==='ENOENT')return null;throw e;});let maxClipSequence=Infinity;
    if(raw){demand(m.final?.hash,'Unowned raw file conflict');validateInputHeader(m.final.header);}
    else {
      const result=await prefix(dir,m);demand(result.durationMs>0,'No usable durable recording prefix');maxClipSequence=result.maxClipSequence;
      // Keep damaged journals; only shorten the assembly view, never truncate evidence.
      // Preserve source order by indexed journal identity rather than sorted merge slots.
      const sizes=[];for(let i=0;i<m.tracks.length;i++){
        const j=await fs.open(journalPath(dir,i),'r');let at=0;try{while(at<result.verifiedSizes[i]){try{const r=await journalRecord(j,at,result.verifiedSizes[i]);if(r.event.clipSequence>maxClipSequence)break;at=r.end;}catch{break;}}}finally{await j.close();}sizes.push(at);
      }
      m.checkpoint={durationMs:result.durationMs,clipSequence:maxClipSequence,sizes};
      const reason=offlineGeneration?'recovered-prefix-offline-confirmed':'recovered-prefix';
      m.final={header:{kind:'xrbuild-input-session',version:3,id,createdUtc:m.createdUtc,durationMs:result.durationMs,complete:false,stopReason:reason,integrity:{endMs:result.durationMs,reason},timeline:{clock:'active-monotonic',pausedTime:'excluded',latenessMs:m.latenessMs}},name:m.final?.name??'Untitled take',hash:null,stage:'sealed'};
    }
    await persistManifest(dir,m);const entry=await assembleAndPublish(home,dir,m,{maxClipSequence,underLibraryLock:work=>work()});m.released=true;await persistManifest(dir,m);
    if(owner)await fs.unlink(ownerFile);return entry;
  }finally{await claim.close();await claim.release();}
}
