// Fixed checkpoint labels only. Never include a URL, device identifier, command output or receipt.
export class HeadsetRunTiming {
  private readonly received = performance.now();
  private readonly clickBeforeRequest: number | null;
  private pending: string[] = [];
  private write?: (line: string) => void;

  constructor(clickedAt?: unknown) {
    const delta = typeof clickedAt === 'number' ? Date.now() - clickedAt : NaN;
    this.clickBeforeRequest = delta >= 0 && delta <= 120_000 ? Math.round(delta) : null;
  }

  attach(write: (line: string) => void): void {
    this.write = write;
    if (this.clickBeforeRequest !== null) write(`[Headset timing] click → request ${this.clickBeforeRequest}ms`);
    for (const line of this.pending) write(line);
    this.pending = [];
  }

  mark(label: string, since?: number): void {
    const now = performance.now();
    const from = this.clickBeforeRequest === null ? 'request' : 'click';
    const line = `[Headset timing] ${label} +${Math.round(now - this.received + (this.clickBeforeRequest ?? 0))}ms from ${from}${since === undefined ? '' : ` (${Math.round(now - since)}ms)`}`;
    if (this.write) this.write(line); else this.pending.push(line);
  }

  async step<T>(label: string, work: () => T | Promise<T>): Promise<T> {
    const start = performance.now();
    try { return await work(); }
    finally { this.mark(label, start); }
  }
}

export const headsetStep = <T>(timing: HeadsetRunTiming | undefined, label: string, work: () => T | Promise<T>): T | Promise<T> =>
  timing ? timing.step(label, work) : work();
