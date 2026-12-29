// Neutral contribution polling: no requests during explicit closure, quiet transport backoff,
// and one report of a persistent operation error until a successful read resets it.
import { isPanelUnavailable } from '../shared/models/panel-availability.ts';
import { whenShown } from '../shared/prerender.js';

export function pollPanel(win, { read, signal, isClosed, onError, interval = 750, maxDelay = 10000 }) {
  if (typeof read !== 'function') throw new TypeError('Panel poll requires a read function');
  interval = Math.max(100, Math.min(60000, Number(interval) || 750));
  maxDelay = Math.max(interval, Math.min(60000, Number(maxDelay) || 10000));
  let stopped = false, timer = null, delay = interval, lastError = null;
  // A page loaded out of sight reads once and then repeats only after it is shown.
  const schedule = wait => {
    if (stopped || signal.aborted) return;
    if (!win.document?.prerendering) { timer = win.setTimeout(tick, wait); return; }
    void whenShown(win.document).then(() => { if (!stopped && !signal.aborted) timer = win.setTimeout(tick, wait); });
  };
  async function tick() {
    if (stopped || signal.aborted) return;
    if (isClosed()) { schedule(interval); return; }
    try {
      await read(); delay = interval; lastError = null;
    } catch (error) {
      if (stopped || signal.aborted || isClosed()) return;
      if (isPanelUnavailable(error)) delay = Math.min(maxDelay, delay * 2);
      else {
        delay = interval;
        const key = `${error?.status ?? ''}:${error?.name ?? ''}:${error?.message ?? error}`;
        if (key !== lastError) {
          lastError = key;
          try { onError?.(error); } catch (handlerError) { console.warn('Panel poll error handler failed', handlerError); }
        }
      }
    } finally { schedule(delay); }
  }
  const stop = () => { stopped = true; win.clearTimeout(timer); signal.removeEventListener('abort', stop); };
  signal.addEventListener('abort', stop, { once: true });
  if (signal.aborted) stop(); else void tick();
  return stop;
}
