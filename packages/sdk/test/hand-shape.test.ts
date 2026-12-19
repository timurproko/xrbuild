// The default HandInput keeps the hand's shape: skeleton shape change per frame stays near the tracked hand's
// (XR2-89: the per-coordinate default changed it about twice as much), with no extra lag at speed and the same
// pinch and grab timing (XR2-17). Replays the rig recording; the numbers are in test/shape-bench.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { HandInput } from '../src/hands.ts';
import { readHandsRecording } from './recording.ts';
import { replayShape } from './shape-metrics.ts';

const RECORDING = readHandsRecording(fileURLToPath(new URL('./data/rig-2026-10-08.hands', import.meta.url)));
const mm = (m: number) => `${(m * 1000).toFixed(1)} mm`;
const FAST = 2, FASTER = 3;

const raw = replayShape(RECORDING, { smoothing: false, prediction: false });
const before = replayShape(RECORDING, { rigid: false });
const after = replayShape(RECORDING);

test('wrist 0.25-0.4 m/s: skeleton shape change per frame is cut from the per-coordinate default toward the tracked hand', () => {
  console.log(`shape p95: raw ${mm(raw[FAST].shapeP95)}, per-coordinate ${mm(before[FAST].shapeP95)}, rigid ${mm(after[FAST].shapeP95)} over ${after[FAST].frames} frames`);
  assert.ok(after[FAST].frames > 250, `too few frames: ${after[FAST].frames}`);
  assert.ok(after[FAST].shapeP95 <= raw[FAST].shapeP95 * 1.3, `p95 ${mm(after[FAST].shapeP95)} above 1.3x the tracked hand's ${mm(raw[FAST].shapeP95)}`);
  assert.ok(after[FAST].shapeP95 <= before[FAST].shapeP95 * 0.9, `p95 ${mm(after[FAST].shapeP95)} not below 0.9x the per-coordinate default's ${mm(before[FAST].shapeP95)}`);
  assert.ok(after[FAST].shapeMedian <= before[FAST].shapeMedian * 0.85, `median ${mm(after[FAST].shapeMedian)} vs ${mm(before[FAST].shapeMedian)}`);
});

test('a still or slow hand does not change shape more than before', () => {
  for (const band of [0, 1]) assert.ok(after[band].shapeP95 <= before[band].shapeP95, `${after[band].band}: ${mm(after[band].shapeP95)} vs ${mm(before[band].shapeP95)}`);
});

test('no extra lag at speed: wrist and index tip stay within 1 mm of the per-coordinate default', () => {
  for (const band of [FAST, FASTER]) {
    console.log(`${after[band].band}: wrist lag ${mm(before[band].wristLagP95)} -> ${mm(after[band].wristLagP95)}, tip ${mm(before[band].tipLagP95)} -> ${mm(after[band].tipLagP95)}`);
    assert.ok(after[band].wristLagP95 <= before[band].wristLagP95 + 0.001, `${after[band].band}: wrist lag ${mm(after[band].wristLagP95)} vs ${mm(before[band].wristLagP95)}`);
    assert.ok(after[band].tipLagP95 <= before[band].tipLagP95 + 0.001, `${after[band].band}: tip lag ${mm(after[band].tipLagP95)} vs ${mm(before[band].tipLagP95)}`);
  }
});

test('pinch and grab events land on the same frames as with the per-coordinate default', () => {
  const events = (options: ConstructorParameters<typeof HandInput>[0]) => {
    const input = new HandInput(options), out: string[] = [];
    let frame = 0;
    input.on((e) => { if (/^(pinch|grab)/.test(e.type)) out.push(`${frame}:${e.type}`); });
    for (const f of RECORDING) { input.push(f, f.captureTimeMs); input.sample(f.captureTimeMs); frame++; }
    return out;
  };
  const had = events({ rigid: false });
  assert.ok(had.length >= 10, 'the recording has pinches');
  assert.deepEqual(events({}), had);
});
