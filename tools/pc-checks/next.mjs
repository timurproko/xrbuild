import { setTimeout as delay } from 'node:timers/promises';

/**
 * Next for one wait or measurement, the same for every headset test. `advance` is the runner's offer of the Next button
 * (absent in an unattended run, so nothing is ever moved on); `stop` is the run's own Stop signal, which still throws.
 * Once pressed it stays pressed until `end()`, so every later wait of the step is cut short too.
 */
export function movable(advance, stop) {
  const hold = advance?.();
  const moved = () => !!hold?.signal.aborted;
  return {
    moved,
    /** Sleeps `ms`, or less when Next is pressed. Resolves to whether the step was moved on. */
    async pause(ms) {
      if (!moved()) {
        const signals = [stop, hold?.signal].filter(Boolean);
        try { await delay(ms, undefined, signals.length ? { signal: AbortSignal.any(signals) } : undefined); }
        catch (error) { if (stop?.aborted || !moved()) throw error; }
      }
      return moved();
    },
    end: () => hold?.end(),
  };
}
