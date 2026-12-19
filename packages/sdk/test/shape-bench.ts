// Skeleton shape change per frame and lag at speed for the default HandInput and the filter's parts.
//   node test/shape-bench.ts [recording.hands]
import { fileURLToPath } from 'node:url';
import type { HandInputOptions } from '../src/hands.ts';
import { readHandsRecording } from './recording.ts';
import { replayShape } from './shape-metrics.ts';

const file = process.argv[2] ?? fileURLToPath(new URL('./data/rig-2026-10-08.hands', import.meta.url));
const frames = readHandsRecording(file);
const variants: Record<string, HandInputOptions> = {
  'raw (no filter, no prediction)': { smoothing: false, prediction: false },
  'prediction only (window velocity)': { smoothing: false, rigid: false },
  'One-Euro only (no prediction)': { prediction: false, rigid: false },
  'previous default (per-coordinate One-Euro + prediction)': { rigid: false },
  'default (palm frame + fingers relative to it)': {},
};
const mm = (m: number) => (m * 1000).toFixed(1).padStart(5);
for (const [name, o] of Object.entries(variants)) {
  console.log('\n' + name);
  for (const r of replayShape(frames, o)) console.log(' ', r.band.padEnd(18), String(r.frames).padStart(5), 'shape p95', mm(r.shapeP95), 'med', mm(r.shapeMedian), '| wrist lag p95', mm(r.wristLagP95), 'tip', mm(r.tipLagP95));
}
