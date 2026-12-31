// The Recorder photo, Hands and video check (Debug Tests only; docs/pc-checks.md): takes a photo of the running app and, where
// the app offers a Hands recording target, a 5 s Hands recording; a Video part records 6 s of the app's picture. Each is read
// back from the Recordings library.
import { randomUUID } from 'node:crypto';
import { readEyeHalves } from './eye-halves.mjs';

export async function recordingsCheck(run, { step, api, sleep, move, wants = () => true, begin = () => {} }) {
  const recorder = '/api/panel-extensions/bundled%3Ahand-recorder/';
  step(`starting ${run.label} with its saved settings. The first start after an update can take a few minutes.`);
  await run.start({ handTimeline: false });
  const results = [];
  if (wants('capture')) { begin('capture'); await photoAndHands(); }
  if (wants('video')) { begin('video'); await video(); }
  return { phases: [], results };

  // One test, both views of the Station display: the clip is recorded in 2D, then in 3D, and each is read back the same way.
  async function video() {
    for (const [name, flat] of [['2D', true], ['3D', false]]) {
      step(`switching the display to ${name} for the video.`);
      const switched = await api(run.port, 'POST', '/api/run/view', { flat }).catch(error => ({ error: error.message }));
      if (switched.error) { results.push(`Video ${name}: not tested, this display cannot switch to ${name} (${switched.error}).`); continue; }
      await sleep(2000);
      await recordOne(name);
    }
    const idle = await api(run.port, 'GET', '/api/screenshots/list').then(list => list.video ?? { phase: 'idle' }).catch(error => ({ error: error.message }));
    results.push(idle.error ? `Video teardown: not checked (${idle.error}).` : `Video teardown: ${idle.phase === 'idle' ? 'no recording is left running' : `still ${idle.phase}`}.`);
  }

  async function recordOne(name) {
    const tag = `Video ${name}`;
    step(`recording the running app as a video for 6 seconds in ${name}.`);
    const started = await api(run.port, 'POST', '/api/screenshots/video-start', {}).catch(error => ({ error: error.message }));
    if (started.error) { results.push(`${tag}: not recorded (${started.error}).`); return; }
    await sleep(6000);
    const stopped = await api(run.port, 'POST', '/api/screenshots/video-stop', {}).catch(error => ({ error: error.message }));
    if (stopped.error) { results.push(`${tag}: could not be stopped (${stopped.error}).`); return; }
    step(`reading the ${name} video back.`);
    const library = await api(run.port, 'GET', '/api/screenshots/list');
    const clip = library.videos.find(entry => entry.id === started.id);
    if (!clip) { results.push(`${tag}: not listed in Recordings after it stopped.`); return; }
    const shape = `${clip.width}x${clip.height} ${clip.layout ?? 'single'} ${clip.platform ?? ''}`.trim();
    const ranged = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/video?id=${encodeURIComponent(clip.id)}`, { headers: { range: 'bytes=0-1023' } });
    const head = ranged.ok ? Buffer.from(await ranged.arrayBuffer()) : Buffer.alloc(0);
    const played = ranged.status === 206 && head.subarray(4, 8).toString() === 'ftyp';
    results.push(`${tag}: ${clip.state} ${(clip.durationMs / 1000).toFixed(1)} s at ${shape}${clip.reason ? ` (${clip.reason})` : ''}; ${played ? 'opened again by byte range' : `could not be opened by byte range (status ${ranged.status})`}.`);
    if (clip.layout !== 'sbs') { results.push(`${tag}: one view, so there is no eye to export.`); return; }
    for (const eye of ['left', 'right']) {
      const exported = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/video-eye?id=${encodeURIComponent(clip.id)}&eye=${eye}`);
      const body = exported.ok ? Buffer.from(await exported.arrayBuffer()) : Buffer.alloc(0);
      results.push(`${tag} ${eye} eye: ${body.subarray(4, 8).toString() === 'ftyp' ? `exported, ${body.byteLength} bytes` : `could not be exported (status ${exported.status})`}.`);
    }
  }

  async function photoAndHands() {
  step('taking a photo of the running app.');
  const photo = await api(run.port, 'POST', '/api/screenshots/capture', {});
  const library = await api(run.port, 'GET', '/api/screenshots/list');
  const stored = library.screenshots.find(entry => entry.id === photo.id);
  const response = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/image?id=${encodeURIComponent(photo.id)}`);
  const image = response.ok ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0), bytes = image.byteLength;
  results.push(`Photo: ${stored ? `${stored.width}x${stored.height} ${stored.layout ?? 'single'} ${stored.platform ?? ''}`.trim() : 'not listed in Recordings'}; ${bytes > 0 ? `opened again, ${bytes} bytes` : 'could not be opened again'}.`);
  if (stored?.platform === 'headset' && stored.layout === 'sbs') {
    // The wearer's view is drawn once through each eye of one frame; identical halves would be one view drawn twice.
    try {
      const eyes = readEyeHalves(image), pct = value => `${(value * 100).toFixed(1)}%`;
      results.push(`Headset eyes (${stored.mode ?? 'unknown'} session, ${stored.scene === 'app' ? 'app scene only' : 'source not labelled'}): ${eyes.eyeWidth}x${eyes.eyeHeight} each; the halves differ in ${pct(eyes.differing)} of pixels${eyes.differing === 0 ? ', so both eyes show the same view' : ''}; transparent ${pct(eyes.transparentLeft)} left, ${pct(eyes.transparentRight)} right.`);
    } catch (error) { results.push(`Headset eyes: the photo could not be read back (${error.message}).`); }
  }
  step('looking for a Hands recording target in the running app.');
  const before = await api(run.port, 'GET', recorder + 'state');
  const target = before.capture?.targets?.find(entry => entry.groups ? entry.groups.hands === '' : entry.eligible);
  if (!target) {
    results.push(`Hands: not offered by this app (${before.capture?.targets?.[0]?.reason || 'no recording target'}).`);
    return;
  }
  step(`recording Hands for 5 seconds. ${move}`);
  await api(run.port, 'POST', recorder + 'capture-start', { commandId: randomUUID(), headerId: target.headerId, targetEpoch: target.targetEpoch, only: 'hands' });
  await sleep(5000);
  const active = (await api(run.port, 'GET', recorder + 'state')).capture?.take;
  if (!active) { results.push('Hands: the recording ended before it was stopped.'); return; }
  await api(run.port, 'POST', recorder + 'capture-stop', { takeId: active.id });
  step('reading the Hands recording back.');
  let take = null;
  for (let i = 0; i < 20 && !take; i++) { take = (await api(run.port, 'GET', recorder + 'state')).entries.find(entry => entry.id === active.id) ?? null; if (!take) await sleep(500); }
  if (!take) { results.push('Hands: the recording was not listed in Recordings after it stopped.'); return; }
  const skeleton = await api(run.port, 'POST', recorder + 'skeleton', { id: take.id }).catch(error => ({ error: error.message }));
  results.push(skeleton.error ? `Hands: stored ${take.duration} s, but it could not be opened again (${skeleton.error}).` : `Hands: stored ${take.duration} s${take.platform ? ` on ${take.platform}` : ''}; opened again with ${skeleton.frames.length} frames over ${(skeleton.durationMs / 1000).toFixed(1)} s.`);
  }
}
