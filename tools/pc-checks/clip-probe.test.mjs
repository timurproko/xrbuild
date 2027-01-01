// Intent: the Debug Tests comparison must tell a decoded clip from a header-only file, and a stereo run's clip that holds the left eye alone from one that holds both eyes or the right eye (captain message 1894: a stereo run records one eye).
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { codedFor, describeProbe, describeSource, probeClip } from './clip-probe.mjs';

const clip = { durationMs: 6000, dropped: 0 };
const decoded = (over = {}) => { const first = over.first ?? [200, 20, 20]; return { pictures: 180, firstMs: 0, lastMs: 5970, widestGapMs: 34, seekedMs: 3000, first, samples: [first, first, first], ...over }; };
const photo = { left: [205, 25, 20], right: [20, 25, 205], mid: { left: [205, 25, 20], right: [20, 25, 205] }, after: { left: [205, 25, 20], right: [20, 25, 205] } };

test('a steady clip matching the photo\'s left half is consistent with the left eye but never proven, evenly paced and seekable', () => {
  const faults = [], missing = [], words = describeProbe('Video 3D', clip, decoded(), photo, faults, missing).join(' ');
  assert.match(words, /cadence even/);
  assert.match(words, /a seek to the middle showed the picture at 3\.0 s/);
  assert.match(words, /NOT PROVEN, the steady picture is consistent with the left half of the photos taken around it, but untimed photos cannot prove which eye was recorded/);
  assert.deepEqual(faults, []);
  assert.equal(missing.length, 1, 'a match with untimed photos leaves the eye unproven');
});

test('one picture and a photo of one colour are not called proven', () => {
  assert.match(describeProbe('t', clip, decoded({ pictures: 1, widestGapMs: 0 }), null).join(' '), /cadence NOT PROVEN/);
  const grey = [90, 90, 90], flat = describeProbe('t', clip, decoded({ first: grey }), { left: grey, right: grey }).join(' ');
  assert.match(flat, /eye pixels: NOT PROVEN/);
  assert.doesNotMatch(flat, /holds the left eye/);
});

test('a picture that is not the photo\'s left half is not proven, a stalled cadence is named, and a lost seek fails', () => {
  const faults = [], missing = [];
  assert.match(describeProbe('t', clip, decoded({ first: [18, 22, 200], samples: [[18, 22, 200], [18, 22, 200], [200, 20, 20]] }), photo, faults, missing).join(' '), /NOT PROVEN, the clip's picture changes/);
  assert.deepEqual(faults, [], 'a changing picture cannot be tied to the untimed photo');
  assert.equal(missing.length, 1);
  assert.match(describeProbe('t', clip, decoded({ first: [18, 22, 200] }), photo, faults, missing).join(' '), /NOT PROVEN, the steady picture is consistent with the right half/);
  assert.deepEqual(faults, [], 'a steady right-half match with untimed photos is not an observed wrong eye');
  assert.equal(missing.length, 2);
  assert.match(describeProbe('t', clip, decoded({ first: [20, 200, 20] }), photo, faults, missing).join(' '), /matches neither half/);
  assert.equal(missing.length, 3);
  assert.match(describeProbe('t', clip, decoded({ samples: null }), photo, faults, missing).join(' '), /NOT PROVEN, the clip's picture changes/);
  assert.deepEqual(faults, []);
  missing.length = 3;
  describeProbe('t', clip, decoded({ pictures: 1 }), null, faults, missing);
  assert.equal(missing.at(-1), 't: one decoded picture has no cadence to measure.');
  assert.match(describeProbe('t', clip, decoded({ widestGapMs: 900 }), null).join(' '), /uneven, the widest gap is 900 ms/);
  assert.match(describeProbe('t', clip, decoded({ seekedMs: -1 }), null, faults).join(' '), /showed no picture/);
  assert.match(describeProbe('t', clip, decoded({ seekedMs: 100 }), null, faults).join(' '), /far from 3\.0 s/);
  assert.deepEqual(faults, ['t: a seek to the middle showed no picture.', 't: a seek to the middle landed far from the middle.'], 'an observed failed seek fails the run');
});

// Colours 30 apart sit inside the 40 tolerance of each other, so the picture fits both halves of the photo.
test('a picture that fits both halves of the photo is not named as either eye', () => {
  const faults = [], close = { left: [100, 0, 0], right: [130, 0, 0], mid: { left: [100, 0, 0], right: [130, 0, 0] }, after: { left: [100, 0, 0], right: [130, 0, 0] } };
  const either = describeProbe('t', clip, decoded({ first: [115, 0, 0] }), close, faults).join(' ');
  assert.match(either, /eye pixels: NOT PROVEN, the picture is within tolerance of both halves/);
  assert.doesNotMatch(either, /holds the (left|right) eye/);
  assert.deepEqual(faults, []);
});

// The fixture is the control panel's clip: 2 s at 10 fps, 320x120, the left half pure red and the right half pure blue, made by ffmpeg.
const bin = path.join(import.meta.dirname, '..', '..', '.cache', 'native-deps', 'ffmpeg', 'bin');
const tools = { ffprobe: path.join(bin, 'ffprobe.exe'), ffmpeg: path.join(bin, 'ffmpeg.exe') };
const toolsPresent = await Promise.all([tools.ffprobe, tools.ffmpeg].map(file => access(file).then(() => true, () => false))).then(found => found.every(Boolean));

test('a real clip reads back with its pictures, its seek and its first colour; bytes that are no clip are an error', { skip: !toolsPresent && 'the pinned FFmpeg is not fetched' }, async () => {
  const bytes = await readFile(path.join(import.meta.dirname, '..', '..', 'packages', 'control-panel', 'test', 'fixtures', 'video', 'sbs-red-blue.mp4'));
  const read = await probeClip(tools, bytes);
  assert.equal(read.pictures, 20);
  assert.deepEqual([read.codec, read.width, read.height], ['h264', 320, 120]);
  assert.ok(Math.abs(read.seekedMs - 1000) <= 300, `a seek to the middle landed at ${read.seekedMs} ms`);
  assert.ok(read.widestGapMs <= 2 * 100 + 1, `widest gap ${read.widestGapMs}`);
  // Red and blue halves average to the purple between them.
  assert.ok(read.first[0] > 100 && read.first[2] > 100 && read.first[1] < 60, `first colour ${read.first}`);
  assert.match((await probeClip(tools, Buffer.from('not a clip'))).error, /./);
});

// Intent: verdict finding make-station-log-prove-the-cases, reworked for one eye: the log reads the stored clip's codec, coded size and picture count; a 3D run's clip at twice the eye's width holds both eyes and is a fault.
test('a stored clip is read against its format and the display\'s picture size, and a double-width clip is a fault', () => {
  const source = { codec: 'h264', width: 1280, height: 720, pictures: 60 };
  const goodFaults = [], badFaults = [];
  const good = describeSource('v', { format: 'h264', dropped: 0, width: 1280, height: 720 }, source, goodFaults).join(' ');
  assert.deepEqual(goodFaults, [], 'a clip that reads as asked is no fault');
  assert.match(good, /stored as h264, coded 1280x720, the display's own picture size, 60 pictures decode with none dropped/);
  const bad = describeSource('v', { format: 'hevc', dropped: 3, width: 1280, height: 720 }, { ...source, width: 2560 }, badFaults).join(' ');
  assert.deepEqual(badFaults, ['v: stored as h264, not the hevc that was asked for.', "v: coded 2560x720, not the display's 1280x720."]);
  assert.match(bad, /coded 2560x720, not the display's 1280x720/);
  assert.match(bad, /3 were dropped while recording/);
});

// Intent (XR2-1252 review): a clip that starts and ends on one colour but changes between, or photos that disagree, cannot name the eye.
test('a clip that changes between two equal ends, or photos that disagree, is missing, never Left or Failed', () => {
  const faults = [], missing = [], red = [200, 20, 20], blue = [18, 22, 200];
  const ends = describeProbe('t', clip, decoded({ first: red, samples: [red, blue, blue, red] }), photo, faults, missing).join(' ');
  assert.match(ends, /NOT PROVEN, the clip's picture changes/);
  const moved = describeProbe('t', clip, decoded(), { ...photo, after: { left: blue, right: red } }, faults, missing).join(' ');
  assert.match(moved, /NOT PROVEN, the app's picture changed between the photo taken before the recording and the one taken after it/);
  const lone = describeProbe('t', clip, decoded(), { ...photo, after: null }, faults, missing).join(' ');
  assert.match(lone, /NOT PROVEN, no photo could be taken after the recording/);
  // A scene that matches before and after but differs in the middle of the recording is not steady, whatever the clip holds.
  const during = describeProbe('t', clip, decoded(), { ...photo, mid: { left: blue, right: red } }, faults, missing).join(' ');
  assert.match(during, /changed between the photo taken before the recording and the one taken during it/);
  assert.match(describeProbe('t', clip, decoded(), { ...photo, mid: null }, faults, missing).join(' '), /no photo could be taken during the recording/);
  assert.deepEqual(faults, []);
  // Each of the five calls above leaves its own reading missing: the changing clip, the changed after photo, the missing after photo, and the changed and missing during photos.
  assert.deepEqual(missing.map(line => line.replace(/^t: /, '').split(',')[0]), ["the clip's picture changes", "the app's picture changed between the photo taken before the recording and the one taken after it", 'no photo could be taken after the recording to show the app kept its picture.', "the app's picture changed between the photo taken before the recording and the one taken during it", 'no photo could be taken during the recording to show the app kept its picture.']);
});

// Intent (XR2-1252 review): an unreadable or ambiguous observation leaves the run Incomplete, and only a wrong observed output fails it.
test('an ambiguous eye reading is missing, not failed, and a seek that reads as no number fails', () => {
  const faults = [], missing = [], grey = [90, 90, 90];
  describeProbe('t', clip, decoded({ first: grey }), { left: grey, right: grey }, faults, missing);
  describeProbe('t', clip, decoded({ first: [115, 0, 0] }), { left: [100, 0, 0], right: [130, 0, 0] }, faults, missing);
  assert.deepEqual(faults, []);
  assert.equal(missing.length, 2);
  describeProbe('t', clip, decoded({ seekedMs: Number.NaN }), null, faults, missing);
  assert.deepEqual(faults, ['t: a seek to the middle showed no picture.']);
});

test('the coded size asked for is the display picture rounded down to even and scaled once into the format limit', () => {
  assert.deepEqual(codedFor(1921, 1081, 'hevc'), { width: 1920, height: 1080 });
  assert.deepEqual(codedFor(8192, 4320, 'h264'), { width: 4096, height: 2160 });
  assert.deepEqual(codedFor(16384, 4320, 'av1'), { width: 8192, height: 2160 });
  const faults = [];
  describeSource('t', { format: 'h264', dropped: 0, width: 8192, height: 4320 }, { codec: 'h264', width: 4096, height: 2160, pictures: 180, firstMs: 0, lastMs: 5970 }, faults);
  assert.deepEqual(faults, [], 'a picture scaled into the limit is the size asked for');
});

test('FFmpeg tools that are not there read as unavailable, not as a bad clip', async () => {
  const answer = await probeClip({ ffprobe: 'C:/xrb-no-such-folder/ffprobe.exe', ffmpeg: 'C:/xrb-no-such-folder/ffmpeg.exe' }, Buffer.from('not a clip'));
  assert.equal(answer.unavailable, true);
});
