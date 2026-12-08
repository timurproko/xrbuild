// How long each Rebuild step and its main parts took, as job lines. One fixed format, so a person can copy the log
// into a report and the rebuild benchmark (test/fixtures/rebuild-bench.ts) can read it back:
//   `<label>: <seconds> s`                                   one step or part, written when it ends (also on failure)
//   `Rebuild took <seconds> s: <label> <seconds> s, …`       the closing summary of a Rebuild job
// Seconds have one decimal. Reporting a duration never changes what the measured work does.

export interface StepDuration { label: string; ms: number }

export const seconds = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(1);
export const durationLine = (label: string, ms: number): string => `${label}: ${seconds(ms)} s`;
export const rebuildSummaryLine = (totalMs: number, steps: readonly StepDuration[]): string =>
  `Rebuild took ${seconds(totalMs)} s${steps.length ? `: ${steps.map(step => `${step.label} ${seconds(step.ms)} s`).join(', ')}` : ''}`;

/** A duration line read back, or null for any other job line. */
export function parseDurationLine(text: string): StepDuration | null {
  const match = /^(.+): (\d+\.\d) s$/.exec(text);
  return match ? { label: match[1], ms: Math.round(Number(match[2]) * 1000) } : null;
}

/**
 * Runs `work` and writes its duration line when it ends, also when it fails or is cancelled (then the time until it
 * stopped); the work's result or error passes through unchanged. `steps`, when given, collects the duration.
 */
export async function timed<T>(line: (text: string) => void, label: string, work: () => Promise<T> | T, steps?: StepDuration[]): Promise<T> {
  const start = performance.now();
  try { return await work(); }
  finally {
    const ms = performance.now() - start;
    steps?.push({ label, ms });
    line(durationLine(label, ms));
  }
}
