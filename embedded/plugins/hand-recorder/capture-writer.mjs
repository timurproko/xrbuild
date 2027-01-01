// Captures a take straight into its binary file (`<id>.xrtake`, see take-codec.mjs). The file is its own journal: each
// finished block of 200 ms (five to a second, so no block crosses a second) is appended as one checksummed chunk and synced at a
// checkpoint, so a take that is cut short keeps every complete chunk and, at the coordinator's cadence, loses at most the last second.
// The only file beside it is a small owner note, present from the moment the take is created until it is sealed and verifiably closed,
// which is what tells recovery that a writer may still hold the file.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { RecordingLibrary, libraryRoot, PLATFORMS, TAKE_FORMAT } from './library.mjs';
import { UUID, rawJSON, clipLimit } from './format.mjs';
import { INPUT_LIMITS, demand, owned, progress, validateTrack, validateEvent, validateInputHeader, integer, label } from './input-format.mjs';
import { boundedJSONSize } from './input-bounds.mjs';
import { ordinaryDirectory, regular, writeAll } from './input-json.mjs';
import { syncDirectory } from './capture-journal.mjs';
import { openRecording } from './input-reader.mjs';
import { boundIdentity, stillCollector, writeStill } from './take-still.mjs';
import { BLOCK_MS, CHUNK_HEADER, CHUNK_TARGET_BYTES, MAX_CHUNK_EVENTS, TIME_BYTES, timeFrame, headFrame, indexFrame, encodeBody, encodeRecord, newMemory, frameChunk, inflateChunk, decodeRecords } from './take-codec.mjs';

export async function createCaptureWriter(home,options) {
  const {tracks: suppliedTracks, id=randomUUID(),createdUtc=new Date().toISOString(),maxDurationSeconds=120,latenessMs=100,limits={}}=options;
  demand(Array.isArray(suppliedTracks)&&suppliedTracks.length>0&&suppliedTracks.length<=INPUT_LIMITS.tracks);
  const tracks=[];for(let i=0;i<suppliedTracks.length;i++){const d=Object.getOwnPropertyDescriptor(suppliedTracks,i);demand(d&&Object.hasOwn(d,'value'));validateTrack(d.value);tracks.push(owned(d.value));}
  demand(typeof id==='string'&&UUID.test(id)&&label(createdUtc)); clipLimit(maxDurationSeconds);
  demand(options.platform===undefined||PLATFORMS.includes(options.platform),'Unknown capture platform');
  demand(Number.isFinite(latenessMs)&&latenessMs>=0&&latenessMs<=1000);
  tracks.forEach(validateTrack); demand(new Set(tracks.map(t=>t.trackId)).size===tracks.length);
  const cap={...INPUT_LIMITS}; for(const [key,value]of Object.entries(limits)){ demand(['bytes','events','queueBytes','queueRecords'].includes(key)&&integer(value)&&value>0&&value<=cap[key]); cap[key]=value; }
  const library=new RecordingLibrary(home),root=await ordinaryDirectory(libraryRoot(home),true),files=library.paths(id),file=files.take;
  const head={format:'xrbuild-input-take',version:4,id,createdUtc,...(options.platform?{platform:options.platform}:{}),timeline:{clock:'active-monotonic',pausedTime:'excluded',latenessMs},owner:{pid:process.pid,startedAt:new Date(performance.timeOrigin).toISOString(),host:os.hostname()},tracks:tracks.map(owned)};
  const initialBytes=Buffer.byteLength(rawJSON(head))+8192; demand(initialBytes<cap.bytes,'Descriptors exceed take byte budget');
  // A take never replaces a file that already has its name, in either format.
  for(const existing of [files.raw,file])if(await fs.lstat(existing).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;}))throw new Error('A recording with this ID already exists');
  const marker=`${file}.owner`; let handle=await fs.open(file,'wx+'); let position=0,markerMade=false;
  try {
    const first=headFrame(head); await writeAll(handle,first,0); position=first.length; await handle.sync();
    const note=await fs.open(marker,'wx'); markerMade=true; try { await writeAll(note,Buffer.from(JSON.stringify({id,owner:head.owner}))); await note.sync(); } finally { await note.close(); }
    await syncDirectory(root);
  }
  catch(e){await handle.close().catch(()=>{});await fs.rm(file,{force:true});if(markerMade)await fs.rm(marker,{force:true});throw e;}
  const states=tracks.map(()=>progress()),pending=[],chunks=[],memory={current:newMemory()};
  let chain=Promise.resolve(),watermark=-1,sequence=0,ordinal=0,count=0,queuedBytes=0,peakBytes=0,peakRecords=0,bytes=initialBytes,terminal=null,admitting=true,finishPromise=null,checkpointPromise=null,closed=false,cleanupVerified=false,checkpointMs=0,frontierMs=0,checkpoints=0,timeFrames=0,stagingFault=null;
  // The index names every chunk and every checkpoint, and a reader holds at most `indexEntries` of them: chunks are reserved for up front.
  const maxChunks=Math.ceil(maxDurationSeconds*1000/BLOCK_MS)+1+Math.ceil(cap.events/MAX_CHUNK_EVENTS)+Math.ceil(2*cap.bytes/CHUNK_TARGET_BYTES)+1,maxCheckpoints=INPUT_LIMITS.indexEntries-maxChunks;
  demand(maxCheckpoints>0,'Take limits exceed the index bound');
  let records=[],open=null,rawBytes=0;
  const fail=(reason,offset=null)=>{terminal??={reason,offset}; if(offset!==null)terminal.offset=terminal.offset===null?offset:Math.min(terminal.offset,offset);admitting=false;};
  // Writes the block in hand as one chunk. `open` notes what the index says about it.
  const flush=async()=>{
    if(!records.length)return; const raw=Buffer.concat(records),{frame,compressed}=await frameChunk(raw,records.length);
    await writeAll(handle,frame,position); chunks.push({at:position,compressed,raw:raw.length,events:records.length,firstMs:open.firstMs,lastMs:open.lastMs,firstClip:open.firstClip,lastClip:open.lastClip,trackFirst:open.trackFirst});
    position+=frame.length; records=[]; rawBytes=0; open=null; memory.current=newMemory();
  };
  const drain=()=>{ chain=chain.then(async()=>{
    pending.sort((a,b)=>a.event.offsetMs-b.event.offsetMs||a.ordinal-b.ordinal);
    while(pending.length&&pending[0].event.offsetMs<=watermark){
      const item=pending.shift(); queuedBytes-=item.bytes; const event={...item.event,clipSequence:++sequence},block=Math.floor(event.offsetMs/BLOCK_MS);
      // A chunk ends with its block, or earlier when it holds as many events or bytes as a reader decodes at once.
      if(open&&(open.block!==block||records.length>=MAX_CHUNK_EVENTS||rawBytes+(item.encoded.body?.length??item.bytes)+256>CHUNK_TARGET_BYTES))await flush();
      open??={block,firstMs:event.offsetMs,firstClip:event.clipSequence,trackFirst:tracks.map(()=>null)};
      open.lastMs=event.offsetMs; open.lastClip=event.clipSequence; open.trackFirst[item.index]??=event.offsetMs;
      const record=encodeRecord(item.index,event,item.encoded,memory.current); records.push(record); rawBytes+=record.length;
    }
    // Nothing later than the watermark can belong to a finished block.
    if(open&&watermark>=(open.block+1)*BLOCK_MS)await flush();
  }).catch(e=>{fail('storage-write-failed');throw e;}); chain.catch(()=>{}); return chain; };
  // Records, between chunks, how far the take's clock is known to have run: the start of the block in hand, or the watermark when none is.
  const writeFrontier=async()=>{ let exhausted=false; chain=chain.then(async()=>{
    const ms=open?open.block*BLOCK_MS:watermark; if(!(ms>Math.max(frontierMs,chunks.at(-1)?.lastMs??0)))return;
    // A frontier frame is part of the take's bytes and is counted like an index entry, so a quiet take stays within both budgets.
    // Either limit ends the take at its last verified checkpoint (the cutoff is latched, so a later stop cannot move it), and the checkpoint is refused so the coordinator stops the capture even when no input follows.
    if(timeFrames>=INPUT_LIMITS.indexEntries||bytes+TIME_BYTES>=cap.bytes){fail('capture-overflow',checkpointMs);exhausted=true;return;}
    const frame=timeFrame(ms); await writeAll(handle,frame,position); position+=frame.length; frontierMs=ms; bytes+=TIME_BYTES; timeFrames++;
  }).catch(e=>{fail('storage-write-failed');throw e;}); chain.catch(()=>{}); await chain; if(exhausted)throw new Error('The take\'s timeline budget is exhausted'); };
  // Closing is verified: the activity slot is released only once the file is really closed (closing a closed handle is a no-op).
  const release=async()=>{if(closed&&cleanupVerified)return;closed=true;admitting=false;await handle.close();demand(!stagingFault,'A staged copy of the take was not verifiably closed');cleanupVerified=true;};
  // The file this writer holds open is still the one at its path, never a file someone put there. Identities are read as bigints:
  // a Windows file ID has 64 bits, and two IDs that differ only beyond a number's 53 bits read as the same number.
  const big={bigint:true},sameFile=(a,b)=>b.isFile()&&a.dev===b.dev&&a.ino===b.ino;
  const owns=async()=>demand(sameFile(await handle.stat(big),await fs.lstat(file,big)),'The recording file is no longer this take\'s');
  // Drops every event at or after `end`, which is only needed when a take stopped earlier than what was already written. The
  // events before `end` that share a chunk with later ones are recompressed into a staged copy of the file that replaces it in
  // one step, so the bytes already synced stay whole until the replacement is complete.
  const trim=async end=>{
    const first=chunks.findIndex(c=>c.lastMs>=end); if(first<0)return; const entry=chunks[first],payload=Buffer.alloc(entry.compressed);
    const read=await handle.read(payload,0,payload.length,entry.at+CHUNK_HEADER); demand(read.bytesRead===payload.length,'Truncated recording');
    const header=Buffer.alloc(CHUNK_HEADER);await handle.read(header,0,CHUNK_HEADER,entry.at);
    const raw=inflateChunk(payload,{compressed:entry.compressed,raw:entry.raw,crc:header.readUInt32LE(16)}),decoded=decodeRecords(raw,tracks,entry.events);
    const kept=decoded.events.findIndex(e=>e.offsetMs>=end); demand(kept>=0);
    if(kept===0){await owns();await handle.truncate(entry.at); position=entry.at; chunks.length=first; return;}
    const part=raw.subarray(0,decoded.ends[kept-1]),{frame,compressed}=await frameChunk(part,kept),events=decoded.events.slice(0,kept),trackFirst=tracks.map(()=>null);
    events.forEach((e,i)=>{trackFirst[decoded.trackAt[i]]??=e.offsetMs;});
    await owns(); const staged=`${file}.trim-${randomUUID()}`,out=await fs.open(staged,'wx'); let complete=false,mine=null;
    // Only the staged file this writer made is ever replaced in, or removed; a file that took its place, or one whose identity was never read, is left alone.
    const ours=async()=>{const now=mine&&await fs.lstat(staged,big).catch(()=>null);return now&&sameFile(mine,now);};
    try {
      mine=await out.stat(big);
      for(let at=0;at<entry.at;){const n=Math.min(1<<20,entry.at-at),block=Buffer.allocUnsafe(n),got=await handle.read(block,0,n,at);demand(got.bytesRead===n,'Truncated recording');await writeAll(out,block);at+=n;}
      await writeAll(out,frame); await out.sync(); complete=true;
    } finally {
      let closing=null; try { await out.close(); } catch(e) { closing=e; stagingFault=e; }
      if((!complete||closing)&&await ours())await fs.rm(staged,{force:true});
      if(closing)throw closing;
    }
    await owns(); demand(await ours(),'The staged recording is no longer this take\'s');
    const held=await handle.stat(big); await handle.close();
    // The file is replaced only while it is still the one this writer held; otherwise it is left as found, with the staged copy removed.
    try { demand(sameFile(held,await fs.lstat(file,big)),'The recording file is no longer this take\'s'); demand(await ours(),'The staged recording is no longer this take\'s'); await fs.rename(staged,file); }
    catch(error) { if(await fs.lstat(file,big).then(now=>sameFile(held,now),()=>false))handle=await fs.open(file,'r+'); if(await ours())await fs.rm(staged,{force:true}); throw error; }
    handle=await fs.open(file,'r+'); demand(sameFile(mine,await handle.stat(big)),'The recording file is no longer this take\'s'); chunks.length=first; position=entry.at+frame.length;
    chunks.push({at:entry.at,compressed,raw:part.length,events:kept,firstMs:events[0].offsetMs,lastMs:events.at(-1).offsetMs,firstClip:events[0].clipSequence,lastClip:events.at(-1).clipSequence,trackFirst});
  };
  const api={ id,generation:id,file,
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
        const encoded=encodeBody(tracks[index],value);
        // What is budgeted is the event as it will be read back: a frame's numbers are float32 on disk, and widen to longer doubles in JSON.
        const stored=encoded.kind===0?value:decodeRecords(encodeRecord(index,value,encoded,newMemory()),tracks,1).events[0];
        const size=boundedJSONSize(stored, tracks[index].bounds.eventBytes)+32;
        if(bytes+size>cap.bytes||queuedBytes+size>cap.queueBytes){fail('capture-overflow',value.offsetMs);return false;}
        if(value.data.type==='checkpoint'&&checkpoints>=maxCheckpoints){fail('capture-overflow',value.offsetMs);return false;}
        const e=owned(value); if(e.data.type==='checkpoint')checkpoints++; if(e.data.type==='clock-segment')p.mapping=e.data.mapping;
        states[index]=p;ordinal=ingressOrdinal;count++;bytes+=size;queuedBytes+=size;peakBytes=Math.max(peakBytes,queuedBytes);pending.push({event:e,index,ordinal:ingressOrdinal,bytes:size,encoded});peakRecords=Math.max(peakRecords,pending.length);return true;
      } catch(e){fail('invalid-input',offset);return false;}
    },
    sealPartial(reason,offset=null){demand(label(reason)&& (offset===null||Number.isFinite(offset)&&offset>=0&&offset<=maxDurationSeconds*1000));fail(reason,offset);},
    advanceWatermark(value){demand(!closed&&Number.isFinite(value)&&value>=watermark&&value<=maxDurationSeconds*1000,'Invalid watermark');watermark=value;return drain();},
    checkpoint(activeMs){
      demand(!checkpointPromise&&!finishPromise&&!closed&&Number.isFinite(activeMs)&&activeMs>=checkpointMs&&activeMs<=maxDurationSeconds*1000);
      const task=(async()=>{await api.advanceWatermark(activeMs);await writeFrontier();await handle.sync();checkpointMs=activeMs;})();
      checkpointPromise=task;task.then(()=>{checkpointPromise=null;},()=>{checkpointPromise=null;});return task;
    },
    finish(durationMs,stopReason='user',name='Untitled take'){
      if(finishPromise)return finishPromise;admitting=false;const pendingCheckpoint=checkpointPromise;
      finishPromise=(async()=>{
        if(pendingCheckpoint)await pendingCheckpoint;
        demand(!closed&&Number.isFinite(durationMs)&&durationMs>0&&durationMs<=maxDurationSeconds*1000,'Invalid final duration');demand(typeof name==='string'&&name.length<=100&&name.trim()&&!/[\x00-\x1f]/.test(name),'Invalid recording name');
        const end=terminal?.offset===null?Math.min(durationMs,checkpointMs):Math.min(durationMs,terminal?.offset??durationMs);demand(end>0,'No usable recording prefix');
        // Future/out-of-fence events are deliberately excluded, never appended to the take.
        for(let i=pending.length-1;i>=0;i--)if(pending[i].event.offsetMs>=end){queuedBytes-=pending[i].bytes;pending.splice(i,1);}
        watermark=Math.max(watermark,end);await drain();await flush();await trim(end);
        const header={kind:'xrbuild-input-session',version:3,id,createdUtc,durationMs:end,complete:!terminal,stopReason:terminal?.reason??stopReason,integrity:{endMs:end,reason:terminal?.reason??null},timeline:{clock:'active-monotonic',pausedTime:'excluded',latenessMs}};validateInputHeader(header);
        const total=chunks.reduce((sum,c)=>sum+c.events,0),tail=indexFrame({chunks,events:total,final:{durationMs:header.durationMs,complete:header.complete,stopReason:header.stopReason,integrity:header.integrity,name:name.trim()}});
        // The owner note stays until the seal is synced and the file verifiably closed; a failure before then leaves it, so recovery
        // refuses the file while this process lives, and afterwards nothing holds the file and recovery may publish it.
        const before=position; let sealed=false,sealedFile=null;
        try {
          await owns(); await writeAll(handle,tail,position);sealed=true;await handle.sync(); position+=tail.length;sealedFile=await handle.stat();await release();
        } catch(e){ if(sealed&&!closed)await handle.truncate(before).catch(()=>{}); await release().catch(()=>{}); throw e; }
        await fs.rm(marker,{force:true});
        // The file that is published is the one that was sealed and synced, by its identity across the close.
        return publishTake(library,files,{id,name:name.trim(),platform:options.platform,expected:header,pinned:sealedFile});
      })().catch(async e=>{fail('finalization-failed');await release().catch(()=>{});throw e;});return finishPromise;
    },
    /** Stops without saving. A file that holds no complete chunk has nothing to recover and is removed; any other is left for recovery. */
    async abandon(){demand(!finishPromise,'Finalization already owns the take');admitting=false;if(checkpointPromise)await checkpointPromise.catch(()=>{});await chain.catch(()=>{});await release();if(!chunks.length){await fs.rm(file,{force:true});await fs.rm(marker,{force:true});}},
  };
  return api;
}

/**
 * Makes the sealed file at `files.take` a visible take. The file is read once by the reader, which also collects the tile's
 * still; nothing is linked or copied, so the file that was verified is the file that is published. A take that cannot be
 * published stays where it is, whole, for recovery.
 */
export async function publishTake(library,files,{id,name,platform,expected=null,pinned=null,authorize=null,recheck=null}) {
  const collected=stillCollector(); let seen=null,still=null,verified=null,verifiedHash=null,header,kinds;
  const reader=await openRecording(files.take,{observe:collected.observe});
  try { header=reader.header; kinds=[...new Set(reader.tracks.map(t=>t.kind))]; demand(header.id===id&&(!expected||rawJSON(header)===rawJSON(expected)),'Published recording hash conflict'); demand(!pinned||boundIdentity(reader.identity,pinned),'Recording changed after its owner was checked'); await authorize?.(reader); seen={origin:reader.origin,stats:reader.stats,header:reader.header}; platform??=reader.origin?.platform??undefined; name??=reader.origin?.name??'Recovered take'; still=collected.result(header.durationMs); verified=reader.identity; verifiedHash=reader.hash; } finally { await reader.close(); }
  await regular(files.take);
  return library.locked(async()=>{
    const meta=await fs.lstat(files.meta).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    // A take already published from these very bytes is the result of an earlier, interrupted publication of it.
    if(meta){const entry=await library.entry(id).catch(()=>null);demand(entry&&entry.format===TAKE_FORMAT&&entry.sha256===verifiedHash&&entry.createdUtc===header.createdUtc,'Published recording metadata conflict');return entry;}
    demand(!await fs.lstat(files.json).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;}),'A recording with this ID already exists');
    const bound=boundIdentity(verified,await fs.lstat(files.take)); demand(bound,'Recording changed after it was verified');
    // The bytes that were verified are made durable before any metadata names them; a sync that fails publishes nothing.
    const durable=await fs.open(files.take,'r+'); try { demand(boundIdentity(bound,await durable.stat()),'Recording changed after it was verified'); await durable.sync(); } finally { await durable.close(); }
    const standing=async()=>demand(boundIdentity(bound,await fs.lstat(files.take)),'Published recording changed before it was completed');
    await library.writeMeta(id,{version:1,id,name,duration:header.durationMs/1000,in:0,out:header.durationMs/1000,createdUtc:header.createdUtc,kinds,format:TAKE_FORMAT,sha256:verifiedHash,...(platform?{platform}:{})},false,async()=>{await standing();
      // Whoever may write the file is judged again at the last step before the metadata is linked, after it was staged and synced.
      await recheck?.(seen);});
    let result; try { result=await library.entry(id); await standing(); } catch(error) { await fs.rm(files.meta,{force:true}); throw error; }
    // The still is published under this lock from the identity found above, so it never describes a replaced file or outlives a Delete; one that cannot be saved never fails the save.
    if(still)await writeStill(files.take,still,bound).catch(()=>{});
    return result;
  },true,id);
}
