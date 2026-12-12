// Abrupt exit with an actual capture-created mixed take; synthetic sources, isolated disposable storage.
import fs from 'node:fs/promises';
import path from 'node:path';
import { captureFixture,flush } from './mouse-capture.fixture.mjs';
const f=await captureFixture({after(){}},{kinds:['hands','mouse']});
await f.start();f.advance(10);f.emit();await flush();f.handEvent();await flush();f.advance(740);
const id=f.capture.activeId,dir=path.join(f.home,'recordings','.partial-'+id);
for(let tries=0;;tries++){
  const m=JSON.parse(await fs.readFile(path.join(dir,'manifest.json'),'utf8'));
  if(m.checkpoint.durationMs>=250)break;
  if(tries>100)throw Error('Checkpoint did not commit');await new Promise(r=>setTimeout(r,10));
}
process.stdout.write(JSON.stringify({home:f.home,id}));
process.exit(0);
