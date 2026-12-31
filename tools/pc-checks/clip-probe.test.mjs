// Intent: the Debug Tests Station comparison must tell a decoded stereo clip from a header-only file, the wrong eye and a stalled
// cadence (captain's direction for the video comparison: one entry reads actual mode, cadence, seek and selected-eye pixels).
import assert from 'node:assert/strict';
import { writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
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

test('a host that refuses the file, or prints nothing, is an error and never a decoded clip', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'xrb-probe-test-'));
  const refuses = path.join(folder, 'refuses.mjs'), silent = path.join(folder, 'silent.mjs');
  await writeFile(refuses, 'console.log(`@video ${JSON.stringify({ event: "exported", ok: false, reason: "The video has no picture to export." })}`);');
  await writeFile(silent, '');
  assert.deepEqual(await probeClip(process.execPath, Buffer.from('ftyp'), 'left', [refuses]), { error: 'The video has no picture to export.' });
  assert.deepEqual(await probeClip(process.execPath, Buffer.from('ftyp'), 'left', [silent]), { error: 'the host printed no answer' });
});
