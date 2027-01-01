// Owner-local synthetic fixture command. Cross-owner CEF tests invoke this process instead of
// importing a private writer or constructing playback files themselves. Playback still uses the sole reader.
// It writes JSON v3 takes through the test-only legacy writer, the format older versions saved; new takes are binary.
import fs from 'node:fs/promises';
import { createCaptureWriter } from './legacy-json-writer.mjs';
const [home, planFile] = process.argv.slice(2);
if (!home || !planFile) throw Error('Expected fixture home and plan');
const plan = JSON.parse(await fs.readFile(planFile, 'utf8'));
const tracks = plan.tracks.map(({ events, ...descriptor }) => descriptor);
const writer = await createCaptureWriter(home, { tracks, id: plan.id, createdUtc: plan.createdUtc, latenessMs: 0, maxDurationSeconds: plan.maxDurationSeconds ?? 120 });
try {
  const records = plan.tracks.flatMap(t => t.events).sort((a, b) => a.offsetMs - b.offsetMs || a.clipSequence - b.clipSequence);
  let ordinal = 0;
  for (const { clipSequence, ...candidate } of records) {
    if (!writer.enqueue(candidate, ++ordinal)) throw Error('Synthetic fixture writer refused event');
  }
  if (!plan.complete) writer.sealPartial('verified-prefix', plan.durationMs);
  await writer.finish(plan.durationMs, plan.stopReason ?? 'synthetic', 'Synthetic managed hands');
} finally { if (!writer.status.closed) await writer.abandon(); }
