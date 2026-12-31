// The Recorder photo and Hands check (Debug Tests only; docs/pc-checks.md): takes a photo of the running app and, where the
// app offers a Hands recording target, a 5 s Hands recording, then reads both back from the Recordings library.
import { randomUUID } from 'node:crypto';

export async function recordingsCheck(run, { step, api, sleep, move }) {
  const recorder = '/api/panel-extensions/bundled%3Ahand-recorder/';
  step(`starting ${run.label} with its saved settings. The first start after an update can take a few minutes.`);
  await run.start({ handTimeline: false });
  const results = [];
  step('taking a photo of the running app.');
  const photo = await api(run.port, 'POST', '/api/screenshots/capture', {});
  const library = await api(run.port, 'GET', '/api/screenshots/list');
  const stored = library.screenshots.find(entry => entry.id === photo.id);
  const response = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/image?id=${encodeURIComponent(photo.id)}`);
  const bytes = response.ok ? (await response.arrayBuffer()).byteLength : 0;
  results.push(`Photo: ${stored ? `${stored.width}x${stored.height} ${stored.layout ?? 'single'} ${stored.platform ?? ''}`.trim() : 'not listed in Recordings'}; ${bytes > 0 ? `opened again, ${bytes} bytes` : 'could not be opened again'}.`);
  step('looking for a Hands recording target in the running app.');
  const before = await api(run.port, 'GET', recorder + 'state');
  const target = before.capture?.targets?.find(entry => entry.groups ? entry.groups.hands === '' : entry.eligible);
  if (!target) {
    results.push(`Hands: not offered by this app (${before.capture?.targets?.[0]?.reason || 'no recording target'}).`);
    return { phases: [], results };
  }
  step(`recording Hands for 5 seconds. ${move}`);
  await api(run.port, 'POST', recorder + 'capture-start', { commandId: randomUUID(), headerId: target.headerId, targetEpoch: target.targetEpoch, only: 'hands' });
  await sleep(5000);
  const active = (await api(run.port, 'GET', recorder + 'state')).capture?.take;
  if (!active) { results.push('Hands: the recording ended before it was stopped.'); return { phases: [], results }; }
  await api(run.port, 'POST', recorder + 'capture-stop', { takeId: active.id });
  step('reading the Hands recording back.');
  let take = null;
  for (let i = 0; i < 20 && !take; i++) { take = (await api(run.port, 'GET', recorder + 'state')).entries.find(entry => entry.id === active.id) ?? null; if (!take) await sleep(500); }
  if (!take) { results.push('Hands: the recording was not listed in Recordings after it stopped.'); return { phases: [], results }; }
  const skeleton = await api(run.port, 'POST', recorder + 'skeleton', { id: take.id }).catch(error => ({ error: error.message }));
  results.push(skeleton.error ? `Hands: stored ${take.duration} s, but it could not be opened again (${skeleton.error}).` : `Hands: stored ${take.duration} s${take.platform ? ` on ${take.platform}` : ''}; opened again with ${skeleton.frames.length} frames over ${(skeleton.durationMs / 1000).toFixed(1)} s.`);
  return { phases: [], results };
}
