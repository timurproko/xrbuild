import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { rawJSON } from './format.mjs';
import { PLATFORMS } from './library.mjs';
import { INPUT_LIMITS, demand, fields } from './input-format.mjs';
import { ordinaryDirectory, regular, writeAll, parseJSON } from './input-json.mjs';
export const JOURNAL_MAX = INPUT_LIMITS.bytes + INPUT_LIMITS.events * 80;
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export async function syncDirectory(dir) {
  // Windows may refuse directory handles/fsync. File sync is still mandatory.
  let h; try { h = await fs.open(dir, 'r'); await h.sync(); } catch (e) { if (!['EPERM','EISDIR','EINVAL','ENOTSUP','EBADF','EACCES'].includes(e.code)) throw e; } finally { await h?.close(); }
}
export async function boundedJSON(file, max = 128 * 1024) {
  const before = await regular(file, max), h = await fs.open(file, 'r');
  try { const after = await h.stat(); demand(before.ino === after.ino && before.dev === after.dev && after.nlink === 1 && after.size <= max); const b=Buffer.alloc(after.size); let n=0; while(n<b.length){ const r=await h.read(b,n,b.length-n,n); demand(r.bytesRead>0); n+=r.bytesRead; } return { value: parseJSON(b), hash: digest(b) }; } finally { await h.close(); }
}
export async function atomicJSON(file, value, replace = true) {
  await ordinaryDirectory(path.dirname(file)); const bytes=Buffer.from(rawJSON(value)+'\n'); demand(bytes.length<=128*1024,'Manifest exceeds bound');
  if(replace) await regular(file,128*1024);
  const temp=file+'.writing-'+randomUUID(), h=await fs.open(temp,'wx');
  try { await writeAll(h,bytes); await h.sync(); } finally { await h.close(); }
  try { if(replace) await fs.rename(temp,file); else { await fs.link(temp,file); await fs.unlink(temp); } await syncDirectory(path.dirname(file)); }
  catch(e) { await fs.rm(temp,{force:true}); throw e; }
}
export async function appendRecord(handle, event) {
  const body=Buffer.from(rawJSON(event)); demand(body.length<=INPUT_LIMITS.eventBytes);
  const frame=Buffer.concat([Buffer.from(body.length+'\n'),body,Buffer.from('\n'+digest(body)+'\n')]); await writeAll(handle,frame); return frame.length;
}
export async function journalRecord(handle, at, end) {
  if(at===end) return null; demand(at<end,'Invalid journal prefix');
  const prefix=Buffer.alloc(Math.min(16,end-at)); const r=await handle.read(prefix,0,prefix.length,at); const line=prefix.subarray(0,r.bytesRead).indexOf(10);
  demand(line>0 && /^[1-9][0-9]*$/.test(prefix.subarray(0,line).toString()),'Torn journal length');
  const length=Number(prefix.subarray(0,line).toString()); demand(length<=INPUT_LIMITS.eventBytes && at+line+1+length+66<=end,'Torn journal record');
  const bytes=Buffer.alloc(length+66); let n=0; while(n<bytes.length){ const read=await handle.read(bytes,n,bytes.length-n,at+line+1+n); demand(read.bytesRead>0,'Torn journal body'); n+=read.bytesRead; }
  demand(bytes[length]===10 && bytes.at(-1)===10 && digest(bytes.subarray(0,length))===bytes.subarray(length+1,length+65).toString(),'Journal checksum failure');
  return { event: parseJSON(bytes.subarray(0,length)), end: at+line+1+length+66 };
}
export function journalPath(dir, index) { demand(Number.isInteger(index)&&index>=0&&index<INPUT_LIMITS.tracks); return path.join(dir,'track-'+index+'.journal'); }
export function validateManifest(m, id) {
  fields(m,['version','id','generation','owner','released','createdUtc','maxDurationSeconds','latenessMs','tracks','checkpoint','final'], ['recovery','platform']);
  demand(m.platform===undefined||PLATFORMS.includes(m.platform));
  demand(typeof m.released==='boolean'&&m.version===1&&m.id===id&&typeof m.generation==='string'&&/^[a-f0-9-]{36}$/.test(m.generation));
  fields(m.owner,['pid','startedAt','host']); demand(Number.isSafeInteger(m.owner.pid)&&m.owner.pid>0&&typeof m.owner.startedAt==='string'&&typeof m.owner.host==='string');
  fields(m.checkpoint,['durationMs','clipSequence','sizes']); demand(Number.isFinite(m.checkpoint.durationMs)&&m.checkpoint.durationMs>=0&&Number.isSafeInteger(m.checkpoint.clipSequence)&&m.checkpoint.clipSequence>=0&&Array.isArray(m.checkpoint.sizes)&&Array.isArray(m.tracks)&&m.tracks.length>0&&m.tracks.length<=INPUT_LIMITS.tracks&&m.checkpoint.sizes.length===m.tracks.length&&m.checkpoint.sizes.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=JOURNAL_MAX));
  demand(Number.isInteger(m.maxDurationSeconds)&&m.maxDurationSeconds>=5&&m.maxDurationSeconds<=600&&m.checkpoint.durationMs<=m.maxDurationSeconds*1000&&Number.isFinite(m.latenessMs)&&m.latenessMs>=0&&m.latenessMs<=1000);
  if(m.final!==null){ fields(m.final,['header','name','hash','stage']); demand(typeof m.final.name==='string'&&m.final.name.trim()&&m.final.name.length<=100&&!/[\x00-\x1f]/.test(m.final.name)&&[null,'string'].includes(m.final.hash===null?null:typeof m.final.hash)&&['sealed','assembled','raw-published','metadata-published'].includes(m.final.stage)); }
  return m;
}
