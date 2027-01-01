// Abrupt exit with an actual capture-created mixed take; synthetic sources, isolated disposable storage.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createCaptureWriter } from './legacy-json-writer.mjs';
import { captureFixture,flush } from './mouse-capture.fixture.mjs';
let checkpointWork;
const f=await captureFixture({after(){}},{kinds:['hands','mouse'],createWriter:async(...args)=>{
  const writer=await createCaptureWriter(...args),checkpoint=writer.checkpoint;
  writer.checkpoint=(...args)=>checkpointWork=checkpoint(...args);return writer;
}});
await f.start();f.advance(10);f.emit();await flush();f.handEvent();await flush();f.advance(740);
// Await the real durable operation through the existing test dependency seam. Polling its manifest
// while atomic replacement is in flight can itself prevent rename on Windows and fault the take.
if(!checkpointWork)throw Error('Checkpoint was not scheduled');await checkpointWork;
const id=f.capture.activeId,dir=path.join(f.home,'recordings','.partial-'+id),m=JSON.parse(await fs.readFile(path.join(dir,'manifest.json'),'utf8'));
if(m.checkpoint.durationMs!==250||m.final!==null)throw Error('Unexpected capture state before crash');
process.stdout.write(JSON.stringify({home:f.home,id}));
process.exit(0);
