// The Headset stereo photos check (Debug Tests only; docs/pc-checks.md): the Recordings photo taken in VR, in MR and in VR again on
// the Quest over the cable and over Wi-Fi, each read back for its eyes, markers and layers, in one log. It reuses the lane code of
// the Headset VR and MR check (mode-lane.mjs), so the app starts, switches and is restored exactly as there.
import fs from 'node:fs';
import { MODE_LANES } from './mode-matrix.mjs';
import { readEyeHalves, readEyeMarkers } from './eye-halves.mjs';

const LINKS = [['cable', 'Cable'], ['wifi', 'Wi-Fi']];
const pct = value => `${(value * 100).toFixed(1)}%`;
/** What an app-scene photo leaves out by design (EYE_CAPTURE_OMITS in xr-eye-capture.ts). */
const LEFT_OUT = 'passthrough, system hands and menus, controller rays and models, post effects';

/**
 * Takes the Recordings photo of the app as it is now, reads it back, and removes it again so the test leaves no photos behind.
 * Resolves to what was read, or to the reason there is nothing to read.
 */
export async function photoReading(run, api) {
  let record;
  try { record = await api(run.port, 'POST', '/api/screenshots/capture', {}); }
  catch (error) { return { error: `the photo was not taken (${error.message})` }; }
  try {
    const response = await fetch(`http://127.0.0.1:${run.port}/api/screenshots/image?id=${encodeURIComponent(record.id)}`);
    const bytes = response.ok ? Buffer.from(await response.arrayBuffer()) : Buffer.alloc(0);
    const reading = { width: record.width, height: record.height, layout: record.layout, scene: record.scene ?? null, mode: record.mode ?? null, mono: record.mono ?? null, bytes: bytes.byteLength };
    if (record.layout === 'sbs') {
      try { reading.halves = readEyeHalves(bytes); reading.markers = readEyeMarkers(bytes); }
      catch (error) { reading.error = `the photo could not be read back (${error.message})`; }
    }
    return reading;
  } finally { await api(run.port, 'POST', '/api/screenshots/delete', { id: record.id }).catch(() => {}); }
}

/** The log lines of one photo, and whether it passed: two distinct eyes, the box in each its own eye, and the asked appearance. */
export function photoLines(asked, photo) {
  if (!photo) return { lines: ['      no photo was taken here (the person moved on)'], passed: false };
  if (photo.error && !photo.layout) return { lines: [`      ${photo.error}`], passed: false };
  if (photo.layout !== 'sbs') return { lines: [`      mono, not two eyes: a single ${photo.width}x${photo.height} system view${photo.mono ? ` because ${photo.mono[0].toLowerCase()}${photo.mono.slice(1)}` : ''}. It is not marked Stereo.`], passed: false };
  if (!photo.halves) return { lines: [`      ${photo.error}`], passed: false };
  const { halves, markers } = photo, apart = halves.differing > 0.001, routed = /only in the left eye/.test(markers.verdict), asks = photo.mode === asked;
  const room = asked === 'mr' ? (halves.transparentLeft + halves.transparentRight > 0 ? 'passthrough is left out, shown as transparent where the app draws nothing' : 'no transparent pixels: the app drew over the whole view, so the room cannot be told apart')
    : (halves.transparentLeft + halves.transparentRight === 0 ? 'the app\'s own background fills both eyes, no room' : 'some pixels are transparent although VR has no room behind the app');
  return { passed: apart && routed && asks, lines: [
    `      Photo: ${photo.width}x${photo.height} side by side (${halves.eyeWidth}x${halves.eyeHeight} each eye), ${photo.scene === 'app' ? 'app scene only' : 'source not labelled'}, stored as ${photo.mode ?? 'no'} session${asks ? '' : ` (asked for ${asked}: WRONG)`}`,
    `      Eyes: the halves differ in ${pct(halves.differing)} of pixels${apart ? ', two views' : ', WRONG: one view drawn twice'}`,
    `      Markers: ${markers.verdict} (left box ${markers.magentaLeft} px left / ${markers.magentaRight} px right, right box ${markers.cyanRight} px right / ${markers.cyanLeft} px left)`,
    `      Layers: present, the app scene${asked === 'mr' ? ' over transparency' : ' with its own background'}; ${room}; absent by design, ${LEFT_OUT}`] };
}

/** The lane lines of one log. `rows` holds each lane begun, skipped or measured. */
export function eyeResults(rows) {
  const lines = ['Headset stereo photos (each lane starts in saved VR, takes a Recordings photo, switches to MR and takes one, switches back to VR and takes one, and leaves the app\'s settings as it found them;',
    'the app draws a magenta box only the left eye can see and a cyan box only the right eye can see, so a photo that really holds both eyes shows each box in its own half):'];
  let taken = 0, passed = 0, mono = 0;
  for (const row of rows) {
    if (row.skipped) { lines.push(`  ${row.name}: skipped, ${row.skipped}`); continue; }
    if (row.movedOn) lines.push(`  ${row.name}: moved on by the person, so this is not a measured result.`);
    if (!row.drawn) { lines.push(`  ${row.name}: no immersive frame was drawn`); continue; }
    lines.push(`  ${row.name}: ${row.through}${row.fellBack ? ', MR was not available and fell back to VR' : ''}${row.unavailable ? `; live switching was not available (${row.unavailable})` : ''}`);
    for (const phase of row.phases ?? []) {
      const photo = photoLines(phase.mode, phase.reading);
      lines.push(`    ${phase.name}: ${photo.passed ? 'two distinct eyes, each marker in its own eye' : phase.reading?.layout === 'single' ? 'mono system photo' : 'not passed'}`, ...photo.lines);
      if (phase.reading) taken++;
      if (photo.passed) passed++;
      if (phase.reading?.layout === 'single') mono++;
    }
  }
  const skipped = rows.filter(r => r.skipped);
  lines.push('', `Photos: ${taken} taken, ${passed} with two distinct eyes and each marker in its own eye, ${mono} mono system photos.${skipped.length ? ` Skipped, not passed: ${skipped.map(r => r.name).join('; ')}.` : ''}`);
  return lines;
}

export async function eyesCheck(run, options, { step, api, begin, withRelaunch, seconds }) {
  const rows = [];
  // Test-only page marker: the runtime adds one box per eye to the photo's own two draws (opt-in, see xr-eye-still.ts).
  const original = fs.readFileSync(run.headsetSource, 'utf8');
  fs.appendFileSync(run.headsetSource, '<meta name="app-xr-eye-markers" content="on">');
  try {
    for (const [connection, link] of LINKS) {
      if (!begin(options, connection)) continue;
      const lane = MODE_LANES.find(candidate => candidate.id === `${connection}-xr-dev`);
      step(`${link}: starting ${run.label} on the Quest. Put on the headset; the app switches VR to MR and back by itself while it takes three photos.`);
      const row = await withRelaunch(run, () => run.runHeadsetLane(lane, seconds, step, { during: () => photoReading(run, api) }));
      rows.push(row);
      if (row.movedOn) break;
    }
  } finally { fs.writeFileSync(run.headsetSource, original); }
  return { phases: [], results: eyeResults(rows) };
}
