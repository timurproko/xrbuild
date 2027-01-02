// The Recorder photo, Hands and video check (Debug Tests only; docs/pc-checks.md): takes a photo of the running app and, where
// the app offers a Hands recording target, a 5 s Hands recording; a Video part records the app's picture. Each is read
// back from the Recordings library.
import { createHash, randomUUID } from 'node:crypto';
import { readEyeHalves } from './eye-halves.mjs';
import { describeProbe, describeSource, probeClip, toolsBeside } from './clip-probe.mjs';
import { recordingTake, takeLength as shown } from './webxr-hands-check.mjs';
import { countedPause } from './waits.mjs';

const FORMAT_NAMES = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1' };

/** The waits of this check, in seconds, that durations.mjs adds up: the Hands recording and its read-back polls, each clip's page-rate reads (off, then on twice), the resize and app-end pauses, the longest a view, a settlement, a closing app and a Start that got no answer may take, the teardown poll, what a clip or case needs to start, and the limit from Play to the end of the check. */
export const WAIT_S = { hands: 5, handsRead: 10, rate: [4, 3, 3], resize: [2, 3], end: 2, view: 15, settle: 10, close: 30, lost: 30, teardown: 5, need: 45, limit: 285 };
export const VIDEO_FORMATS = Object.keys(FORMAT_NAMES).length;

/** The Photo and Hands results also reach the report as readings that say whether each was stored and opened again, so a stored file that did not open again reads as failed and one not stored as incomplete. */
export async function recordingsCheck(run, { step, api, sleep, move, wants = () => true, begin = () => {}, reading = () => {}, limitS = WAIT_S.limit, playedAt = Date.now(), waits = WAIT_S }) {
  // One budget from Play: the launch counts, each request, probe and wait is cut to what is left of it, and a clip or case starts only with WAIT_S.need left, so the check ends by it. The teardown keeps its own last seconds.
  const deadline = playedAt + limitS * 1000, workBy = deadline - waits.teardown * 1000;
  const within = (ms, by = workBy) => Math.max(1, Math.min(ms, by - Date.now())), over = () => Date.now() >= workBy, fits = () => !halted && workBy - Date.now() >= waits.need * 1000;
  const call = (method, url, body, ms = 10_000, by = workBy) => by - Date.now() <= 0 ? Promise.reject(new Error('the limit from Play ran out')) : api(run.port, method, url, body, within(ms, by));
  const hard = (method, url, body) => call(method, url, body, 30_000, deadline);
  const ranOut = what => `${what}: the ${limitS} s limit from Play ran out before it ran.`;
  const recorder = '/api/panel-extensions/bundled%3Ahand-recorder/';
  step(`starting ${run.label} with its saved settings. The first start after an update can take a few minutes.`);
  await run.start({ handTimeline: false });
  const results = [], faults = [], missing = [], used = new Set();
  let halted = false, handsTake = null;
  // A finding with no step hides every step's outcome on All steps, so each step's findings carry theirs.
  const carry = async (part, work) => {
    begin(part);
    const from = [faults.length, missing.length];
    await work();
    [faults, missing].forEach((list, i) => list.splice(from[i], list.length, ...list.slice(from[i]).map(text => ({ part, text }))));
  };
  if (wants('capture')) await carry('capture', photoAndHands);
  if (wants('video')) await carry('video', video);
  return { phases: [], results, faults, missing };

  // One test, every format this GPU records, both views of the Station display: each clip is recorded in 2D, then in 3D, and read back the same way.
  async function video() {
    let reached = false;
    if (over()) { missing.push(ranOut('Video')); return; }
    const offered = await call('GET', '/api/screenshots/video-formats').catch(error => ({ error: error.message }));
    if (offered.error || !offered.formats?.length) {
      const why = offered.error ? `the formats this PC records could not be read (${offered.error})` : `this PC records no video format${offered.reason ? ` (${offered.reason})` : ''}`;
      results.push(`Video: not tested, ${why}.`); missing.push(`Video: ${why}.`); return;
    }
    results.push(`Video formats: this PC records ${offered.formats.map(name => FORMAT_NAMES[name] ?? name).join(', ')}.`);
    // A view this display cannot reach is reported once, not again for each format.
    const missed = new Set();
    for (const format of offered.formats) for (const [name, flat] of [['2D', true], ['3D', false]]) {
      if (missed.has(name)) continue;
      if (!fits()) { if (!halted) missing.push(ranOut(`Video ${FORMAT_NAMES[format] ?? format} ${name}`)); continue; }
      step(`switching the display to ${name} for the video.`);
      const switched = await call('POST', '/api/run/view', { flat }, 20_000).catch(error => ({ error: error.message }));
      if (switched.error) { missed.add(name); results.push(`Video ${name}: not tested, this display cannot switch to ${name} (${switched.error}).`); missing.push(`Video ${name}: the display cannot switch to ${name}.`); continue; }
      const shown = await showing(!flat);
      if (!shown.ok) { missed.add(name); results.push(`Video ${name}: not tested, the display did not reach ${name} (${shown.why}).`); missing.push(`Video ${name}: the display did not reach ${name}.`); continue; }
      reached = true;
      await recordOne(name, shown.status, format);
    }
    if (reached) await lossAndEnd();  // a display that never reached a view records nothing
    // Saving ends by itself once the clip settles; one 5 s budget covers every read and sleep, and the last poll decides: a poll that missed the budget is 'not read', never a live recorder.
    const settleBy = Date.now() + within(waits.teardown * 1000, deadline), budget = () => within(Math.max(1000, settleBy - Date.now()), deadline);
    let left = phaseOf(await listed(budget(), deadline));
    while (left !== 'idle' && Date.now() < settleBy) { await sleep(Math.min(500, Math.max(1, settleBy - Date.now()))); left = phaseOf(await listed(budget(), deadline)); }
    if (left === 'not read') missing.push('Video teardown: the library could not be read.'); else if (left !== 'idle') faults.push(`Video teardown: the recorder is still ${left}.`);
    results.push(`Video teardown: ${left === 'idle' ? 'no recording is left running' : left === 'not read' ? 'not checked, the library could not be read' : `still ${left}`}.`);
  }

  // The display answers the switch asynchronously, so the view is read back from the run's own status until it reports the asked mode and a picture size.
  async function showing(stereo) {
    let last = 'no status';
    for (let i = 0; i < WAIT_S.view && !over(); i++) {
      const state = await call('GET', '/api/run/state').catch(error => ({ error: error.message }));
      const status = state.status;
      last = state.error ?? (status ? `${status.stereo ? '3D' : '2D'}, ${status.eyeW}x${status.eyeH}` : 'no status');
      if (status && !!status.stereo === stereo && status.eyeW > 0 && status.eyeH > 0) return { ok: true, status };
      await sleep(1000);
    }
    return { ok: false, why: `last read ${last}` };
  }

  // The latest page rate the run's status reports, polled after a one-second wait each time. The page measures its own intervals, so a poll is neither a measured window nor the encoder's cost.
  async function pageRate(seconds) {
    const reads = [];
    for (let i = 0; i < seconds && !over(); i++) {
      await sleep(1000);
      const status = (await call('GET', '/api/run/state').catch(() => ({}))).status;
      if (typeof status?.pageFps === 'number') reads.push(status.pageFps);
    }
    reads.sort((a, b) => a - b);
    return reads.length ? reads[Math.floor(reads.length / 2)] : null;
  }

  async function recordOne(name, shown, format) {
    const tag = `Video ${FORMAT_NAMES[format] ?? format} ${name}`;
    step(`polling the ${name} page rate four times, a second apart, with recording off.`);
    const off = await pageRate(WAIT_S.rate[0]);
    step(`recording the running app as a video in ${name}.`);
    const before = await listed(10_000);
    if (!before) { results.push(`${tag}: not recorded, the library could not be read before it started.`); missing.push(`${tag}: the library could not be read before the recording.`); return; }
    const known = new Set(before.videos.map(entry => entry.id));
    const started = await call('POST', '/api/screenshots/video-start', { format }, 20_000).catch(error => ({ error: error.message }));
    if (started.error) { results.push(`${tag}: not recorded (${started.error}).`); missing.push(`${tag}: the recording did not start.`); await lostStart(tag, started.error, known); return; }
    if (known.has(started.id)) { faults.push(`${tag}: the panel gave back a clip id already in the library.`); return; }
    if (!fresh(tag, started.id)) return;
    const onFirst = await pageRate(WAIT_S.rate[1]);
    const onLast = await pageRate(WAIT_S.rate[2]);
    const on = onFirst === null || onLast === null ? onFirst ?? onLast : (onFirst + onLast) / 2;
    const after = (await call('GET', '/api/run/state').catch(() => ({}))).status;
    const drifted = !!after && (after.stereo !== shown.stereo || after.eyeW !== shown.eyeW || after.eyeH !== shown.eyeH);
    if (!after) missing.push(`${tag}: the app's mode and size could not be read after the recording.`);
    else if (drifted) missing.push(`${tag}: the app changed its mode or size while it was recorded, so the clip is not compared.`);
    if (off === null || on === null) missing.push(`${tag}: the page rate was not read with recording ${off === null ? 'off' : 'on'}.`);
    results.push(`${tag} source: ${!after ? 'not read, the app status could not be read afterwards' : drifted ? 'the app changed its mode or size while it was recorded' : 'the app kept its mode and size while it was recorded'}.`);
    const rate = value => value === null ? 'not reported' : `${value.toFixed(1)} fps`;
    results.push(`${tag} page rate: ${rate(off)} with recording off, ${rate(on)} with it on${off !== null && on !== null ? ` (${on - off >= 0 ? '+' : ''}${(on - off).toFixed(1)} fps)` : ''}; the display was ${shown.stereo ? '3D' : '2D'} at ${shown.eyeW}x${shown.eyeH} per eye.`);
    const stopped = await call('POST', '/api/screenshots/video-stop', {}, 20_000).catch(error => ({ error: error.message }));
    if (stopped.error) { results.push(`${tag}: could not be stopped (${stopped.error}).`); missing.push(`${tag}: the recording could not be stopped.`); return; }
    step(`reading the ${name} video back.`);
    const library = await listed(10_000);
    if (library === null) { results.push(`${tag}: not read back, the library could not be read after it stopped.`); missing.push(`${tag}: the library could not be read after it stopped.`); return; }
    const clip = library.videos.find(entry => entry.id === started.id);
    if (!clip) { results.push(`${tag}: not listed in Recordings after it stopped.`); faults.push(`${tag}: not listed in Recordings after it stopped.`); return; }
    const shape = `${clip.width}x${clip.height} ${clip.platform ?? ''}`.trim();
    results.push(`${tag}: ${clip.state} ${(clip.durationMs / 1000).toFixed(1)} s at ${shape}${clip.reason ? ` (${clip.reason})` : ''}.`);
    results.push(`${tag} mode: listed as ${clip.width}x${clip.height}${shown.stereo ? ' (a 3D run records one eye)' : ''}, ${(clip.durationMs / 1000).toFixed(1)} s stored.`);
    await readBack(tag, clip, shown, format, !drifted && !!after);
  }

  // One deadline covers the whole read, body included; a busy or timed-out reply (408, 425, 429, 5xx) is no reading either.
  async function get(url, headers) {
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(within(30_000)) });
      if (response.status >= 500 || [408, 425, 429].includes(response.status)) return null;
      return { ok: response.ok, status: response.status, bytes: response.ok ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0) };
    } catch { return null; }
  }

  function sha(bytes) { return createHash('sha256').update(bytes).digest('hex'); }

  // One readback path, by the FFmpeg shipped beside the host: the stored clip is decoded as stored, against the display's picture size and,
  // in 3D, the eye left unproven. The stored bytes are compared before and after, so reading the clip back never changes it.
  async function readBack(tag, clip, shown, format, comparable) {
    const base = `http://127.0.0.1:${run.port}/api/screenshots`;
    const host = await call('GET', '/api/host').catch(() => ({}));
    const whole = await get(`${base}/video?id=${encodeURIComponent(clip.id)}`);
    if (!whole?.ok) { results.push(`${tag} decoded: not read (the clip could not be fetched${whole ? `, status ${whole.status}` : ''}).`); (whole ? faults : missing).push(`${tag}: the stored clip could not be fetched.`); return; }
    const stored = whole.bytes;
    const ranged = await get(`${base}/video?id=${encodeURIComponent(clip.id)}`, { range: 'bytes=0-1023' });
    const rangeOk = ranged?.status === 206 && ranged.bytes.equals(stored.subarray(0, 1024));
    results.push(`${tag} range: ${rangeOk ? 'the first 1 KiB by byte range is the stored bytes' : ranged ? `byte range did not return the stored bytes (status ${ranged.status})` : 'not read, the byte range could not be fetched'}.`);
    if (!rangeOk) (ranged ? faults : missing).push(`${tag}: ${ranged ? 'a byte range did not return the stored bytes' : 'the byte range could not be fetched'}.`);
    const tools = host.exe ? toolsBeside(host.exe) : null;
    const source = tools ? await probeClip(tools, stored, within(60_000)) : null;
    if (!tools) { results.push(`${tag} decoded: not read (the panel did not name the host program).`); missing.push(`${tag}: the panel did not name the host program to decode with.`); }
    else if (source.error) { results.push(`${tag} decoded: FFmpeg could not read it (${source.error}).`); (source.unavailable ? missing : faults).push(`${tag}: ${source.unavailable ? 'the FFmpeg tools beside the host could not be run' : 'FFmpeg could not decode it'}.`); }
    else {
      results.push(...describeSource(tag, { format, dropped: clip.dropped, ...(comparable ? { width: shown.eyeW, height: shown.eyeH } : {}) }, source, faults));
      results.push(...describeProbe(tag, clip, source, faults, missing));
      if (shown.stereo) { const why = 'no independently known left and right picture was recorded, so which eye the clip holds is not read'; results.push(`${tag} eye pixels: NOT PROVEN, ${why}.`); missing.push(`${tag}: ${why}.`); }
    }
    const again = await get(`${base}/video?id=${encodeURIComponent(clip.id)}`);
    // A second read the panel answered with no clip is a clip that vanished; one that got no answer is no reading.
    if (!again?.ok) { results.push(`${tag} stored bytes: ${again ? `gone when read again (status ${again.status})` : 'not read again, so not compared'}.`); (again ? faults : missing).push(again ? `${tag}: the stored clip disappeared while it was read back.` : `${tag}: the stored bytes could not be read again to compare.`); return; }
    const unchanged = sha(again.bytes) === sha(stored);
    results.push(`${tag} stored bytes: ${unchanged ? 'unchanged by reading' : 'changed while the clip was read back'}.`);
    if (!unchanged) faults.push(`${tag}: the stored bytes changed while it was read back.`);
  }

  async function decodes(tag, clip) {
    const host = await call('GET', '/api/host').catch(() => ({}));
    if (!host.exe) { missing.push(`${tag}: the panel did not name the host program to decode with.`); return `${tag} decoded: NOT PROVEN (the panel did not name the host program).`; }
    const response = await get(`http://127.0.0.1:${run.port}/api/screenshots/video?id=${encodeURIComponent(clip.id)}`);
    if (!response?.ok) { (response ? faults : missing).push(`${tag}: the stored clip could not be fetched.`); return `${tag} decoded: not read (the clip could not be fetched${response ? `, status ${response.status}` : ''}).`; }
    const probe = await probeClip(toolsBeside(host.exe), response.bytes, within(60_000));
    if (probe.error) (probe.unavailable ? missing : faults).push(`${tag}: ${probe.unavailable ? 'the FFmpeg tools beside the host could not be run' : 'FFmpeg could not decode it'}.`);
    return probe.error ? `${tag} decoded: FFmpeg could not read it (${probe.error}).` : `${tag} decoded: ${probe.pictures} pictures over ${((probe.lastMs - probe.firstMs) / 1000).toFixed(1)} s, ${probe.width}x${probe.height}.`;
  }

  // The library as the panel lists it, or null when it could not be read: an unread library is never taken for an empty one.
  async function listed(timeoutMs = 10_000, by = workBy) { return call('GET', '/api/screenshots/list', undefined, timeoutMs, by).catch(() => null); }
  // A reply without a recognized phase is no reading: it is never taken for an idle recorder.
  function phaseOf(library) { const phase = library?.video?.phase; return ['idle', 'starting', 'recording', 'stopping', 'saving'].includes(phase) ? phase : 'not read'; }

    function fresh(tag, id) { const again = used.has(id); used.add(id); if (again) { results.push(`${tag}: the panel gave back a clip id it had already used.`); faults.push(`${tag}: the panel gave back a clip id it had already used.`); } return !again; }

  async function baseline(tag) {
    const library = await listed(10_000);
    if (!library) { results.push(`${tag}: not tested, the library could not be read before it started.`); missing.push(`${tag}: the library could not be read before the recording.`); return null; }
    return library;
  }

  async function lossAndEnd() { for (const [what, part] of [['resize', resize], ['app end', appEnd]]) if (fits()) await part(); else if (!halted) missing.push(ranOut(`Video ${what}`)); }

  // A Start that got no answer in time may still open its clip in the panel (native open alone may take 30 s), and until it does the panel reads idle. The attempt is settled only by a clip of its own that ended, or by an idle recorder through the whole window; otherwise the owned app is closed and the remaining cases are not run.
  async function lostStart(tag, error, known) {
    if (/ answered \d{3}:/.test(error)) return;
    const until = Date.now() + within(waits.lost * 1000);
    let read = null, ended = null;
    while (!ended && Date.now() < until) {
      read = await listed(within(5000, until));
      if (phaseOf(read) === 'recording') await call('POST', '/api/screenshots/video-stop', {}, 20_000).catch(() => null);
      else if (Array.isArray(read?.videos) && !read.video?.id) ended = read.videos.find(entry => !known.has(entry.id));
      if (!ended) await sleep(Math.min(500, Math.max(1, until - Date.now())));
    }
    const phase = phaseOf(read), idle = Array.isArray(read?.videos) && phase === 'idle' && !read.video?.id;
    results.push(`${tag}: the Start got no answer; ${ended ? 'its clip ended' : idle ? 'no clip was opened' : 'its clip could not be settled'}.`);
    if (ended || idle) return;
    halted = true;
    missing.push(`${tag}: the Start got no answer and its clip could not be settled, so the remaining Video cases were not run.`);
    if (phase !== 'not read') faults.push(`${tag}: the recorder is still ${phase} after a Start that got no answer.`);
    await stopApp();
  }

  async function stopApp() {
    let cutOff;
    return Promise.race([Promise.resolve().then(() => run.stopRun()).catch(() => null), new Promise(resolve => { cutOff = setTimeout(resolve, within(waits.close * 1000), null); })]).finally(() => clearTimeout(cutOff));
  }

  // The library lists finished clips only; the clip being recorded is `video.id` with its `video.phase`. One bounded settlement for the owned clip:
  // each read is bounded and the budget covers every read and sleep. `unread` says the last poll got no answer, so a clip seen recording before
  // an unread poll is never taken for one that ended, and `active` says the last answer still names it as the clip being recorded.
  async function settle(id, budgetMs) {
    const until = Date.now() + budgetMs;
    let library = null, clip, unread = false, active = false, phase = 'not read';
    for (let first = true; first || (!clip && Date.now() < until); first = false) {
      if (!first) await sleep(Math.min(500, Math.max(1, until - Date.now())));
      const read = await listed(Math.max(1000, Math.min(5000, until - Date.now())));
      unread = !Array.isArray(read?.videos) || (phaseOf(read) === 'not read' && !read.videos.some(entry => entry.id === id));
      if (unread) continue;
      library = read;
      phase = phaseOf(read);
      clip = read.videos.find(entry => entry.id === id);
      active = read.video?.id === id && !['idle', 'not read'].includes(phase);
    }
    return { library, clip, unread, active, phase };
  }

  // Whether the owned clip is the one being recorded right now; null when the library could not be read.
  async function recordingNow(id) {
    const read = await listed(5000);
    const finished = Array.isArray(read?.videos) ? read.videos.find(entry => entry.id === id) : undefined;
    if (!finished && (read === null || phaseOf(read) === 'not read')) return null;
    return { recording: !finished && read.video?.id === id && read.video?.phase === 'recording', finished };
  }

  async function resize() {
    const known = await baseline('Video resize');
    if (!known) return;
    const started = await call('POST', '/api/screenshots/video-start', {}, 20_000).catch(error => ({ error: error.message }));
    if (started.error) { results.push(`Video resize: not tested (${started.error}).`); missing.push('Video resize: the recording did not start.'); await lostStart('Video resize', started.error, new Set(known.videos.map(entry => entry.id))); return; }
    if (known.videos.some(entry => entry.id === started.id)) { faults.push('Video resize: the panel gave back a clip id already in the library.'); return; }
    if (!fresh('Video resize', started.id)) return;
    await sleep(WAIT_S.resize[0] * 1000);
    // The owned clip must be the one recording just before the change: a clip that ended earlier is no recovery from it.
    const viewBefore = (await call('GET', '/api/run/state', undefined, 5000).catch(() => ({}))).status;
    const live = await recordingNow(started.id);
    step('changing the display view while the video records.');
    const switched = await call('POST', '/api/run/view', { flat: !!viewBefore?.stereo }, 20_000).catch(error => ({ error: error.message }));
    await sleep(WAIT_S.resize[1] * 1000);
    const changed = (await call('GET', '/api/run/state').catch(() => ({}))).status;
    const moved = !!viewBefore && !!changed && (viewBefore.stereo !== changed.stereo || viewBefore.eyeW !== changed.eyeW || viewBefore.eyeH !== changed.eyeH);
    const unproven = !switched.error && !moved;
    // A real resize ends the clip by itself as a partial one naming the size change: that is watched for, and decoded, before any Stop.
    const { library: seen, clip, unread, active, phase } = moved ? await settle(started.id, WAIT_S.settle * 1000) : { library: null, clip: undefined, unread: false, active: false, phase: 'not read' };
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
    let stopped = {};
    if (!endedByItself) stopped = await call('POST', '/api/screenshots/video-stop', {}, 20_000).then(reply => reply ?? {}, error => ({ error: error.message }));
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
    const second = await call('POST', '/api/screenshots/video-start', {}, 20_000).catch(error => ({ error: error.message }));
    if (second.error) { results.push(`Video app end: not tested (${second.error}).`); missing.push('Video app end: the recording did not start.'); await lostStart('Video app end', second.error, new Set(before.videos.map(entry => entry.id))); return; }
    if (before.videos.some(entry => entry.id === second.id)) { faults.push('Video app end: the panel gave back a clip id already in the library.'); return; }
    if (!fresh('Video app end', second.id)) return;
    await sleep(WAIT_S.end * 1000);
    // The owned clip must be recording when the app closes: a clip already finished is no save on close.
    const live = await recordingNow(second.id);
    const closed = await stopApp();
    const { library: after, clip: found, unread, active, phase } = await settle(second.id, WAIT_S.settle * 1000);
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
  await observed('Photo', photo);
  await observed('Hands', handsPart);
  }

  // A request that got no answer leaves the reading unobserved (incomplete), never a stored but unopened file; a take still recording is stopped.
  async function observed(label, part) {
    try { await part(); } catch (error) {
      if (error.status !== undefined) { results.push(`${label}: refused (${error.message}).`); faults.push(`${label}: ${error.message}.`); }
      else { results.push(`${label}: not observed (${error.message}).`); missing.push(`${label}: not observed, ${error.message}.`); }
      if (handsTake) await call('POST', recorder + 'capture-stop', { takeId: handsTake }, 10_000, deadline).catch(() => {});
    }
  }

  async function photo() {
  step('taking a photo of the running app.');
  const photo = await hard('POST', '/api/screenshots/capture', {});
  const library = await hard('GET', '/api/screenshots/list');
  const stored = library.screenshots.find(entry => entry.id === photo.id);
  const response = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/image?id=${encodeURIComponent(photo.id)}`, { signal: AbortSignal.timeout(within(30_000, deadline)) });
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
  }

  async function handsPart() {
  step('looking for a Hands recording target in the running app.');
  const before = await hard('GET', recorder + 'state');
  const target = before.capture?.targets?.find(entry => entry.groups ? entry.groups.hands === '' : entry.eligible);
  const hands = (line, value) => { results.push(line); reading({ label: 'Hands recording', stored: false, opened: false, ...value }); };
  if (!target) {
    const reason = before.capture?.targets?.[0]?.reason || 'no recording target';
    return hands(`Hands: not offered by this app (${reason}).`, { skipped: true, reason });
  }
  step(`recording Hands for ${WAIT_S.hands} seconds. ${move}`);
  await hard('POST', recorder + 'capture-start', { commandId: randomUUID(), headerId: target.headerId, targetEpoch: target.targetEpoch, only: 'hands' });
  await countedPause(WAIT_S.hands, 'Reading the take back.', sleep);
  const active = recordingTake((await hard('GET', recorder + 'state')).capture);
  handsTake = active?.id ?? null;
  if (!active) return hands('Hands: the recording ended before it was stopped.', { reason: 'The recording ended before it was stopped.' });
  await hard('POST', recorder + 'capture-stop', { takeId: active.id });
  handsTake = null;
  step('reading the Hands recording back.');
  let take = null;
  for (let i = 0; i < WAIT_S.handsRead * 2 && !take && Date.now() < workBy; i++) { take = (await hard('GET', recorder + 'state')).entries.find(entry => entry.id === active.id) ?? null; if (!take) await sleep(500); }
  if (!take) return hands('Hands: the recording was not listed in Recordings after it stopped.', { reason: 'The recording was not listed in Recordings after it stopped.' });
  const skeleton = await hard('POST', recorder + 'skeleton', { id: take.id }).catch(error => { if (error.status === undefined) throw error; return { error: error.message }; });
  // The viewer keeps at most 48 evenly spaced samples of a take to draw its preview: that count is not the take's frame count.
  results.push(skeleton.error ? `Hands: stored ${shown(take.duration)}, but it could not be opened again (${skeleton.error}).` : `Hands: stored ${shown(take.duration)}${take.platform ? ` on ${take.platform}` : ''}; opened again with ${skeleton.frames.length} preview samples over ${shown(skeleton.durationMs / 1000)}.`);
  reading({ label: 'Hands recording', stored: true, opened: !skeleton.error, seconds: take.duration, platform: take.platform, ...(skeleton.error ? { reason: skeleton.error } : { previewSamples: skeleton.frames.length }) });
  }
}
