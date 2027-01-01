// The running app's status and Stop in the header of every page other than Apps, so an app can be stopped from anywhere.
import { setRunButtonLabel, setPauseButton, lifecycleStatusLabel } from '../../design-system/design-system.js';
import { setHeaderRunStatus as setRunStatus, ENTER_IN_HEADSET } from '../shell/run-status.js';
import { setRunControlTarget } from '../../design-system/run-control-target.ts';

/** Debug's background scene uses the same runner but belongs to the Debug page, which stops it on leave. */
export const DEBUG_RUN_ID = 'debug:background';

/** A native host (Desktop or a station platform) reports its page's frame rate; Browser and Headset previews report none. */
const reportsPageFrames = run => run?.platform === 'desktop' || run?.platform === 'station';

/**
 * The run status caption of a runner state, for the Apps page and this header alike so every page reads the same word.
 * A native run reads Launching until its page draws, even once its host process is up (phase running), and Running as
 * soon as the host reports the page's frame rate, which is what the fps meter shows. Headset reports when its page
 * loads, separately from XR.
 */
export function appRunStatusLabel(run, status = run?.status) {
  // The page lost its link, left immersive mode and the browser will not return it without a person: Running would say more than is true.
  if (run?.phase === 'running' && run.headset?.enterBlocked) return ENTER_IN_HEADSET;
  const launching = run?.phase === 'starting' || run?.phase === 'running' && reportsPageFrames(run);
  if (launching && status?.pageFps == null && !run.paused) return run.step || 'Launching';
  return lifecycleStatusLabel(run?.phase, { startedMs: run?.startedMs, pageFps: status?.pageFps, paused: run?.paused });
}

/** Frame-dependent controls must not confuse a loaded Headset page with an immersive draw. */
export const runHasFrames = run => run?.phase === 'running' && (!run.headset || run.headset.frameReady);

/** The header presentation of a runner state, or null when no app is running. */
export function appRunPresentation(run) {
  if (!run || run.phase === 'idle' || !run.projectId || run.projectId === DEBUG_RUN_ID) return null;
  const name = run.projectName || run.projectId;
  return {
    status: appRunStatusLabel(run),
    paused: !!run.paused,
    pausable: runHasFrames(run) && !!run.channelUrl,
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
    setRunControlTarget(slot, view ? JSON.stringify([run.projectId, run.startedMs]) : null, !!view && runHasFrames(run));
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
