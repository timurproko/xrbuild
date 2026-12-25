/**
 * How far past its capture a pose is predicted, the hand filter's late-pose window; the Smoothing layer keeps its own look-ahead
 * up for as long as that window (see keepUpMs in hand-correction-pose.ts). It follows the measured capture-to-arrival delay and tracker
 * interval, so a hand tracked at 26 to 32 fps, whose poses are older when drawn, still keeps up.
 */

/** Interval assumed until a hand has two poses: tracking at 60 fps, ms. */
export const NOMINAL_INTERVAL_MS = 1000 / 60;
/** Capture-to-arrival delays outside this are clock mismatches, not measurements, ms. */
export const MAX_PLAUSIBLE_DELAY_MS = 200;
/** Share of each new capture interval or delay that the measured one moves by. */
export const TIMING_SMOOTHING = 0.25;
/**
 * A pose is late once the measured delay plus one interval passed since its predecessor's capture. The look-ahead keeps
 * its speed for this many intervals more and then fades out over LATE_POSE_FADE_INTERVALS. Passes of a tracker that
 * shares the GPU with the page vary (seen: 95th percentile about twice the median), so a hold of zero slowed a moving
 * hand at most poses; each interval held adds one interval of travel past a stop that falls on a late pose.
 */
export const LATE_POSE_HOLD_INTERVALS = 0.5;
export const LATE_POSE_FADE_INTERVALS = 1;
/** The most the look-ahead may reach at the default display lead, ms: past it a prediction guesses more than it knows. */
export const PREDICTION_CEILING_MS = 150;

export interface PredictionWindow {
  /** The look-ahead keeps the pose's speed up to this, ms after capture. */
  fadeStart: number;
  /** It stops growing here, ms after capture. */
  limit: number;
}

/**
 * Where the look-ahead's full speed ends and where its limit is, ms after capture. The velocity keeps its speed until the
 * next pose is half an interval overdue (`delayMs` plus 1.5 tracker intervals, never before `floorMs`), then fades out
 * over one interval: the limit is the delay plus 2.5 intervals, up to `ceilingMs`. A pose that is late then slows the hand
 * down instead of freezing it, and at 60 fps a floor of 50 ms keeps that look-ahead. All of it moves out by `shiftMs`, the
 * display lead past the default: a draw shown that much later still finds the next pose as overdue as before.
 */
export function predictionWindow(floorMs: number, ceilingMs: number, delayMs: number, intervalMs: number, shiftMs: number): PredictionWindow {
  const fade = LATE_POSE_FADE_INTERVALS * intervalMs, ceiling = Math.max(floorMs, ceilingMs) + shiftMs;
  const fadeStart = Math.max(0, Math.min(Math.max(floorMs, delayMs + (1 + LATE_POSE_HOLD_INTERVALS) * intervalMs) + shiftMs, ceiling - fade));
  return { limit: Math.min(fadeStart + fade, ceiling), fadeStart };
}

/** The look-ahead, ms, that a velocity covers when the pose is shown `lateMs` after its capture: continuous and rising up to the window's limit. */
export function predictionLeadMs(lateMs: number, window: PredictionWindow): number {
  const { limit, fadeStart } = window, x = Math.max(lateMs, 0);
  if (x <= fadeStart) return x;
  const u = Math.min(x, limit) - fadeStart, w = limit - fadeStart;
  return fadeStart + u - (u * u) / (2 * w);
}
