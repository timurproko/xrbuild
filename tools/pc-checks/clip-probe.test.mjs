// Intent: the Debug Tests comparison must tell a decoded clip from a header-only file, and leave which eye a 3D run's clip holds unproven until a known reference exists.
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { codedFor, describeProbe, describeSource, probeClip } from './clip-probe.mjs';

const clip = { durationMs: 6000, dropped: 0 };
const decoded = (over = {}) => ({ pictures: 180, firstMs: 0, lastMs: 5970, widestGapMs: 34, seekedMs: 3000, ...over });

test('an evenly paced seekable clip is described without naming an eye', () => {
  const faults = [], missing = [], words = describeProbe('Video 3D', clip, decoded(), faults, missing).join(' ');
  assert.match(words, /cadence even/);
  assert.match(words, /a seek to the middle showed the picture at 3\.0 s/);
  assert.doesNotMatch(words, /eye/);
  assert.deepEqual([faults, missing], [[], []]);
});

test('one picture has no cadence to prove, a stalled cadence is named, and a lost seek fails', () => {
  const faults = [], missing = [];
  assert.match(describeProbe('t', clip, decoded({ pictures: 1, widestGapMs: 0 })).join(' '), /cadence NOT PROVEN/);
  describeProbe('t', clip, decoded({ pictures: 1 }), faults, missing);
  assert.equal(missing.at(-1), 't: one decoded picture has no cadence to measure.');
  assert.match(describeProbe('t', clip, decoded({ widestGapMs: 900 })).join(' '), /uneven, the widest gap is 900 ms/);
  assert.match(describeProbe('t', clip, decoded({ seekedMs: -1 }), faults).join(' '), /showed no picture/);
  assert.match(describeProbe('t', clip, decoded({ seekedMs: 100 }), faults).join(' '), /far from 3\.0 s/);
  assert.match(describeProbe('t', clip, decoded({ seekedMs: Number.NaN }), faults).join(' '), /showed no picture/);
  assert.deepEqual(faults, ['t: a seek to the middle showed no picture.', 't: a seek to the middle landed far from the middle.', 't: a seek to the middle showed no picture.'], 'an observed failed seek fails the run');
});

// The fixture is the control panel's clip: 2 s at 10 fps, 320x120, the left half pure red and the right half pure blue, made by ffmpeg.
const bin = path.join(import.meta.dirname, '..', '..', '.cache', 'native-deps', 'ffmpeg', 'bin');
const tools = { ffprobe: path.join(bin, 'ffprobe.exe'), ffmpeg: path.join(bin, 'ffmpeg.exe') };
const toolsPresent = await Promise.all([tools.ffprobe, tools.ffmpeg].map(file => access(file).then(() => true, () => false))).then(found => found.every(Boolean));

test('a real clip reads back with its pictures and its seek; bytes that are no clip are an error', { skip: !toolsPresent && 'the pinned FFmpeg is not fetched' }, async () => {
  const bytes = await readFile(path.join(import.meta.dirname, '..', '..', 'packages', 'control-panel', 'test', 'fixtures', 'video', 'sbs-red-blue.mp4'));
  const read = await probeClip(tools, bytes);
  assert.equal(read.pictures, 20);
  assert.deepEqual([read.codec, read.width, read.height], ['h264', 320, 120]);
  assert.ok(Math.abs(read.seekedMs - 1000) <= 300, `a seek to the middle landed at ${read.seekedMs} ms`);
  assert.ok(read.widestGapMs <= 2 * 100 + 1, `widest gap ${read.widestGapMs}`);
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
