// Intent: XR2-968 pc-capture. A recorded clip is a fragmented MP4 whose finished fragments are counted without decoding it; a stereo
// clip keeps both eyes in one timeline (the fixture, made by ffmpeg: 2 s at 10 fps, 160x120 per eye, a keyframe every 5 frames).
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { inspectFragments } from '../src/mp4.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');
const folder = (t: TestContext) => temporaryDirectory(t, { prefix: 'video-mp4' });

test('the fixture reads as 2 seconds of 320 x 120 in four finished fragments', async () => {
  const found = await inspectFragments(FIXTURE);
  assert.ok(found);
  assert.deepEqual([found.fragments, found.width, found.height], [4, 320, 120]);
  assert.ok(Math.abs(found.durationMs - 2000) <= 100, `duration ${found.durationMs}`);
});

test('a file cut inside its last fragment reads as the fragments before it, and one with none is empty', async t => {
  const dir = await folder(t), whole = await fs.readFile(FIXTURE), cut = path.join(dir, 'cut.mp4');
  await fs.writeFile(cut, whole.subarray(0, whole.lastIndexOf(Buffer.from('mdat')) + 20));
  const kept = await inspectFragments(cut);
  assert.ok(kept);
  assert.equal(kept.fragments, 3);
  // The playable end is where the last whole fragment's moof box begins, read from the bytes, not from the parser under test.
  assert.equal(kept.keepBytes, whole.lastIndexOf(Buffer.from('moof')) - 4);
  assert.deepEqual(await fs.readFile(cut), whole.subarray(0, whole.lastIndexOf(Buffer.from('mdat')) + 20), 'reading changes nothing');
  const headerOnly = path.join(dir, 'header.mp4');
  await fs.writeFile(headerOnly, whole.subarray(0, whole.indexOf(Buffer.from('moof')) - 4));
  const header = await inspectFragments(headerOnly);
  assert.deepEqual([header?.fragments, header?.empty], [0, true]);
});

// Intent: XR2-979 FFmpeg plan, "the file decides": the eye layout is read from the file's own header.
test('the eye layout is read from the header: a tagged clip is side by side, an untagged one is not', async () => {
  assert.equal((await inspectFragments(path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-tagged.mp4')))?.stereo, true);
  assert.equal((await inspectFragments(FIXTURE))?.stereo, false);
});

test('a gap before the last fragment stays in the duration, so a page that held still is not shortened', async t => {
  const dir = await folder(t), whole = Buffer.from(await fs.readFile(FIXTURE)), gap = path.join(dir, 'gap.mp4');
  const before = await inspectFragments(FIXTURE);
  assert.ok(before);
  const tfdt = whole.lastIndexOf(Buffer.from('tfdt'));
  const version = whole[tfdt + 4];
  assert.equal(version, 1, 'the fixture keeps 64-bit decode times');
  whole.writeUInt32BE(whole.readUInt32BE(tfdt + 12) + 3 * before.timescale, tfdt + 12);  // the last fragment starts three seconds later
  await fs.writeFile(gap, whole);
  const after = await inspectFragments(gap);
  assert.ok(after);
  // The fixture is 2 s long (ffmpeg, 10 fps); moving its last fragment 3 s later makes the clip 5 s long, whatever the parser reads.
  assert.ok(Math.abs(after.durationMs - 5000) <= 100, `duration ${after.durationMs} against 5000`);
});

test('bytes that cannot be read or understood are reported, never taken for an empty clip', async t => {
  const dir = await folder(t), whole = await fs.readFile(FIXTURE);
  const noMovie = path.join(dir, 'no-movie.mp4');
  await fs.writeFile(noMovie, whole.subarray(whole.indexOf(Buffer.from('moov')) + 4));
  await assert.rejects(inspectFragments(noMovie), /movie header/);
  const empty = path.join(dir, 'empty.mp4');
  await fs.writeFile(empty, '');
  assert.equal(await inspectFragments(empty), null);
});

// Intent: XR2-979 review finding retain-video-on-inspection-error: media this panel cannot read is not proven empty.
test('a movie with media but no fragment is not empty', async t => {
  const dir = await folder(t), whole = await fs.readFile(FIXTURE), file = path.join(dir, 'plain.mp4');
  const media = Buffer.alloc(108);
  media.writeUInt32BE(108, 0);
  media.write('mdat', 4, 'latin1');
  await fs.writeFile(file, Buffer.concat([whole.subarray(0, whole.indexOf(Buffer.from('moof')) - 4), media]));
  const found = await inspectFragments(file);
  assert.deepEqual([found?.fragments, found?.empty], [0, false]);
});

test('the seek index after the last fragment is not part of the playable end', async t => {
  const dir = await folder(t), whole = await fs.readFile(FIXTURE), file = path.join(dir, 'tail.mp4');
  await fs.writeFile(file, Buffer.concat([whole, Buffer.from([1, 2, 3])]));
  const found = await inspectFragments(file);
  assert.equal(found?.fragments, 4);
  assert.equal(found?.keepBytes, whole.indexOf(Buffer.from('mfra')) - 4);
});

test('a limit reads only the playable prefix: a whole fragment after it is not part of the clip', async t => {
  const whole = await fs.readFile(FIXTURE), file = path.join(await folder(t), 'tail.mp4');
  // The fragment after the limit is the clip's last one again, byte for byte: a parser that ignored the limit would count five.
  const last = whole.subarray(whole.lastIndexOf(Buffer.from('moof')) - 4, whole.indexOf(Buffer.from('mfra')) - 4);
  await fs.writeFile(file, Buffer.concat([whole, last]));
  assert.equal((await inspectFragments(file))?.fragments, 5);
  const found = await inspectFragments(file, whole.length);
  assert.deepEqual([found?.fragments, found?.validEnd], [4, whole.length]);
});
