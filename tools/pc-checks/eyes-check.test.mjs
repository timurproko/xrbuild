// Intent (captain, XR2-980): one Debug Tests log compares the eyes, markers and layers of a headset photo in VR and MR over Cable and Wi-Fi.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eyeResults, photoLines } from './eyes-check.mjs';
import { partsFor } from './parts.mjs';

const stereo = (mode, over = {}) => ({ width: 3360, height: 1760, layout: 'sbs', scene: 'app', mode, mono: null, bytes: 90000,
  halves: { eyeWidth: 1680, eyeHeight: 1760, differing: 0.081, transparentLeft: mode === 'mr' ? 0.74 : 0, transparentRight: mode === 'mr' ? 0.74 : 0 },
  markers: { magentaLeft: 4100, cyanLeft: 0, magentaRight: 0, cyanRight: 4100, verdict: 'left box only in the left eye, right box only in the right eye' }, ...over });
const lane = (name, phases, over = {}) => ({ name, drawn: true, through: 'XR Build Dev', phases, ...over });
// The Quest's own picture of an MR view, as the Recordings photo records it (XR2-1116).
const roomShot = (over = {}) => ({ width: 1920, height: 1080, layout: 'single', scene: null, mode: 'mr', mono: null, bytes: 412000, ...over });

test('Headset stereo photos lists a Cable and a Wi-Fi step', () => {
  assert.deepEqual(partsFor('eyes'), [{ id: 'cable', name: 'Cable: VR, MR, VR' }, { id: 'wifi', name: 'Wi-Fi: VR, MR, VR' }]);
});

test('a VR photo with two distinct eyes, each box in its own half and the VR session passes, and the log says each layer', () => {
  const { passed, lines } = photoLines('vr', stereo('vr'));
  assert.equal(passed, true);
  const text = lines.join('\n');
  assert.match(text, /3360x1760 side by side \(1680x1760 each eye\), app scene only, stored as vr session/);
  assert.match(text, /differ in 8\.1% of pixels, two views/);
  assert.match(text, /left box only in the left eye, right box only in the right eye/);
  assert.match(text, /the app's own background fills both eyes, no room/);
  assert.match(text, /absent by design, passthrough, system hands and menus, controller rays and models, post effects/);
});

// Intent (captain, XR2-1116): in MR the photo shows the room as the wearer sees it, as one picture.
test('an MR photo passes as one picture from the Quest\'s own capture, stored as MR and not as a fallback', () => {
  const { passed, lines } = photoLines('mr', roomShot());
  assert.equal(passed, true);
  assert.match(lines.join('\n'), /one 1920x1080 picture \(402 KB\) from the Quest's own capture, which holds the room as the wearer sees it, stored as mr session; not marked Stereo/);
});

test('an MR photo of two app-drawn eyes, or a mono fallback, is not passed', () => {
  const eyes = photoLines('mr', stereo('mr'));
  assert.equal(eyes.passed, false);
  assert.match(eyes.lines.join('\n'), /WRONG: two app-drawn eyes \(3360x1760, stored as mr session\), which leave the room out/);
  const fallback = photoLines('mr', roomShot({ mode: null, mono: 'The headset session was paused' }));
  assert.equal(fallback.passed, false);
  assert.match(fallback.lines[0], /mono, not two eyes: a single 1920x1080 system view because the headset session was paused/);
});

test('one view drawn twice, a box in the wrong eye, or the wrong session is not passed', () => {
  assert.equal(photoLines('vr', stereo('vr', { halves: { eyeWidth: 1680, eyeHeight: 1760, differing: 0, transparentLeft: 0, transparentRight: 0 } })).passed, false);
  assert.equal(photoLines('vr', stereo('vr', { markers: { magentaLeft: 10, cyanLeft: 0, magentaRight: 10, cyanRight: 0, verdict: 'a box showed in the wrong eye or only one box showed' } })).passed, false);
  const wrong = photoLines('vr', stereo('mr'));
  assert.equal(wrong.passed, false);
  assert.match(wrong.lines.join('\n'), /stored as mr session \(asked for vr: WRONG\)/);
});

test('a mono system photo is logged with its case, as mono, and is never a pass', () => {
  const { passed, lines } = photoLines('vr', { width: 1920, height: 1080, layout: 'single', scene: null, mode: null, mono: 'The app on the headset is older than this panel and cannot give two eyes', bytes: 400000 });
  assert.equal(passed, false);
  assert.match(lines[0], /mono, not two eyes: a single 1920x1080 system view because the app on the headset is older than this panel and cannot give two eyes\. It is not marked Stereo\./);
});

test('one log holds VR, MR and VR again for both links, counts the passes and names a skipped lane', () => {
  const phases = [{ name: 'VR (at start)', mode: 'vr', reading: stereo('vr') }, { name: 'MR', mode: 'mr', reading: roomShot() }, { name: 'VR (back)', mode: 'vr', reading: stereo('vr') }];
  const log = eyeResults([lane('Cable · XR Build Dev · Dev server', phases), { name: 'Wi-Fi · XR Build Dev · Dev server', skipped: 'No Quest answered over Wi-Fi.' }]).join('\n');
  assert.match(log, /Cable · XR Build Dev · Dev server: XR Build Dev/);
  for (const name of ['VR \\(at start\\)', 'VR \\(back\\)']) assert.match(log, new RegExp(`${name}: two distinct eyes, each marker in its own eye`));
  assert.match(log, /MR: one picture with the room/);
  assert.match(log, /Wi-Fi · XR Build Dev · Dev server: skipped, No Quest answered over Wi-Fi\./);
  assert.match(log, /Photos: 3 taken, 2 VR photos with two distinct eyes and each marker in its own eye, 1 MR photos as one picture with the room, 0 other mono system photos\. Skipped, not passed: Wi-Fi · XR Build Dev · Dev server\./);
});
