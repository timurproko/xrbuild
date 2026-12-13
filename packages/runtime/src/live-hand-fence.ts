// Pure replay/live admission fence. It owns no acquisition, socket, timer or input pipeline.
export class LiveHandFence {
  private seen = 0;
  private floor = 0;
  private after = -Infinity;
  private muted = false;
  private returning = false;
  private paused = false;
  private readonly now: () => number;
  constructor(now: () => number = () => performance.now()) { this.now = now; }
  mute() { this.muted = true; this.returning = false; }
  release(paused: boolean) {
    this.muted = false; this.returning = true; this.paused = paused;
    this.floor = this.seen; this.after = this.now();
  }
  /** Unverified cleanup must not retain replay ownership or its release barrier. */
  failOpen() { this.muted = this.returning = false; }
  setPaused(paused: boolean) {
    if (this.returning && this.paused && !paused) { this.floor = this.seen; this.after = this.now(); }
    this.paused = paused;
  }
  /** Returns true only for admission, never for a muted/cached/reconnected publication. */
  admit(sequence: number, capturePageMs: number, uncertaintyMs: number): boolean {
    if (!Number.isSafeInteger(sequence) || sequence < 0) return false;
    this.seen = Math.max(this.seen, sequence);
    if (this.muted) return false;
    if (!this.returning) return true; // ordinary live behavior is unchanged outside a replay discontinuity
    const now = this.now();
    if (this.paused || sequence <= this.floor || !Number.isFinite(capturePageMs) || !Number.isFinite(uncertaintyMs) || uncertaintyMs < 0
      || capturePageMs - uncertaintyMs <= this.after || capturePageMs + uncertaintyMs > now || now - capturePageMs + uncertaintyMs > 250) return false;
    this.returning = false; return true;
  }
  get awaiting() { return this.returning; }
}
