// Child owns only an isolated test home. It records one second of WebXR hands, then ends the process inside Save, with no
// cleanup of any kind: `sealed` ends it the moment the owner note is removed (the file is sealed and closed, nothing is
// published yet); `sync` ends it inside the seal's own sync (the file is sealed but not yet known to be durable or closed).
// `staged` and `linked` end it under the library lock, once the take's metadata is staged: `staged` before it is linked into place,
// `linked` right after, before the staged name is removed.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createCaptureWriter } from '../capture-writer.mjs';
import { SCHEMAS } from '../input-format.mjs';
import { track } from './storage-fixtures.mjs';
const [home, mode] = process.argv.slice(2), t = { ...track('hands'), trackId: 'webxr-hands', kind: 'webxr-hands', schema: { id: SCHEMAS['webxr-hands'], version: 1 }, bounds: { eventBytes: 65536, stateItems: 255, textBytes: 0 } };
let armed = false;
const remove = fs.rm, open = fs.open, link = fs.link;
if (mode === 'staged' || mode === 'linked') fs.link = async (from, to) => { if (armed && String(to).endsWith('.meta.json')) { if (mode === 'linked') await link(from, to); process.exit(0); } return link(from, to); };
else if (mode === 'sealed') fs.rm = async (target, ...rest) => { const result = await remove(target, ...rest); if (armed && String(target).endsWith('.owner')) process.exit(0); return result; };
else fs.open = async (...args) => { const handle = await open(...args); if (String(args[0]).endsWith('.xrtake')) { const sync = handle.sync.bind(handle); handle.sync = async () => { if (armed) process.exit(0); return sync(); }; } return handle; };
const writer = await createCaptureWriter(home, { tracks: [t] });
for (let frame = 0; frame < 60; frame++) {
  const offsetMs = frame * 1000 / 60, joints = Array.from({ length: 21 }, (_, j) => ({ valid: true, position: [j / 100, frame / 1000, -0.3], radius: 0.01 }));
  writer.enqueue({ trackId: t.trackId, trackSequence: frame + 1, offsetMs, sourceSequence: frame + 1, clocks: { captureMs: 1000 + offsetMs, publishMs: null, arrivalMs: null }, uncertaintyMs: 0, origin: 'physical', data: { type: 'webxr-hands', sample: { sequence: frame + 1, captureTimeMs: 1000 + offsetMs, frameEpoch: 1, hands: [{ handedness: 'left', joints }] } } }, frame + 1);
}
await writer.checkpoint(500);
await fs.writeFile(path.join(home, 'take-id'), writer.id);
armed = true;
await writer.finish(1000);
process.exit(3);
