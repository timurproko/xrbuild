// Child owns only an isolated test home. It drives the writer as the capture coordinator does: events are admitted as they
// occur, the watermark trails the active time by the 500 ms lateness allowance, and a checkpoint is taken whenever the
// watermark has moved 250 ms since the last one, on a 25 ms tick. The active clock is virtual so the kill lands exactly where
// the test says (a third argument stops the events after that time, so the rest of the take is quiet); the files, syncs and process exit are real. It then dies without closing anything.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createCaptureWriter } from '../capture-writer.mjs';
import { SCHEMAS } from '../input-format.mjs';
import { track } from './storage-fixtures.mjs';
const [home, killAt, quietAfter] = process.argv.slice(2), kill = Number(killAt), quiet = quietAfter === undefined ? Infinity : Number(quietAfter), t = { ...track('hands'), trackId: 'webxr-hands', kind: 'webxr-hands', schema: { id: SCHEMAS['webxr-hands'], version: 1 }, bounds: { eventBytes: 65536, stateItems: 255, textBytes: 0 } };
const writer = await createCaptureWriter(home, { tracks: [t], latenessMs: 500 });
const frameAt = frame => {
  const offsetMs = frame * 1000 / 72, joints = Array.from({ length: 21 }, (_, j) => ({ valid: true, position: [j / 100, frame / 1000, -0.3], radius: 0.01 }));
  return { trackId: t.trackId, trackSequence: frame + 1, offsetMs, sourceSequence: frame + 1, clocks: { captureMs: 1000 + offsetMs, publishMs: null, arrivalMs: null }, uncertaintyMs: 0, origin: 'physical', data: { type: 'webxr-hands', sample: { sequence: frame + 1, captureTimeMs: 1000 + offsetMs, frameEpoch: 1, hands: [{ handedness: 'left', joints }] } } };
};
let frame = 0, lastCheckpoint = 0;
for (let active = 0; active <= kill; active += 25) {
  while (frame * 1000 / 72 <= Math.min(active, quiet)) { if (!writer.enqueue(frameAt(frame), frame + 1)) throw new Error(`refused ${JSON.stringify(writer.status.terminal)}`); frame++; }
  const watermark = active - 500;
  if (watermark >= 0 && watermark >= lastCheckpoint + 250) { lastCheckpoint = watermark; await writer.checkpoint(watermark); }
}
await fs.writeFile(path.join(home, 'take-id'), writer.id);
process.exit(0);
