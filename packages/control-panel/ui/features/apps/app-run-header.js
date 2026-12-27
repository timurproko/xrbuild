// The running app's status and Stop in the header of every page other than Apps, so an app can be stopped from anywhere.
import { setRunButtonLabel, setPauseButton, lifecycleStatusLabel } from '../../design-system/design-system.js';
import { setHeaderRunStatus as setRunStatus } from '../shell/run-status.js';
import { setRunControlTarget } from '../../shared/models/run-control-target.js';

/** Debug's background scene uses the same runner but belongs to the Debug page, which stops it on leave. */
export const DEBUG_RUN_ID = 'debug:background';

/**
 * The run status caption of a runner state, for the Apps page and this header alike so every page reads the same word.
 * `status` is the host's latest status line: a run still starting whose page already draws reads Running. `run.step` names the preparation step.
 */
export function appRunStatusLabel(run, status = run?.status) {
  // Headset startup is not bounded by the time the person takes to put it on or press Enter.
  if (run?.phase === 'starting' && run.headset === 'wear') return 'Put on the headset';
  if (run?.phase === 'starting' && run.headset === 'enter') return 'Press Enter in the headset';
  // A Run waiting on its own preparation names the step in this caption instead of opening a dialog.
  if (run?.phase === 'starting' && run.step && status?.pageFps == null && !run.paused) return run.step;
  return lifecycleStatusLabel(run?.phase, { startedMs: run?.startedMs, pageFps: status?.pageFps, paused: run?.paused });
}

/** The header presentation of a runner state, or null when no app is running. */
export function appRunPresentation(run) {
  if (!run || run.phase === 'idle' || !run.projectId || run.projectId === DEBUG_RUN_ID) return null;
  const name = run.projectName || run.projectId;
  return {
    status: appRunStatusLabel(run),
    paused: !!run.paused,
    pausable: run.phase === 'running' && !!run.channelUrl,
    name,
    tooltip: `Stop ${name}`,
    disabled: (run.phase === 'starting' && !run.headset) || run.phase === 'stopping',
  };
}

export function mountAppRunHeader(header, { fetch: request = globalThis.fetch, intervalMs = 1000, document: doc = globalThis.document } = {}) {
  if (!header || header.querySelector('[data-app-run-header]')) return () => {};
  // The same run control as each page's own: Stop and the app's status in one centred pill.
  const slot = doc.createElement('div');
  slot.className = 'ds-run-control'; slot.dataset.appRunHeader = 'control'; slot.dataset.panelRunControl = ''; slot.hidden = true;
  const button = doc.createElement('button');
  button.type = 'button'; setRunButtonLabel(button, 'Stop');
  const pause = doc.createElement('button');
  pause.type = 'button'; setPauseButton(pause);
  const chip = doc.createElement('span');
  chip.className = 'ds-run-status'; chip.setAttribute('role', 'status'); setRunStatus(chip, 'Ready');
  slot.append(button, pause, chip);
  header.append(slot);
  doc.dispatchEvent(new CustomEvent('ds-run-control-mounted'));

  let run = null, stopping = false, disposed = false, polling = false;
  const render = () => {
    const view = appRunPresentation(run);
    setRunControlTarget(slot, view ? JSON.stringify([run.projectId, run.startedMs]) : null, !!view && run.phase === 'running');
    doc.body.dataset.appRun = view ? 'active' : '';
    slot.hidden = !view;
    if (!view) return;
    setRunStatus(chip, view.status, view.name);
    button.dataset.tooltip = view.tooltip; button.setAttribute('aria-label', view.tooltip);
    button.disabled = stopping || view.disabled;
    setPauseButton(pause, { paused: view.paused, enabled: !stopping && view.pausable });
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
  pause.addEventListener('click', async () => {
    if (pause.disabled || !run) return;
    const want = !run.paused;
    run = { ...run, paused: want }; render();  // respond on the click; the next answer or poll corrects it
    try {
      const response = await request('/api/run/pause', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paused: want }) });
      if (response.ok) run = await response.json(); else run = { ...run, paused: !want };
    } catch { run = { ...run, paused: !want }; }
    finally { render(); }
  });
  const timer = setInterval(refresh, intervalMs);
  const onVisible = () => { if (doc.visibilityState === 'visible') void refresh(); };
  doc.addEventListener('visibilitychange', onVisible);
  void refresh();
  return () => { disposed = true; clearInterval(timer); doc.removeEventListener('visibilitychange', onVisible); slot.remove(); delete doc.body.dataset.appRun; };
}
