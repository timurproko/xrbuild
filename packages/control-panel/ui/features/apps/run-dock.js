// Apps page script: run-dock.
import { platformChoiceOf } from '../../shared/models/platform-choice.ts';
import { $, state } from './core.js';
import { renderStatsDock } from './debug.js';
import { choicesForSurface, headsetChoice, isHeadset, isPackagedHeadset, platformFlow, projectRunning, projectSurface, selected, slotChoice, startProjectRun } from './detail.js';
import { devMode, headsetRunBlocker, runBlocker, press, stopManagedRun, withAttempt } from './run-params.js';
import { api, updateRunDock } from './api.js';
import { headsetBlocker, headsetConnection, watchHeadset } from './headset-link.ts';
import { runHasFrames } from './app-run-header.js';
import { requiredBlocker } from '../../shared/models/required-items.ts';
import { requiredItemsOf, subscribeRequiredItems } from './required-items.ts';

// Polls the Quest only while a Headset Run is the choice.
let watchingHeadset = null;
// Play waits for what the app's libraries require (its voice models): it follows each new answer.
subscribeRequiredItems(() => { const q = selected(); if (q) syncRunDock(q); });
import { renderRun, runningApp } from './host-run.js';



// ---- run dock ------------------------------------------------------------------------------
// The project's Run / Stop, pinned in the top bar while its own button is scrolled away, so a
// run can be stopped (or started) from anywhere on the page. It mirrors the button and clicks it.


let warmKey = '', warmTimer, warmRequest = Promise.resolve(), warmBusy = false;
function steerHeadsetWarm(p, busy) {
  clearTimeout(warmTimer);
  // The pending UI state is painted before Play sends its request. Do not discard what Play is about to take.
  if (p && busy) { warmBusy = true; return; }
  if (p && warmBusy) warmKey = '';
  warmBusy = false;
  const body = p ? { projectId: p.id, connection: headsetConnection(), mode: p.canDev && (!p.entryExists || devMode(p)) ? 'dev' : 'built' } : { projectId: null };
  const key = JSON.stringify(body);
  if (key === warmKey || (!warmKey && !p)) return;
  const send = () => {
    warmKey = key;
    warmRequest = warmRequest.then(() => api('POST', '/api/headset/prepare', body)).catch(() => {});
  };
  if (p) warmTimer = setTimeout(send, 120); else send();
}

export function syncRunDock(p) {
  const dock = $('#run-dock');
  // While an app runs, the controls are that app's and act on it, whichever app, tab or nothing is selected.
  const runApp = runningApp();
  if (!p && !runApp) {
    steerHeadsetWarm(null, false);
    if (watchingHeadset) { watchingHeadset(); watchingHeadset = null; }
    state.runDockVisible = false;
    dock.hidden = true;
    renderStatsDock(null);
    return;
  }
  const m = p?.manifest, running = !!runApp;
  const pending = running && (state.run?.phase === 'starting' && !state.run.headset || state.run?.phase === 'stopping');
  const busy = !!state.run && state.run.phase !== 'idle';
  const frames = runHasFrames(state.run);
  // Invalid manifests still have a project card (and can still be stopped if already running), but no platforms.
  // A Build/Publish platform does not hide Start: it runs the Run tab's own choice.
  const displayChoices = m ? choicesForSurface(p, 'display') : [];
  const currentChoice = platformChoiceOf(m);
  const onRunChoice = displayChoices.includes(currentChoice) && !isPackagedHeadset(m);
  let runChoice = m ? currentChoice : null;
  if (m && projectSurface(p) !== 'display') {
    const storedRunChoice = slotChoice(p, 'display');
    runChoice = displayChoices.includes(storedRunChoice) ? storedRunChoice : (isPackagedHeadset(m) ? 'host:' : currentChoice);
  }
  const headsetRun = headsetChoice(runChoice), noQuest = headsetRun ? headsetBlocker() : null;
  if (headsetRun && !watchingHeadset) watchingHeadset = watchHeadset(() => { const q = selected(); if (q) syncRunDock(q); });
  else if (!headsetRun && watchingHeadset) { watchingHeadset(); watchingHeadset = null; }
  steerHeadsetWarm(headsetRun && m?.kind === 'app' ? p : null, busy);
  const runnable = m?.kind === 'app' && displayChoices.length > 0;
  const available = !onRunChoice || !isHeadset(m) || p.entryExists || !!m?.scripts?.build || (p.canDev && (!p.entryExists || devMode(p)));
  const blocker = running ? null : (headsetRun ? headsetRunBlocker(p) : runBlocker(p)) ?? requiredBlocker(requiredItemsOf(p.componentGroups?.some(group => group.required?.length) ? p.id : null), p);
  // Drawn from what the page before an Update knew (state.lastKnown), the run state and the app may have changed: the control
  // waits for the panel's answer.
  const title = state.lastKnown ? 'Refreshing' : running ? `Stop ${runApp.name}` : noQuest ?? blocker ?? 'Start';
  updateRunDock({ running, hidden: !running && !runnable, title,
    disabled: state.lastKnown || pending || (!running && (busy || !runnable || !available || !!noQuest || !!blocker)),
    paused: !!state.run?.paused, pauseEnabled: running && frames && !!state.run?.channelUrl });
  state.runDockVisible = true;
  dock.hidden = false;
  renderStatsDock(busy && (!state.run.headset || frames) ? state.status : null);
}

/** The header's run button: it stops a running app whichever app is selected, and otherwise starts the selected one. */
export async function pressHeaderRun(event) {
  const app = runningApp();
  if (!app || app.id === selected()?.id) return pressRunDock(event);
  if (!$('#run-dock button').disabled) return stopManagedRun();
}

export async function pressPauseDock() {
  const r = state.run;
  if (!runHasFrames(r) || !r.channelUrl) return;
  const show = () => { renderRun(); syncRunDock(selected()); };
  state.run = { ...r, paused: !r.paused }; show();  // respond on the click; the host confirms below
  try { state.run = await api('POST', '/api/run/pause', { paused: !r.paused }); }
  catch (error) { if (state.run?.startedMs === r.startedMs) state.run = { ...state.run, paused: r.paused }; show(); throw error; }
  show();
}

// A Play press is answered once. Its attempt (`press.current`) is set before the first await and lasts until its request ends or
// Stop retires it. The second click of a double click lands just after the run state turns Play into Stop; the browser marks it
// as the second of one gesture (`detail` above 1), and only that click after a Play is ignored. Any other click, a deliberate
// Stop or a Play after a refusal, acts, whatever the time since the last one.
let playGesture = false;

export async function pressRunDock(event) {
  const clickedAt = Date.now();
  const p = selected();
  if (!p || $('#run-dock button').disabled) return;
  const secondOfGesture = event?.detail > 1 && playGesture;
  if (!(event?.detail > 1)) playGesture = false;
  // The second click of the Play gesture is ignored whichever label the bar shows by then, a fast refusal included.
  if (secondOfGesture) return;
  if (projectRunning(p)) return stopManagedRun();
  if (press.current || p.manifest?.kind !== 'app') return;
  playGesture = true;
  await withAttempt(attempt => startFromDock(p, clickedAt, attempt));
}

function startFromDock(p, clickedAt, attempt) {
  // From Build or Publish the app runs what Run selects (its platform and preset), and the tab stays where it is: a pin
  // holds the tab while Run's platform saves and the run starts (platform-state.js decides whether one is needed). A
  // platform save still in progress (a choice just made) queues this one: the run reads the saved platform, so it starts
  // only when every save has landed.
  return platformFlow.runPress(p, () => {
    const current = selected();
    if (current?.id !== p.id || current.manifest?.kind !== 'app') return;
    return startProjectRun(current, clickedAt, attempt);
  });
}
