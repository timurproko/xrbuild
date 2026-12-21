import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCaptureWriter } from '../capture-writer.mjs';
import { handsCaptureAdapter } from '../hands-capture.mjs';

const { workspace, id, durationMs, name, frames } = JSON.parse(readFileSync(0, 'utf8'));
const track = handsCaptureAdapter().descriptor({ owner: 'core', provider: 'simulated', sourceEpoch: 'source', observationEpoch: 'track', sessionId: 'session' }, 0);
const writer = await createCaptureWriter(workspace, { id, tracks: [track], maxDurationSeconds: durationMs / 1000 });
try {
  const sourceOriginMs = frames[0].captureTimeMs;
  assert.ok(writer.enqueue({ trackId: track.trackId, trackSequence: 1, offsetMs: 0, sourceSequence: null, clocks: { captureMs: null, publishMs: null, arrivalMs: null }, uncertaintyMs: null, origin: 'boundary', data: { type: 'clock-segment', mapping: { segment: 1, sourceOriginMs, offsetOriginMs: 0, scale: 1, uncertaintyMs: 0 } } }, 1));
  for (const [i, frame] of frames.entries()) {
    const sequence = i + 1, { captureTimeMs, hostTimeMs: publishTimeMs } = frame;
    assert.ok(writer.enqueue({ trackId: track.trackId, trackSequence: i + 2, offsetMs: captureTimeMs - sourceOriginMs, sourceSequence: sequence, clocks: { captureMs: captureTimeMs, publishMs: publishTimeMs, arrivalMs: null }, uncertaintyMs: 0, origin: 'physical', data: { type: 'publication', sample: { sequence, captureTimeMs, publishTimeMs, frame } } }, i + 2));
  }
} catch (error) { await writer.abandon(); throw error; }
await writer.finish(durationMs, 'user', name);
