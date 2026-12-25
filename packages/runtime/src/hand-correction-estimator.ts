/**
 * The constant-velocity estimator Smoothing runs on every quantity it tracks (palm position, palm rotation, each finger
 * bone's direction): one state of value and rate per axis, updated at each pose's capture time. The tracker's noise is
 * modelled from measurement, not guessed: it grows with the hand's speed, so a still hand is held steady and a fast
 * one is followed. The three axes of a quantity share one noise level, so one 2x2 covariance serves all three.
 */
export type V3 = [number, number, number];

/** Variance of a value and its rate, and their covariance. */
export interface Cov { p00: number; p01: number; p11: number }

/**
 * The tracker's wrist residual from a local quadratic fit, RMS over the three axes, by hand speed: measured on the PC on
 * Dec 25 over check 10's two timelines (docs/hand-correction-results.md). Rows are the speed bins' centres, m/s, and mm.
 */
const WRIST_NOISE_MM: readonly (readonly [number, number])[] = [[0, .6], [.025, .6], [.1, 1.2], [.225, 1.75], [.4, 2.7], [.65, 3.35], [.8, 3.8], [1.5, 3.8]];
const AXES = Math.sqrt(3);

/** The tracker's wrist noise at `speed` (m/s), m, RMS over the three axes. */
export function wristNoiseM(speed: number): number {
  const t = WRIST_NOISE_MM;
  if (!(speed > 0)) return t[0][1] / 1000;
  for (let i = 1; i < t.length; i++) if (speed <= t[i][0]) { const [a, na] = t[i - 1], [b, nb] = t[i]; return (na + (nb - na) * (speed - a) / (b - a)) / 1000; }
  return t[t.length - 1][1] / 1000;
}
/** The noise at `speed` as a multiple of the noise at rest, which scales the noise of quantities measured only by their shape. */
export const noiseGrowth = (speed: number): number => wristNoiseM(speed) / wristNoiseM(0);
/** Per axis standard deviation for a quantity whose 3D RMS noise is `rms`. */
export const perAxis = (rms: number): number => rms / AXES;

export const newCov = (valueStd: number, rateStd: number): Cov => ({ p00: valueStd * valueStd, p01: 0, p11: rateStd * rateStd });

/** The covariance after `dt` seconds with white acceleration noise of spectral density `q`. */
export function predictCov(c: Cov, dt: number, q: number): Cov {
  return { p00: c.p00 + 2 * dt * c.p01 + dt * dt * c.p11 + q * dt ** 3 / 3, p01: c.p01 + dt * c.p11 + q * dt * dt / 2, p11: c.p11 + q * dt };
}

/** How many standard deviations an innovation may be before its measurement is doubted (the RMS over 3 axes, so a clean innovation passes up to a chi-square of 108). */
const GATE_SIGMA = 6;

export interface Update {
  /** Gains applied to the innovation: to the value and to the rate. */
  k0: number; k1: number;
  cov: Cov;
  /** The innovation's size in standard deviations of what it should be, over the three axes. */
  sigmas: number;
  /** Whether the innovation passed the gate: the measurement is doubted. */
  doubted: boolean;
}

/**
 * One Kalman update at a measurement whose innovation is `nu` (measured minus predicted) over `dt` seconds, with per axis
 * measurement variance `r` and process noise `q`. With `gate`, an innovation far outside its expected size inflates the
 * measurement variance by the square of that excess, so one glitch moves the estimate by about a gate's worth, not all of it.
 */
export function update(c: Cov, dt: number, q: number, r: number, nu: readonly number[], gate: boolean): Update {
  const p = predictCov(c, dt, q), s = p.p00 + r;
  const sigmas = Math.hypot(nu[0], nu[1], nu[2]) / Math.sqrt(3 * s);
  let used = r;
  if (gate && sigmas > GATE_SIGMA) used = r * (sigmas / GATE_SIGMA) ** 2;
  const S = p.p00 + used, k0 = p.p00 / S, k1 = p.p01 / S;
  return { doubted: gate && sigmas > GATE_SIGMA, k0, k1, cov: { p00: (1 - k0) * p.p00, p01: (1 - k0) * p.p01, p11: p.p11 - k1 * p.p01 }, sigmas };
}

/**
 * The share of an estimated rate that is signal: a rate no larger than its own uncertainty (`k` standard deviations over the
 * three axes) is mostly noise, and extrapolating it only moves a still hand. A rate several times its uncertainty passes whole; the fourth power makes the change from one to the other quick enough that
 * a hand moving at 0.3 m/s is not held back.
 */
export function certainty(rate: readonly [number, number, number], c: Cov, k: number): number {
  const v2 = rate[0] ** 2 + rate[1] ** 2 + rate[2] ** 2, u2 = 3 * k * k * Math.max(c.p11, 0);
  return v2 + u2 > 0 ? v2 * v2 / (v2 * v2 + u2 * u2) : 0;
}

/**
 * The largest look-ahead, seconds, at most `want`, whose predicted value stays within `cap` of standard deviation per
 * axis: what the estimate knows about the future ends where its uncertainty does.
 */
export function reach(c: Cov, q: number, want: number, cap: number): number {
  if (want <= 0) return 0;
  const sd = (d: number) => Math.sqrt(Math.max(0, predictCov(c, d, q).p00));
  if (sd(want) <= cap) return want;
  let lo = 0, hi = want;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (sd(mid) <= cap) lo = mid; else hi = mid; }
  return lo;
}
