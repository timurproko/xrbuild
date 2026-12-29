// One read at a time of a list the page reloads from many places (events, timers, its own changes). A call while a read
// runs is answered by the next read, which starts when that one ends and answers every call made meanwhile, so a burst of
// reloads costs one read. Overlapping reads would gain nothing, as the browser sends identical GETs one at a time.
//
// A call after a change the page made itself (a save that landed, a refresh it asked for) also drops the read in progress:
// that read may have been answered before the change, and would put the earlier list back after the page showed the new
// one. Its callers take the next read with the rest. A reload an event or a timer asks for drops nothing, so a stream of
// them cannot hold a caller such as Publish: it waits for the read in progress and the next one, and one more read only
// for each change the page itself makes meanwhile.

interface Batch<O> { option: O; promise: Promise<void>; resolve(): void; reject(error: unknown): void }

function batch<O>(option: O): Batch<O> {
  let resolve!: () => void, reject!: (error: unknown) => void;
  const promise = new Promise<void>((ok, fail) => { resolve = ok; reject = fail; });
  return { option, promise, resolve, reject };
}

export interface SerialReads<O> {
  /** After a change the page made: answered by a read begun after the call, and the read in progress shows nothing. */
  afterChange(option: O): Promise<void>;
  /** For an event or a timer: answered by a read begun after the call, and the read in progress still shows what it read. */
  inBackground(option: O): Promise<void>;
}

/**
 * @param read reads once with the option of its calls and shows what it read unless dropped meanwhile; it must return a
 *   promise, never throw
 * @param merge the option of one read answering two calls
 * @param drop tells the read in progress to show nothing
 */
export function serialReads<O>(read: (option: O) => Promise<void>, merge: (queued: O, added: O) => O, drop: () => void): SerialReads<O> {
  let running: Batch<O> | null = null;
  let dropped = false;
  let next: Batch<O> | null = null;
  const queue = (option: O): Promise<void> => {
    if (next) next.option = merge(next.option, option);
    else next = batch(option);
    return next.promise;
  };
  const start = (current: Batch<O>) => {
    running = current;
    dropped = false;
    const settle = (failed: boolean, error?: unknown) => {
      const queued = next;
      next = null;
      running = null;
      // A dropped read's callers wait for the next read, which the dropping call queued.
      if (dropped && queued) queued.promise.then(current.resolve, current.reject);
      else if (failed) current.reject(error);
      else current.resolve();
      if (queued) start(queued);
    };
    read(current.option).then(() => settle(false), (error: unknown) => settle(true, error));
  };
  const call = (option: O, drops: boolean): Promise<void> => {
    if (!running) {
      const first = batch(option);
      start(first);
      return first.promise;
    }
    if (drops && !dropped) {
      dropped = true;
      drop();
      queue(running.option);
    }
    return queue(option);
  };
  return { afterChange: (option) => call(option, true), inBackground: (option) => call(option, false) };
}
