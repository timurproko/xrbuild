// The JSON v3 capture writer and its .partial journal, as shipped before binary takes. Production no longer writes it; tests
// use it to make JSON v3 takes and journal folders that the reader and recovery must keep handling.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { libraryRoot, PLATFORMS } from '../library.mjs';
import { UUID, rawJSON, clipLimit } from '../format.mjs';
import { INPUT_LIMITS, demand, owned, progress, validateTrack, validateEvent, validateInputHeader, integer, label } from '../input-format.mjs';
import { boundedJSONSize } from '../input-bounds.mjs';
import { ordinaryDirectory } from '../input-json.mjs';
import { atomicJSON, appendRecord, journalPath } from '../capture-journal.mjs';
import { assembleAndPublish, persistManifest } from '../capture-publish.mjs';
import { removeVerifiedJournal } from '../take-still.mjs';
export async function createCaptureWriter(home,options) {
  const {tracks: suppliedTracks, id=randomUUID(),createdUtc=new Date().toISOString(),maxDurationSeconds=120,latenessMs=100,limits={}}=options;
  demand(Array.isArray(suppliedTracks)&&suppliedTracks.length>0&&suppliedTracks.length<=INPUT_LIMITS.tracks);
  const tracks=[];for(let i=0;i<suppliedTracks.length;i++){const d=Object.getOwnPropertyDescriptor(suppliedTracks,i);demand(d&&Object.hasOwn(d,'value'));validateTrack(d.value);tracks.push(owned(d.value));}
  demand(typeof id==='string'&&UUID.test(id)&&label(createdUtc)); clipLimit(maxDurationSeconds);
  demand(options.platform===undefined||PLATFORMS.includes(options.platform),'Unknown capture platform');
  demand(Number.isFinite(latenessMs)&&latenessMs>=0&&latenessMs<=1000);
  tracks.forEach(validateTrack); demand(new Set(tracks.map(t=>t.trackId)).size===tracks.length);
  const cap={...INPUT_LIMITS}; for(const [key,value]of Object.entries(limits)){ demand(['bytes','events','queueBytes','queueRecords'].includes(key)&&integer(value)&&value>0&&value<=cap[key]); cap[key]=value; }
  const root=await ordinaryDirectory(libraryRoot(home),true),dir=path.join(root,'.partial-'+id);
  await fs.mkdir(dir); const generation=randomUUID();
  const manifest={version:1,id,generation,...(options.platform?{platform:options.platform}:{}),owner:{pid:process.pid,startedAt:new Date(performance.timeOrigin).toISOString(),host:os.hostname()},released:false,createdUtc,maxDurationSeconds,latenessMs,tracks:tracks.map(owned),checkpoint:{durationMs:0,clipSequence:0,sizes:tracks.map(()=>0)},final:null};
  const initialBytes=Buffer.byteLength(rawJSON(manifest))+8192; demand(initialBytes<cap.bytes,'Descriptors exceed take byte budget');
  const handles=[];
  try { await atomicJSON(path.join(dir,'owner.json'),{generation,...manifest.owner},false); await atomicJSON(path.join(dir,'manifest.json'),manifest,false); for(let i=0;i<tracks.length;i++)handles.push(await fs.open(journalPath(dir,i),'wx')); }
  catch(e){await Promise.all(handles.map(h=>h.close()));throw e;}
  const states=tracks.map(()=>progress()),pending=[],sizes=tracks.map(()=>0);
  let chain=Promise.resolve(),watermark=-1,sequence=0,ordinal=0,count=0,queuedBytes=0,peakBytes=0,peakRecords=0,bytes=initialBytes,terminal=null,admitting=true,finishPromise=null,checkpointPromise=null,closed=false,cleanupVerified=false;
  const fail=(reason,offset=null)=>{terminal??={reason,offset}; if(offset!==null)terminal.offset=terminal.offset===null?offset:Math.min(terminal.offset,offset);admitting=false;};
  const drain=()=>{ chain=chain.then(async()=>{
    pending.sort((a,b)=>a.event.offsetMs-b.event.offsetMs||a.ordinal-b.ordinal);
    while(pending.length&&pending[0].event.offsetMs<=watermark){ const item=pending.shift(); queuedBytes-=item.bytes; const event={...item.event,clipSequence:++sequence}; sizes[item.index]+=await appendRecord(handles[item.index],event); }
  }).catch(e=>{fail('storage-write-failed');throw e;}); chain.catch(()=>{}); return chain; };
  const release=async()=>{if(closed)return;closed=true;admitting=false; await Promise.all(handles.map(h=>h.close()));cleanupVerified=true;manifest.released=true;await persistManifest(dir,manifest);await fs.unlink(path.join(dir,'owner.json'));};
  const api={ id,generation,dir,
    get status(){return owned({admitting,terminal,watermark,committedEvents:sequence,admittedEvents:count,queuedBytes,peakBytes,peakRecords,reservedBytes:bytes,closed,cleanupVerified});},
    enqueue(candidate,ingressOrdinal){
      if(!admitting||closed)return false;
      let offset=null;
      try {
        const rawOffset=Object.getOwnPropertyDescriptor(candidate,'offsetMs')?.value; offset=Number.isFinite(rawOffset)?rawOffset:null;
        if(count>=cap.events||pending.length>=cap.queueRecords||bytes+32>=cap.bytes||queuedBytes+32>=cap.queueBytes){fail('capture-overflow',Number.isFinite(offset)?offset:null);return false;}
        boundedJSONSize(candidate, INPUT_LIMITS.eventBytes);
        demand(!Object.hasOwn(candidate,'clipSequence'),'Writer assigns clip sequence'); demand(integer(ingressOrdinal)&&ingressOrdinal>ordinal,'Invalid ingress ordinal');
        const index=tracks.findIndex(t=>t.trackId===candidate.trackId);demand(index>=0,'Unknown track');
        const p={...states[index]},value={...candidate,clipSequence:count+1};validateEvent(tracks[index],value,p,maxDurationSeconds*1000);
        if(value.offsetMs<=watermark){fail('late-event',value.offsetMs);return false;}
        const size=boundedJSONSize(value, tracks[index].bounds.eventBytes)+32;
        if(bytes+size>cap.bytes||queuedBytes+size>cap.queueBytes){fail('capture-overflow',value.offsetMs);return false;}
        const e=owned(value); if(e.data.type==='clock-segment')p.mapping=e.data.mapping;
        states[index]=p;ordinal=ingressOrdinal;count++;bytes+=size;queuedBytes+=size;peakBytes=Math.max(peakBytes,queuedBytes);pending.push({event:e,index,ordinal:ingressOrdinal,bytes:size});peakRecords=Math.max(peakRecords,pending.length);return true;
      } catch(e){fail('invalid-input',offset);return false;}
    },
    sealPartial(reason,offset=null){demand(label(reason)&& (offset===null||Number.isFinite(offset)&&offset>=0&&offset<=maxDurationSeconds*1000));fail(reason,offset);},
    advanceWatermark(value){demand(!closed&&Number.isFinite(value)&&value>=watermark&&value<=maxDurationSeconds*1000,'Invalid watermark');watermark=value;return drain();},
    checkpoint(activeMs){
      demand(!checkpointPromise&&!finishPromise&&!closed&&Number.isFinite(activeMs)&&activeMs>=manifest.checkpoint.durationMs&&activeMs<=maxDurationSeconds*1000);
      const task=(async()=>{await api.advanceWatermark(activeMs);await Promise.all(handles.map(h=>h.sync()));manifest.checkpoint={durationMs:activeMs,clipSequence:sequence,sizes:[...sizes]};await persistManifest(dir,manifest);})();
      checkpointPromise=task;task.then(()=>{checkpointPromise=null;},()=>{checkpointPromise=null;});return task;
    },
    finish(durationMs,stopReason='user',name='Untitled take'){
      if(finishPromise)return finishPromise;admitting=false;const pendingCheckpoint=checkpointPromise;
      finishPromise=(async()=>{
        if(pendingCheckpoint)await pendingCheckpoint;
        demand(!closed&&Number.isFinite(durationMs)&&durationMs>0&&durationMs<=maxDurationSeconds*1000,'Invalid final duration');demand(typeof name==='string'&&name.length<=100&&name.trim()&&!/[\x00-\x1f]/.test(name),'Invalid recording name');
        const end=terminal?.offset===null?Math.min(durationMs,manifest.checkpoint.durationMs):Math.min(durationMs,terminal?.offset??durationMs);demand(end>0,'No usable recording prefix');
        // Future/out-of-fence events are deliberately excluded, never appended to the take.
        for(let i=pending.length-1;i>=0;i--)if(pending[i].event.offsetMs>=end){queuedBytes-=pending[i].bytes;pending.splice(i,1);}
        watermark=Math.max(watermark,end);await drain();await Promise.all(handles.map(h=>h.sync()));
        manifest.checkpoint={durationMs:end,clipSequence:sequence,sizes:[...sizes]};
        const header={kind:'xrbuild-input-session',version:3,id,createdUtc,durationMs:end,complete:!terminal,stopReason:terminal?.reason??stopReason,integrity:{endMs:end,reason:terminal?.reason??null},timeline:{clock:'active-monotonic',pausedTime:'excluded',latenessMs}};validateInputHeader(header);
        manifest.final={header,name:name.trim(),hash:null,stage:'sealed'};await persistManifest(dir,manifest);
        const published={},entry=await assembleAndPublish(home,dir,manifest,{published});await release();
        // The journal is redundant once the take is published and verified. A failure here never fails the save: the leftover
        // folder is removed, and the tile still made, the next time the take's tile is opened.
        await removeVerifiedJournal(root,id,{raw:published.raw,hash:manifest.final.hash,identity:published.identity}).catch(()=>{});return entry;
      })().catch(async e=>{fail('finalization-failed');await release().catch(()=>{});throw e;});return finishPromise;
    },
    async abandon(){demand(!finishPromise,'Finalization already owns the take');admitting=false;if(checkpointPromise)await checkpointPromise.catch(()=>{});await chain.catch(()=>{});await release();},
  };
  return api;
}
