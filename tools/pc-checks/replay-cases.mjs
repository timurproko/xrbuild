export const BENCH_CASE_TIMEOUT_S = 270;
export const REPLAY_CASE_LIMIT_S = 285;

/** run must observe its signal and settle only after its child has stopped, so two cases never share the GPU. */
export async function runReplayCases(cases, { signal, run }) {
  const results = [];
  let forcedStop = false;
  for (const [index, item] of cases.entries()) {
    if (signal?.aborted || forcedStop) {
      results.push({ item, status: 'not-run' });
      continue;
    }
    const deadline = new AbortController();
    const caseSignal = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
    const start = Date.now(), limitMs = REPLAY_CASE_LIMIT_S * 1000, timeoutSeconds = BENCH_CASE_TIMEOUT_S;
    const elapsed = () => (Date.now() - start) / 1000;
    const expired = new Error('Replay time limit reached.');
    const timer = setTimeout(() => deadline.abort(expired), limitMs);
    timer.unref?.();
    try {
      const value = await run(item, { signal: caseSignal, index, timeoutSeconds });
      if (elapsed() >= REPLAY_CASE_LIMIT_S) deadline.abort(expired);
      caseSignal.throwIfAborted();
      if (elapsed() > timeoutSeconds) throw Object.assign(new Error('The case exceeded its time budget.'), { code: 'REPLAY_TIMEOUT' });
      results.push({ item, status: 'recorded', elapsed: elapsed(), value });
    } catch (error) {
      const status = signal?.aborted ? 'stopped' : deadline.signal.aborted || error?.code === 'REPLAY_TIMEOUT' ? 'timed-out' : 'failed';
      results.push({ item, status, elapsed: elapsed(), error });
    } finally {
      clearTimeout(timer);
      // A hard kill cannot confirm the benchmark's own teardown; do not start another GPU case.
      forcedStop = deadline.signal.aborted;
    }
  }
  return results;
}
