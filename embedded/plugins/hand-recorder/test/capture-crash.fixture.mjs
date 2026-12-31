// Child owns only an isolated test home. No device, browser or server.
import fs from 'node:fs/promises';
import path from 'node:path';
import { RecordingLibrary } from '../library.mjs';
import { createCaptureWriter } from '../capture-writer.mjs';
import { track,event } from './storage-fixtures.mjs';
const [home,phase]=process.argv.slice(2),h=track(),w=await createCaptureWriter(home,{tracks:[h]});
const candidate=event(h);delete candidate.clipSequence;w.enqueue(candidate,1);await w.checkpoint(100);
await fs.writeFile(path.join(home,'take-id'),w.id);
if(phase==='raw-before-meta'){
  const original=RecordingLibrary.prototype.writeMeta;
  RecordingLibrary.prototype.writeMeta=async()=>{throw Object.assign(new Error('fixture metadata storage failure'),{code:'ENOSPC'});};
  try{await w.finish(1000);}catch{/* Raw publication succeeded; actual metadata write failed. */}
  finally{RecordingLibrary.prototype.writeMeta=original;}
}else if(phase==='metadata-published'){
  // The journal folder is removed once a take is published; a crash before that removal leaves it, as this does.
  const remove=fs.rm;fs.rm=async()=>{};
  try{await w.finish(1000);}finally{fs.rm=remove;}
}
// Bypass provider/storage cleanup exactly as an abruptly exiting process does.
process.exit(0);
