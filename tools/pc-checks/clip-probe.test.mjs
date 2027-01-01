// Intent: the Debug Tests Station comparison must tell a decoded stereo clip from a header-only file, the wrong eye and a stalled cadence (captain's direction for the video comparison: one entry reads actual mode, cadence, seek and selected-eye pixels).
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { describeProbe, describeSource, probeClip } from './clip-probe.mjs';

const clip = { durationMs: 6000, dropped: 0 };
const decoded = (over = {}) => ({ pictures: 180, firstMs: 0, lastMs: 5970, widestGapMs: 34, seekedMs: 3000, first: [200, 20, 20], ...over });
const photo = { left: [205, 25, 20], right: [20, 25, 205] };

test('a clip whose eyes match the photo halves reads as the right eyes, evenly paced and seekable', () => {
  const words = describeProbe('Video 3D', clip, decoded(), decoded(), decoded({ first: [18, 22, 200] }), photo).join(' ');
  assert.match(words, /cadence even/);
  assert.match(words, /a seek to the middle showed the picture at 3\.0 s/);
  assert.match(words, /each eye matches the same half of a photo/);
});

test('one picture and eyes of one colour are not called proven', () => {
  assert.match(describeProbe('t', clip, decoded({ pictures: 1, widestGapMs: 0 }), null, null, null).join(' '), /cadence NOT PROVEN/);
  const grey = [90, 90, 90], flat = describeProbe('t', clip, decoded(), decoded({ first: grey }), decoded({ first: grey }), { left: grey, right: grey }).join(' ');
  assert.match(flat, /eye pixels: NOT PROVEN/);
  assert.doesNotMatch(flat, /matches the same half/);
});

test('swapped eyes, one colour twice, a stalled cadence and a lost seek are each named', () => {
  const faults = [];
  assert.match(describeProbe('t', clip, decoded(), decoded({ first: [18, 22, 200] }), decoded(), photo, faults).join(' '), /eyes are swapped/);
  assert.deepEqual(faults, ['t: the eyes are swapped against a photo taken just before.']);
  assert.match(describeProbe('t', clip, decoded(), decoded(), decoded(), photo).join(' '), /decode to the same colour/);
  assert.match(describeProbe('t', clip, decoded({ widestGapMs: 900 }), null, null, null).join(' '), /uneven, the widest gap is 900 ms/);
  assert.match(describeProbe('t', clip, decoded({ seekedMs: -1 }), null, null, null).join(' '), /showed no picture/);
  assert.match(describeProbe('t', clip, decoded({ seekedMs: 100 }), null, null, null).join(' '), /far from 3\.0 s/);
});

// The fixture is the control panel's stereo clip: 2 s at 10 fps, the left half pure red and the right half pure blue, made by ffmpeg.
const bin = path.join(import.meta.dirname, '..', '..', '.cache', 'native-deps', 'ffmpeg', 'bin');
const tools = { ffprobe: path.join(bin, 'ffprobe.exe'), ffmpeg: path.join(bin, 'ffmpeg.exe') };
const toolsPresent = await Promise.all([tools.ffprobe, tools.ffmpeg].map(file => access(file).then(() => true, () => false))).then(found => found.every(Boolean));

test('a real clip reads back with its pictures, its seek and its first colour; bytes that are no clip are an error', { skip: !toolsPresent && 'the pinned FFmpeg is not fetched' }, async () => {
  const bytes = await readFile(path.join(import.meta.dirname, '..', '..', 'packages', 'control-panel', 'test', 'fixtures', 'video', 'sbs-red-blue.mp4'));
  const read = await probeClip(tools, bytes);
  assert.equal(read.pictures, 20);
  assert.deepEqual([read.codec, read.width, read.height], ['h264', 320, 120]);
  const both = await probeClip(tools, bytes, { halves: true });
  assert.ok(both.first[0] > 200 && both.first[2] < 60, `left half ${both.first}`);
  assert.ok(both.second[2] > 200 && both.second[0] < 60, `right half ${both.second}`);
  assert.ok(Math.abs(read.seekedMs - 1000) <= 300, `a seek to the middle landed at ${read.seekedMs} ms`);
  assert.ok(read.widestGapMs <= 2 * 100 + 1, `widest gap ${read.widestGapMs}`);
  // Both eyes are in this picture, so its average is the purple between pure red and pure blue.
  assert.ok(read.first[0] > 100 && read.first[2] > 100 && read.first[1] < 60, `first colour ${read.first}`);
  assert.match((await probeClip(tools, Buffer.from('not a clip'))).error, /./);
});

// Intent: verdict finding make-station-log-prove-the-cases: the log reads the stored clip's codec and picture count once, and each saved eye's size and colour against the stored clip's matching half.
test('a stored clip is read against its format, and each saved eye against half of it', () => {
  const source = { codec: 'h264', width: 320, height: 120, pictures: 60, first: [252, 0, 0], second: [0, 0, 252] };
  const eye = over => ({ codec: 'h264', width: 160, height: 120, pictures: 60, first: [250, 0, 0], ...over });
  const goodFaults = [], badFaults = [];
  const good = describeSource('v', { format: 'h264', dropped: 0 }, source, { left: eye(), right: eye({ first: [0, 0, 250] }) }, goodFaults).join(' ');
  assert.deepEqual(goodFaults, [], 'a clip that reads as asked is no fault');
  assert.match(good, /stored as h264, 320x120, 60 pictures decode with none dropped/);
  assert.match(good, /left file: h264, half the width, 160x120; its colour is the left half/);
  assert.match(good, /right file: h264, half the width, 160x120; its colour is the right half/);
  assert.doesNotMatch(good, / by /, 'no encoder is named: the clip says what it is, not what a fresh probe would pick');
  const bad = describeSource('v', { format: 'hevc', dropped: 3 }, source, { left: eye({ width: 320 }), right: eye() }, badFaults).join(' ');
  assert.deepEqual(badFaults, ['v: stored as h264, not the hevc that was asked for.', "v left file: not the stored clip's codec at half its width.", 'v right file: its colour is not the right half of the stored clip.']);
  assert.match(bad, /stored as h264, not the hevc that was asked for/);
  assert.match(bad, /3 were dropped while recording/);
  assert.match(bad, /left file: h264, 320x120, not half of 320x120/);
  assert.match(bad, /right file: h264, half the width, 160x120; its colour is not the right half/);
});

// Intent: XR2-1065 finding make-station-log-prove-the-cases: where two candidates cannot be told apart the log says NOT PROVEN, never the first one's name. Colours 30 apart sit inside the 40 tolerance of each other, so both eye assignments match the photo.
test('eyes that fit the photo either way round, and a stored clip whose halves are one colour, are not named as matched', () => {
  const close = { left: [100, 0, 0], right: [130, 0, 0] };
  const either = describeProbe('t', clip, decoded(), decoded({ first: [100, 0, 0] }), decoded({ first: [130, 0, 0] }), close).join(' ');
  assert.match(either, /eye pixels: NOT PROVEN, each eye is within tolerance of both halves/);
  assert.doesNotMatch(either, /matches the same half|eyes are swapped/);
  const grey = [90, 90, 90], file = { codec: 'h264', width: 160, height: 120, pictures: 60, first: grey };
  const flat = describeSource('v', { format: 'h264', dropped: 0 }, { codec: 'h264', width: 320, height: 120, pictures: 60, first: grey, second: grey }, { left: file, right: file }).join(' ');
  assert.match(flat, /left file: h264, half the width, 160x120; colour NOT PROVEN/);
  assert.doesNotMatch(flat, /its colour is the/);
});

// Intent: XR2-1065 finding make-station-log-prove-the-cases at aa34e26: a saved eye within tolerance of two distinct source halves is NOT PROVEN, and one near only its own half is named.
test('a saved eye that fits both distinct halves of the stored clip is not named as one of them', () => {
  const eye = first => ({ codec: 'h264', width: 160, height: 120, pictures: 60, first });
  const source = { codec: 'h264', width: 320, height: 120, pictures: 60, first: [100, 0, 0], second: [120, 0, 0] };
  const between = describeSource('v', { format: 'h264', dropped: 0 }, source, { left: eye([110, 0, 0]), right: eye([110, 0, 0]) }).join(' ');
  assert.equal((between.match(/colour NOT PROVEN, it is within tolerance of both halves/g) ?? []).length, 2);
  assert.doesNotMatch(between, /its colour is the/);
  const apart = describeSource('v', { format: 'h264', dropped: 0 }, { ...source, second: [200, 0, 0] }, { left: eye([100, 0, 0]), right: eye([200, 0, 0]) }).join(' ');
  assert.match(apart, /left file: .*its colour is the left half of the stored clip/);
  assert.match(apart, /right file: .*its colour is the right half of the stored clip/);
});
