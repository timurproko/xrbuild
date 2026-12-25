// Replays the wrists of the PC's Dec 25 check 10 hand timelines through the Smoothing module at the PC's own admit, sample and
// display times, and measures what the person sees the way the PC check does. A rigid hand (the recorded rig's shape) is carried
// by each tracker wrist, so the wrist's real noise reaches the layer and nothing else is simulated.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pose from '../src/hand-correction-pose.ts';
import type { CorrectionReadouts } from '../src/hand-correction-readouts.ts';
import { correctionCaptureInput, correctionProcessOutput, correctionSampleOutput } from '../src/hand-correction.ts';
import { wristSteps } from '../../../tools/pc-checks/pc-checks.mjs';
import { readHandsRecording } from './recording.ts';

type V3 = [number, number, number];
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export interface Timeline {
  hand: number;
  /** sequence, capture ms, admit ms, wrist micrometres x, y, z */
  poses: number[][];
  /** draw id, sample ms, display ms */
  draws: number[][];
}
export const timelines = JSON.parse(readFileSync(here('../../sdk/test/data/hand-timelines-2026-12-25.json'), 'utf8')) as { off: Timeline; on: Timeline };

const rig = readHandsRecording(here('../../sdk/test/data/rig-2026-10-08.hands')).find(f => f.hands.length)!.hands[0];
const SHAPE: V3[] = rig.keypoints.map(p => [p[0] - rig.keypoints[0][0], p[1] - rig.keypoints[0][1], p[2] - rig.keypoints[0][2]]);

/** A drawn wrist in the rows the PC check reads: [17, run, draw id, hand, 0, sample ms, display ms, x, y, z in micrometres]. */
type Row = number[];

/** `onDraw` hears the layer's own readouts after each draw. */
export function replay(run: Timeline, settings: Record<string, number | boolean> = {}, onDraw?: (readouts: CorrectionReadouts | null) => void): Row[] {
  const instance = pose.create({ version: 1, settingsVersion: 3, settings });
  const poses = [...run.poses].sort((a, b) => a[2] - b[2]);
  const rows: Row[] = [];
  let next = 0, last: ReturnType<typeof correctionCaptureInput> | null = null;
  for (const [id, sampleMs, displayMs] of run.draws) {
    while (next < poses.length && poses[next][2] <= sampleMs) {
      const [sequence, capture, admit, x, y, z] = poses[next++];
      const wrist: V3 = [x / 1e6, y / 1e6, z / 1e6];
      const input = correctionCaptureInput({ version: 1, token: { provider: 'core/test', epoch: 'one', sequence: sequence + 1, ingressGeneration: 0, geometryGeneration: 0, configurationGeneration: 1 },
        capturePageMs: capture, arrivalPageMs: admit, providerCaptureMs: capture, providerPublicationMs: admit, mappingUncertaintyMs: null,
        hands: [{ id: run.hand, handedness: rig.handedness, keypoints: SHAPE.map(s => [wrist[0] + s[0], wrist[1] + s[1], wrist[2] + s[2]] as V3),
          observations: rig.scores.map(score => ({ score, supported: score > 0, supportedCapturePageMs: score > 0 ? capture : null })) }] });
      if (!('available' in correctionProcessOutput(input, instance.process(input)))) last = input;
    }
    if (!last) continue;
    const sampled = correctionSampleOutput(last, instance.sample({ token: last.token, samplePageMs: displayMs, displayLeadMs: displayMs - sampleMs }), displayMs);
    const w = sampled.hands[0].keypoints[0];
    rows.push([17, 0, id, run.hand, 0, sampleMs, displayMs, w[0] * 1e6, w[1] * 1e6, w[2] * 1e6]);
    onDraw?.(instance.readouts?.() ?? null);
  }
  return rows;
}

const wristM = (r: number[]): V3 => [r[7] / 1e6, r[8] / 1e6, r[9] / 1e6];
const rms = (v: number[]) => Math.sqrt(v.reduce((s, x) => s + x * x, 0) / Math.max(v.length, 1));

/** Residual of each point from the quadratic that the 7 points centred on it follow, with the speed that quadratic has there. */
function residuals(points: { t: number; p: V3 }[]): { r: number; speed: number }[] {
  const out: { r: number; speed: number }[] = [];
  for (let i = 3; i + 3 < points.length; i++) {
    const w = points.slice(i - 3, i + 4);
    if (w[6].t - w[0].t > 140) continue;
    const t0 = points[i].t, fit: number[] = [], vel: number[] = [];
    for (let a = 0; a < 3; a++) {
      let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, Y0 = 0, Y1 = 0, Y2 = 0;
      for (const q of w) { const x = (q.t - t0) / 1000, y = q.p[a]; S0++; S1 += x; S2 += x * x; S3 += x ** 3; S4 += x ** 4; Y0 += y; Y1 += x * y; Y2 += x * x * y; }
      const M = [[S0, S1, S2], [S1, S2, S3], [S2, S3, S4]], Y = [Y0, Y1, Y2];
      const det = (A: number[][]) => A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
      const D = det(M), col = (k: number) => M.map((row, r) => row.map((v, c) => c === k ? Y[r] : v));
      fit.push(det(col(0)) / D); vel.push(det(col(1)) / D);
    }
    out.push({ r: Math.hypot(points[i].p[0] - fit[0], points[i].p[1] - fit[1], points[i].p[2] - fit[2]), speed: Math.hypot(vel[0], vel[1], vel[2]) });
  }
  return out;
}

export interface Measured {
  /** Moving (over 0.3 m/s) and still (under 0.05 m/s) drawn wrist jitter, mm RMS, and over every speed. */
  movingMm: number; stillMm: number; allMm: number;
  /** How far the drawn wrist trails the tracker's own wrist path at the display time, mm. */
  lagMm: number;
  draws: number;
}
export function measure(run: Timeline, rows: Row[]): Measured {
  const drawn = residuals(rows.map(r => ({ t: r[6], p: wristM(r) })));
  const poseRows = run.poses.map(p => [18, 0, p[0], run.hand, 0, p[1], 0, p[3], p[4], p[5]]);
  const steps = wristSteps(rows, poseRows) as { lagMm: number; draws: number };
  return { allMm: rms(drawn.map(x => x.r * 1000)), movingMm: rms(drawn.filter(x => x.speed > .3).map(x => x.r * 1000)), stillMm: rms(drawn.filter(x => x.speed < .05).map(x => x.r * 1000)), lagMm: steps.lagMm, draws: steps.draws };
}
