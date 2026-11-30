// The running app's status and Stop in the header of every page other than Apps, so an app can be stopped from anywhere.
import { setRunButtonLabel, lifecycleStatusLabel } from './design-system.js';

/** Debug's background scene uses the same runner but belongs to the Debug page, which stops it on leave. */
export const DEBUG_RUN_ID = 'debug:background';

/** The header presentation of a runner state, or null when no app is running. */
export function appRunPresentation(run) {
  if (!run || run.phase === 'idle' || !run.projectId || run.projectId === DEBUG_RUN_ID) return null;
  const name = run.projectName || run.projectId;
  return {
    status: lifecycleStatusLabel(run.phase, { startedMs: run.startedMs }),
    name,
    tooltip: `Stop ${name}`,
    disabled: run.phase === 'starting' || run.phase === 'stopping',
  };
}

export function mountAppRunHeader(header, { fetch: request = globalThis.fetch, intervalMs = 1000, document: doc = globalThis.document } = {}) {
  if (!header || header.querySelector('[data-app-run-header]')) return () => {};
  const chip = doc.createElement('span');
  chip.className = 'chip'; chip.setAttribute('role', 'status'); chip.dataset.appRunHeader = 'status'; chip.hidden = true;
  const slot = doc.createElement('div');
  slot.className = 'xrb-header-app-run'; slot.dataset.appRunHeader = 'control'; slot.hidden = true;
  const button = doc.createElement('button');
  button.type = 'button'; setRunButtonLabel(button, 'Stop'); slot.append(button);
  (header.querySelector('[data-header-status]') ?? header.querySelector('.spacer'))?.before(chip);
  if (!chip.isConnected) header.append(chip);
  header.append(slot);

  let run = null, stopping = false, disposed = false, polling = false;
  const render = () => {
    const view = appRunPresentation(run);
    doc.body.dataset.appRun = view ? 'active' : '';
    chip.hidden = slot.hidden = !view;
    if (!view) return;
    const text = `${view.status} · ${view.name}`;
    if (chip.textContent !== text) chip.textContent = text;
    button.dataset.tooltip = view.tooltip; button.setAttribute('aria-label', view.tooltip);
    button.disabled = stopping || view.disabled;
  };
  const refresh = async () => {
    if (disposed || polling || doc.visibilityState === 'hidden') return;
    polling = true;
    try {
      const response = await request('/api/run/state', { cache: 'no-store' });
      if (response.ok) { run = await response.json(); render(); }
    } catch { /* The panel is briefly unavailable while it restarts; the next poll catches up. */ }
    finally { polling = false; }
  };
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    stopping = true; render();
    try {
      const response = await request('/api/run/stop', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      if (response.ok) { run = await response.json(); }
    } catch { /* Keep the current state; the next poll shows whether it stopped. */ }
    finally { stopping = false; render(); }
  });
  const timer = setInterval(refresh, intervalMs);
  const onVisible = () => { if (doc.visibilityState === 'visible') void refresh(); };
  doc.addEventListener('visibilitychange', onVisible);
  void refresh();
  return () => { disposed = true; clearInterval(timer); doc.removeEventListener('visibilitychange', onVisible); chip.remove(); slot.remove(); delete doc.body.dataset.appRun; };
}
