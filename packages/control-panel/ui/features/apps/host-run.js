// Apps page script: host-run.
import { rebuildNeeded, rebuildReason, restartReason } from '../console/status-bar.js';
import { runStatusTone } from '../../design-system/design-system.js';
import { appRunStatusLabel } from './app-run-header.js';
import { setRunControlTarget } from '../../shared/models/run-control-target.js';
import { setHeaderRunStatus as setRunStatus } from '../shell/run-status.js';
import { $, state } from './core.js';
import { servicesPending } from './loading.js';
import { action, activity, api, statusBar } from './api.js';
import { renderProjects } from './projects-list.js';
import { runPresetMenu } from './run-params.js';
import { selected, syncHandPresetBadges } from './detail.js';
import { renderStatsDock } from './debug.js';



// ---- host, run, jobs, packages ------------------------------------------------------------

/** The status bar's Rebuild: in its colour while the host, plugins or components need rebuilding, with the reason. */
export function renderHost() {
  const h = state.host;
  if (!h) return;
  const staleNeighbours = h.exists && h.staleHostPlugins?.length ? 'Old plugins next to the host' : '';
  // A pending component rebuild learnt from a project or a refused check shows here too, so closing its toast keeps Rebuild at hand.
  const host = servicesPending() && !h.componentsNeedRebuild ? { ...h, componentsNeedRebuild: true } : h;
  statusBar.set('rebuild', { needed: rebuildNeeded(host), reason: rebuildReason(host) || staleNeighbours });
}


/** Panel server code changed after this process started: the chip and the Restart dot say a restart loads it. */
export function renderPanelFreshness() {
  statusBar.set('restart', { needed: !!state.panel?.outdated, reason: restartReason(state.panel) });
}


/** The running app's bulb in the list: the same caption and colour as the header's run status (starting, running, stopping). */
export function runPhase() {
  const r = state.run;
  if (!r || r.phase === 'idle') return '';
  const tone = runStatusTone(appRunStatusLabel(r, state.status));
  return tone === 'live' ? 'running' : tone === 'paused' ? 'paused' : tone === 'stopping' ? 'stopping' : 'launching';
}

/** Updates the list bulb in place with the header status, so it never lags and its blink is not restarted by redraws. */
function syncRunDot() {
  const phase = runPhase(), dot = document.querySelector('#projects .run-dot:not(.plugin-issue)');
  if (!phase || !dot) { if (!!phase !== !!dot) renderProjects(); return; }
  if (!dot.classList.contains(phase)) { dot.className = `run-dot ${phase}`; dot.title = phase; dot.setAttribute('aria-label', phase); }
}


export function renderRun() {
  const r = state.run;
  const s = state.status;
  // The Run presets icon is unavailable while its app runs, and available again once it stops.
  runPresetMenu?.refresh();
  const running = r && r.phase !== 'idle';
  const project = selected();
  const pageError = running && !s?.pageFps && activity.runLines().findLast((line) => /\[page\]\s+Uncaught\b/.test(line));
  const warn = $('#run-warning');
  warn.hidden = !r?.warning;
  const stopButtons = (r?.foreign ?? []).map((f) => {
    const button = Object.assign(document.createElement('button'), { className: 'small', textContent: `Stop pid ${f.pid}` });
    button.dataset.foreign = String(f.pid);
    button.addEventListener('click', action(() => api('POST', '/api/run/stop-foreign', { pid: f.pid })));
    return [' ', button];
  }).flat();
  warn.replaceChildren(...(r?.warning ? [r.warning, ...stopButtons] : []));
  const note = $('#run-note');
  note.hidden = !pageError;
  note.textContent = pageError ? 'App error — see Logs.' : '';
  note.title = pageError || '';
  note.classList.toggle('app-error', !!pageError);
  // Debug (the running app's, else the selected app's profile) decides the tab's card with the warning and note above.
  activity.debug.render();
  // Shared lowercase lifecycle labels, worded like the Hands and Debug session chips.
  const runState = $('#run-state');
  // Keep the idle Ready caption and its reserved slot visible while state arrives.
  setRunControlTarget(runState?.closest('[data-panel-run-control]'), r?.projectId ? JSON.stringify([r.projectId, r.startedMs]) : null, r?.phase === 'running');
  if (runState) runState.hidden = false;
  if (runState) setRunStatus(runState, appRunStatusLabel(r, s));
  renderStatsDock(running ? s : null);
  syncRunDot();
  syncHandPresetBadges();
}

export function init() {

// The app error note opens the console's Logs on its errors.
$('#run-note').addEventListener('click', () => { if ($('#run-note').classList.contains('app-error')) activity.show('log', { levels: ['err'] }); });
}
