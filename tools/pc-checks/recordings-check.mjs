// The Recorder photo and Hands check (Debug Tests only; docs/pc-checks.md): takes a photo of the running app and, where the
// app offers a Hands recording target, a 5 s Hands recording, then reads both back from the Recordings library.
import { randomUUID } from 'node:crypto';
import { decodePng, readEyeHalves } from './eye-halves.mjs';
import { recordingTake, takeLength as shown } from './webxr-hands-check.mjs';
import { countedPause } from './waits.mjs';
import { media, unanswered } from './recording-reads.mjs';

export const HANDS_S = 5, HANDS_POLLS = 20;

/**
 * Each result also reaches the report as a reading, a Photo and a Hands recording, each saying whether it was stored and
 * opened again, so a run whose stored file did not open again reads as failed and one that stored none as incomplete.
 */
export async function recordingsCheck(run, { step, api, sleep, move, reading = () => {}, checkSignal }) {
  const recorder = '/api/panel-extensions/bundled%3Ahand-recorder/';
  step(`starting ${run.label} with its saved settings. The first start after an update can take a few minutes.`);
  await run.start({ handTimeline: false });
  const results = [], missing = [];
  const outcome = { phases: [], results, missing };
  const absent = (label, error) => { const line = `${label}: not observed (${error.message}).`; missing.push(line); results.push(line); };
  const call = (method, route, body) => api(run.port, method, route, body, 15_000);
  try { await photoPart(); } catch (error) { absent('Photo', error); }
  try { await handsPart(); } catch (error) { absent('Hands', error); }
  return outcome;

  async function photoPart() {
    step('taking a photo of the running app.');
    const photo = await call('POST', '/api/screenshots/capture', {});
    if (!photo?.id) throw new Error('Capture did not name the photo');
    const library = await call('GET', '/api/screenshots/list');
    const stored = library.screenshots.find(entry => entry.id === photo.id);
    const response = stored ? await media(run.port, `/api/screenshots/image?id=${encodeURIComponent(photo.id)}`, checkSignal(15_000))
      .catch(error => { if (unanswered(error.status)) throw error; return null; }) : null;
    const image = response?.bytes ?? Buffer.alloc(0), bytes = image.byteLength;
    let opened = false;
    if (bytes >= 12) try {
      opened = response.type === 'image/jpeg' ? image[0] === 255 && image[1] === 216 && image.at(-2) === 255 && image.at(-1) === 217
        : image.toString('ascii', bytes - 8, bytes - 4) === 'IEND' && (() => { const png = decodePng(image); return png.width === stored.width && png.height === stored.height; })();
    } catch { /* Bytes were observed, but the file could not be opened. */ }
    results.push(`Photo: ${stored ? `${stored.width}x${stored.height} ${stored.layout ?? 'single'} ${stored.platform ?? ''}`.trim() : 'not listed in Recordings'}; ${opened ? `opened again, ${bytes} bytes` : 'could not be opened again'}.`);
    const photoReading = { label: 'Photo', stored: !!stored, opened, bytes, ...(stored ? { width: stored.width, height: stored.height, layout: stored.layout ?? 'single', platform: stored.platform } : {}) };
    if (opened && stored?.platform === 'headset' && stored.layout === 'sbs') {
      // The wearer's view is drawn once through each eye of one frame; identical halves would be one view drawn twice.
      try {
        const eyes = readEyeHalves(image), pct = value => `${(value * 100).toFixed(1)}%`;
        results.push(`Headset eyes (${stored.mode ?? 'unknown'} session, ${stored.scene === 'app' ? 'app scene only' : 'source not labelled'}): ${eyes.eyeWidth}x${eyes.eyeHeight} each; the halves differ in ${pct(eyes.differing)} of pixels${eyes.differing === 0 ? ', so both eyes show the same view' : ''}; transparent ${pct(eyes.transparentLeft)} left, ${pct(eyes.transparentRight)} right.`);
        photoReading.eyes = { width: eyes.eyeWidth, height: eyes.eyeHeight, differing: eyes.differing, transparentLeft: eyes.transparentLeft, transparentRight: eyes.transparentRight };
      } catch (error) { results.push(`Headset eyes: the photo could not be read back (${error.message}).`); }
    }
    reading(photoReading);
  }

  async function handsPart() {
    step('looking for a Hands recording target in the running app.');
    const before = await call('GET', recorder + 'state');
    if (!Array.isArray(before?.capture?.targets)) throw new Error('No capture state');
    const target = before.capture?.targets?.find(entry => entry.groups ? entry.groups.hands === '' : entry.eligible);
    const hands = (line, value) => { results.push(line); reading({ label: 'Hands recording', stored: false, opened: false, ...value }); return outcome; };
    if (!target) {
      const reason = before.capture?.targets?.[0]?.reason || 'no recording target';
      return hands(`Hands: not offered by this app (${reason}).`, { skipped: true, reason });
    }
    step(`recording Hands for ${HANDS_S} seconds. ${move}`);
    const owned = recordingTake(await call('POST', recorder + 'capture-start', { commandId: randomUUID(), headerId: target.headerId, targetEpoch: target.targetEpoch, only: 'hands' }));
    if (!owned?.id) throw new Error('Start did not name the take');
    await countedPause(HANDS_S, 'Reading the take back.', sleep);
    const active = recordingTake((await call('GET', recorder + 'state')).capture);
    if (active?.id !== owned.id) return hands('Hands: the recording ended before it was stopped.', { reason: 'The recording ended before it was stopped.' });
    await call('POST', recorder + 'capture-stop', { takeId: active.id });
    step('reading the Hands recording back.');
    let take = null;
    for (let i = 0; i < HANDS_POLLS && !take; i++) { take = (await call('GET', recorder + 'state')).entries.find(entry => entry.id === active.id) ?? null; if (!take) await sleep(500); }
    if (!take) return hands('Hands: the recording was not listed in Recordings after it stopped.', { reason: 'The recording was not listed in Recordings after it stopped.' });
    const skeleton = await call('POST', recorder + 'skeleton', { id: take.id }).catch(error => { if (unanswered(error.status)) throw error; return { error: error.message }; });
    const samples = Array.isArray(skeleton?.frames) ? skeleton.frames.length : null;
    const build = skeleton?.batched?.build;
    if (build) await call('POST', recorder + 'skeleton', { id: take.id, build, release: true }).catch(() => {});
    const validTrack = track => {
      const { count, entries, sizes, times, offsets, ids, joints } = track ?? {};
      const lengths = build ? sizes : [times, offsets, ids, joints].map(array => typeof array === 'string' ? Buffer.from(array, 'base64').length : -1);
      return Number.isSafeInteger(count) && count >= 0 && Number.isSafeInteger(entries) && entries >= 0 && lengths?.length === 4
        && [count * 8, (count + 1) * 4, entries * 4, entries * 21 * 3 * 4].every((size, index) => lengths[index] === size);
    };
    const tracks = skeleton?.tracks ?? [skeleton];
    const table = skeleton?.id === take.id && Array.isArray(tracks) && tracks.length > 0 && tracks.every(validTrack);
    const error = skeleton?.error || (!Number.isFinite(skeleton?.durationMs) || samples === null && !table ? 'Invalid hand frames' : null);
    results.push(error ? `Hands: stored ${shown(take.duration)}, but it could not be opened again (${error}).` : `Hands: stored ${shown(take.duration)}${take.platform ? ` on ${take.platform}` : ''}; opened again with ${samples === null ? `${skeleton.count} frames` : `${samples} preview samples`} over ${shown(skeleton.durationMs / 1000)}.`);
    reading({ label: 'Hands recording', stored: true, opened: !error, seconds: take.duration, platform: take.platform, ...(error ? { reason: error } : samples === null ? {} : { previewSamples: samples }) });
  }
}
