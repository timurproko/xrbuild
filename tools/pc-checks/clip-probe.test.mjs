// Intent: the Debug Tests Station comparison must tell a decoded stereo clip from a header-only file, the wrong eye and a stalled
// cadence (captain's direction for the video comparison: one entry reads actual mode, cadence, seek and selected-eye pixels).
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { describeProbe, probeClip } from './clip-probe.mjs';

const clip = { durationMs: 6000, dropped: 0 };
const decoded = (over = {}) => ({ pictures: 180, firstMs: 0, lastMs: 5970, widestGapMs: 34, seekedMs: 3000, first: [200, 20, 20], ...over });
const photo = { left: [205, 25, 20], right: [20, 25, 205] };

test('a clip whose eyes match the photo halves reads as the right eyes, evenly paced and seekable', () => {
  const words = describeProbe('Video 3D', clip, decoded(), decoded({ first: [18, 22, 200] }), photo).join(' ');
  assert.match(words, /cadence even/);
  assert.match(words, /a seek to the middle showed the picture at 3\.0 s/);
  assert.match(words, /each eye matches the same half of a photo/);
});

test('swapped eyes, one colour twice, a stalled cadence and a lost seek are each named', () => {
  assert.match(describeProbe('t', clip, decoded({ first: [18, 22, 200] }), decoded(), photo).join(' '), /eyes are swapped/);
  assert.match(describeProbe('t', clip, decoded(), decoded(), photo).join(' '), /decode to the same colour/);
  assert.match(describeProbe('t', clip, decoded({ widestGapMs: 900 }), null, null).join(' '), /uneven, the widest gap is 900 ms/);
  assert.match(describeProbe('t', clip, decoded({ seekedMs: -1 }), null, null).join(' '), /showed no picture/);
  assert.match(describeProbe('t', clip, decoded({ seekedMs: 100 }), null, null).join(' '), /far from 3\.0 s/);
});

// The fixture is the control panel's stereo clip: 2 s at 10 fps, the left half pure red and the right half pure blue, made by ffmpeg.
const bin = path.join(import.meta.dirname, '..', '..', '.cache', 'native-deps', 'ffmpeg', 'bin');
const tools = { ffprobe: path.join(bin, 'ffprobe.exe'), ffmpeg: path.join(bin, 'ffmpeg.exe') };
const toolsPresent = await Promise.all([tools.ffprobe, tools.ffmpeg].map(file => access(file).then(() => true, () => false))).then(found => found.every(Boolean));

test('a real clip reads back with its pictures, its seek and its first colour; bytes that are no clip are an error', { skip: !toolsPresent && 'the pinned FFmpeg is not fetched' }, async () => {
  const bytes = await readFile(path.join(import.meta.dirname, '..', '..', 'packages', 'control-panel', 'test', 'fixtures', 'video', 'sbs-red-blue.mp4'));
  const read = await probeClip(tools, bytes);
  assert.equal(read.pictures, 20);
  assert.ok(Math.abs(read.seekedMs - 1000) <= 300, `a seek to the middle landed at ${read.seekedMs} ms`);
  assert.ok(read.widestGapMs <= 2 * 100 + 1, `widest gap ${read.widestGapMs}`);
  // Both eyes are in this picture, so its average is the purple between pure red and pure blue.
  assert.ok(read.first[0] > 100 && read.first[2] > 100 && read.first[1] < 60, `first colour ${read.first}`);
  assert.match((await probeClip(tools, Buffer.from('not a clip'))).error, /./);
});
