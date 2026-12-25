// A hand tracked at about 60 fps moved in small, constant jumps on a PC whose hand models run on its faster engine, beside a
// page drawing at 60 fps with a 69 ms display lead. This replay gives the SDK filter, or the Smoothing layer in its place,
// that PC's own camera arrivals and draw times and the rig recording's hand motion, and measures how evenly the drawn wrist
// advances. With longer tracker passes, as when the tracker shares the GPU with the page, it measures how far the drawn
// wrist trails at tracking 26 to 32 fps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pose from '@app/runtime/hand-correction-pose';
import { HandInput, KP } from '../src/hands.ts';
import { HandFrameIngress } from '../src/hand-source.ts';
import { handSampleTarget } from '../../runtime/src/display-lead.ts';
import type { HandsMessage, Vec3 } from '../src/protocol.ts';
import { readHandsRecording } from './recording.ts';

const RECORDING = readHandsRecording(fileURLToPath(new URL('./data/rig-2026-10-08.hands', import.meta.url)));
/**
 * 60 s of a PC's hand timeline, in ms from its first camera frame: when each of its two cameras' frame sets arrived and
 * when the page started each draw on the browser's 60 fps timer. The camera view was on.
 */
const TIMING = JSON.parse(readFileSync(new URL('./data/pc-timing-2026-12-22.json', import.meta.url), 'utf8')) as { cameras: number[][]; draws: number[] };
const HAND_ID = RECORDING.find(f => f.hands.length)!.hands[0].id;
const LEAD_MS = 69;
/** One tracker pass on the faster engine: the middle of the hand models' profiled 14.7 to 15.9 ms. */
const PASS_MS = 15.2;
const lerp = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Each camera's frame sets with the time of the infrared image each carries. With the camera view on, the colour stream
 * adds sets between the infrared ones (60 fps images are 16.7 ms apart): one under 12 ms after the previous new image
 * repeats that image.
 */
function frameSets(arrivals: number[]): { arrival: number; image: number }[] {
  let image = -Infinity;
  return arrivals.map(arrival => {
    if (arrival - image >= 12) image = arrival;
    return { arrival, image };
  });
}

/**
 * The tracker loop with passes of `passMs`: a pass starts once every camera has a new set, or 25 ms after the first one
 * did, and takes each camera's newest set. Its pose shows the hand at the mean of the sets' image times, carries the newest
 * set's arrival as its capture time (fresher frames off, the default) and reaches the page when the pass ends.
 */
function trackerPoses(passMs: number): { image: number; capture: number; arrival: number }[] {
  const cameras = TIMING.cameras.map(frameSets), newest = cameras.map(() => -1), taken = cameras.map(() => -1), fresh = cameras.map(() => false);
  const end = Math.min(...cameras.map(c => c[c.length - 1].arrival)), poses: ReturnType<typeof trackerPoses> = [];
  let t = Math.max(...cameras.map(c => c[0].arrival)), firstFresh = 0;
  while (t < end) {
    cameras.forEach((c, i) => {
      while (newest[i] + 1 < c.length && c[newest[i] + 1].arrival <= t) newest[i]++;
      if (newest[i] >= 0 && newest[i] !== taken[i]) { taken[i] = newest[i]; firstFresh ||= t; fresh[i] = true; }
    });
    if (!fresh.some(Boolean) || !(fresh.every(Boolean) || t - firstFresh >= 25)) {
      const next = Math.min(...cameras.map((c, i) => newest[i] + 1 < c.length ? c[newest[i] + 1].arrival : Infinity));
      t = Math.min(next, fresh.some(Boolean) ? t + 5 : Infinity);
      continue;
    }
    fresh.fill(false); firstFresh = 0;
    const sets = cameras.map((c, i) => c[taken[i]]);
    poses.push({ image: sets.reduce((sum, s) => sum + s.image, 0) / sets.length, capture: Math.max(...sets.map(s => s.arrival)), arrival: t + passMs });
    t += passMs;
  }
  return poses;
}

/** The recording's frame at `t` (its own clock), interpolated between its two frames there; null across a gap over 50 ms or without a hand. */
function recordedAt(frames: HandsMessage[], t: number, from: { i: number }): HandsMessage | null {
  while (from.i > 0 && frames[from.i].captureTimeMs > t) from.i--;
  while (from.i + 2 < frames.length && frames[from.i + 1].captureTimeMs <= t) from.i++;
  const a = frames[from.i], b = frames[from.i + 1];
  if (t < a.captureTimeMs || t > b.captureTimeMs || b.captureTimeMs - a.captureTimeMs > 50 || !a.hands.length || !b.hands.length) return null;
  const k = (t - a.captureTimeMs) / (b.captureTimeMs - a.captureTimeMs);
  return { ...a, hands: [{ ...a.hands[0], keypoints: a.hands[0].keypoints.map((p, j) => lerp(p, b.hands[0].keypoints[j], k)) }] };
}

/** The recording with its frame-to-frame tracking noise removed, the hand's true path: each joint the mean of the 7 frames centred on it. */
const TRUE_PATH = RECORDING.map((m, i) => {
  const near = RECORDING.slice(Math.max(0, i - 3), i + 4).filter(f => f.hands.length && Math.abs(f.captureTimeMs - m.captureTimeMs) < 70);
  if (!m.hands.length) return m;
  const keypoints = m.hands[0].keypoints.map((_, j) => [0, 1, 2].map(a => near.reduce((sum, f) => sum + f.hands[0].keypoints[j][a], 0) / near.length) as Vec3);
  return { ...m, hands: [{ ...m.hands[0], keypoints }] };
});

/**
 * Plays the tracker's poses into the filter at three points of the recording (0, 10 and 20 s in) and compares each draw's
 * wrist step, along the direction of travel, with the true step at the time the frame lights the panel, while the hand
 * moves faster than 0.3 m/s. `uneven`: the share of steps under half or over 1.5 times the true one; `errorMm`: their root
 * mean square difference; `lagMm`: how far the drawn wrist trails the true one on average. `smoothing`: the poses go
 * through the Smoothing layer, which predicts in place of the filter, told the display lead `leadMs`. `passMs`: each
 * tracker pass's duration.
 */
function drawnSteps(smoothing?: { leadMs: number }, passMs = PASS_MS): { draws: number; uneven: number; errorMm: number; lagMm: number } {
  const poses = trackerPoses(passMs);
  let draws = 0, uneven = 0, error2 = 0, lag = 0;
  for (const startS of [0, 10, 20]) {
    const offset = RECORDING[0].captureTimeMs + startS * 1000, input = new HandInput(), recorded = { i: 0 }, truePath = { i: 0 };
    let clock = 0, seq = 0;
    const ingress = smoothing ? new HandFrameIngress(input, 'native', () => clock) : null;
    if (ingress) {
      ingress.configureCorrectionLayers([{ module: pose }], () => clock);
      ingress.displayLeadMs = smoothing!.leadMs;
    } else input.displayLeadMs = LEAD_MS;
    let next = 0, before: { drawn: Vec3; truth: Vec3 } | null = null;
    for (const draw of TIMING.draws) {
      while (next < poses.length && poses[next].arrival <= draw) {
        const p = poses[next++], frame = recordedAt(RECORDING, p.image + offset, recorded);
        const message = { ...(frame ?? RECORDING[recorded.i]), hands: frame?.hands ?? [], captureTimeMs: p.capture, seq: ++seq };
        clock = p.arrival;
        if (ingress) ingress.push('native', message, p.capture);
        else input.push(message, p.capture, undefined, undefined, p.arrival);
      }
      clock = draw;
      const hand = (ingress ?? input).sample(draw + LEAD_MS).find(h => h.id === HAND_ID);
      const truth = recordedAt(TRUE_PATH, draw + LEAD_MS + offset, truePath)?.hands[0].keypoints[KP.WRIST];
      const now = hand && !hand.coasting && truth ? { drawn: hand.keypoints[KP.WRIST], truth } : null, from = before;
      before = now;
      if (!now || !from) continue;
      const real = dist(now.truth, from.truth);
      if (real / (1 / 60) < 0.3) continue;
      const along = (a: Vec3, b: Vec3) => [0, 1, 2].reduce((sum, k) => sum + (b[k] - a[k]) * (now.truth[k] - from.truth[k]) / real, 0);
      const step = along(from.drawn, now.drawn);
      draws++;
      if (step < 0.5 * real || step > 1.5 * real) uneven++;
      error2 += (step - real) ** 2;
      lag += along(now.drawn, now.truth);
    }
  }
  return { draws, uneven: uneven / draws, errorMm: Math.sqrt(error2 / draws) * 1000, lagMm: lag / draws * 1000 };
}

/** The drawn wrist's steps are even: few draws step under half or over 1.5 times the hand's own step, and the hand keeps up. */
function assertEvenSteps(m: ReturnType<typeof drawnSteps>): void {
  assert.ok(m.draws > 300, `the recording has fast motion: ${m.draws}`);
  assert.ok(m.uneven < 0.45, `${(m.uneven * 100).toFixed(0)}% of draws step under half or over 1.5 times the hand's own step`);
  assert.ok(m.errorMm < 6.5, `step error ${m.errorMm.toFixed(2)} mm`);
  // The glide spends some of the look-ahead; the drawn hand must still keep up with the real one.
  assert.ok(m.lagMm < 12, `the drawn wrist trails by ${m.lagMm.toFixed(2)} mm`);
}
const described = (m: ReturnType<typeof drawnSteps>) => `${m.draws} fast draws, ${(m.uneven * 100).toFixed(0)}% uneven, step error ${m.errorMm.toFixed(2)} mm, lag ${m.lagMm.toFixed(2)} mm`;

test('tracking about 60 fps with a 69 ms display lead: the drawn wrist advances in even steps', () => {
  const m = drawnSteps();
  console.log(`about 60 fps, ${LEAD_MS} ms lead: ${described(m)}`);
  assertEvenSteps(m);
});

// With the Smoothing layer on, it predicts in place of the filter, to the display lead it is told. Spreading each new
// pose's correction the filter's way keeps its steps as even as the filter's: applied at once, 47% of draws were uneven,
// with a 6.27 mm step error.
test('with Smoothing on, tracking about 60 fps with a 69 ms display lead: the drawn wrist advances in even steps', () => {
  const m = drawnSteps({ leadMs: LEAD_MS });
  console.log(`Smoothing on, about 60 fps, ${LEAD_MS} ms lead: ${described(m)}`);
  assertEvenSteps(m);
});

// Intent: with the Smoothing layer on at tracking 26 to 32 fps, a moving hand is drawn as close to where it is when the
// frame lights the panel as with Smoothing off. Smoothing stopped its look-ahead at its Prediction setting (50 ms past
// capture plus the lead beyond 8 ms) while these poses are older when drawn, so its wrist trailed 14 mm at 31 fps and
// 20 mm at 26 fps, against 11.5 and 14 mm with Smoothing off.
for (const [passMs, fps] of [[32, 31], [38, 26]]) {
  test(`tracking about ${fps} fps with a ${LEAD_MS} ms display lead: Smoothing on keeps the wrist as close as Smoothing off`, () => {
    const off = drawnSteps(undefined, passMs), on = drawnSteps({ leadMs: LEAD_MS }, passMs);
    console.log(`passes of ${passMs} ms, ${LEAD_MS} ms lead: Smoothing off ${described(off)}; on ${described(on)}`);
    assert.ok(on.draws > 300, `the recording has fast motion: ${on.draws}`);
    // The two filters smooth differently (at about 60 fps Smoothing trails 0.6 mm less): within 1 mm counts as as close.
    assert.ok(on.lagMm < off.lagMm + 1, `Smoothing on trails by ${on.lagMm.toFixed(2)} mm, off by ${off.lagMm.toFixed(2)} mm`);
  });
}

/**
 * The drawn wrist's jitter while the hand moves, mm RMS: its distance from the mean of the five draws centred on it, over
 * runs of draws where the hand moves faster than 0.3 m/s. The hand input is sampled at `draw + sampleAheadMs` with
 * `leadMs` as its display lead: the app's no-layer path (draw time, default lead) or what it did before (the measured
 * display lead, 69 ms).
 */
function movingJitterMm(sampleAheadMs: number, leadMs: number): { draws: number; jitterMm: number } {
  const poses = trackerPoses(PASS_MS);
  let draws = 0, sum2 = 0;
  for (const startS of [0, 10, 20]) {
    const offset = RECORDING[0].captureTimeMs + startS * 1000, input = new HandInput(), recorded = { i: 0 }, truePath = { i: 0 };
    input.displayLeadMs = leadMs;
    let next = 0, seq = 0, run: Vec3[] = [], last: Vec3 | null = null;
    const flush = () => {
      for (let i = 2; i < run.length - 2; i++) {
        const mean = [0, 1, 2].map(k => (run[i - 2][k] + run[i - 1][k] + run[i][k] + run[i + 1][k] + run[i + 2][k]) / 5);
        sum2 += (run[i][0] - mean[0]) ** 2 + (run[i][1] - mean[1]) ** 2 + (run[i][2] - mean[2]) ** 2;
        draws++;
      }
      run = [];
    };
    for (const draw of TIMING.draws) {
      while (next < poses.length && poses[next].arrival <= draw) {
        const p = poses[next++], frame = recordedAt(RECORDING, p.image + offset, recorded);
        input.push({ ...(frame ?? RECORDING[recorded.i]), hands: frame?.hands ?? [], captureTimeMs: p.capture, seq: ++seq }, p.capture, undefined, undefined, p.arrival);
      }
      const hand = input.sample(draw + sampleAheadMs).find(h => h.id === HAND_ID);
      const truth = recordedAt(TRUE_PATH, draw + offset, truePath)?.hands[0].keypoints[KP.WRIST];
      const wrist = hand && !hand.coasting && truth ? hand.keypoints[KP.WRIST] : null;
      const speed = wrist && last && truth ? dist(wrist, last) * 60 : 0;
      if (wrist && speed >= 0.3) run.push(wrist); else flush();
      last = wrist;
    }
    flush();
  }
  return { draws, jitterMm: Math.sqrt(sum2 / draws) * 1000 };
}

// Intent: with no correction layer a running app draws tracked hands like the panel's Hands view, which is smooth: sampled at the
// draw time with the default lead. Sampled 69 ms further on with the measured lead (before), the extrapolation multiplied
// the tracker's own pose noise (check 10 wrists: 7.5 mm moving jitter against 2.9 mm on the Hands view path).
test('with no correction layer the drawn wrist\'s moving jitter stays at the Hands view level, below the measured-lead path', () => {
  const target = handSampleTarget(0, LEAD_MS, false);
  const now = movingJitterMm(target.targetMs, target.leadMs), before = movingJitterMm(LEAD_MS, LEAD_MS);
  console.log(`moving jitter: draw time ${now.jitterMm.toFixed(2)} mm, measured lead ${before.jitterMm.toFixed(2)} mm over ${now.draws} draws`);
  assert.ok(now.draws > 100, `the recording has fast motion: ${now.draws}`);
  assert.ok(now.jitterMm < 0.75 * before.jitterMm, `${now.jitterMm.toFixed(2)} mm against ${before.jitterMm.toFixed(2)} mm at the measured lead`);
  assert.ok(now.jitterMm < 3.5, `${now.jitterMm.toFixed(2)} mm`);
});
