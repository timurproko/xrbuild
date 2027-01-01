// The Recorder photo, Hands and video check (Debug Tests only; docs/pc-checks.md): takes a photo of the running app and, where
// the app offers a Hands recording target, a 5 s Hands recording; a Video part records the app's picture. Each is read
// back from the Recordings library.
import { createHash, randomUUID } from 'node:crypto';
import { meanHalves, readEyeHalves } from './eye-halves.mjs';
import { describeProbe, describeSource, probeClip, toolsBeside } from './clip-probe.mjs';
import { recordingTake, takeLength as shown } from './webxr-hands-check.mjs';

const FORMAT_NAMES = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1' };

/** The Photo and Hands results also reach the report as readings that say whether each was stored and opened again, so a stored file that did not open again reads as failed and one not stored as incomplete. */
export async function recordingsCheck(run, { step, api, sleep, move, wants = () => true, begin = () => {}, reading = () => {} }) {
  const recorder = '/api/panel-extensions/bundled%3Ahand-recorder/';
  step(`starting ${run.label} with its saved settings. The first start after an update can take a few minutes.`);
  await run.start({ handTimeline: false });
  const results = [], faults = [], missing = [], used = new Set();
  if (wants('capture')) { begin('capture'); await photoAndHands(); }
  if (wants('video')) { begin('video'); await video(); }
  return { phases: [], results, faults, missing };

  // One test, every format this GPU records, both views of the Station display: each clip is recorded in 2D, then in 3D, and read back the same way.
  async function video() {
    let reached = false;
    const offered = await api(run.port, 'GET', '/api/screenshots/video-formats').catch(error => ({ error: error.message }));
    if (offered.error || !offered.formats?.length) {
      const why = offered.error ? `the formats this PC records could not be read (${offered.error})` : `this PC records no video format${offered.reason ? ` (${offered.reason})` : ''}`;
      results.push(`Video: not tested, ${why}.`); missing.push(`Video: ${why}.`); return;
    }
    results.push(`Video formats: this PC records ${offered.formats.map(name => FORMAT_NAMES[name] ?? name).join(', ')}.`);
    // A view this display cannot reach is reported once, not again for each format.
    const missed = new Set();
    for (const format of offered.formats) for (const [name, flat] of [['2D', true], ['3D', false]]) {
      if (missed.has(name)) continue;
      step(`switching the display to ${name} for the video.`);
      const switched = await api(run.port, 'POST', '/api/run/view', { flat }).catch(error => ({ error: error.message }));
      if (switched.error) { missed.add(name); results.push(`Video ${name}: not tested, this display cannot switch to ${name} (${switched.error}).`); missing.push(`Video ${name}: the display cannot switch to ${name}.`); continue; }
      const shown = await showing(!flat);
      if (!shown.ok) { missed.add(name); results.push(`Video ${name}: not tested, the display did not reach ${name} (${shown.why}).`); missing.push(`Video ${name}: the display did not reach ${name}.`); continue; }
      reached = true;
      await recordOne(name, shown.status, format);
    }
    if (reached) await lossAndEnd();  // a display that never reached a view records nothing
    // Saving ends by itself once the clip settles; one 5 s budget covers every read and sleep, and the last poll decides: a poll that missed the budget is 'not read', never a live recorder.
    // Each poll gets at least one second, so a recorder that really is still recording is read as recording, not as an unread library because the last poll came in the budget's final milliseconds.
    const settleBy = Date.now() + 5000, budget = () => Math.max(1000, settleBy - Date.now());
    let left = phaseOf(await listed(budget()));
    while (left !== 'idle' && Date.now() < settleBy) { await sleep(Math.min(500, Math.max(1, settleBy - Date.now()))); left = phaseOf(await listed(budget())); }
    if (left === 'not read') missing.push('Video teardown: the library could not be read.'); else if (left !== 'idle') faults.push(`Video teardown: the recorder is still ${left}.`);
    results.push(`Video teardown: ${left === 'idle' ? 'no recording is left running' : left === 'not read' ? 'not checked, the library could not be read' : `still ${left}`}.`);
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

  // Page rate read once a second from the run's status: one sample per second, with the window named by its sample count, not a capture time.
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

  async function recordOne(name, shown, format) {
    const tag = `Video ${FORMAT_NAMES[format] ?? format} ${name}`;
    step(`reading four one-second ${name} page-rate samples with recording off.`);
    const off = await pageRate(4);
    const photoHalves = shown.stereo ? await photoMeans() : null;
    step(`recording the running app as a video in ${name}.`);
    const before = await listed(10_000);
    if (!before) { results.push(`${tag}: not recorded, the library could not be read before it started.`); missing.push(`${tag}: the library could not be read before the recording.`); return; }
    const known = new Set(before.videos.map(entry => entry.id));
    const started = await api(run.port, 'POST', '/api/screenshots/video-start', { format }).catch(error => ({ error: error.message }));
    if (started.error) { results.push(`${tag}: not recorded (${started.error}).`); missing.push(`${tag}: the recording did not start.`); return; }
    if (known.has(started.id)) { faults.push(`${tag}: the panel gave back a clip id already in the library.`); return; }
    if (!fresh(tag, started.id)) return;
    // A photo in the middle of the recording shows the app's picture while the clip is being made.
    const onFirst = await pageRate(3);
    const photoMid = photoHalves ? await photoMeans() : null;
    const onLast = await pageRate(3);
    const on = onFirst === null || onLast === null ? onFirst ?? onLast : (onFirst + onLast) / 2;
    const after = (await api(run.port, 'GET', '/api/run/state').catch(() => ({}))).status;
    // A recording whose app changed mode or size, or whose page rate was never read, has nothing sound to compare against.
    const drifted = !!after && (after.stereo !== shown.stereo || after.eyeW !== shown.eyeW || after.eyeH !== shown.eyeH);
    if (!after) missing.push(`${tag}: the app's mode and size could not be read after the recording.`);
    else if (drifted) missing.push(`${tag}: the app changed its mode or size while it was recorded, so the clip is not compared.`);
    if (off === null || on === null) missing.push(`${tag}: the page rate was not read with recording ${off === null ? 'off' : 'on'}.`);
    results.push(`${tag} source: ${!after ? 'not read, the app status could not be read afterwards' : drifted ? 'the app changed its mode or size while it was recorded' : 'the app kept its mode and size while it was recorded'}.`);
    const rate = value => value === null ? 'not reported' : `${value.toFixed(1)} fps`;
    results.push(`${tag} page rate: ${rate(off)} with recording off, ${rate(on)} with it on${off !== null && on !== null ? ` (${on - off >= 0 ? '+' : ''}${(on - off).toFixed(1)} fps)` : ''}; the display was ${shown.stereo ? '3D' : '2D'} at ${shown.eyeW}x${shown.eyeH} per eye${shown.stereo ? '; a photo taken during the recording ran between the two batches of samples, so no sample window holds it' : ''}.`);
    const stopped = await api(run.port, 'POST', '/api/screenshots/video-stop', {}).catch(error => ({ error: error.message }));
    if (stopped.error) { results.push(`${tag}: could not be stopped (${stopped.error}).`); missing.push(`${tag}: the recording could not be stopped.`); return; }
    // The last photo is taken after Stop, beside the first and the one taken during the recording; their agreement is only a hint, never proof of a steady scene or of the eye.
    const photoAfter = photoHalves ? await photoMeans() : null;
    step(`reading the ${name} video back.`);
    const library = await listed(10_000);
    if (library === null) { results.push(`${tag}: not read back, the library could not be read after it stopped.`); missing.push(`${tag}: the library could not be read after it stopped.`); return; }
    const clip = library.videos.find(entry => entry.id === started.id);
    if (!clip) { results.push(`${tag}: not listed in Recordings after it stopped.`); faults.push(`${tag}: not listed in Recordings after it stopped.`); return; }
    const shape = `${clip.width}x${clip.height} ${clip.platform ?? ''}`.trim();
    results.push(`${tag}: ${clip.state} ${(clip.durationMs / 1000).toFixed(1)} s at ${shape}${clip.reason ? ` (${clip.reason})` : ''}.`);
    // The list's own numbers are stored metadata; the decoded size below is what is compared with the display.
    results.push(`${tag} mode: listed as ${clip.width}x${clip.height}${shown.stereo ? ' (a 3D run records one eye)' : ''}, ${(clip.durationMs / 1000).toFixed(1)} s stored.`);
    await readBack(tag, clip, shown, photoHalves && { ...photoHalves, mid: photoMid, after: photoAfter }, format, !drifted && !!after);
  }

  // Photos taken before, during and after a 3D clip, untimed against its frames: their halves are only a hint about which eye was recorded.
  // Only a photo the panel stored as two pictures side by side is a reference; a single picture is never split. One deadline covers the fetch and its body, as every other read here.
  async function photoMeans() {
    try {
      const photo = await api(run.port, 'POST', '/api/screenshots/capture', {});
      if (photo.layout !== 'sbs') return null;
      const response = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/image?id=${encodeURIComponent(photo.id)}`, { signal: AbortSignal.timeout(30_000) });
      return response.ok ? meanHalves(Buffer.from(await response.arrayBuffer())) : null;
    } catch { return null; }
  }

  // A fetch that throws or gets a server error is no reading (null), so it leaves the run incomplete; any other answer is what the panel said.
  // One deadline covers the whole read, body included; a busy or timed-out reply (408, 425, 429, 5xx) is no reading either.
  async function get(url, headers) {
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
      if (response.status >= 500 || [408, 425, 429].includes(response.status)) return null;
      return { ok: response.ok, status: response.status, bytes: response.ok ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0) };
    } catch { return null; }
  }

  function sha(bytes) { return createHash('sha256').update(bytes).digest('hex'); }

  // One readback path, by the FFmpeg shipped beside the host: the stored clip is decoded as stored, against the display's picture size and,
  // in 3D, a hint from the photo halves. The stored bytes are compared before and after, so reading the clip back never changes it.
  async function readBack(tag, clip, shown, photoHalves, format, comparable) {
    const base = `http://127.0.0.1:${run.port}/api/screenshots`;
    const host = await api(run.port, 'GET', '/api/host').catch(() => ({}));
    const whole = await get(`${base}/video?id=${encodeURIComponent(clip.id)}`);
    if (!whole?.ok) { results.push(`${tag} decoded: not read (the clip could not be fetched${whole ? `, status ${whole.status}` : ''}).`); (whole ? faults : missing).push(`${tag}: the stored clip could not be fetched.`); return; }
    const stored = whole.bytes;
    const ranged = await get(`${base}/video?id=${encodeURIComponent(clip.id)}`, { range: 'bytes=0-1023' });
    const rangeOk = ranged?.status === 206 && ranged.bytes.equals(stored.subarray(0, 1024));
    results.push(`${tag} range: ${rangeOk ? 'the first 1 KiB by byte range is the stored bytes' : ranged ? `byte range did not return the stored bytes (status ${ranged.status})` : 'not read, the byte range could not be fetched'}.`);
    if (!rangeOk) (ranged ? faults : missing).push(`${tag}: ${ranged ? 'a byte range did not return the stored bytes' : 'the byte range could not be fetched'}.`);
    const tools = host.exe ? toolsBeside(host.exe) : null;
    const source = tools ? await probeClip(tools, stored) : null;
    if (!tools) { results.push(`${tag} decoded: not read (the panel did not name the host program).`); missing.push(`${tag}: the panel did not name the host program to decode with.`); }
    else if (source.error) { results.push(`${tag} decoded: FFmpeg could not read it (${source.error}).`); (source.unavailable ? missing : faults).push(`${tag}: ${source.unavailable ? 'the FFmpeg tools beside the host could not be run' : 'FFmpeg could not decode it'}.`); }
    else {
      results.push(...describeSource(tag, { format, dropped: clip.dropped, ...(comparable ? { width: shown.eyeW, height: shown.eyeH } : {}) }, source, faults));
      results.push(...describeProbe(tag, clip, source, comparable ? photoHalves : null, faults, missing));
      if (!comparable) results.push(`${tag} eye pixels: NOT PROVEN, the display's mode or size was not held.`);
      else if (shown.stereo && !photoHalves) missing.push(`${tag}: no photo could be taken to tell which eye the picture holds.`);
    }
    const again = await get(`${base}/video?id=${encodeURIComponent(clip.id)}`);
    // A second read the panel answered with no clip is a clip that vanished; one that got no answer is no reading.
    if (!again?.ok) { results.push(`${tag} stored bytes: ${again ? `gone when read again (status ${again.status})` : 'not read again, so not compared'}.`); (again ? faults : missing).push(again ? `${tag}: the stored clip disappeared while it was read back.` : `${tag}: the stored bytes could not be read again to compare.`); return; }
    const unchanged = sha(again.bytes) === sha(stored);
    results.push(`${tag} stored bytes: ${unchanged ? 'unchanged by reading' : 'changed while the clip was read back'}.`);
    if (!unchanged) faults.push(`${tag}: the stored bytes changed while it was read back.`);
  }

  // A clip that was ended by a resize or by the app closing is decoded before its metadata is taken for a playable video.
  async function decodes(tag, clip) {
    const host = await api(run.port, 'GET', '/api/host').catch(() => ({}));
    if (!host.exe) { missing.push(`${tag}: the panel did not name the host program to decode with.`); return `${tag} decoded: NOT PROVEN (the panel did not name the host program).`; }
    const response = await get(`http://127.0.0.1:${run.port}/api/screenshots/video?id=${encodeURIComponent(clip.id)}`);
    if (!response?.ok) { (response ? faults : missing).push(`${tag}: the stored clip could not be fetched.`); return `${tag} decoded: not read (the clip could not be fetched${response ? `, status ${response.status}` : ''}).`; }
    const probe = await probeClip(toolsBeside(host.exe), response.bytes);
    if (probe.error) (probe.unavailable ? missing : faults).push(`${tag}: ${probe.unavailable ? 'the FFmpeg tools beside the host could not be run' : 'FFmpeg could not decode it'}.`);
    return probe.error ? `${tag} decoded: FFmpeg could not read it (${probe.error}).` : `${tag} decoded: ${probe.pictures} pictures over ${((probe.lastMs - probe.firstMs) / 1000).toFixed(1)} s, ${probe.width}x${probe.height}.`;
  }

  // The library as the panel lists it, or null when it could not be read: an unread library is never taken for an empty one.
  async function listed(timeoutMs = 10_000) { return api(run.port, 'GET', '/api/screenshots/list', undefined, timeoutMs).catch(() => null); }
  // A reply without a recognized phase is no reading: it is never taken for an idle recorder.
  function phaseOf(library) { const phase = library?.video?.phase; return ['idle', 'starting', 'recording', 'stopping', 'saving'].includes(phase) ? phase : 'not read'; }

  // A clip id the panel already gave out is not a new clip: the check says so instead of reading the old one as this recording's.
    function fresh(tag, id) { const again = used.has(id); used.add(id); if (again) { results.push(`${tag}: the panel gave back a clip id it had already used.`); faults.push(`${tag}: the panel gave back a clip id it had already used.`); } return !again; }

  // The library before a lifecycle clip starts, so its id can be told from a clip already there; null leaves the part incomplete.
  async function baseline(tag) {
    const library = await listed(10_000);
    if (!library) { results.push(`${tag}: not tested, the library could not be read before it started.`); missing.push(`${tag}: the library could not be read before the recording.`); return null; }
    return library;
  }

  // Loss or resize while recording (the display changes view, so the picture changes size), then the app ending during a recording.
  async function lossAndEnd() { await resize(); await appEnd(); }

  // The library lists finished clips only; the clip being recorded is `video.id` with its `video.phase`. One bounded settlement for the owned clip:
  // each read is bounded and the budget covers every read and sleep. `unread` says the last poll got no answer, so a clip seen recording before
  // an unread poll is never taken for one that ended, and `active` says the last answer still names it as the clip being recorded.
  async function settle(id, budgetMs) {
    const until = Date.now() + budgetMs;
    let library = null, clip, unread = false, active = false, phase = 'not read';
    for (let first = true; first || (!clip && Date.now() < until); first = false) {
      if (!first) await sleep(Math.min(500, Math.max(1, until - Date.now())));
      const read = await listed(Math.max(1000, Math.min(5000, until - Date.now())));
      unread = read === null || phaseOf(read) === 'not read';
      if (unread) continue;
      library = read;
      phase = phaseOf(read);
      clip = read.videos.find(entry => entry.id === id);
      active = read.video?.id === id && phaseOf(read) !== 'idle';
    }
    return { library, clip, unread, active, phase };
  }

  // Whether the owned clip is the one being recorded right now; null when the library could not be read.
  async function recordingNow(id) {
    const read = await listed(5000);
    if (read === null || phaseOf(read) === 'not read') return null;
    return { recording: read.video?.id === id && read.video?.phase === 'recording', finished: read.videos.find(entry => entry.id === id) };
  }

  async function resize() {
    const known = await baseline('Video resize');
    if (!known) return;
    const started = await api(run.port, 'POST', '/api/screenshots/video-start', {}).catch(error => ({ error: error.message }));
    if (started.error) { results.push(`Video resize: not tested (${started.error}).`); missing.push('Video resize: the recording did not start.'); return; }
    if (known.videos.some(entry => entry.id === started.id)) { faults.push('Video resize: the panel gave back a clip id already in the library.'); return; }
    if (!fresh('Video resize', started.id)) return;
    await sleep(2000);
    // The owned clip must be the one recording just before the change: a clip that ended earlier is no recovery from it.
    const viewBefore = (await api(run.port, 'GET', '/api/run/state', undefined, 5000).catch(() => ({}))).status;
    const live = await recordingNow(started.id);
    step('changing the display view while the video records.');
    const switched = await api(run.port, 'POST', '/api/run/view', { flat: !!viewBefore?.stereo }).catch(error => ({ error: error.message }));
    await sleep(3000);
    const changed = (await api(run.port, 'GET', '/api/run/state').catch(() => ({}))).status;
    const moved = !!viewBefore && !!changed && (viewBefore.stereo !== changed.stereo || viewBefore.eyeW !== changed.eyeW || viewBefore.eyeH !== changed.eyeH);
    const unproven = !switched.error && !moved;
    // A real resize ends the clip by itself as a partial one naming the size change: that is watched for, and decoded, before any Stop.
    const { library: seen, clip, unread, active, phase } = moved ? await settle(started.id, 10_000) : { library: null, clip: undefined, unread: false, active: false, phase: 'not read' };
    const endedByItself = !!clip;
    const reasoned = endedByItself && clip.state === 'partial' && /size/i.test(clip.reason ?? '');
    const decoded = endedByItself ? await decodes('Video resize', clip) : null;
    const unreadWhile = 'Video resize: the library could not be read while waiting for the clip to end.';
    if (switched.error || unproven) missing.push(`Video resize: ${switched.error ? 'the display could not change view' : 'the display kept its mode and size, so the clip was not resized'}.`);
    else if (!live) missing.push('Video resize: the library could not be read before the display changed.');
    else if (!live.recording) faults.push(`Video resize: the clip was ${live.finished ? `already ${live.finished.state}` : 'not recording'} before the display changed view, so the change did not end it.`);
    else if (!clip && unread) missing.push(unreadWhile);
    else if (!clip) faults.push(active ? `Video resize: the clip was still ${phase} when the wait ended, so the display changing size did not end it.` : 'Video resize: not listed in Recordings after the display changed view.');
    else if (!reasoned) faults.push(`Video resize: the clip ended as ${clip.state}${clip.reason ? ` (${clip.reason})` : ''}, not as a partial clip naming the size change.`);
    // The cleanup Stop never decides the outcome; a clip still recording is stopped so nothing is left running.
    let stopped = {};
    if (!endedByItself) stopped = await api(run.port, 'POST', '/api/screenshots/video-stop', {}).then(reply => reply ?? {}, error => ({ error: error.message }));
    const final = await listed(5000);
    const shown = endedByItself ? clip : final?.videos.find(entry => entry.id === started.id);
    const where = switched.error ? `the display could not change view (${switched.error})` : !live ? 'the library could not be read before the display changed' : !live.recording ? `the clip was ${live.finished ? `already ${live.finished.state}` : 'not recording'} before the display changed` : shown ? `the clip is ${shown.state}, ${(shown.durationMs / 1000).toFixed(1)} s${shown.reason ? ` (${shown.reason})` : ''}${moved && !endedByItself ? ', and had not ended by itself' : ''}` : !final && !seen ? 'the library could not be read afterwards' : 'no clip was kept';
    results.push(`Video resize${unproven ? ' NOT PROVEN (the display kept its mode and size when its view was changed, so the clip was not resized)' : ''}: ${where}${stopped.error ? `; stopping answered ${stopped.error}` : ''}; the recorder is ${phaseOf(final ?? seen)}.`);
    if (decoded) results.push(decoded);
    else if (shown) results.push(await decodes('Video resize', shown));
  }

  async function appEnd() {
    step('closing the app while a video records.');
    const before = await baseline('Video app end');
    if (!before) return;
    const second = await api(run.port, 'POST', '/api/screenshots/video-start', {}).catch(error => ({ error: error.message }));
    if (second.error) { results.push(`Video app end: not tested (${second.error}).`); missing.push('Video app end: the recording did not start.'); return; }
    if (before.videos.some(entry => entry.id === second.id)) { faults.push('Video app end: the panel gave back a clip id already in the library.'); return; }
    if (!fresh('Video app end', second.id)) return;
    await sleep(2000);
    // The owned clip must be recording when the app closes: a clip already finished is no save on close.
    const live = await recordingNow(second.id);
    const closed = await run.stopRun().catch(() => null);
    const { library: after, clip: found, unread, active, phase } = await settle(second.id, 10_000);
    const ended = found ?? null;
    if (!live) { results.push('Video app end: not checked, the library could not be read before the app closed.'); missing.push('Video app end: the library could not be read before the app closed.'); return; }
    if (closed !== true) { results.push(`Video app end: not tested, the check did not close the app (${closed === false ? 'there was no run of its own to stop' : 'stopping it failed'}).`); missing.push('Video app end: the check did not close the app itself, so a save on close was not observed.'); return; }
    if (!live.recording) { results.push(`Video app end: the clip was ${live.finished ? `already ${live.finished.state}` : 'not recording'} before the app closed.`); faults.push(`Video app end: the clip was ${live.finished ? `already ${live.finished.state}` : 'not recording'} before the app closed, so closing did not save it.`); return; }
    if (!ended && unread) { results.push('Video app end: not checked, the library could not be read afterwards.'); missing.push('Video app end: the library could not be read.'); return; }
    const saved = ended ? `the clip was saved as ${ended.state}, ${(ended.durationMs / 1000).toFixed(1)} s${ended.reason ? ` (${ended.reason})` : ''}` : 'the clip was not saved after the app closed';
    const added = after.videos.length - before.videos.length;
    if (!ended) faults.push(active ? `Video app end: the clip was still ${phase} after the app closed.` : 'Video app end: the clip was not saved after the app closed.'); else if (added !== 1) faults.push(`Video app end: ${added} clips were added.`);
    if (ended) results.push(await decodes('Video app end', ended));
    results.push(`Video app end: ${saved}; ${after.videos.length === before.videos.length + (ended ? 1 : 0) ? 'no duplicate clip' : `${after.videos.length - before.videos.length} clips were added`}; the recorder is ${phaseOf(after)}.`);
  }

  async function photoAndHands() {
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
      photoReading.eyes = { width: eyes.eyeWidth, height: eyes.eyeHeight, differing: eyes.differing, transparentLeft: eyes.transparentLeft, transparentRight: eyes.transparentRight };
      results.push(`Headset eyes (${stored.mode ?? 'unknown'} session, ${stored.scene === 'app' ? 'app scene only' : 'source not labelled'}): ${eyes.eyeWidth}x${eyes.eyeHeight} each; the halves differ in ${pct(eyes.differing)} of pixels${eyes.differing === 0 ? ', so both eyes show the same view' : ''}; transparent ${pct(eyes.transparentLeft)} left, ${pct(eyes.transparentRight)} right.`);
    } catch (error) { results.push(`Headset eyes: the photo could not be read back (${error.message}).`); }
  }
  reading(photoReading);
  step('looking for a Hands recording target in the running app.');
  const before = await api(run.port, 'GET', recorder + 'state');
  const target = before.capture?.targets?.find(entry => entry.groups ? entry.groups.hands === '' : entry.eligible);
  const hands = (line, value) => { results.push(line); reading({ label: 'Hands recording', stored: false, opened: false, ...value }); };
  if (!target) {
    const reason = before.capture?.targets?.[0]?.reason || 'no recording target';
    return hands(`Hands: not offered by this app (${reason}).`, { skipped: true, reason });
  }
  step(`recording Hands for 5 seconds. ${move}`);
  await api(run.port, 'POST', recorder + 'capture-start', { commandId: randomUUID(), headerId: target.headerId, targetEpoch: target.targetEpoch, only: 'hands' });
  await sleep(5000);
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
  }
}
