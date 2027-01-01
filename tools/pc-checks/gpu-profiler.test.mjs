import assert from 'node:assert/strict';
import test from 'node:test';
import { foveationReached, GpuProfiler, gpuTraceLine, parseGpuTrace } from './gpu-profiler.mjs';

// The task's ask: log the eye surface's size, MSAA, bins, ms and stages, and how many bins carry a Fov factor above 1.
// Lines follow Meta's documented `ovrgpuprofiler -t -v` format; a small UI surface comes before the eye surface.
const surface = (n, size, bins, ms) => `Surface ${n}    | ${size} | color 32bit, depth 24bit, stencil 0 bit, MSAA 4, Mode: 1 (HwBinning) | ${bins}  128x224 bins ( ${bins}  rendered) | ${ms} ms | 130 stages : Binning : 0.40 ms Render : ${ms - 1} ms StoreColor : 0.20 ms`;
const TRACE_AT_1 = [
  'Process com.oculus.browser has 24 surface executions',
  surface(1, '512x512', 4, 0.3),
  '  Bin 0   | topLeft 0   x0    | 1x1 logical bins | Fov 2/2',
  surface(2, '3360x1760', 60, 5.08),
  '  Bin 0   | topLeft 0   x0    | 1x1 logical bins | Fov 8/8',
  '    Stage 0   : Binning',
  '  Bin 1   | topLeft 128 x0    | 1x1 logical bins | Fov 1/1',
  '  Bin 2   | topLeft 256 x0    | 1x1 logical bins | Fov L2/1 R1/1',
  '  Bin 3   | topLeft 384 x0    | 1x1 logical bins | Fov L1/1 R1/1',
].join('\n');

test('a trace gives the eye surface, its stages and the bins with a Fov factor above 1', () => {
  const trace = parseGpuTrace(TRACE_AT_1);
  assert.deepEqual(trace.surface, { width: 3360, height: 1760, msaa: 4, bins: 60, ms: 5.08, stages: [{ name: 'Binning', ms: 0.4 }, { name: 'Render', ms: 4.08 }, { name: 'StoreColor', ms: 0.2 }] });
  assert.equal(trace.tracedBins, 4);
  assert.equal(trace.foveatedBins, 2, 'Fov 8/8 and Fov L2/1 R1/1 are coarser; 1/1 is not');
  assert.equal(gpuTraceLine(trace), 'eye surface 3360x1760, MSAA 4, 60 bins, 5.08 ms, Binning 0.4 ms, Render 4.08 ms, StoreColor 0.2 ms; 2 of 4 bins with Fov above 1');
});

test('a trace with no surface, or bins at Fov 1/1, reads as none', () => {
  assert.equal(parseGpuTrace('ovrgpuprofiler: no process found'), null);
  assert.equal(gpuTraceLine(null), 'no eye surface traced');
  assert.equal(parseGpuTrace([surface(1, '3360x1760', 60, 6.1), '  Bin 0 | topLeft 0 x0 | 1x1 logical bins | Fov 1/1'].join('\n')).foveatedBins, 0);
});

test('a lane reports whether Foveation reached the drawing with the eye ms at 0 and 1', () => {
  const at0 = parseGpuTrace([surface(1, '3360x1760', 60, 6.2), '  Bin 0 | topLeft 0 x0 | 1x1 logical bins | Fov 1/1'].join('\n'));
  const at1 = parseGpuTrace(TRACE_AT_1);
  assert.deepEqual(foveationReached('Anti-aliasing Off', at0, at1), { reached: true, line: 'Anti-aliasing Off: Foveation reached the drawing (2 coarser bins at 1, 0 at 0); eye 6.2 ms at 0, 5.08 ms at 1.' });
  assert.equal(foveationReached('Anti-aliasing Auto', at0, at0).reached, false);
  assert.equal(foveationReached('Anti-aliasing Auto', at1, at1).reached, false, 'coarser bins at 0 is not a Foveation change');
  assert.deepEqual(foveationReached('Anti-aliasing On with the marker', at0, null), { reached: null, line: 'Anti-aliasing On with the marker: Foveation not judged, no trace at 1; eye 6.2 ms at 0, not traced at 1.' });
});

test('the profiler enables detailed mode once when a trace holds no surface, and turns it off at the end', async () => {
  const calls = [];
  const profiler = new GpuProfiler('adb', 'quest', { run: async args => { calls.push(args.join(' ')); return args.includes('-t') && calls.includes('ovrgpuprofiler -e') ? TRACE_AT_1 : ''; } });
  assert.equal((await profiler.trace()).surface.ms, 5.08);
  assert.deepEqual(calls, ['ovrgpuprofiler -t -v', 'ovrgpuprofiler -e', 'ovrgpuprofiler -t -v']);
  await profiler.finish();
  assert.equal(calls.at(-1), 'ovrgpuprofiler -d');
  const quiet = new GpuProfiler('adb', 'quest', { run: async () => { throw new Error('ovrgpuprofiler: not found\nmore'); } });
  assert.equal(await quiet.trace(), null);
  assert.equal(quiet.reason, 'ovrgpuprofiler failed: ovrgpuprofiler: not found');
  await quiet.finish();
});
