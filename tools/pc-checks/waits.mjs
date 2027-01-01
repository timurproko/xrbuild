// Every timed wait of a Debug test goes through here, so the test window counts it down each second (docs/pc-checks.md,
// "Writing a Debug Test"). A wait is its deadline on the engine's clock, not a number of seconds: a window opened late, or a
// slow page, still shows the true time left.
import { context } from './execution.mjs';

/**
 * The count a wait shows. `upTo` marks a wait that ends as soon as what it waits for happens, so its count is the longest
 * time left. `then` is what the step does once the count is out and the step still works; the window shows it in place of
 * the count, never 0 s. Null for a wait of no length.
 */
export function timedWait(seconds, then, { upTo = false } = {}) {
  if (!(seconds > 0)) return null;
  if (!then) throw new Error('A timed wait says what the step does when its time is up.');
  return { until: Date.now() + Math.round(seconds * 1000), ...(upTo ? { upTo: true } : {}), then };
}

/**
 * Counts `seconds` down under the instruction the window shows now, through `io` (the running check's by default), or with
 * the text `show(wait)` says along with it. `end()` takes the count away when the wait ended before its time, by Next or
 * because what it waited for happened; a wait that ran out keeps showing its `then` until the step says something new.
 */
export function countDown(seconds, then, { upTo = false, io = context(), show = wait => wait && io.countdown?.(wait) } = {}) {
  const wait = timedWait(seconds, then, { upTo });
  show(wait);
  return { wait, end: () => { if (wait && Date.now() < wait.until) io.countdown?.(null, wait); } };
}

/** Holds for `seconds` with the count on screen. `pause(ms)` is the hold itself; resolves to what it resolves to. */
export async function countedPause(seconds, then, pause, options) {
  const count = countDown(seconds, then, options);
  try { return await pause(seconds * 1000); } finally { count.end(); }
}
