// Intent (captain, XR2-980): one Debug Tests log compares the eyes, markers and layers of a headset photo in VR and MR over Cable and Wi-Fi.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eyeResults, photoLines } from './eyes-check.mjs';
import { partsFor } from './parts.mjs';

const stereo = (mode, over = {}) => ({ width: 3360, height: 1760, layout: 'sbs', scene: 'app', mode, mono: null, bytes: 90000,
  halves: { eyeWidth: 1680, eyeHeight: 1760, differing: 0.081, transparentLeft: mode === 'mr' ? 0.74 : 0, transparentRight: mode === 'mr' ? 0.74 : 0 },
  markers: { magentaLeft: 4100, cyanLeft: 0, magentaRight: 0, cyanRight: 4100, verdict: 'left box only in the left eye, right box only in the right eye' }, ...over });
const lane = (name, phases, over = {}) => ({ name, drawn: true, through: 'XR Build Dev', phases, ...over });

test('Headset stereo photos lists a Cable and a Wi-Fi step', () => {
  assert.deepEqual(partsFor('eyes'), [{ id: 'cable', name: 'Cable: VR, MR, VR' }, { id: 'wifi', name: 'Wi-Fi: VR, MR, VR' }]);
});

test('a photo with two distinct eyes, each box in its own half and the asked session passes, and the log says each layer', () => {
  const { passed, lines } = photoLines('mr', stereo('mr'));
  assert.equal(passed, true);
  const text = lines.join('\n');
  assert.match(text, /3360x1760 side by side \(1680x1760 each eye\), app scene only, stored as mr session/);
  assert.match(text, /differ in 8\.1% of pixels, two views/);
  assert.match(text, /left box only in the left eye, right box only in the right eye/);
  assert.match(text, /passthrough is left out, shown as transparent/);
  assert.match(text, /absent by design, passthrough, system hands and menus, controller rays and models, post effects/);
});

test('one view drawn twice, a box in the wrong eye, or the wrong session is not passed', () => {
  assert.equal(photoLines('vr', stereo('vr', { halves: { eyeWidth: 1680, eyeHeight: 1760, differing: 0, transparentLeft: 0, transparentRight: 0 } })).passed, false);
  assert.equal(photoLines('vr', stereo('vr', { markers: { magentaLeft: 10, cyanLeft: 0, magentaRight: 10, cyanRight: 0, verdict: 'a box showed in the wrong eye or only one box showed' } })).passed, false);
  const wrong = photoLines('mr', stereo('vr'));
  assert.equal(wrong.passed, false);
  assert.match(wrong.lines.join('\n'), /stored as vr session \(asked for mr: WRONG\)/);
});

test('a mono system photo is logged with its case, as mono, and is never a pass', () => {
  const { passed, lines } = photoLines('vr', { width: 1920, height: 1080, layout: 'single', scene: null, mode: null, mono: 'The app on the headset is older than this panel and cannot give two eyes', bytes: 400000 });
  assert.equal(passed, false);
  assert.match(lines[0], /mono, not two eyes: a single 1920x1080 system view because the app on the headset is older than this panel and cannot give two eyes\. It is not marked Stereo\./);
});

test('one log holds VR, MR and VR again for both links, counts the passes and names a skipped lane', () => {
  const phases = [{ name: 'VR (at start)', mode: 'vr', reading: stereo('vr') }, { name: 'MR', mode: 'mr', reading: stereo('mr') }, { name: 'VR (back)', mode: 'vr', reading: stereo('vr') }];
  const log = eyeResults([lane('Cable · XR Build Dev · Dev server', phases), { name: 'Wi-Fi · XR Build Dev · Dev server', skipped: 'No Quest answered over Wi-Fi.' }]).join('\n');
  assert.match(log, /Cable · XR Build Dev · Dev server: XR Build Dev/);
  for (const name of ['VR \\(at start\\)', 'MR', 'VR \\(back\\)']) assert.match(log, new RegExp(`${name}: two distinct eyes, each marker in its own eye`));
  assert.match(log, /Wi-Fi · XR Build Dev · Dev server: skipped, No Quest answered over Wi-Fi\./);
  assert.match(log, /Photos: 3 taken, 3 with two distinct eyes and each marker in its own eye, 0 mono system photos\. Skipped, not passed: Wi-Fi · XR Build Dev · Dev server\./);
});
