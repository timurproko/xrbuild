import fs from 'node:fs/promises';
import path from 'node:path';
import { RecordingLibrary } from './library.mjs';
import { rawJSON } from './format.mjs';
import { demand, validateInputHeader, validateTrack } from './input-format.mjs';
import { openRecording } from './input-reader.mjs';
import { regular, same, writeAll } from './input-json.mjs';
import { boundIdentity, fileHash, identityOf, stillCollector, writeStill } from './take-still.mjs';
import { atomicJSON, journalPath, journalRecord, syncDirectory, JOURNAL_MAX } from './capture-journal.mjs';
export const persistManifest = (dir,m) => atomicJSON(path.join(dir,'manifest.json'),m);
export async function assembleAndPublish(home,dir,m,{maxClipSequence=Infinity,published={}}={}) {
  const final=m.final; demand(final,'Take is not sealed'); validateInputHeader(final.header); m.tracks.forEach(validateTrack);
  const library=new RecordingLibrary(home), files=library.paths(m.id), staging=path.join(dir,'assembled.json');
  // Reconcile our exact hardlink alias if interrupted between link and unlink.
  const rawStat=await fs.lstat(files.raw).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(rawStat?.nlink===2 && final.hash){ const own=await fs.lstat(staging); demand(own.isFile()&&!own.isSymbolicLink()&&rawStat.ino===own.ino&&rawStat.dev===own.dev,'Foreign raw link'); await fs.unlink(staging); }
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
  // The verifying read also collects the tile's still, so saving a take costs no further pass over its file.
  const collected=stillCollector(); let still=null,verified=null;
  const verify=async file=>{ const r=await openRecording(file,{observe:collected.observe}); try { demand(r.header.id===m.id&&r.hash===final.hash&&rawJSON(r.header)===rawJSON(final.header),'Published recording hash conflict'); still=collected.result(r.header.durationMs); verified=r.identity; } finally { await r.close(); } };
  if(!rawStat) await verify(staging); else { demand(final.hash,'Unowned raw file conflict'); await verify(files.raw); }
  const verifiedRaw = rawStat ? await regular(files.raw) : null;
  const verifiedStaging = !rawStat ? await regular(staging) : null;
  // What the verifying read hashed must still be the file now stood on, or the hash would vouch for other bytes.
  demand(boundIdentity(verified, verifiedRaw ?? verifiedStaging),'Recording changed after it was verified');
  const entry=await library.locked(async()=>{
    const existing=await fs.lstat(files.raw).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    if(existing) demand(verifiedRaw && same(verifiedRaw,existing),'Raw changed during publication');
    const meta=await fs.lstat(files.meta).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    if(meta){
      demand(existing&&verifiedRaw&&['raw-published','metadata-published'].includes(final.stage),'Unrelated recording metadata conflict');
      const entry=await library.entry(m.id);
      demand(entry.duration===final.header.durationMs/1000&&entry.createdUtc===m.createdUtc,'Published recording metadata conflict');
    }
    if(!existing){ demand(verifiedStaging && same(verifiedStaging,await regular(staging)),'Staging changed during publication'); await fs.link(staging,files.raw); await fs.unlink(staging); await syncDirectory(library.root); }
    await regular(files.raw); final.stage='raw-published'; await persistManifest(dir,m);
    if(!meta) await library.writeMeta(m.id,{version:1,id:m.id,name:final.name,duration:final.header.durationMs/1000,in:0,out:final.header.durationMs/1000,createdUtc:m.createdUtc,kinds:[...new Set(m.tracks.map(t=>t.kind))],...(m.platform?{platform:m.platform}:{})},false);
    const result=await library.entry(m.id); final.stage='metadata-published'; await persistManifest(dir,m);
    // A file linked in from staging changes its change time, so the identity the verifying read saw cannot vouch for it any more.
    // Its bytes are read and hashed once more here, under the lock, between two looks at the file; only a file that hashes to the
    // verified digest and did not move meanwhile gets a still, and only then may the journal be removed on its say-so. A file
    // that was already in place is the verified one by its identity alone. The still is published from that identity under this
    // lock, so it can never describe a replaced file or outlive a Delete, and one that cannot be saved never fails the save: the
    // tile makes it the first time it is shown.
    let bound=null;
    if(existing) bound=boundIdentity(verified,await fs.lstat(files.raw));
    else { const before=await fs.lstat(files.raw), hash=await fileHash(files.raw), after=await fs.lstat(files.raw); if(hash===final.hash&&same(before,after)) bound=identityOf(after); }
    if(bound&&still) await writeStill(files.raw,still,bound).catch(()=>{});
    published.raw=files.raw; published.identity=bound;
    return result;
  },true);
  return entry;
}
