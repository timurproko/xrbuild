/**
 * How a new pose takes over from the hand drawn before it, shared by the hand filter's prediction and the Smoothing layer's.
 * A new pose replaces the look-ahead the hand was drawn with. Applied at once, that correction lands in one draw and the
 * draws until the next pose move by less than the hand did, so the drawn joints start from where the newest draw had them
 * and reach the new look-ahead over glideDurationMs.
 */

type Point = readonly [number, number, number];

/**
 * A new pose may glide the drawn joint from where it was drawn by at most this many times the joint's own movement
 * since the previous pose; the rest moves at once. A hand that stopped has not moved, so its look-ahead still ends at
 * once, while a moving hand's correction (about one interval of travel when it accelerates) fits.
 */
export const GLIDE_REACH = 2;
/**
 * At tracking 50 fps and above (capture intervals up to FAST_TRACKING_INTERVAL_MS) a new pose glides over this many
 * intervals. Over one, a 60 fps page's next draw already carries the whole correction, so each pose re-aims the look-ahead
 * in one draw and a moving hand advances in small uneven steps, the more so the longer the display lead. Slower tracking
 * keeps one interval: in a replay at 27 fps three intervals made the hand trail 6 mm more, against 2.5 mm at 59 fps.
 */
export const FAST_GLIDE_INTERVALS = 3;
export const FAST_TRACKING_INTERVAL_MS = 1000 / 50;
/** A newest draw further than this past a pose's arrival is not the draw before it (a seek, another clock), ms. */
export const MAX_DRAW_AHEAD_MS = 50;

/** How long a new pose glides at a measured capture interval of `intervalMs`, ms: when the next pose is due, or three intervals at tracking 50 fps and above, where the next pose's own glide takes over from what is left. */
export const glideDurationMs = (intervalMs: number): number => intervalMs <= FAST_TRACKING_INTERVAL_MS ? FAST_GLIDE_INTERVALS * intervalMs : intervalMs;

/**
 * Whether a draw at page time `drawnAtMs` was the one before a pose that arrived at `arrivalMs`: within one capture
 * interval before it. A page that draws slower than the tracker shows the pose at once.
 */
export const drawnBeforeArrival = (drawnAtMs: number, arrivalMs: number, intervalMs: number): boolean =>
  drawnAtMs >= arrivalMs - intervalMs && drawnAtMs <= arrivalMs + MAX_DRAW_AHEAD_MS;

/**
 * Per joint, where the newest draw showed it (`drawn`) minus where the new pose puts it at that draw's time (`now`), cut to
 * GLIDE_REACH times the joint's movement from `previous` to `current` (the two poses as captured).
 */
export function glideOffsets(drawn: readonly Point[], now: readonly Point[], current: readonly Point[], previous: readonly Point[]): [number, number, number][] {
  return now.map((p, i) => {
    const back: [number, number, number] = [drawn[i][0] - p[0], drawn[i][1] - p[1], drawn[i][2] - p[2]];
    const length = Math.hypot(back[0], back[1], back[2]);
    const reach = GLIDE_REACH * Math.hypot(current[i][0] - previous[i][0], current[i][1] - previous[i][1], current[i][2] - previous[i][2]);
    const kept = length > reach ? reach / length : 1;
    return [back[0] * kept, back[1] * kept, back[2] * kept];
  });
}

/** The share of a glide that started at `startMs` and lasts `durationMs` still added at `atMs`: 1 at its start, 0 from its end. */
export const glideLeft = (atMs: number, startMs: number, durationMs: number): number =>
  durationMs > 0 ? Math.min(1, Math.max(0, 1 - (atMs - startMs) / durationMs)) : 0;
