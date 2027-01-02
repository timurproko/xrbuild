import { probeClip, toolsBeside, describeProbe, describeSource, describeEye } from './clip-probe.mjs';
import { media as readMedia, unanswered } from './recording-reads.mjs';

const ROUTE = '/api/screenshots/';
const FORMATS = ['h264', 'hevc', 'av1'];
const RATE = [4, 6], RESIZE = [2, 2], END = 3, POLLS = 10;
export const videoWaits = FORMATS.length * 2 * (RATE[0] + RATE[1]) + RESIZE[0] + RESIZE[1] + END + (2 + 2) * (POLLS - 1) / 2;
/** The steps videoCheck names when every format is offered: Open app, then each display mode and its formats. */
export const videoSteps = 1 + 2 * (1 + FORMATS.length);

/**
 * The picture a clip holds, against which its coded size is compared: the page the host presents (state.page), whole in
 * 2D and its left eye in 3D. The size the page reports drawing at (status eyeW/eyeH) is smaller under Render scale and
 * Eye width Panel, and stretched over that page, so it is never the clip's size.
 */
export const pictureOf = page => page ? { width: page.stereo ? Math.floor(page.width / 2) : page.width, height: page.height } : null;

export async function videoCheck(run, { step, api, sleep, checkSignal, media = readMedia, probe = probeClip }) {
  const results = [], faults = [], missing = [], seen = new Set();
  const note = (line, findings = results) => { if (findings !== results) findings.push(line); results.push(line); };
  const gap = text => note(text, missing), fail = text => note(text, faults);
  const call = (method, route, body, ms = 5000) => api(run.port, method, route, body, ms);
  const read = route => call('GET', route).catch(() => null);
  const library = async () => { const row = await read(ROUTE + 'list'); return Array.isArray(row?.videos) ? row : null; };
  // The host's status with the page it presents, which only its log names.
  const status = async () => { const state = await read('/api/run/state'); return state?.status ? { ...state.status, page: state.page ?? null } : undefined; };
  const shape = s => s?.page ? `${s.page.stereo}/${s.page.width}/${s.page.height}` : null;
  const listed = (row, id) => row?.videos.find(v => v.id === id);
  const active = (row, id) => row?.video?.id === id && row.video.phase === 'recording' && !listed(row, id);
  const poll = async (read, ready) => {
    let last;
    for (let i = 0; i < POLLS; i++) {
      last = await read();
      if (ready(last)) break;
      if (i + 1 < POLLS) await sleep(500);
    }
    return last;
  };
  const view = flat => call('POST', '/api/run/view', { flat }).then(() => true, () => false);
  const rates = async count => {
    const values = [];
    for (let i = 0; i < count; i++) {
      await sleep(1000);
      const fps = (await status())?.pageFps;
      if (Number.isFinite(fps)) values.push(fps);
    }
    return values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? null;
  };
  let stop = false, compared = false;
  step('Open app');
  await run.start({ handTimeline: false, ...(run.copy ? { launch: { videoEyeMarker: true } } : {}) });
  const offered = await read(ROUTE + 'video-formats');
  const formats = FORMATS.filter(format => offered?.formats?.includes(format));
  if (!formats.length) gap(`Video formats: ${offered?.reason || 'not observed or none offered'}.`);
  const host = formats.length ? await read('/api/host') : null;
  for (const [mode, flat] of [['2D', true], ['3D', false]]) {
    if (stop || !formats.length) break;
    step(`Display: ${mode}`);
    const ready = s => s?.page?.stereo === !flat && s.page.width > 0 && s.page.height > 0;
    const shown = await view(flat) ? await poll(status, ready) : null;
    if (!ready(shown)) { gap(`Video ${mode}: display mode not observed.`); continue; }
    compared = true;
    for (const format of formats) {
      if (stop) break;
      const tag = `Video ${format} ${mode}`;
      step(tag);
      const off = await rates(RATE[0]);
      await take(tag, format, 'stop', shown, off);
    }
  }
  if (compared && !stop) await take('Video resize', formats[0], 'resize');
  if (compared && !stop) await take('Video app end', formats[0], 'app end');
  if (!stop && formats.length) {
    const row = await library();
    if (row?.video?.phase === 'idle' && !row.video.id) note('Video teardown: recorder idle.');
    else if (['starting', 'recording', 'stopping', 'saving'].includes(row?.video?.phase)) fail(`Video teardown: recorder still ${row.video.phase}.`);
    else gap('Video teardown: recorder state not observed.');
  }
  return { phases: [], results, faults, missing };

  async function take(tag, format, trigger, shown, off) {
    const before = await library();
    if (before?.video?.phase !== 'idle' || before.video.id) { gap(`${tag}: no idle recorder baseline.`); stop = true; return; }
    const launch = await call('POST', ROUTE + 'video-start', { format }, 35_000).catch(() => null);
    const id = launch?.id;
    if (!id) {
      gap(`${tag}: Start not confirmed; remaining cases not run.`);
      // A late Start can still be reserving while the library says Idle. The runner closes its own app, never another clip.
      stop = true;
      return;
    }
    if (seen.has(id) || listed(before, id)) { fail(`${tag}: reused clip id.`); stop = true; return; }
    seen.add(id);
    const on = trigger === 'stop' ? await rates(RATE[1]) : (await sleep((trigger === 'resize' ? RESIZE[0] : END) * 1000), null);
    const current = await status(), live = await library();
    if (!active(live, id)) {
      (live?.video?.phase || listed(live, id) ? fail : gap)(`${tag}: owned clip was not confirmed recording before ${trigger}.`);
      stop = true; return;
    }
    if (trigger === 'app end') {
      if (!await run.stopRun().catch(() => false)) { gap(`${tag}: the check did not close the app.`); stop = true; return; }
    } else if (trigger === 'resize') {
      if (!current?.page || !await view(current.page.stereo)) { gap(`${tag}: no display change observed.`); stop = true; return; }
      await sleep(RESIZE[1] * 1000);
      const changed = await status();
      if (!changed || shape(changed) === shape(current)) { gap(`${tag}: no display change observed.`); stop = true; return; }
    } else {
      const rate = value => value === null ? 'unread' : value.toFixed(1);
      const picture = pictureOf(shown.page), drawn = shown.eyeW > 0 && shown.eyeH > 0 ? `, drawn ${shown.eyeW}x${shown.eyeH}` : '';
      note(`${tag} page rate: ${rate(off)} off, ${rate(on)} on (fps)${off === null || on === null ? '' : `, change ${(on - off).toFixed(1)}`}; picture ${picture.width}x${picture.height}${drawn} per eye.`);
      if (off === null || on === null) gap(`${tag}: page rate not observed.`);
      if (!current || shape(shown) !== shape(current)) gap(`${tag}: display size or mode did not hold.`);
      try { await call('POST', ROUTE + 'video-stop', {}, 20_000); }
      catch { gap(`${tag}: Stop not confirmed.`); stop = true; return; }
    }
    const saved = trigger === 'stop' ? await library() : await poll(library, row => !!listed(row, id));
    const clip = listed(saved, id);
    if (!clip) { (saved ? fail : gap)(`${tag}: saved clip ${saved ? 'not listed' : 'not observed'}.`); stop = true; return; }
    if (trigger === 'resize' && (clip.state !== 'partial' || !/size/i.test(clip.reason ?? ''))) fail(`${tag}: no partial clip naming the size change.`);
    if (trigger === 'app end' && saved.videos.filter(entry => !listed(before, entry.id)).length !== 1) fail(`${tag}: more than one new clip.`);
    note(`${tag}: saved ${clip.state}, ${(clip.durationMs / 1000).toFixed(1)} s, ${clip.width}x${clip.height}${clip.reason ? ` (${clip.reason})` : ''}.`);
    await readBack(tag, clip, format, shown ? shape(shown) === shape(current) ? shown : null : current, shown?.page.stereo);
  }

  async function readBack(tag, clip, format, shown, stereo) {
    const file = `${ROUTE}video?id=${encodeURIComponent(clip.id)}`;
    const get = async (label, headers) => {
      try { return await media(run.port, file, checkSignal(10_000), headers); }
      catch (error) { (unanswered(error.status) ? gap : fail)(`${tag}: ${label}: ${error.message}.`); return null; }
    };
    const whole = await get('clip download');
    if (!whole) {
      if (stereo) results.push(describeEye(tag, null, faults, missing));
      return;
    }
    const { bytes } = whole;
    const range = await get('byte range', { range: 'bytes=0-1023' });
    if (range) {
      if (range.status !== 206 || !range.bytes.equals(bytes.subarray(0, 1024))) fail(`${tag}: range differs from stored bytes.`);
      else note(`${tag}: byte range matches stored bytes.`);
    }
    const readEye = run.copy && shown?.page?.stereo && stereo && clip.platform === 'station';
    const source = host?.exe ? await Promise.resolve().then(() => probe(toolsBeside(host.exe), bytes, checkSignal(20_000), readEye)).catch(error => ({ error: error.message, unavailable: true })) : { error: 'No decoder', unavailable: true };
    if (source.error) (source.unavailable ? gap : fail)(`${tag} decoded: ${source.error}.`);
    else {
      results.push(...describeSource(tag, { format, dropped: clip.dropped, ...pictureOf(shown?.page) }, source, faults));
      results.push(...describeProbe(tag, clip, source, faults, missing));
    }
    if (stereo) results.push(describeEye(tag, source.marker, faults, missing));
    const again = await get('repeat download');
    if (again) {
      if (!again.bytes.equals(bytes)) fail(`${tag}: stored bytes changed.`);
      else note(`${tag}: stored bytes unchanged.`);
    }
  }
}
