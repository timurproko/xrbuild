// Child owns only an isolated test home. It records 5 s of WebXR hands, checkpoints at 3.5 s and dies without closing anything.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createCaptureWriter } from '../capture-writer.mjs';
import { handsPlace } from '../library.mjs';
import { SCHEMAS } from '../input-format.mjs';
import { track } from './storage-fixtures.mjs';
const [home, layout] = process.argv.slice(2), t = { ...track('hands'), trackId: 'webxr-hands', kind: 'webxr-hands', schema: { id: SCHEMAS['webxr-hands'], version: 1 }, bounds: { eventBytes: 65536, stateItems: 255, textBytes: 0 } };
const writer = await createCaptureWriter(layout === 'hands' ? handsPlace(home) : home, { tracks: [t] });
for (let frame = 0; frame < 300; frame++) {
  const offsetMs = frame * 1000 / 60, joints = Array.from({ length: 21 }, (_, j) => ({ valid: true, position: [j / 100, frame / 1000, -0.3], radius: 0.01 }));
  writer.enqueue({ trackId: t.trackId, trackSequence: frame + 1, offsetMs, sourceSequence: frame + 1, clocks: { captureMs: 1000 + offsetMs, publishMs: null, arrivalMs: null }, uncertaintyMs: 0, origin: 'physical', data: { type: 'webxr-hands', sample: { sequence: frame + 1, captureTimeMs: 1000 + offsetMs, frameEpoch: 1, hands: [{ handedness: 'left', joints }] } } }, frame + 1);
}
await writer.checkpoint(3500);
await fs.writeFile(path.join(home, 'take-id'), writer.id);
// Bypass cleanup exactly as an abruptly exiting process does.
process.exit(0);
