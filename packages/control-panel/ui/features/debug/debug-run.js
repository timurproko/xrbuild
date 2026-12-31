import { setRunButtonLabel, setPauseButton, setRunStatus, lifecycleStatusLabel } from '../../design-system/design-system.js';
import { whenShown } from '../../shared/prerender.js';
import { followStartedJobInPlace, reserveJobProgress } from '../console/rebuild-dialog.ts';

/** Explicit background diagnostics only. Never reads or launches the Apps selection. */
export function mountDebugRun(root, { notify = () => {}, fetch: request = globalThis.fetch } = {}) {
  const button = document.getElementById('debug-start-stop'), badge = document.getElementById('debug-live-state'), pause = button.parentElement.querySelector('[data-run-pause]');
  let state = null, pending = null, disposed = false, revision = 0, stopRequested = false;
  const stopOnLeave = () => {
    // A page loaded out of sight that the browser discards never showed the session it read; it must not stop it.
    if (document.prerendering || stopRequested || !(state?.owned || pending === 'starting')) return;
    stopRequested = true;
    // This endpoint owns only debug:background and refuses ordinary runs; keepalive survives navigation.
    void request('/api/debug/session/stop',{method:'POST',headers:{'content-type':'application/json'},body:'{}',keepalive:true}).catch(()=>{});
  };
  const onVisibility=()=>{if(document.visibilityState==='hidden')stopOnLeave();};
  document.addEventListener('visibilitychange',onVisibility);
  const api = async (method, url, body = {}) => {
    const response = await request(url, { method, cache: 'no-store', ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || `${response.status}`);
    return value;
  };
  const render = () => {
    if (disposed) return;
    const running = state?.owned && state.state.phase !== 'idle';
    setRunButtonLabel(button, running ? 'Stop' : 'Start');
    button.disabled = pending || !state || state.blocked || running && ['starting', 'stopping'].includes(state.state.phase);
    button.dataset.tooltip = running ? 'Stop' : 'Start';
    if (pause) setPauseButton(pause, { paused: !!state?.state.paused, enabled: !pending && running && state.state.phase === 'running' && !!state.state.channelUrl });
    if (badge) {
      const occupied = state?.blocked && state.state.phase !== 'idle' && !state.owned;
      badge.hidden = !state && !pending;
      setRunStatus(badge, occupied ? 'Busy' : lifecycleStatusLabel(pending ?? state?.state.phase, { startedMs: state?.state.startedMs, paused: !pending && state?.state.paused }));
    }
  };
  const refresh = async () => {
    const before = revision, result = await api('GET', '/api/debug/session');
    if (!disposed && before === revision) { state = result; render(); }
  };
  const start = async () => {
    stopRequested = false;
    const progress = reserveJobProgress();
    const job = await api('POST', '/api/debug/session/start');
    if (job?.kind === 'run') await followStartedJobInPlace(location.origin, job, { progress, onRetry: start });
  };
  const action = async () => {
    if (button.disabled) return;
    const running = state?.owned && state.state.phase !== 'idle';
    pending = running ? 'stopping' : 'starting'; render();
    try { if (running) await api('POST', '/api/debug/session/stop'); else await start(); }
    catch (error) { if (!disposed) notify(error.message, 'warn'); }
    finally { await refresh().catch(error => { if (!disposed) notify(error.message, 'warn'); }); pending = null; render(); }
  };
  const onSession = event => { revision++; state = JSON.parse(event.data); render(); };
  const onRun = () => { void refresh().catch(error => { if (!disposed) notify(error.message, 'warn'); }); };
  // The stream opens once the page is shown (see shared/prerender.js); the first read below does not wait.
  let events = null;
  const loadedHidden = document.prerendering;
  void whenShown().then(() => {
    if (disposed) return;
    events = new EventSource('/api/events');
    const refreshTest = () => window.dispatchEvent(new Event('debug-test-changed'));
    events.addEventListener('run', refreshTest); events.addEventListener('debug-session', refreshTest); events.addEventListener('debug-test', refreshTest); events.addEventListener('open', refreshTest);
    events.addEventListener('debug-session', onSession); events.addEventListener('run', onRun);
    // The session may have changed since the hidden page read it.
    if (loadedHidden) onFocus();
  });
  const onFocus = () => { void refresh().catch(error => { if (!disposed) notify(error.message, 'warn'); }); };
  const togglePause = async () => {
    if (!pause || pause.disabled || !state) return;
    const want = !state.state.paused;
    state = { ...state, state: { ...state.state, paused: want } }; render();  // respond on the click
    try { await api('POST', '/api/run/pause', { paused: want }); }
    catch (error) { if (!disposed) notify(error.message, 'warn'); }
    finally { await refresh().catch(() => {}); render(); }
  };
  pause?.addEventListener('click', togglePause);
  addEventListener('focus', onFocus); button.addEventListener('click', action);
  render(); onFocus();
  return () => { stopOnLeave(); disposed = true; document.removeEventListener('visibilitychange',onVisibility); events?.close(); removeEventListener('focus', onFocus); button.removeEventListener('click', action); pause?.removeEventListener('click', togglePause); };
}
