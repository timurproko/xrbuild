import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { UUID } from './format.mjs';
import { demand, INPUT_LIMITS, progress, validateTrack, validateEvent, validateInputHeader } from './input-format.mjs';
import { ordinaryDirectory, regular } from './input-json.mjs';
import { boundedJSON, validateManifest, journalPath, journalRecord, JOURNAL_MAX } from './capture-journal.mjs';
import { assembleAndPublish, persistManifest } from './capture-publish.mjs';
import { openRecording } from './input-reader.mjs';
import { RecordingLibrary } from './library.mjs';
import { publishTake } from './capture-writer.mjs';
import { readTakeHead } from './take-reader.mjs';
function alive(pid) { try { process.kill(pid,0); return true; } catch(e) { if(e.code==='ESRCH') return false; throw new Error('Owner liveness is unknown'); } }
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
 * A binary take is its own journal, so recovery only publishes what is already in the file: every complete chunk, read as an
 * interrupted take. A take whose owner may still be writing it, or that is on another computer, is refused as a journal is.
 */
async function recoverTake(library,files,id,offlineGeneration) {
  const meta=await fs.lstat(files.meta).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(meta)return library.entry(id);
  const head=await readTakeHead(files.take);demand(head.id===id,'Recording ID conflict');
  if(head.owner){
    const local=head.owner.host===os.hostname();
    if(local)demand(!alive(head.owner.pid),'Recording owner is alive (including possible PID reuse)');
    else demand(offlineGeneration===id,'Owner is unverifiable; explicit offline generation required');
  }
  return publishTake(library,files,{id,name:'Recovered take',platform:head.platform});
}
export async function recoverCapture(home,id,{offlineGeneration=null}={}) {
  demand(typeof id==='string'&&UUID.test(id),'Recovery requires a UUID');const library=new RecordingLibrary(home),dir=path.join(library.root,'.partial-'+id);
  const binary=library.paths(id);if(await fs.lstat(binary.take).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;}))return recoverTake(library,binary,id,offlineGeneration);
  await ordinaryDirectory(dir);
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
  const lock=path.join(dir,'.recovery.lock'),h=await fs.open(lock,'wx');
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
    await persistManifest(dir,m);const entry=await assembleAndPublish(home,dir,m,{maxClipSequence});m.released=true;await persistManifest(dir,m);
    if(owner)await fs.unlink(ownerFile);return entry;
  }finally{await h.close();await fs.unlink(lock);}
}
