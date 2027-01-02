export const PLAY_LIMIT_MS = 300_000;

export function playClock(limit = PLAY_LIMIT_MS) {
  const end = performance.now() + limit;
  const signal = reserve => {
    const left = Math.floor(end - reserve - performance.now());
    return left > 0 ? AbortSignal.timeout(left) : AbortSignal.abort(new DOMException('The Play deadline expired.', 'TimeoutError'));
  };
  // These are cutoffs on the same Play deadline, not fresh budgets granted to each caller.
  return { work: signal(limit / 10), cleanup: signal(limit / 30), save: signal(0) };
}

/** Stop waiting on a read, not on a mutation that has no other owner. */
export async function until(signal, read) {
  signal.throwIfAborted();
  let stop;
  try {
    return await Promise.race([new Promise((_, reject) => {
      stop = () => reject(signal.reason);
      signal.addEventListener('abort', stop, { once: true });
    }), read()]);
  } finally { signal.removeEventListener('abort', stop); }
}
