// The Recorder photo, Hands and video check (Debug Tests only; docs/pc-checks.md): takes a photo of the running app and, where
// the app offers a Hands recording target, a 5 s Hands recording; a Video part records 6 s of the app's picture. Each is read
// back from the Recordings library.
import { createHash, randomUUID } from 'node:crypto';
import { meanHalves, readEyeHalves } from './eye-halves.mjs';
import { describeProbe, probeClip } from './clip-probe.mjs';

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
    let reached = false;
    for (const [name, flat] of [['2D', true], ['3D', false]]) {
      step(`switching the display to ${name} for the video.`);
      const switched = await api(run.port, 'POST', '/api/run/view', { flat }).catch(error => ({ error: error.message }));
      if (switched.error) { results.push(`Video ${name}: not tested, this display cannot switch to ${name} (${switched.error}).`); continue; }
      const shown = await showing(!flat);
      if (!shown.ok) { results.push(`Video ${name}: not tested, the display did not reach ${name} (${shown.why}).`); continue; }
      reached = true;
      await recordOne(name, shown.status);
    }
    if (reached) await lossAndEnd();  // a display that never reached a view records nothing
    const idle = await api(run.port, 'GET', '/api/screenshots/list').then(list => list.video ?? { phase: 'idle' }).catch(error => ({ error: error.message }));
    results.push(idle.error ? `Video teardown: not checked (${idle.error}).` : `Video teardown: ${idle.phase === 'idle' ? 'no recording is left running' : `still ${idle.phase}`}.`);
  }

  // The display answers the switch asynchronously, so the view is read back from the run's own status until it reports the asked mode and a picture size.
  async function showing(stereo) {
    let last = 'no status';
    for (let i = 0; i < 30; i++) {
      const state = await api(run.port, 'GET', '/api/run/state').catch(error => ({ error: error.message }));
      const status = state.status;
      last = state.error ?? (status ? `${status.stereo ? '3D' : '2D'}, ${status.eyeW}x${status.eyeH}` : 'no status');
      if (status && !!status.stereo === stereo && status.eyeW > 0 && status.eyeH > 0) return { ok: true, status };
      await sleep(1000);
    }
    return { ok: false, why: `last read ${last}` };
  }

  // Page rate read once a second from the run's status, so the cost of recording is a measured number of the same page with recording off and on.
  async function pageRate(seconds) {
    const reads = [];
    for (let i = 0; i < seconds; i++) {
      await sleep(1000);
      const status = (await api(run.port, 'GET', '/api/run/state').catch(() => ({}))).status;
      if (typeof status?.pageFps === 'number') reads.push(status.pageFps);
    }
    reads.sort((a, b) => a - b);
    return reads.length ? reads[Math.floor(reads.length / 2)] : null;
  }

  async function recordOne(name, shown) {
    const tag = `Video ${name}`;
    step(`reading the ${name} page rate for 4 seconds with recording off.`);
    const off = await pageRate(4);
    const photoHalves = shown.stereo ? await photoMeans() : null;
    step(`recording the running app as a video for 6 seconds in ${name}.`);
    const started = await api(run.port, 'POST', '/api/screenshots/video-start', {}).catch(error => ({ error: error.message }));
    if (started.error) { results.push(`${tag}: not recorded (${started.error}).`); return; }
    const on = await pageRate(6);
    const after = (await api(run.port, 'GET', '/api/run/state').catch(() => ({}))).status;
    results.push(`${tag} source: ${after && after.stereo === shown.stereo && after.eyeW === shown.eyeW && after.eyeH === shown.eyeH ? 'the app kept its mode and size while it was recorded' : 'the app changed its mode or size while it was recorded'}.`);
    const rate = value => value === null ? 'not reported' : `${value.toFixed(1)} fps`;
    results.push(`${tag} page rate: ${rate(off)} with recording off, ${rate(on)} with it on${off !== null && on !== null ? ` (${on - off >= 0 ? '+' : ''}${(on - off).toFixed(1)} fps)` : ''}; the display was ${shown.stereo ? '3D' : '2D'} at ${shown.eyeW}x${shown.eyeH} per eye.`);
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
    // Actual mode, in one place: what the encoder was asked for against what the display showed.
    const wide = shown.stereo ? shown.eyeW * 2 : shown.eyeW;
    results.push(`${tag} mode: ${clip.width === wide && clip.height === shown.eyeH ? 'the display\'s own size' : `stepped down to ${clip.width}x${clip.height} from ${wide}x${shown.eyeH}`}; ${(clip.durationMs / 1000).toFixed(1)} s kept for a 6 s recording.`);
    await decodeBack(tag, clip, photoHalves);
    if (clip.layout !== 'sbs') { results.push(`${tag}: one view, so there is no eye to export.`); return; }
    const digests = {};
    for (const eye of ['left', 'right']) {
      const exported = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/video-eye?id=${encodeURIComponent(clip.id)}&eye=${eye}`);
      const body = exported.ok ? Buffer.from(await exported.arrayBuffer()) : Buffer.alloc(0);
      digests[eye] = createHash('sha256').update(body).digest('hex');
      results.push(`${tag} ${eye} eye: ${body.subarray(4, 8).toString() === 'ftyp' ? `exported, ${body.byteLength} bytes` : `could not be exported (status ${exported.status})`}.`);
    }
    if (digests.left && digests.right) results.push(`${tag} eyes: ${digests.left === digests.right ? 'the left and right exports are identical, so the two eyes were not told apart' : 'the left and right exports differ'}.`);
  }

  // The photo taken just before a stereo clip: each half's colour is what the clip's matching eye is read against.
  async function photoMeans() {
    try {
      const photo = await api(run.port, 'POST', '/api/screenshots/capture', {});
      const response = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/image?id=${encodeURIComponent(photo.id)}`);
      return response.ok ? meanHalves(Buffer.from(await response.arrayBuffer())) : null;
    } catch { return null; }
  }

  // Decoded by the host's own decoder: pictures, cadence, a seek and the colour of each eye.
  async function decodeBack(tag, clip, photoHalves) {
    const host = await api(run.port, 'GET', '/api/host').catch(() => ({}));
    const whole = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/video?id=${encodeURIComponent(clip.id)}`);
    if (!host.exe || !whole.ok) { results.push(`${tag} decoded: not read (${host.exe ? `the clip could not be fetched, status ${whole.status}` : 'the panel did not name the host program'}).`); return; }
    const bytes = Buffer.from(await whole.arrayBuffer());
    const left = await probeClip(host.exe, bytes, 'left');
    const right = clip.layout === 'sbs' ? await probeClip(host.exe, bytes, 'right') : null;
    if (left.error || right?.error) { results.push(`${tag} decoded: the host could not decode it (${left.error ?? right.error}).`); return; }
    results.push(...describeProbe(tag, clip, left, right, photoHalves));
  }

  async function listed() { return api(run.port, 'GET', '/api/screenshots/list').catch(() => ({ videos: [] })); }

  // Loss or resize while recording (the display changes view, so the picture changes size), then the app ending during a recording.
  async function lossAndEnd() {
    const started = await api(run.port, 'POST', '/api/screenshots/video-start', {}).catch(error => ({ error: error.message }));
    if (started.error) { results.push(`Video resize: not tested (${started.error}).`); return; }
    await sleep(2000);
    step('changing the display view while the video records.');
    const switched = await api(run.port, 'POST', '/api/run/view', { flat: true }).catch(error => ({ error: error.message }));
    await sleep(3000);
    const stopped = await api(run.port, 'POST', '/api/screenshots/video-stop', {}).catch(error => ({ error: error.message }));
    const clip = (await listed()).videos.find(entry => entry.id === started.id);
    results.push(`Video resize: ${switched.error ? `the display could not change view (${switched.error})` : clip ? `the clip is ${clip.state}, ${(clip.durationMs / 1000).toFixed(1)} s${clip.reason ? ` (${clip.reason})` : ''}` : 'no clip was kept'}${stopped.error ? `; stopping answered ${stopped.error}` : ''}.`);
    step('closing the app while a video records.');
    const second = await api(run.port, 'POST', '/api/screenshots/video-start', {}).catch(error => ({ error: error.message }));
    if (second.error) { results.push(`Video app end: not tested (${second.error}).`); return; }
    await sleep(2000);
    const clipsBefore = (await listed()).videos.length;
    await run.stopRun();
    let ended = null;
    for (let i = 0; i < 20 && !ended; i++) {
      const found = (await listed()).videos.find(entry => entry.id === second.id);
      if (found && found.state !== 'recording') ended = found; else await sleep(500);
    }
    const after = await listed();
    const saved = ended ? `the clip was saved as ${ended.state}, ${(ended.durationMs / 1000).toFixed(1)} s${ended.reason ? ` (${ended.reason})` : ''}` : 'the clip was not saved after the app closed';
    results.push(`Video app end: ${saved}; ${after.videos.length === clipsBefore ? 'no duplicate clip' : `${after.videos.length - clipsBefore} clips were added`}; ${after.video?.phase === 'recording' ? 'a recording is still running' : 'no recording is left running'}.`);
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
