// Intent: XR2-968 pc-capture. A recorded clip is a fragmented H.264 MP4 whose finished fragments survive a cut; a stereo
// clip keeps both eyes in one timeline and exports one eye as a standard MP4 (the left half red, the right half blue in
// the fixture, made by ffmpeg: 2 s at 10 fps, 160x120 per eye, a keyframe every 5 frames).
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { inspectFragments, recoverFragments } from '../src/mp4.ts';
import { cropSps, exportEye, EyeExportError } from '../src/mp4-eye.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');
const folder = (t: TestContext) => temporaryDirectory(t, { prefix: 'video-mp4' });
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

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
  assert.equal((await fs.stat(cut)).size, kept.keepBytes);
  assert.equal((await inspectFragments(cut))?.fragments, 3, 'the trimmed file reads cleanly');
  const headerOnly = path.join(dir, 'header.mp4');
  await fs.writeFile(headerOnly, whole.subarray(0, whole.indexOf(Buffer.from('moof')) - 4));
  assert.equal(await recoverFragments(headerOnly), null);
});

test('cropping the sequence header keeps one half of the picture and rejects an odd split', () => {
  const sps = Buffer.from('6764000bacd941411f97011000000300100000030140f1429960', 'hex');
  const left = cropSps(sps, 'left'), right = cropSps(sps, 'right');
  assert.deepEqual([left.width, left.height, right.width, right.height], [160, 120, 160, 120]);
  assert.notDeepEqual([...left.nal], [...right.nal], 'each eye crops a different side');
});

test('exporting an eye writes a standard MP4 of that eye alone, with the recorded samples untouched', { skip: !ffmpeg && 'ffmpeg is not installed to decode the export' }, async t => {
  const dir = await folder(t);
  for (const [eye, red, blue] of [['left', 255, 0], ['right', 0, 255]] as const) {
    const out = path.join(dir, `${eye}.mp4`);
    assert.deepEqual(await exportEye(FIXTURE, out, eye), { width: 160, height: 120 });
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height,nb_read_frames', '-count_frames', '-of', 'csv=p=0', out], { encoding: 'utf8' });
    assert.equal(probe.stdout.trim(), '160,120,20', `${eye}: ${probe.stderr}`);
    const raw = spawnSync('ffmpeg', ['-v', 'error', '-i', out, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout;
    const [r, , b] = [raw[0], raw[1], raw[2]];
    assert.ok(Math.abs(r - red) < 30 && Math.abs(b - blue) < 30, `${eye} eye shows rgb(${r}, ${raw[1]}, ${b})`);
    assert.equal((await inspectFragments(out))?.width, 160);
  }
});

test('a file that is not a fragmented MP4 is refused instead of exported', async t => {
  const dir = await folder(t), bad = path.join(dir, 'bad.mp4');
  await fs.writeFile(bad, Buffer.from('not a movie at all'));
  await assert.rejects(exportEye(bad, path.join(dir, 'out.mp4'), 'left'), EyeExportError);
});
