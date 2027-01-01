// Intent (captain, XR2-980): one Debug Tests log compares the eyes, markers and layers of a headset photo in VR and MR over Cable and Wi-Fi.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { temporaryDirectory } from '../test-runner/temp.mjs';
import { eyeFaults, eyeGaps, eyeResults, eyesCheck, mediaSyncLine, mediaSyncSummary, photoLines, photoReading } from './eyes-check.mjs';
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

// XR2-1204: a photo that shows the product wrong fails the run: two app eyes in MR, the wrong session, one view drawn twice or
// a box in the wrong eye. A photo not taken, a mono fallback with its reason and boxes the app hid are only not passed.
test('a photo that shows the product wrong is a fault, and one not taken or a mono fallback is not', () => {
  const faults = (asked, photo) => photoLines(asked, photo).faults;
  assert.deepEqual([faults('vr', stereo('vr')), faults('mr', roomShot())], [[], []]);
  assert.deepEqual(faults('mr', stereo('mr')), ['Two app eyes, not the room.']);
  assert.deepEqual(faults('vr', stereo('mr')), ['Stored as mr session, not vr.']);
  assert.deepEqual(faults('vr', stereo('vr', { halves: { eyeWidth: 1680, eyeHeight: 1760, differing: 0, transparentLeft: 0, transparentRight: 0 } })), ['One view drawn twice.']);
  assert.deepEqual(faults('vr', stereo('vr', { markers: { magentaLeft: 10, cyanLeft: 0, magentaRight: 10, cyanRight: 0, verdict: 'a box showed in the wrong eye or only one box showed' } })), ['A box showed in the wrong eye.']);
  assert.deepEqual(faults('vr', stereo('vr', { markers: { magentaLeft: 0, cyanLeft: 0, magentaRight: 0, cyanRight: 0, verdict: 'neither box was visible (the app may hide them, or it is not the app scene)' } })), []);
  assert.deepEqual(faults('mr', roomShot({ mode: null, mono: 'The headset session was paused' })), []);
  assert.deepEqual(faults('vr', { error: 'the photo was not taken (POST /api/screenshots/capture answered 409: No headset run is drawing)' }), []);
  assert.deepEqual(faults('vr', null), []);
});

// XR2-1204: a photo the panel took whose image it then did not give back was taken and lost, so it did not open again and
// the run fails. The stand-in panel answers the three routes photoReading calls, the image route as a removed photo.
test('a photo whose image does not come back did not open again, and the run fails with it', async t => {
  const server = http.createServer((req, res) => {
    const send = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (req.url === '/api/screenshots/capture') return send(200, { id: 'shot-1', width: 1920, height: 1080, layout: 'single', scene: null, mode: 'mr', mono: null, mediaSync: null });
    if (req.url?.startsWith('/api/screenshots/image')) return send(404, { error: 'No such photo' });
    if (req.url === '/api/screenshots/delete') return send(200, { deleted: 'shot-1' });
    send(404, { error: `no ${req.url}` });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const api = async (port, method, route, body) => (await fetch(`http://127.0.0.1:${port}${route}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  const reading = await photoReading({ port: server.address().port }, api);
  assert.deepEqual([reading.bytes, reading.opened, reading.error], [0, false, 'the photo did not open again (the panel answered 404)']);
  const { passed, lines, faults } = photoLines('mr', reading);
  assert.deepEqual([passed, lines, faults], [false, ['      the photo did not open again (the panel answered 404)'], ['Photo did not open again.']]);
  assert.deepEqual(eyeFaults([lane('Cable · XR Build Dev · Dev server', [{ name: 'MR', mode: 'mr', reading }, { name: 'VR (back)', mode: 'vr', reading: stereo('vr') }])]),
    ['Cable MR: Photo did not open again.']);
});

// XR2-1238: a run that took no valid photo reads incomplete, with each photo that is not one: none taken, one the panel did not
// take, a mono fallback, and a VR photo with neither box seen; a lane skipped took none. A photo that passed or shows the product
// wrong is a reading. The readings are the fixtures above and the panel's answers to a refused capture.
test('a photo not taken, a mono fallback, a VR photo with no box seen and a skipped lane are missing, and a reading is not', () => {
  const missing = (asked, photo) => photoLines(asked, photo).missing;
  assert.deepEqual([missing('vr', stereo('vr')), missing('mr', roomShot()), missing('mr', stereo('mr')), missing('vr', stereo('mr'))], [[], [], [], []]);
  assert.deepEqual(missing('vr', null), ['No photo.']);
  assert.deepEqual(missing('vr', { error: 'the photo was not taken (POST /api/screenshots/capture answered 409: No headset run is drawing)' }), ['Photo not taken.']);
  assert.deepEqual(missing('vr', { bytes: 0, opened: false, error: 'the photo did not open again (the panel answered 404)' }), []);
  assert.deepEqual(missing('mr', roomShot({ mode: null, mono: 'The headset session was paused' })), ['Mono photo.']);
  assert.deepEqual(missing('vr', stereo('vr', { markers: { magentaLeft: 0, cyanLeft: 0, magentaRight: 0, cyanRight: 0, verdict: 'neither box was visible (the app may hide them, or it is not the app scene)' } })), ['No box seen.']);
  const phases = [{ name: 'VR (at start)', mode: 'vr', reading: stereo('vr') }, { name: 'MR', mode: 'mr', reading: roomShot({ mode: null, mono: 'The headset session was paused' }) }, { name: 'VR (back)', mode: 'vr' }];
  assert.deepEqual(eyeGaps([lane('Cable · XR Build Dev · Dev server', phases), { name: 'Wi-Fi · XR Build Dev · Dev server', skipped: 'No Quest answered over Wi-Fi.' }]),
    ['Cable MR: Mono photo.', 'Cable VR (back): No photo.', 'Wi-Fi: skipped.']);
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

// Intent (captain, XR2-1124): one 'Media sync:' line under each capture-service photo says what the headset said and whether an upload
// followed, and a summary and one gallery question close the log. Readings are the fixed words the panel returns, never log lines.
const sync = (preference, events = [], over = {}) => ({ preference, events, since: '1782000000.500', removedAfter: 1.6, ...over });
const uploaded = (seconds, removal) => ({ name: 'media_sync_succeed', seconds, removal });

test('the Media sync line says on with an upload and its timing against the removal, on without one, off, or nothing', () => {
  assert.equal(mediaSyncLine(sync('on', [uploaded(3, 'after')])), "      Media sync: said media sync is on; uploaded to the headset's Meta account 3 s after the photo, after XR Build removed the headset file");
  assert.match(mediaSyncLine(sync('on', [uploaded(0.8, 'before')])), /0\.8 s after the photo, before XR Build removed the headset file/);
  assert.equal(mediaSyncLine(sync('off', [{ name: 'auto_sync_not_allow', seconds: 0.5, removal: 'before' }])), '      Media sync: said media sync is off; not uploaded; also logged auto_sync_not_allow');
  assert.equal(mediaSyncLine(sync('on')), '      Media sync: said media sync is on; no upload logged');
  assert.match(mediaSyncLine(sync('unread')), /said nothing about media sync/);
  assert.match(mediaSyncLine(null), /said nothing about media sync/);
});

test('an upload found only by the end re-read is marked as late', () => {
  assert.match(mediaSyncLine(sync('on', [uploaded(9, 'after')]), true), /9 s after the photo, after XR Build removed the headset file \(found when the window was read again at the end\)/);
});

test('the summary gives the preference, how many photos uploaded and the upload timing against the removal', () => {
  const [line] = mediaSyncSummary([sync('on', [uploaded(3, 'after')]), sync('on', [uploaded(1, 'before')], { removedAfter: 1.4 }), sync('on')]);
  assert.equal(line, 'Media sync: preference on; 2 of 3 capture-service photos uploaded; uploads came 1-3 s after the photo, 1 after and 1 before XR Build removed the headset file (removed 1.4-1.6 s after the photo).');
  assert.equal(mediaSyncSummary([sync('off'), sync('on')])[0], 'Media sync: preference mixed (on 1, off 1); 0 of 2 capture-service photos uploaded.');
  assert.deepEqual(mediaSyncSummary([]), []);
});

test('the log puts a Media sync line under each mono or MR photo only, never under a two-eye VR photo, and a late reading wins when it saw more', () => {
  const phases = [{ name: 'VR (at start)', mode: 'vr', reading: stereo('vr') }, { name: 'MR', mode: 'mr', reading: roomShot({ mediaSync: sync('on') }), late: sync('on', [uploaded(2.4, 'after')]) },
    { name: 'VR (back)', mode: 'vr', reading: { width: 1920, height: 1080, layout: 'single', scene: null, mode: null, mono: 'The app on the headset is older than this panel and cannot give two eyes', bytes: 400000, mediaSync: sync('off') } }];
  const log = eyeResults([lane('Cable · XR Build Dev · Dev server', phases)], 'Yes').join('\n');
  assert.equal(log.match(/Media sync: said/g).length, 2);
  assert.match(log, /MR: one picture with the room[\s\S]*Media sync: said media sync is on; uploaded to the headset's Meta account 2\.4 s after the photo, after XR Build removed the headset file/);
  assert.match(log, /said media sync is off; not uploaded/);
  assert.match(log, /Media sync: preference mixed \(on 1, off 1\); 1 of 2 capture-service photos uploaded;/);
  assert.match(log, /Gallery: Yes$/m);
});

// A stand-in run: the lane answers with the photos' readings, the panel's re-read answers `late`.
async function runCheck(t, readings, late, answers) {
  const headsetSource = path.join(await temporaryDirectory(t, { prefix: 'eyes-check' }), 'index.html');
  fs.writeFileSync(headsetSource, '<html></html>');
  const reads = [], questions = [];
  const phases = readings.map((reading, at) => ({ name: `Photo ${at}`, mode: 'mr', reading }));
  const run = { port: 1, label: 'App', headsetSource, runHeadsetLane: async () => ({ name: 'Cable', drawn: true, through: 'XR Build Dev', phases }) };
  const result = await eyesCheck(run, {}, { step: () => {}, begin: (_options, part) => part === 'cable', withRelaunch: (_run, action) => action(), seconds: 1,
    api: async (_port, _method, route) => { reads.push(route); return { mediaSync: late.shift() }; },
    ask: answers ? async question => { questions.push(question); return answers; } : null });
  return { text: result.results.join('\n'), faults: result.faults, reads, questions };
}

test('the end re-reads each photo window and asks the gallery question once, only after an upload was logged', async t => {
  const first = roomShot({ mediaSync: sync('on', [], { since: '1782000000.500' }) }), second = roomShot({ mediaSync: sync('on', [], { since: '1782000030.500' }) });
  const { text, reads, questions } = await runCheck(t, [first, second], [sync('on', [uploaded(3, 'after')]), sync('on')], 'No');
  assert.equal(reads.length, 2);
  assert.match(reads[0], /^\/api\/screenshots\/media-sync\?since=1782000000\.500&removedAfter=1\.6&until=1782000030\.500$/);
  assert.match(reads[1], /^\/api\/screenshots\/media-sync\?since=1782000030\.500&removedAfter=1\.6$/);
  assert.equal(questions.length, 1);
  assert.match(questions[0], /still at meta\.com\/gallery/);
  assert.match(text, /Media sync: preference on; 1 of 2 capture-service photos uploaded/);
  assert.match(text, /Gallery: No$/m);
});

test('with sync off nothing is uploaded and the gallery question is never asked', async t => {
  const { text, faults, questions } = await runCheck(t, [roomShot({ mediaSync: sync('off') })], [sync('off')], 'Yes');
  assert.deepEqual(questions, []);
  assert.deepEqual(faults, []);
  assert.match(text, /said media sync is off; not uploaded/);
  assert.doesNotMatch(text, /Gallery:/);
});
