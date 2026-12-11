// Child owns only an isolated test home. No device, browser or server.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createCaptureWriter } from '../capture-writer.mjs';
import { track,event } from './storage-fixtures.mjs';
const [home,phase]=process.argv.slice(2),h=track(),w=await createCaptureWriter(home,{tracks:[h]});
const candidate=event(h);delete candidate.clipSequence;w.enqueue(candidate,1);await w.checkpoint(100);
await fs.writeFile(path.join(home,'take-id'),w.id);
if(phase==='raw-before-meta'){
  await fs.mkdir(path.join(home,'recordings',w.id+'.meta.json'));
  try{await w.finish(1000);}catch{/* Injected metadata destination failure. */}
}else if(phase==='metadata-published')await w.finish(1000);
// Bypass provider/storage cleanup exactly as an abruptly exiting process does.
process.exit(0);
