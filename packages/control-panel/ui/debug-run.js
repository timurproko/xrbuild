import { setRunButtonLabel } from './design-system.js';
import { followStartedJobInPlace } from './rebuild-dialog.js';

/** Explicit background diagnostics only. Never reads or launches the Apps selection. */
export function mountDebugRun(root, { notify = () => {}, fetch: request = globalThis.fetch } = {}) {
  const button = document.getElementById('debug-start-stop');
  let state = null, pending = false, disposed = false, revision = 0;
  const api = async (method, url) => {
    const response = await request(url, { method, cache: 'no-store', ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}) });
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
  };
  const refresh = async () => {
    const before = revision, result = await api('GET', '/api/debug/session');
    if (!disposed && before === revision) { state = result; render(); }
  };
  const start = async () => {
    const job = await api('POST', '/api/debug/session/start');
    if (job?.kind === 'run') await followStartedJobInPlace(location.origin, job, { onRetry: start });
  };
  const action = async () => {
    if (button.disabled) return;
    const running = state?.owned && state.state.phase !== 'idle';
    pending = true; render();
    try { if (running) await api('POST', '/api/debug/session/stop'); else await start(); }
    catch (error) { if (!disposed) notify(error.message, 'warn'); }
    finally { await refresh().catch(error => { if (!disposed) notify(error.message, 'warn'); }); pending = false; render(); }
  };
  const events = new EventSource('/api/events');
  const onSession = event => { revision++; state = JSON.parse(event.data); render(); };
  const onRun = () => { void refresh().catch(error => { if (!disposed) notify(error.message, 'warn'); }); };
  events.addEventListener('debug-session', onSession); events.addEventListener('run', onRun);
  const onFocus = () => { void refresh().catch(error => { if (!disposed) notify(error.message, 'warn'); }); };
  addEventListener('focus', onFocus); button.addEventListener('click', action);
  render(); onFocus();
  return () => { disposed = true; events.close(); removeEventListener('focus', onFocus); button.removeEventListener('click', action); };
}
