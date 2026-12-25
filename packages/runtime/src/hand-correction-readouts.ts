/**
 * What Smoothing reports about itself while it runs, for its card: how noisy the tracker is, how much the drawn wrist
 * jitters and how far it trails the tracker's own wrist. The lag uses the PC checks' method (wristSteps in
 * tools/pc-checks/pc-checks.mjs), so the card's number can be set against a check's log; the jitter is the same quadratic residual
 * the noise table was measured with.
 */
export interface CorrectionReadouts {
  /** The tracker's wrist noise: the residual of the measured wrist from a quadratic fit of the 7 poses around it, mm RMS over the three axes. */
  noiseMm: number | null;
  /** The drawn wrist's residual from a quadratic fit of the 7 draws around it, mm RMS. */
  jitterMm: number | null;
  /** How far the drawn wrist trails the tracker's wrist path at the draw's time, along the motion, mm; counted only while the hand moves over 0.3 m/s. */
  lagMm: number | null;
}

type V3 = readonly [number, number, number];
interface Timed { t: number; p: V3 }

/** Share of each new value an average takes, so a readout settles over about a second of draws or poses. */
const SMOOTHING = .03;
/** Windows are 7 samples; ones that span more than this are not one movement, ms. */
const MAX_SPAN_MS = 140;
/** A tracker pose path interpolates only across this gap, ms. */
const MAX_PATH_GAP_MS = 50;
const MOVING_M_PER_S = .3;

/** Residual of the middle point from the quadratic (per axis, least squares) through the 7 points, m, or null across a gap. */
export function quadraticResidual(w: readonly Timed[]): number | null {
  if (w.length !== 7 || w[6].t - w[0].t > MAX_SPAN_MS) return null;
  const t0 = w[3].t, fit: number[] = [];
  for (let a = 0; a < 3; a++) {
    let S1 = 0, S2 = 0, S3 = 0, S4 = 0, Y0 = 0, Y1 = 0, Y2 = 0;
    for (const q of w) { const x = (q.t - t0) / 1000, y = q.p[a]; S1 += x; S2 += x * x; S3 += x ** 3; S4 += x ** 4; Y0 += y; Y1 += x * y; Y2 += x * x * y; }
    const M = [[7, S1, S2], [S1, S2, S3], [S2, S3, S4]];
    const det = (A: number[][]) => A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
    const D = det(M);
    if (Math.abs(D) < 1e-30) return null;
    fit.push(det([[Y0, S1, S2], [Y1, S2, S3], [Y2, S3, S4]]) / D);
  }
  return Math.hypot(w[3].p[0] - fit[0], w[3].p[1] - fit[1], w[3].p[2] - fit[2]);
}

/** One hand's readouts, fed the wrist of each pose as it arrives and of each draw as it is made. */
export class Gauge {
  private poses: Timed[] = [];
  private path: Timed[] = [];
  private draws: Timed[] = [];
  private pending: Timed[] = [];
  private finalized: { t: number; truth: V3 } | null = null;
  private noiseSq: number | null = null;
  private jitterSq: number | null = null;
  private lag: number | null = null;

  /** The wrist the tracker measured at capture time `t`. Its noise is read as the filter's input noise table was measured: the residual from the quadratic through the 7 poses around it. */
  pose(t: number, wrist: V3): void {
    this.poses.push({ t, p: wrist }); if (this.poses.length > 7) this.poses.shift();
    if (this.poses.length < 7) return;
    const r = quadraticResidual(this.poses);
    if (r !== null) this.noiseSq = this.noiseSq === null ? r * r : this.noiseSq + SMOOTHING * (r * r - this.noiseSq);
    const centre = this.poses[3], near = this.poses.filter(q => Math.abs(q.t - centre.t) < 70);
    const at = [0, 1, 2].map(k => near.reduce((sum, q) => sum + q.p[k], 0) / near.length) as unknown as V3;
    this.path.push({ t: centre.t, p: at }); if (this.path.length > 2) this.path.shift();
    if (this.path.length === 2) this.settle(this.path[0], this.path[1]);
  }

  /** The wrist drawn for display time `t`. */
  draw(t: number, wrist: V3): void {
    if (this.draws.length && t <= this.draws[this.draws.length - 1].t) return;
    this.draws.push({ t, p: wrist }); if (this.draws.length > 7) this.draws.shift();
    this.pending.push({ t, p: wrist }); if (this.pending.length > 24) this.pending.shift();
    const r = quadraticResidual(this.draws);
    if (r !== null) this.jitterSq = this.jitterSq === null ? r * r : this.jitterSq + SMOOTHING * (r * r - this.jitterSq);
  }

  /** Counts the draws between two tracker path points against the path between them. */
  private settle(a: Timed, b: Timed): void {
    if (b.t - a.t > MAX_PATH_GAP_MS) { this.finalized = null; return; }
    for (const d of this.pending.filter(x => x.t >= a.t && x.t <= b.t)) {
      const k = (d.t - a.t) / (b.t - a.t), truth = [0, 1, 2].map(j => a.p[j] + (b.p[j] - a.p[j]) * k) as unknown as V3, from = this.finalized;
      this.finalized = { t: d.t, truth };
      if (!from || d.t <= from.t || d.t - from.t > MAX_PATH_GAP_MS) continue;
      const moved = Math.hypot(truth[0] - from.truth[0], truth[1] - from.truth[1], truth[2] - from.truth[2]);
      if (moved / ((d.t - from.t) / 1000) < MOVING_M_PER_S) continue;
      const along = [0, 1, 2].reduce((sum, j) => sum + (truth[j] - d.p[j]) * (truth[j] - from.truth[j]) / moved, 0);
      this.lag = this.lag === null ? along : this.lag + SMOOTHING * (along - this.lag);
    }
    this.pending = this.pending.filter(x => x.t > b.t);
  }

  read(): CorrectionReadouts {
    const mm = (v: number | null) => v === null ? null : Math.round(v * 10000) / 10;
    return { noiseMm: this.noiseSq === null ? null : mm(Math.sqrt(this.noiseSq)), jitterMm: this.jitterSq === null ? null : mm(Math.sqrt(this.jitterSq)), lagMm: mm(this.lag) };
  }
}
