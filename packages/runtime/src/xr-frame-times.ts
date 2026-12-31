/** Width of one frame-time bin, ms. */
export const FRAME_BIN_MS = 0.5;
/** Bins below the overflow bin: 0 up to 100 ms. Frames of 100 ms or more share the last bin. */
export const FRAME_BINS = 200;
const REPORT_MS = 1000;

/**
 * The time between drawn XR frames as a fixed histogram, kept only for the headset test that asks for it (the page carries the
 * `app-xr-frame-times` marker). A frame costs one typed-array increment; the counts since the session began go to the panel
 * with the page's existing report once a second, so a reader takes the difference of two reports for any stretch in between.
 */
export class XrFrameTimes {
  private readonly counts = new Uint32Array(FRAME_BINS + 1);
  private last = 0;
  private sentAt = 0;
  private seq = 0;

  /** The report `frames:<n>:<session refresh rate or 0>:<bin>x<count>,...` (non-empty bins only), or null before a second has passed. */
  frame(now: number, frameRate: number | null | undefined): string | null {
    if (this.last > 0) this.counts[Math.min(FRAME_BINS, Math.floor((now - this.last) / FRAME_BIN_MS))]!++;
    this.last = now;
    if (now - this.sentAt < REPORT_MS) return null;
    this.sentAt = now;
    const bins: string[] = [];
    for (let bin = 0; bin <= FRAME_BINS; bin++) if (this.counts[bin]) bins.push(`${bin}x${this.counts[bin]}`);
    return `frames:${++this.seq}:${frameRate ? Math.round(frameRate) : 0}:${bins.join(',')}`;
  }

  /** A session ended: the first frame of the next one is not an interval from the last of this one. */
  gap(): void { this.last = 0; }
}
