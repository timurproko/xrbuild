// The Recorder photo and Hands check (Debug Tests only; docs/pc-checks.md): takes a photo of the running app and, where the
// app offers a Hands recording target, a 5 s Hands recording, then reads both back from the Recordings library.
import { randomUUID } from 'node:crypto';
import { readEyeHalves } from './eye-halves.mjs';
import { recordingTake, takeLength as shown } from './webxr-hands-check.mjs';
import { countedPause } from './waits.mjs';

/**
 * Each result also reaches the report as a reading, a Photo and a Hands recording, each saying whether it was stored and
 * opened again, so a run whose stored file did not open again reads as failed and one that stored none as incomplete.
 */
export async function recordingsCheck(run, { step, api, sleep, move, reading = () => {} }) {
  const recorder = '/api/panel-extensions/bundled%3Ahand-recorder/';
  step(`starting ${run.label} with its saved settings. The first start after an update can take a few minutes.`);
  await run.start({ handTimeline: false });
  const results = [];
  step('taking a photo of the running app.');
  const photo = await api(run.port, 'POST', '/api/screenshots/capture', {});
  const library = await api(run.port, 'GET', '/api/screenshots/list');
  const stored = library.screenshots.find(entry => entry.id === photo.id);
  const response = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/image?id=${encodeURIComponent(photo.id)}`);
  const image = response.ok ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0), bytes = image.byteLength;
  results.push(`Photo: ${stored ? `${stored.width}x${stored.height} ${stored.layout ?? 'single'} ${stored.platform ?? ''}`.trim() : 'not listed in Recordings'}; ${bytes > 0 ? `opened again, ${bytes} bytes` : 'could not be opened again'}.`);
  const photoReading = { label: 'Photo', stored: !!stored, opened: bytes > 0, bytes, ...(stored ? { width: stored.width, height: stored.height, layout: stored.layout ?? 'single', platform: stored.platform } : {}) };
  if (stored?.platform === 'headset' && stored.layout === 'sbs') {
    // The wearer's view is drawn once through each eye of one frame; identical halves would be one view drawn twice.
    try {
      const eyes = readEyeHalves(image), pct = value => `${(value * 100).toFixed(1)}%`;
      results.push(`Headset eyes (${stored.mode ?? 'unknown'} session, ${stored.scene === 'app' ? 'app scene only' : 'source not labelled'}): ${eyes.eyeWidth}x${eyes.eyeHeight} each; the halves differ in ${pct(eyes.differing)} of pixels${eyes.differing === 0 ? ', so both eyes show the same view' : ''}; transparent ${pct(eyes.transparentLeft)} left, ${pct(eyes.transparentRight)} right.`);
      photoReading.eyes = { width: eyes.eyeWidth, height: eyes.eyeHeight, differing: eyes.differing, transparentLeft: eyes.transparentLeft, transparentRight: eyes.transparentRight };
    } catch (error) { results.push(`Headset eyes: the photo could not be read back (${error.message}).`); }
  }
  reading(photoReading);
  step('looking for a Hands recording target in the running app.');
  const before = await api(run.port, 'GET', recorder + 'state');
  const target = before.capture?.targets?.find(entry => entry.groups ? entry.groups.hands === '' : entry.eligible);
  const hands = (line, value) => { results.push(line); reading({ label: 'Hands recording', stored: false, opened: false, ...value }); return { phases: [], results }; };
  if (!target) {
    const reason = before.capture?.targets?.[0]?.reason || 'no recording target';
    return hands(`Hands: not offered by this app (${reason}).`, { skipped: true, reason });
  }
  step(`recording Hands for 5 seconds. ${move}`);
  await api(run.port, 'POST', recorder + 'capture-start', { commandId: randomUUID(), headerId: target.headerId, targetEpoch: target.targetEpoch, only: 'hands' });
  await countedPause(5, 'Reading the take back.', sleep);
  const active = recordingTake((await api(run.port, 'GET', recorder + 'state')).capture);
  if (!active) return hands('Hands: the recording ended before it was stopped.', { reason: 'The recording ended before it was stopped.' });
  await api(run.port, 'POST', recorder + 'capture-stop', { takeId: active.id });
  step('reading the Hands recording back.');
  let take = null;
  for (let i = 0; i < 20 && !take; i++) { take = (await api(run.port, 'GET', recorder + 'state')).entries.find(entry => entry.id === active.id) ?? null; if (!take) await sleep(500); }
  if (!take) return hands('Hands: the recording was not listed in Recordings after it stopped.', { reason: 'The recording was not listed in Recordings after it stopped.' });
  const skeleton = await api(run.port, 'POST', recorder + 'skeleton', { id: take.id }).catch(error => ({ error: error.message }));
  // The viewer keeps at most 48 evenly spaced samples of a take to draw its preview: that count is not the take's frame count.
  results.push(skeleton.error ? `Hands: stored ${shown(take.duration)}, but it could not be opened again (${skeleton.error}).` : `Hands: stored ${shown(take.duration)}${take.platform ? ` on ${take.platform}` : ''}; opened again with ${skeleton.frames.length} preview samples over ${shown(skeleton.durationMs / 1000)}.`);
  reading({ label: 'Hands recording', stored: true, opened: !skeleton.error, seconds: take.duration, platform: take.platform, ...(skeleton.error ? { reason: skeleton.error } : { previewSamples: skeleton.frames.length }) });
  return { phases: [], results };
}
