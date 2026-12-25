// How far ahead of a hand sample the frame drawn from it lights the panel: the page's own share (sample to the host's copy
// of the frame) plus the host's measured copy-to-vblank delay plus scan-out. Hands and eye poses are predicted to that time.

/** The look-ahead the page used before it measured one, and still uses without a measuring host (a browser, an older host), ms. */
export const DEFAULT_DISPLAY_LEAD_MS = 8;
/** From the vblank to the panel lighting up: about half a 60 Hz scan, ms. */
export const SCAN_OUT_MS = 8;
/** Larger measured leads are clamped: past this a prediction guesses more than it knows, ms. */
export const MAX_DISPLAY_LEAD_MS = 150;
/**
 * How much later than the default a frame drawn with `leadMs` lights the panel, ms: the amount a look-ahead window tuned
 * for the default lead moves out by. An 8 ms lead, a shorter one and a missing one move nothing.
 */
export const displayLeadShiftMs = (leadMs: number | undefined): number =>
  leadMs !== undefined && Number.isFinite(leadMs) ? Math.min(Math.max(leadMs, DEFAULT_DISPLAY_LEAD_MS), MAX_DISPLAY_LEAD_MS) - DEFAULT_DISPLAY_LEAD_MS : 0;
/**
 * When and with which lead a live hand is sampled for a draw at `drawMs`. A correction stage takes the display time and
 * the lead, so its layers can predict with their own noise model. Without one the hand is sampled at the draw time with
 * the default lead, as the panel's Hands view does: the measured lead would extrapolate each pose 65 to 83 ms with a speed
 * taken from differences of noisy poses, which showed as jitter.
 */
export const handSampleTarget = (drawMs: number, displayLeadMs: number, corrected: boolean): { targetMs: number; leadMs: number } =>
  corrected ? { targetMs: drawMs + displayLeadMs, leadMs: displayLeadMs } : { targetMs: drawMs, leadMs: DEFAULT_DISPLAY_LEAD_MS };
/**
 * A page frame painted at the browser's own timer reaches the host one compositor frame after its draw ends: on a PC at
 * 60 fps a draw after an idle gap was painted 15.5 to 21.7 ms after its end, never sooner. So with the browser's timer the
 * frame a draw made is the first copy at least this many page frame intervals after the draw ended; the copy before it
 * still shows the previous draw. A frame the host starts itself is copied as soon as it is drawn.
 */
const BROWSER_TIMER_PAINT_FRAMES = 0.75;
/** Draws and host delays each lead is the median of. */
const WINDOW = 64;
/** Fewer of either and the lead stays at its fallback. */
const MIN_SAMPLES = 8;
/** Draws further apart than this are a pause, not a frame interval, ms. */
const MAX_INTERVAL_MS = 100;
/** A draw whose copy came later than this is not counted (a hidden page, a host that stopped painting), ms. */
const MAX_SHARE_MS = 200;

/** What the host measures about its display, on the page clock. */
export interface DisplayTiming {
  /** median delay from a page frame's copy to the vblank that first showed it, ms; meaningful when `samples` > 0 */
  copyToVblankMs: number;
  /** copies the median covers */
  samples: number;
  /** the host starts each page frame itself (Sync render with tracking); else the browser's own timer does */
  hostFrames: boolean;
  /** the newest copies of page frames, page clock, newest first */
  copiesPageMs: readonly number[];
}

const median = (values: readonly number[]): number => {
  const s = [...values].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export class DisplayLead {
  private readonly fallback: number;
  private readonly shares: number[] = [];
  private readonly intervals: number[] = [];
  private readonly pending: { sample: number; end: number }[] = [];
  private lastSample = NaN;
  private copies: number[] = [];
  private copyToVblank = NaN;
  private hostSamples = 0;
  private hostFrames = false;

  constructor(fallbackMs = DEFAULT_DISPLAY_LEAD_MS) {
    this.fallback = Number.isFinite(fallbackMs) ? fallbackMs : DEFAULT_DISPLAY_LEAD_MS;
  }

  /** One page draw: when it sampled its hands and when its drawing ended, page clock. */
  drawn(samplePageMs: number, drawEndPageMs: number): void {
    if (!Number.isFinite(samplePageMs) || !(drawEndPageMs >= samplePageMs)) return;
    const interval = samplePageMs - this.lastSample;
    this.lastSample = samplePageMs;
    if (interval > 0 && interval <= MAX_INTERVAL_MS) {
      this.intervals.push(interval);
      if (this.intervals.length > WINDOW) this.intervals.shift();
    }
    this.pending.push({ sample: samplePageMs, end: drawEndPageMs });
    if (this.pending.length > 16) this.pending.shift();
    this.match();
  }

  /** The host's newest display timing. */
  display(t: DisplayTiming): void {
    this.hostFrames = t.hostFrames;
    if (t.samples > 0 && Number.isFinite(t.copyToVblankMs) && t.copyToVblankMs >= 0) { this.copyToVblank = t.copyToVblankMs; this.hostSamples = t.samples; }
    for (const c of t.copiesPageMs) if (Number.isFinite(c) && !this.copies.includes(c)) this.copies.push(c);
    this.copies.sort((a, b) => a - b);
    if (this.copies.length > 32) this.copies = this.copies.slice(-32);
    this.match();
  }

  /** Median time from a hand sample to the host's copy of the frame drawn from it, ms; null until enough draws matched. */
  get pageShareMs(): number | null { return this.shares.length >= MIN_SAMPLES ? median(this.shares) : null; }
  /** The host's copy-to-vblank median, ms; null until the host measured enough frames. */
  get copyToVblankMs(): number | null { return this.hostSamples >= MIN_SAMPLES ? this.copyToVblank : null; }
  /** Whether `ms` comes from measurements rather than the fallback. */
  get measured(): boolean { return this.pageShareMs !== null && this.copyToVblankMs !== null; }
  /** The look-ahead to use from a hand sample to the panel lighting up, ms. */
  get ms(): number {
    const share = this.pageShareMs, host = this.copyToVblankMs;
    if (share === null || host === null) return this.fallback;
    return Math.min(MAX_DISPLAY_LEAD_MS, Math.max(0, share + host + SCAN_OUT_MS));
  }

  private match(): void {
    if (!this.pending.length) return;
    const interval = this.intervals.length ? median(this.intervals) : 1000 / 60;
    while (this.pending.length) {
      const d = this.pending[0];
      const after = d.end + (this.hostFrames ? 0 : BROWSER_TIMER_PAINT_FRAMES * interval);
      const copy = this.copies.find(c => c >= after);
      if (copy === undefined) return;
      this.pending.shift();
      if (copy - d.sample <= MAX_SHARE_MS) {
        this.shares.push(copy - d.sample);
        if (this.shares.length > WINDOW) this.shares.shift();
      }
    }
  }
}
