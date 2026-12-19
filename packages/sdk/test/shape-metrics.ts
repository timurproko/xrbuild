// Skeleton shape change per frame and lag at speed of a recording replayed through HandInput, as the page
// would show it: pushed at capture time, sampled at display time. Used by hand-shape.test.ts and shape-bench.ts.
import { HandInput, KP, type Hand, type HandInputOptions } from '../src/hands.ts';
import type { HandsMessage, Vec3 } from '../src/protocol.ts';
import { rigidFit, rotate, subPoints as sub, normPoint as norm } from '@app/runtime/testing';

export interface SpeedBand { name: string; min: number; max: number }
export const BANDS: SpeedBand[] = [{ name: 'rest <0.05 m/s', min: 0, max: 0.05 }, { name: 'slow 0.05-0.25', min: 0.05, max: 0.25 }, { name: 'fast 0.25-0.4', min: 0.25, max: 0.4 }, { name: 'faster >0.4', min: 0.4, max: Infinity }];

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)] ?? 0;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.5)] ?? 0;

/**
 * How much the joints move relative to each other between two skeletons: best rigid fit of the earlier onto the
 * later over all 21 joints, then the largest remaining joint distance (metres).
 */
export function shapeChange(before: readonly Vec3[], after: readonly Vec3[]): number {
  const fit = rigidFit(before, after, before.map(() => 1));
  if (!fit) return 0;
  let worst = 0;
  for (let i = 0; i < before.length; i++) {
    const moved = rotate(fit.rotation, before[i]);
    worst = Math.max(worst, norm(sub(after[i], [moved[0] + fit.translation[0], moved[1] + fit.translation[1], moved[2] + fit.translation[2]])));
  }
  return worst;
}

export interface ShapeBand { band: string; frames: number; shapeP95: number; shapeMedian: number; wristLagP95: number; tipLagP95: number }

/** Linear interpolation of the recorded keypoints of one hand at time t, null across gaps over 50 ms. */
function recordedAt(track: { t: number; kp: Vec3[] }[], t: number): Vec3[] | null {
  let lo = 0, hi = track.length - 1;
  if (!track.length || t < track[0].t || t > track[hi].t) return null;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (track[mid].t <= t) lo = mid; else hi = mid; }
  const a = track[lo], b = track[hi];
  if (b.t - a.t > 50) return null;
  const k = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
  return a.kp.map((p, i) => [p[0] + (b.kp[i][0] - p[0]) * k, p[1] + (b.kp[i][1] - p[1]) * k, p[2] + (b.kp[i][2] - p[2]) * k] as Vec3);
}

/**
 * Per wrist-speed band: p95 and median shape change between consecutive displayed skeletons, and p95 lag of the
 * displayed wrist and index tip behind the recorded ones at display time. Speed is the recorded wrist speed.
 */
export function replayShape(frames: HandsMessage[], options: HandInputOptions = {}, leadMs = 30): ShapeBand[] {
  const input = new HandInput(options);
  const truth = new Map<number, { t: number; kp: Vec3[] }[]>();
  for (const f of frames) for (const h of f.hands) {
    if (!truth.has(h.id)) truth.set(h.id, []);
    truth.get(h.id)!.push({ t: f.captureTimeMs, kp: h.keypoints });
  }
  const previous = new Map<number, { t: number; shown: Vec3[]; wrist: Vec3 }>();
  const rows = BANDS.map(() => ({ shape: [] as number[], wrist: [] as number[], tip: [] as number[] }));
  for (const f of frames) {
    input.push(f, f.captureTimeMs);
    const display = f.captureTimeMs + leadMs;
    for (const h of input.sample(display) as Hand[]) {
      if (h.coasting) continue;
      const raw = f.hands.find(w => w.id === h.id)?.keypoints;
      const before = previous.get(h.id);
      previous.set(h.id, { t: f.captureTimeMs, shown: h.keypoints, wrist: raw![KP.WRIST] });
      if (!before || f.captureTimeMs - before.t > 50) continue;
      const speed = norm(sub(raw![KP.WRIST], before.wrist)) / ((f.captureTimeMs - before.t) / 1000);
      const row = rows[BANDS.findIndex(b => speed >= b.min && speed < b.max)];
      row.shape.push(shapeChange(before.shown, h.keypoints));
      const real = recordedAt(truth.get(h.id) ?? [], display);
      if (real) {
        row.wrist.push(norm(sub(h.keypoints[KP.WRIST], real[KP.WRIST])));
        row.tip.push(norm(sub(h.keypoints[KP.INDEX_TIP], real[KP.INDEX_TIP])));
      }
    }
  }
  return BANDS.map((b, i) => ({ band: b.name, frames: rows[i].shape.length, shapeP95: p95(rows[i].shape), shapeMedian: median(rows[i].shape), wristLagP95: p95(rows[i].wrist), tipLagP95: p95(rows[i].tip) }));
}
