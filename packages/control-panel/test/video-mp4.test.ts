// Intent: XR2-968 pc-capture. A recorded clip is a fragmented H.264 MP4 whose finished fragments survive a cut; a stereo
// clip keeps both eyes in one timeline (the fixture, made by ffmpeg: 2 s at 10 fps, 160x120 per eye, a keyframe every 5 frames).
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { inspectFragments, recoverFragments } from '../src/mp4.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');
const folder = (t: TestContext) => temporaryDirectory(t, { prefix: 'video-mp4' });

test('the fixture reads as 2 seconds of 320 x 120 in four finished fragments', async () => {
  const found = await inspectFragments(FIXTURE);
  assert.ok(found);
  assert.deepEqual([found.fragments, found.width, found.height], [4, 320, 120]);
  assert.ok(Math.abs(found.durationMs - 2000) <= 100, `duration ${found.durationMs}`);
});

test('a file cut inside its last fragment keeps the fragments before it, and one with none is not a clip', async t => {
  const dir = await folder(t), whole = await fs.readFile(FIXTURE), cut = path.join(dir, 'cut.mp4');
  await fs.writeFile(cut, whole.subarray(0, whole.lastIndexOf(Buffer.from('mdat')) + 20));
  const kept = await recoverFragments(cut);
  assert.ok(kept);
  assert.equal(kept.fragments, 3);
  // The kept prefix ends where the last fragment's moof box begins, read from the bytes, not from the parser under test.
  assert.equal((await fs.stat(cut)).size, whole.lastIndexOf(Buffer.from('moof')) - 4);
  assert.equal((await inspectFragments(cut))?.fragments, 3, 'the trimmed file reads cleanly');
  const headerOnly = path.join(dir, 'header.mp4');
  await fs.writeFile(headerOnly, whole.subarray(0, whole.indexOf(Buffer.from('moof')) - 4));
  assert.equal(await recoverFragments(headerOnly), null);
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
  await assert.rejects(recoverFragments(noMovie), /movie header/);
  assert.deepEqual(await fs.readFile(noMovie), whole.subarray(whole.indexOf(Buffer.from('moov')) + 4), 'nothing is trimmed on a refusal');
  const empty = path.join(dir, 'empty.mp4');
  await fs.writeFile(empty, '');
  assert.equal(await recoverFragments(empty), null);
});

// Intent: XR2-979 review finding retain-video-on-inspection-error. Only a file proven to hold no media is dropped; media this
// panel cannot read is kept, and a damaged tail goes without taking the seek index before it.
test('a movie with media but no fragment is kept as unreadable, never dropped as empty', async t => {
  const dir = await folder(t), whole = await fs.readFile(FIXTURE), file = path.join(dir, 'plain.mp4');
  const media = Buffer.alloc(108);
  media.writeUInt32BE(108, 0);
  media.write('mdat', 4, 'latin1');
  await fs.writeFile(file, Buffer.concat([whole.subarray(0, whole.indexOf(Buffer.from('moof')) - 4), media]));
  const before = await fs.readFile(file);
  await assert.rejects(recoverFragments(file), /cannot read/);
  assert.deepEqual(await fs.readFile(file), before);
});

test('bytes that are not a box after the seek index go, and the seek index stays', async t => {
  const dir = await folder(t), whole = await fs.readFile(FIXTURE), file = path.join(dir, 'tail.mp4');
  await fs.writeFile(file, Buffer.concat([whole, Buffer.from([1, 2, 3])]));
  const kept = await recoverFragments(file);
  assert.equal(kept?.fragments, 4);
  assert.deepEqual(await fs.readFile(file), whole, 'the whole file, mfra included, and nothing after it');
});

// Intent: review finding retain-video-on-inspection-error: a whole stray fragment header after the seek index goes, the index stays.
test('a whole moof with no mdat after the seek index is dropped and the seek index stays', async t => {
  const dir = await folder(t), whole = await fs.readFile(FIXTURE), file = path.join(dir, 'stray.mp4');
  const first = whole.indexOf(Buffer.from('moof')) - 4;
  const moofSize = whole.readUInt32BE(first);
  await fs.writeFile(file, Buffer.concat([whole, whole.subarray(first, first + moofSize)]));
  const kept = await recoverFragments(file);
  assert.equal(kept?.fragments, 4);
  assert.deepEqual(await fs.readFile(file), whole);
});
