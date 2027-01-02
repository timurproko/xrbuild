import fs from 'node:fs/promises';
import path from 'node:path';
import { RecordingLibrary } from './library.mjs';
import { rawJSON } from './format.mjs';
import { demand, validateInputHeader, validateTrack } from './input-format.mjs';
import { openRecording } from './input-reader.mjs';
import { regular, same, writeAll } from './input-json.mjs';
import { boundIdentity, pinnedRead, stillCollector, writeStill } from './take-still.mjs';
import { atomicJSON, journalPath, journalRecord, syncDirectory, JOURNAL_MAX } from './capture-journal.mjs';
export const persistManifest = (dir,m) => atomicJSON(path.join(dir,'manifest.json'),m);
export async function assembleAndPublish(home,dir,m,{maxClipSequence=Infinity,published={},underLibraryLock=null}={}) {
  const final=m.final; demand(final,'Take is not sealed'); validateInputHeader(final.header); m.tracks.forEach(validateTrack);
  const library=new RecordingLibrary(home), files=library.paths(m.id), staging=path.join(dir,'assembled.json');
  // Reconcile our exact hardlink alias if interrupted between link and unlink.
  // Identities are read as bigints, so two 64-bit file IDs that differ beyond a number's precision are never taken for one file.
  const rawStat=await fs.lstat(files.raw,{bigint:true}).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(rawStat?.nlink===2n && final.hash){ const own=await fs.lstat(staging,{bigint:true}); demand(own.isFile()&&!own.isSymbolicLink()&&rawStat.ino===own.ino&&rawStat.dev===own.dev,'Foreign raw link'); await fs.unlink(staging); }
  if(!rawStat && final.hash===null){
    const old=await fs.lstat(staging).catch(e=>{if(e.code==='ENOENT')return null;throw e;}); if(old){ await regular(staging); await fs.unlink(staging); }
    const output=await fs.open(staging,'wx');
    try {
      await writeAll(output,Buffer.from(rawJSON(final.header).slice(0,-1)+',\n  "tracks": [\n'));
      for(let index=0;index<m.tracks.length;index++){
        const track=m.tracks[index]; await writeAll(output,Buffer.from((index?',\n':'')+rawJSON(track).slice(0,-1)+',\n  "events": [\n'));
        const journal=journalPath(dir,index); await regular(journal, JOURNAL_MAX); const h=await fs.open(journal,'r'); let at=0, count=0;
        try { while(at<m.checkpoint.sizes[index]) { const record=await journalRecord(h,at,m.checkpoint.sizes[index]); at=record.end;
          if(record.event.clipSequence>maxClipSequence||record.event.offsetMs>=final.header.durationMs) continue;
          await writeAll(output,Buffer.from((count++?',\n':'')+rawJSON(record.event)));
        } } finally { await h.close(); }
        await writeAll(output,Buffer.from('\n]}'));
      }
      await writeAll(output,Buffer.from('\n]\n}\n')); await output.sync();
    } finally { await output.close(); }
    const reader=await openRecording(staging); final.hash=reader.hash; await reader.close(); final.stage='assembled'; await persistManifest(dir,m);
  }
  // The verifying read also collects the tile's still, so making it costs no pass of its own.
  const collected=stillCollector(); let still=null,verified=null;
  const verify=async file=>{ const r=await openRecording(file,{observe:collected.observe}); try { demand(r.header.id===m.id&&r.hash===final.hash&&rawJSON(r.header)===rawJSON(final.header),'Published recording hash conflict'); still=collected.result(r.header.durationMs); verified=r.identity; } finally { await r.close(); } };
  if(!rawStat) await verify(staging); else { demand(final.hash,'Unowned raw file conflict'); await verify(files.raw); }
  const verifiedRaw = rawStat ? await regular(files.raw) : null;
  const verifiedStaging = !rawStat ? await regular(staging) : null;
  // What the verifying read hashed must still be the file now stood on, or the hash would vouch for other bytes.
  demand(boundIdentity(verified, verifiedRaw ?? verifiedStaging),'Recording changed after it was verified');
  const publish=underLibraryLock??(work=>library.locked(work,true,m.id));
  const entry=await publish(async()=>{
    const existing=await fs.lstat(files.raw).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    if(existing) demand(verifiedRaw && same(verifiedRaw,existing),'Raw changed during publication');
    const meta=await fs.lstat(files.meta).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    if(meta){
      demand(existing&&verifiedRaw&&['raw-published','metadata-published'].includes(final.stage),'Unrelated recording metadata conflict');
      const entry=await library.entry(m.id);
      demand(entry.duration===final.header.durationMs/1000&&entry.createdUtc===m.createdUtc,'Published recording metadata conflict');
    }
    if(!existing){ demand(verifiedStaging && same(verifiedStaging,await regular(staging)),'Staging changed during publication'); await fs.link(staging,files.raw); await fs.unlink(staging); await syncDirectory(library.root); }
    // Linking changes a file's change time, so the identity the verifying read saw cannot vouch for a linked file any more: its bytes
    // are hashed again through one pinned handle before anything else is published, and a file that no longer hashes to the verified
    // digest stops the save here, with the journal untouched. A file already in place is the verified one by its identity.
    let bound;
    if(existing) { bound=boundIdentity(verified,await fs.lstat(files.raw)); demand(bound,'Raw changed during publication'); }
    else { const linked=await pinnedRead(files.raw); demand(linked.hash===final.hash,'Published recording changed after it was linked'); bound=linked.identity; }
    // The file at the path must still be the one that was verified at each step that publishes it.
    const standing=async()=>demand(boundIdentity(bound,await fs.lstat(files.raw)),'Published recording changed before it was completed');
    await standing(); await regular(files.raw); final.stage='raw-published'; await persistManifest(dir,m);
    if(!meta) await library.writeMeta(m.id,{version:1,id:m.id,name:final.name,duration:final.header.durationMs/1000,in:0,out:final.header.durationMs/1000,createdUtc:m.createdUtc,kinds:[...new Set(m.tracks.map(t=>t.kind))],...(m.platform?{platform:m.platform}:{})},false,standing);
    // Metadata makes the take visible, so when the file is no longer the verified one, or cannot be read as a take at all, only the metadata this attempt published is taken back.
    let result;
    try { result=await library.entry(m.id); await standing(); } catch(error) { if(!meta) await fs.rm(files.meta,{force:true}); throw error; }
    final.stage='metadata-published'; await persistManifest(dir,m);
    // The still is published under this lock from the identity found above, so it never describes a replaced file or outlives a
    // Delete; one that cannot be saved never fails the save, and the tile makes it the first time it is shown.
    if(bound&&still) await writeStill(files.raw,still,bound).catch(()=>{});
    published.raw=files.raw; published.identity=bound;
    return result;
  });
  return entry;
}
