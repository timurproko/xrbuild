/** The value below which `share` (0 to 1) of the samples lie, by the nearest rank. */
export function percentile(values: readonly number[], share: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1))];
}

/** The frame times a run took, in ms, as the page's frame loop reports them. */
export class FrameClock {
  private sink: number[] | null = null;
  tick(ms: number): void { this.sink?.push(ms); }
  /** The frame times of the next `ms` milliseconds. */
  async sample(ms: number, sleep: (ms: number) => Promise<void>): Promise<number[]> {
    const mine: number[] = []; this.sink = mine;
    await sleep(ms);
    this.sink = null;
    return mine;
  }
}

export const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;
