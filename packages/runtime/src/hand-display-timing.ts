// Two readings of the Performance card about hands: Hand to display (a pose's camera frame arrival to the display
// refresh that shows it) and Hand drops (a tracked hand that went missing from the tracker's results and came back
// within the page's hold).

/** Hand to display covers about the last second, ms. */
export const HAND_TO_DISPLAY_WINDOW_MS = 1000;
/** Hand drops covers the last minute, ms. */
export const HAND_DROPS_WINDOW_MS = 60_000;

const median = (values: readonly number[]): number | null => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Hand latency (frame arrival to the pose reaching the page) plus the wait for a page frame to sample the pose, plus the
 * rest the display lead measures: the page's share from sample to the host's copy and the host's copy-to-vblank delay.
 * Only the newest pose a page frame found counts, since an older one never reached the screen.
 */
export class HandToDisplay {
  private pending: { deliveryMs: number; at: number } | null = null;
  private readonly samples: { at: number; ms: number }[] = [];

  /** A pose reached the page `deliveryMs` after its camera frame arrived, at page time `at`. */
  posed(deliveryMs: number, at: number): void {
    if (Number.isFinite(deliveryMs) && Number.isFinite(at)) this.pending = { deliveryMs, at };
  }

  /** A page frame sampled the hands at page time `now`. */
  sampled(now: number): void {
    if (this.pending) {
      this.samples.push({ at: now, ms: this.pending.deliveryMs + Math.max(0, now - this.pending.at) });
      this.pending = null;
    }
    const keep = this.samples.findIndex(s => now - s.at <= HAND_TO_DISPLAY_WINDOW_MS);
    this.samples.splice(0, keep < 0 ? this.samples.length : keep);
  }

  /** Median over the last second, ms; null while the host gave no measured delay, or no pose was sampled. */
  medianMs(now: number, pageShareMs: number | null, copyToVblankMs: number | null): number | null {
    if (pageShareMs === null || copyToVblankMs === null) return null;
    const m = median(this.samples.filter(s => now - s.at <= HAND_TO_DISPLAY_WINDOW_MS).map(s => s.ms));
    return m === null ? null : m + pageShareMs + copyToVblankMs;
  }
}

/** Times, over the last minute, that a tracked hand left the tracker's results and returned within the hold. */
export class HandDrops {
  private readonly times: number[] = [];
  private expected = 0;
  private lastFull = NaN;
  private fewest = 0;
  private missing = false;

  private readonly holdMs: number;
  constructor(holdMs: number) { this.holdMs = holdMs; }

  /** One tracker result: `hands` valid hands at capture page time `captureMs`. */
  result(hands: number, captureMs: number): void {
    if (!Number.isFinite(captureMs)) return;
    if (hands >= this.expected) {
      if (this.missing && captureMs - this.lastFull <= this.holdMs) for (let i = this.fewest; i < this.expected; i++) this.times.push(captureMs);
      this.missing = false; this.expected = hands; this.lastFull = captureMs;
      return;
    }
    if (!this.missing) { this.missing = true; this.fewest = hands; } else this.fewest = Math.min(this.fewest, hands);
    // Gone past the hold, so the page let go of it: coming back later is a new hand, not a drop.
    if (captureMs - this.lastFull > this.holdMs) { this.missing = false; this.expected = hands; this.lastFull = captureMs; }
  }

  /** Drops in the last minute, counted by their return time. */
  count(now: number): number {
    const keep = this.times.findIndex(t => now - t <= HAND_DROPS_WINDOW_MS);
    this.times.splice(0, keep < 0 ? this.times.length : keep);
    return this.times.length;
  }
}
