// Isolated allocation regression; input is allocated before measuring admission.
import assert from 'node:assert/strict';
import { createCaptureWriter } from '../capture-writer.mjs';
import { track, event } from './storage-fixtures.mjs';
const t=track('keyboard'),w=await createCaptureWriter(process.argv[2],{tracks:[t]});
const candidate=event(t);delete candidate.clipSequence;candidate.data.text='x'.repeat(16*1024*1024);
assert.equal(typeof global.gc,'function');global.gc();const before=process.memoryUsage().heapUsed;
const accepted=w.enqueue(candidate,1),growth=process.memoryUsage().heapUsed-before;
assert.equal(accepted,false);assert.equal(w.status.terminal.reason,'invalid-input');
assert.ok(growth<8*1024*1024,`Rejected input allocated ${growth} heap bytes`);
await w.abandon();console.log(JSON.stringify({rejectedTextBytes:candidate.data.text.length,admissionHeapGrowthBytes:growth}));
