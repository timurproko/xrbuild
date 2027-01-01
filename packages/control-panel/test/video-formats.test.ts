// Intent: XR2-979 FFmpeg plan, Recorder setting "Video format". Only formats this GPU's hardware encoders opened are offered, in the order and with the details the plan gives; the host is probed once per GPU and driver, and a missing library is told, not hidden.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { INTEL_REASON, VideoFormats, bitrateFor, type FormatProbe } from '../src/video-formats.ts';

const gpu = (over: Partial<FormatProbe> = {}): FormatProbe => ({ gpu: 'NVIDIA GeForce RTX 4070', driver: 5, vendor: 0x10de, device: 0x2786, revision: 161, library: '63', formats: ['h264', 'hevc'], encoders: { h264: 'h264_nvenc', hevc: 'hevc_nvenc' }, reason: '', ...over });

async function setup(t: Parameters<Parameters<typeof test>[1]>[0] & object, probe: () => FormatProbe) {
  const dir = await temporaryDirectory(t as never, { prefix: 'video-formats' });
  const queries: string[] = [];
  const formats = new VideoFormats({ host: async () => ({ exe: 'host.exe' }), query: async (_exe, mode) => { queries.push(mode); return probe(); }, cacheFile: path.join(dir, 'recordings', 'video-formats.json') });
  return { formats, queries, dir };
}

test('the setting lists the formats the GPU opened, each with its detail, and leaves out the rest', async t => {
  const { formats } = await setup(t, () => gpu());
  assert.deepEqual(await formats.choices(), { options: [
    { value: 'h264', label: 'MP4 · H.264', detail: 'Plays everywhere' },
    { value: 'hevc', label: 'MP4 · HEVC', detail: 'About 35% smaller' },
  ] });
});
test('an unchanged GPU and driver reads the kept answer and starts no encoder; a new driver probes again', async t => {
  let current = gpu();
  const { formats, queries } = await setup(t, () => current);
  await formats.offered();
  await formats.offered();
  assert.deepEqual(queries, ['key', 'probe', 'key'], 'the second ask only reads the key');
  current = gpu({ driver: 6, formats: ['h264'] });
  assert.deepEqual((await formats.offered()).formats, ['h264']);
  assert.deepEqual(queries.slice(3), ['key', 'probe']);
});
test('an Intel GPU offers no format with a readable reason, whatever the probe claims or an old kept answer says', async t => {
  const intel = (over: Partial<FormatProbe> = {}) => gpu({ gpu: 'Intel(R) Iris(R) Xe Graphics', vendor: 0x8086, device: 0x9a49, ...over });
  let current = intel();
  const { formats, queries } = await setup(t, () => current);
  assert.deepEqual(await formats.choices(), { options: [], problem: INTEL_REASON }, 'a probe that offers formats is not believed');
  assert.deepEqual(queries, ['key'], 'the host is not probed');
  // A cache written before the refusal: the same adapter and driver, formats offered.
  const { formats: stale, dir } = await setup(t, () => intel());
  await fs.mkdir(path.join(dir, 'recordings'), { recursive: true });
  await fs.writeFile(path.join(dir, 'recordings', 'video-formats.json'), JSON.stringify(intel()));
  assert.deepEqual(await stale.choices(), { options: [], problem: INTEL_REASON }, 'a kept offer does not restore Intel');
  assert.match(INTEL_REASON, /Intel Quick Sync.*not available/);
});
test('a host with no FFmpeg is told as the reason, that answer is not kept, and a kept answer is not used once the files are gone', async t => {
  let current = gpu({ formats: [], reason: 'Video is off: FFmpeg\'s avcodec-63.dll is not beside the app.' });
  const { formats, queries, dir } = await setup(t, () => current);
  assert.deepEqual(await formats.choices(), { options: [], problem: current.reason });
  await assert.rejects(fs.stat(path.join(dir, 'recordings', 'video-formats.json')));
  current = gpu();
  assert.equal((await formats.choices()).options.length, 2);
  assert.deepEqual(queries, ['key', 'key', 'probe'], 'the host is not probed while its libraries are missing');
  // A kept answer never speaks for a PC whose encoder files have gone missing since.
  const reason = 'Video is off: FFmpeg\'s avcodec-63.dll is not beside the app.';
  current = gpu({ formats: [], reason });
  assert.deepEqual(await formats.choices(), { options: [], problem: reason });
});
test('another adapter, revision or encoder library of the same name is probed again', async t => {
  let current = gpu();
  const { formats, queries } = await setup(t, () => current);
  for (const change of [{ device: 0x2787 }, { revision: 162 }, { library: '64' }, { vendor: 0x1002 }]) {
    current = gpu();
    await formats.offered();
    current = gpu(change);
    await formats.offered();
    assert.equal(queries.at(-1), 'probe', `a changed ${Object.keys(change)[0]} is probed`);
    await formats.offered();
    assert.equal(queries.at(-1), 'key', `and then kept`);
  }
});

// The rate rule has one writer in the host (`bitrateFor` in video_recorder.cpp); its worked values are asserted there as well.
test('the bitrate is bits per pixel at 30 fps, held between 2 and 40 Mb/s', () => {
  assert.equal(bitrateFor(1920, 1080, 'h264'), 9_331_200);
  assert.equal(bitrateFor(1920, 1080, 'hevc'), 6_220_800);
  assert.equal(bitrateFor(320, 120, 'av1'), 2_000_000);
  assert.equal(bitrateFor(7680, 4320, 'h264'), 40_000_000);
});
