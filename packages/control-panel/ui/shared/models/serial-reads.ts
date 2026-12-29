// One read at a time of a list the page reloads from many places (events, timers, actions). A call while a read runs is
// answered by the next read, which starts when that one ends and answers every call made meanwhile. So a caller always
// gets a list read after it called and waits for at most the read in progress and the next one, however many calls
// follow: a burst of reloads, such as the ones that follow a publication, costs one read and cannot hold an action that
// reads afresh, such as Publish. Overlapping reads would gain nothing, as the browser sends identical GETs one at a time.

/**
 * @param read reads once with the option of its calls; it must return a promise, never throw
 * @param merge the option of one read answering two calls
 */
export function serialReads<O>(read: (option: O) => Promise<void>, merge: (queued: O, added: O) => O): (option: O) => Promise<void> {
  let running = false;
  let next: { option: O; promise: Promise<void>; resolve(): void; reject(error: unknown): void } | null = null;
  const start = (option: O): Promise<void> => {
    running = true;
    const current = read(option);
    const done = () => {
      const queued = next;
      next = null;
      if (!queued) { running = false; return; }
      start(queued.option).then(queued.resolve, queued.reject);
    };
    current.then(done, done);
    return current;
  };
  return (option) => {
    if (!running) return start(option);
    if (next) next.option = merge(next.option, option);
    else {
      let resolve!: () => void, reject!: (error: unknown) => void;
      const promise = new Promise<void>((ok, fail) => { resolve = ok; reject = fail; });
      next = { option, promise, resolve, reject };
    }
    return next.promise;
  };
}
