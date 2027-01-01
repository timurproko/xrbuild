// The Headset stereo photos check (Debug Tests only; docs/pc-checks.md): the Recordings photo taken in VR, in MR and in VR again on
// the Quest over the cable and over Wi-Fi, in one log. A VR photo is read back for its eyes, markers and layers; an MR photo should
// be the Quest's own single picture, which holds the room. It reuses the lane code of the Headset VR and MR check (mode-lane.mjs),
// so the app starts, switches and is restored exactly as there. Under each photo the Quest's capture service took, it also logs
// whether that service synced the photo to the wearer's Meta account (the panel reads it, read-only, as fixed words), and at the
// end it reads the whole window again for late uploads.
import fs from 'node:fs';
import { MODE_LANES } from './mode-matrix.mjs';
import { readEyeHalves, readEyeMarkers } from './eye-halves.mjs';

const LINKS = [['cable', 'Cable'], ['wifi', 'Wi-Fi']];
const pct = value => `${(value * 100).toFixed(1)}%`;
/** What an app-scene photo leaves out by design (EYE_CAPTURE_OMITS in xr-eye-capture.ts). */
const LEFT_OUT = 'passthrough, system hands and menus, controller rays and models, post effects';
const kb = bytes => `${Math.round(bytes / 1024)} KB`;
const UPLOADED = 'media_sync_succeed';
const NO_READING = { preference: 'unread', events: [], removedAfter: null };

/**
 * Takes the Recordings photo of the app as it is now, reads it back, and removes it again so the test leaves no photos behind.
 * Resolves to what was read, or to the reason there is nothing to read; `opened: false` marks a photo taken that did not open again.
 */
export async function photoReading(run, api) {
  let record;
  try { record = await api(run.port, 'POST', '/api/screenshots/capture', { waitForMediaSync: true }); }
  catch (error) { return { error: `the photo was not taken (${error.message})` }; }
  try {
    const response = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/image?id=${encodeURIComponent(record.id)}`);
    const bytes = response.ok ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0);
    const reading = { width: record.width, height: record.height, layout: record.layout, scene: record.scene ?? null, mode: record.mode ?? null, mono: record.mono ?? null, bytes: bytes.byteLength, mediaSync: record.mediaSync ?? null };
    if (!bytes.byteLength) Object.assign(reading, { opened: false, error: `the photo did not open again (the panel answered ${response.status})` });
    else if (record.layout === 'sbs') {
      try { reading.halves = readEyeHalves(bytes); reading.markers = readEyeMarkers(bytes); }
      catch (error) { Object.assign(reading, { opened: false, error: `the photo could not be read back (${error.message})` }); }
    }
    return reading;
  } finally { await api(run.port, 'POST', '/api/screenshots/delete', { id: record.id }).catch(() => {}); }
}

/** Whether a photo is the Quest's own single picture of an MR view, which holds the room, rather than a mono fallback. */
const roomPhoto = photo => photo.layout === 'single' && photo.mode === 'mr' && !photo.mono;

/**
 * The log lines of one photo, whether it passed, its `faults`: what the photo shows broken, which makes the run failed, and its
 * `missing`: why it is no valid reading of the eyes, which makes the run incomplete. In VR: two distinct eyes, the box in each its
 * own eye, and the VR session. In MR: one picture from the Quest's own capture, which holds the room, stored as MR and not as a
 * fallback. A photo not taken, a mono fallback with its reason and a VR photo with neither box seen are missing, not faults.
 */
export function photoLines(asked, photo) {
  if (!photo) return { lines: ['      no photo was taken here (the person moved on)'], passed: false, faults: [], missing: ['No photo.'] };
  if (photo.error && !photo.halves) {
    const broken = photo.opened === false;
    return { lines: [`      ${photo.error}`], passed: false, faults: broken ? ['Photo did not open again.'] : [], missing: broken ? [] : ['Photo not taken.'] };
  }
  if (asked === 'mr' && roomPhoto(photo)) return { passed: true, faults: [], missing: [], lines: [`      Photo: one ${photo.width}x${photo.height} picture (${kb(photo.bytes)}) from the Quest's own capture, which holds the room as the wearer sees it, stored as mr session; not marked Stereo`] };
  if (photo.layout !== 'sbs') return { lines: [`      mono, not two eyes: a single ${photo.width}x${photo.height} system view${photo.mono ? ` because ${photo.mono[0].toLowerCase()}${photo.mono.slice(1)}` : ''}${roomPhoto(photo) ? ', stored as mr session although VR was asked' : ''}. It is not marked Stereo.`], passed: false, faults: [], missing: ['Mono photo.'] };
  if (asked === 'mr') return { lines: [`      WRONG: two app-drawn eyes (${photo.width}x${photo.height}, stored as ${photo.mode ?? 'no'} session), which leave the room out; MR should be the Quest's own picture`], passed: false, faults: ['Two app eyes, not the room.'], missing: [] };
  const { halves, markers } = photo, apart = halves.differing > 0.001, routed = /only in the left eye/.test(markers.verdict), asks = photo.mode === asked;
  const room = halves.transparentLeft + halves.transparentRight === 0 ? 'the app\'s own background fills both eyes, no room' : 'some pixels are transparent although VR has no room behind the app';
  // A box in the wrong eye is a fault; neither box seen can be an app that hides them, so it is only not passed.
  const faults = [asks ? '' : `Stored as ${photo.mode ?? 'no'} session, not ${asked}.`, apart ? '' : 'One view drawn twice.', /wrong eye/.test(markers.verdict) ? 'A box showed in the wrong eye.' : ''].filter(Boolean);
  return { passed: apart && routed && asks, faults, missing: /neither box/.test(markers.verdict) ? ['No box seen.'] : [], lines: [
    `      Photo: ${photo.width}x${photo.height} side by side (${halves.eyeWidth}x${halves.eyeHeight} each eye), ${photo.scene === 'app' ? 'app scene only' : 'source not labelled'}, stored as ${photo.mode ?? 'no'} session${asks ? '' : ` (asked for ${asked}: WRONG)`}`,
    `      Eyes: the halves differ in ${pct(halves.differing)} of pixels${apart ? ', two views' : ', WRONG: one view drawn twice'}`,
    `      Markers: ${markers.verdict} (left box ${markers.magentaLeft} px left / ${markers.magentaRight} px right, right box ${markers.cyanRight} px right / ${markers.cyanLeft} px left)`,
    `      Layers: present, the app scene with its own background; ${room}; absent by design, ${LEFT_OUT}`] };
}

const seconds = value => `${value} s`;
/** The reading to log for one photo: the end re-read when it saw anything, else what the photo step read. */
const syncOf = phase => {
  const late = phase.late;
  return late && (late.preference !== 'unread' || late.events.length) ? late : phase.reading?.mediaSync ?? null;
};
const uploadOf = sync => sync?.events.find(event => event.name === UPLOADED) ?? null;

/** The one 'Media sync:' line under a photo the capture service took: what the headset said and whether an upload followed. */
export function mediaSyncLine(sync, late = false) {
  if (!sync || (sync.preference === 'unread' && !sync.events.length)) return '      Media sync: said nothing about media sync (this headset OS logs differently, so the reading needs a fix)';
  const said = sync.preference === 'unread' ? 'did not say whether media sync is on' : `said media sync is ${sync.preference}`;
  const upload = uploadOf(sync);
  const names = sync.events.filter(event => event.name !== UPLOADED).map(event => event.name);
  const rest = names.length ? `; also logged ${[...new Set(names)].join(', ')}` : '';
  if (upload) return `      Media sync: ${said}; uploaded to the headset's Meta account ${seconds(upload.seconds)} after the photo${upload.removal ? `, ${upload.removal} XR Build removed the headset file` : ''}${late ? ' (found when the window was read again at the end)' : ''}${rest}`;
  if (sync.preference === 'off') return `      Media sync: ${said}; not uploaded${rest}`;
  return `      Media sync: ${said}; no upload logged${rest}`;
}

/** The summary of every capture-service photo's reading: the setting, how many uploaded, and when against the removal. */
export function mediaSyncSummary(syncs) {
  if (!syncs.length) return [];
  const count = word => syncs.filter(sync => sync.preference === word).length;
  const kinds = ['on', 'off', 'unread'].filter(word => count(word));
  const preference = kinds.length === 1 ? `preference ${kinds[0]}` : `preference mixed (${kinds.map(word => `${word} ${count(word)}`).join(', ')})`;
  const uploads = syncs.map(uploadOf).filter(Boolean);
  const before = uploads.filter(upload => upload.removal === 'before').length, after = uploads.filter(upload => upload.removal === 'after').length;
  const times = uploads.map(upload => upload.seconds), removed = syncs.map(sync => sync.removedAfter).filter(value => value != null);
  const range = values => values.length ? `${Math.min(...values)}${Math.max(...values) === Math.min(...values) ? '' : `-${Math.max(...values)}`} s` : null;
  const timing = uploads.length ? `; uploads came ${range(times)} after the photo, ${after} after and ${before} before XR Build removed the headset file${range(removed) ? ` (removed ${range(removed)} after the photo)` : ''}` : '';
  return [`Media sync: ${preference}; ${uploads.length} of ${syncs.length} capture-service photos uploaded${timing}.`];
}

/** The lane lines of one log. `rows` holds each lane begun, skipped or measured. */
export function eyeResults(rows, galleryAnswer = null) {
  const lines = ['Headset stereo photos (each lane starts in saved VR, takes a Recordings photo, switches to MR and takes one, switches back to VR and takes one, and leaves the app\'s settings as it found them;',
    'in VR the app draws a magenta box only the left eye can see and a cyan box only the right eye can see, so a photo that really holds both eyes shows each box in its own half;',
    'in MR the photo is the Quest\'s own single picture, which holds the room as the wearer sees it):'];
  let taken = 0, stereo = 0, room = 0, mono = 0;
  for (const row of rows) {
    if (row.skipped) { lines.push(`  ${row.name}: skipped, ${row.skipped}`); continue; }
    if (row.movedOn) lines.push(`  ${row.name}: moved on by the person, so this is not a measured result.`);
    if (!row.drawn) { lines.push(`  ${row.name}: no immersive frame was drawn`); continue; }
    lines.push(`  ${row.name}: ${row.through}${row.fellBack ? ', MR was not available and fell back to VR' : ''}${row.unavailable ? `; live switching was not available (${row.unavailable})` : ''}`);
    for (const phase of row.phases ?? []) {
      if (['MR (at start)', 'MR (back)'].includes(phase.name)) continue;
      const photo = photoLines(phase.mode, phase.reading), mr = phase.mode === 'mr';
      lines.push(`    ${phase.name}: ${photo.passed ? (mr ? 'one picture with the room' : 'two distinct eyes, each marker in its own eye') : phase.reading?.layout === 'single' ? 'mono system photo, not passed' : 'not passed'}`, ...photo.lines);
      if (phase.reading?.layout === 'single') lines.push(mediaSyncLine(syncOf(phase), !!phase.late && !phase.reading.mediaSync?.events.some(event => event.name === UPLOADED) && !!uploadOf(phase.late)));
      if (phase.reading) taken++;
      if (photo.passed && mr) room++;
      else if (photo.passed) stereo++;
      else if (phase.reading?.layout === 'single') mono++;
    }
  }
  const skipped = rows.filter(r => r.skipped);
  lines.push('', `Photos: ${taken} taken, ${stereo} VR photos with two distinct eyes and each marker in its own eye, ${room} MR photos as one picture with the room, ${mono} other mono system photos.${skipped.length ? ` Skipped, not passed: ${skipped.map(r => r.name).join('; ')}.` : ''}`);
  lines.push(...mediaSyncSummary(rows.flatMap(row => (row.phases ?? []).filter(phase => phase.reading?.layout === 'single').map(phase => syncOf(phase) ?? NO_READING))));
  if (galleryAnswer) lines.push(`Gallery: ${galleryAnswer}`);
  return lines;
}

/** The failures of every photo taken, each under its link and step, for the run's outcome. */
export const eyeFaults = rows => rows.flatMap(row => (row.phases ?? []).flatMap(phase =>
  (phase.reading ? photoLines(phase.mode, phase.reading).faults : []).map(text => `${row.name.split(' · ')[0]} ${phase.name}: ${text}`)));
/** Every photo that is no valid reading and every lane skipped, each under its link, for the run's outcome. */
export const eyeGaps = rows => rows.flatMap(row => row.skipped ? [`${row.name.split(' · ')[0]}: skipped.`] : (row.phases ?? []).flatMap(phase =>
  (phase.reading || !['MR (at start)', 'MR (back)'].includes(phase.name) ? photoLines(phase.mode, phase.reading).missing : []).map(text => `${row.name.split(' · ')[0]} ${phase.name}: ${text}`)));

/**
 * Reads each capture-service photo's window again after the last photo, from its own start to the next photo's start (or now), so an
 * upload that came after the photo step's wait still counts. A failed read keeps what the photo step read.
 */
export async function lateReadings(run, api, rows) {
  const phases = rows.flatMap(row => row.phases ?? []).filter(phase => phase.reading?.mediaSync?.since);
  for (const [at, phase] of phases.entries()) {
    const { since, removedAfter } = phase.reading.mediaSync, until = phases[at + 1]?.reading.mediaSync.since;
    const query = new URLSearchParams({ since, ...(removedAfter != null ? { removedAfter: String(removedAfter) } : {}), ...(until && until > since ? { until } : {}) });
    try { phase.late = (await api(run.port, 'GET', `/api/screenshots/media-sync?${query}`)).mediaSync ?? null; } catch { phase.late = null; }
  }
}

/** Whether any capture-service photo of these rows has an upload logged, by the photo step or the end re-read. */
export const anyUpload = rows => rows.some(row => (row.phases ?? []).some(phase => uploadOf(syncOf(phase))));

export async function eyesCheck(run, options, { step, api, begin, withRelaunch, seconds, ask }) {
  const rows = [];
  // Test-only page marker: the runtime adds one box per eye to the photo's own two draws (opt-in, see xr-eye-still.ts).
  const original = fs.readFileSync(run.headsetSource, 'utf8');
  fs.appendFileSync(run.headsetSource, '<meta name="app-xr-eye-markers" content="on">');
  try {
    for (const [connection, link] of LINKS) {
      if (!begin(options, connection)) continue;
      const lane = MODE_LANES.find(candidate => candidate.id === `${connection}-xr-dev`);
      step(`${link}: starting ${run.label} on the Quest. the app starts in MR and switches while it takes three photos.`);
      const row = await withRelaunch(run, () => run.runHeadsetLane(lane, seconds, step, { targets: ['vr', 'mr', 'vr', 'mr'], during: (_mode, phase) => ['VR', 'MR', 'VR (again)'].includes(phase) ? photoReading(run, api) : undefined }));
      rows.push(row);
      if (row.movedOn) break;
    }
  } finally { fs.writeFileSync(run.headsetSource, original); }
  run.wear?.end();
  await lateReadings(run, api, rows);
  // Asked once, and only when the Quest's own log showed an upload: then the MR photo may be in the wearer's account.
  const gallery = ask && anyUpload(rows) ? await ask('The headset logged an upload to your Meta account. Is the photo taken in MR still at meta.com/gallery?', ['Yes', 'No', 'Did not look']) : null;
  const missing = [...eyeGaps(rows), ...rows.filter(row => !row.skipped && !row.phases?.length).map(row => `${row.name}: no capture session.`)];
  return { phases: [], results: eyeResults(rows, gallery), faults: eyeFaults(rows), missing };
}
