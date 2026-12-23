// Eye poses from a 3D display's tracker, filtered and predicted to the time the frame drawn with them lights the panel.
// The host polls the display runtime's cached head pose once per presented frame; that pose is smoothed, not predicted
// to any display time, so by the vblank it is one page frame plus the present queue old (on a PC 49 to 66 ms).
import { OneEuro } from './one-euro.ts';
import type { EyePair } from './stereo.ts';
import type { EyesMessage, Vec3 } from './protocol.ts';

/** The filter the page has always used for eye poses: still eyes stay still, a moving head follows within a few frames. */
const SMOOTHING = { minCutoff: 1.0, beta: 6.0, dCutoff: 1.0 };
/** Low-pass cutoff of the velocity the prediction uses, Hz: a head turns over hundreds of ms, tracker noise is frame to frame. */
const VELOCITY_CUTOFF_HZ = 4;
/** Below this eye speed nothing is predicted, from twice it fully, m/s: tracker noise must not move a still viewer's picture. */
const MIN_SPEED = 0.05;
/** Most an eye pose is predicted ahead of its poll, ms. */
const MAX_PREDICTION_MS = 100;
/** Two polls further apart than this share no velocity (a pause, a hidden page), ms. */
const MAX_GAP_MS = 100;

export class EyePredictor {
  private readonly filters = Array.from({ length: 6 }, () => new OneEuro(SMOOTHING));
  private readonly velocity = [0, 0, 0, 0, 0, 0];
  private raw: number[] = [];
  private filtered: number[] = [];
  private polledAt = NaN;
  private polledHostMs = NaN;
  private stale = true;
  private seq = -1;

  /** The host's newest eye poses, polled at `polledPageMs` on the page clock. A message already seen changes nothing. */
  push(msg: EyesMessage, polledPageMs: number): void {
    if (msg.seq === this.seq && msg.hostTimeMs === this.polledHostMs) return;
    this.seq = msg.seq; this.polledHostMs = msg.hostTimeMs;
    const raw = [...msg.left, ...msg.right];
    const dt = (polledPageMs - this.polledAt) / 1000;
    const continuous = !msg.stale && !this.stale && this.raw.length === 6 && dt > 0 && dt * 1000 <= MAX_GAP_MS;
    if (continuous) {
      const a = 1 / (1 + 1 / (2 * Math.PI * VELOCITY_CUTOFF_HZ * dt));
      for (let i = 0; i < 6; i++) this.velocity[i] += a * ((raw[i] - this.raw[i]) / dt - this.velocity[i]);
    } else this.velocity.fill(0);
    this.filtered = raw.map((x, i) => this.filters[i].filter(x, polledPageMs));
    this.raw = raw;
    this.polledAt = polledPageMs;
    this.stale = msg.stale;
  }

  /**
   * The filtered eye poses predicted to `displayPageMs`; null before the first message. A stale pose (no tracking, or the
   * fixed pose of a 3D display's 2D view) is not predicted. Each eye moves at its own velocity, scaled down below twice
   * MIN_SPEED so a still viewer's picture stays still.
   */
  at(displayPageMs: number): EyePair | null {
    if (this.filtered.length !== 6) return null;
    const aheadS = this.stale || !Number.isFinite(displayPageMs) ? 0 : Math.min(Math.max(displayPageMs - this.polledAt, 0), MAX_PREDICTION_MS) / 1000;
    const eye = (o: number): Vec3 => {
      const v = this.velocity.slice(o, o + 3), speed = Math.hypot(v[0], v[1], v[2]);
      const gain = Math.min(1, Math.max(0, speed / MIN_SPEED - 1)) * aheadS;
      return [this.filtered[o] + v[0] * gain, this.filtered[o + 1] + v[1] * gain, this.filtered[o + 2] + v[2] * gain];
    };
    return { left: eye(0), right: eye(3) };
  }
}
