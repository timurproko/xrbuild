// PC checks: the one script for checks that need the PC with the 3D display, hand tracker and cameras
// (docs/pc-checks.md). The installed-package check starts the selected executable directly, with no panel settings
// or development host involved. Panel checks restore the Run platform if they switched it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askObservation, collectAppearance, collectInputs, inputSteps } from './observations.mjs';
import { collectLive, liveFaults, liveResults } from './live.mjs';
import { headsetWaitProgress, headsetWaitText, LaunchEnded, launchHeadset, StartTimer } from './immersive.mjs';
import { movable } from './next.mjs';
import { switchHeadsetModes as switchModes } from './mode-check.mjs';
import { runHeadsetLane as runLane } from './mode-lane.mjs';
import { MODE_LANES, MODE_PARTS, matrixResults } from './mode-matrix.mjs';
import { debugRunValues, headsetCheckSource } from './headset-test-settings.mjs';
import { headsetWear } from './headset-wear.mjs';
import { gpuTraceLine, openGpuProfiler } from './gpu-profiler.mjs';
import { liveSwitchUnavailableReason, renderChosen, renderDrawn, renderFaults, renderGaps, renderPatch, renderResults, renderSetting } from './render-results.mjs';
import { dialogSettings } from './dialog-copy.mjs';
export { liveSwitchUnavailableReason, MODE_LANES, matrixResults, renderResults };
import { HEADSET_LAUNCH_PARTS, partsFor, platformsFor, prep, questReason, selectedParts, stepAt, underSteps } from './parts.mjs';
import { launchCheck } from './launch-steps.mjs';
import * as launchReadings from './launch-readings.mjs';
import { clock, logFileFor, RunLog, shownPath } from './run-log.mjs';
export { fileStamp, logFileFor, RunLog, shownPath } from './run-log.mjs';
import { followSubsteps } from './substeps.mjs';
import { context, execution } from './execution.mjs';
import { countDown, countedPause } from './waits.mjs';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { ENGINE_NAMES, parseTable, replayFaults, sweepRows, tensorrtGaps, tuneVerdicts } from './tune.mjs';
import { analyseTimeline, fmt, median, pct, timelineReading, timelineReport } from './timeline.mjs';
import { headsetPackageAdb, headsetPackageCheck } from './headset-package.mjs';
import { captureInstalledPackage } from './installed-package.mjs';
import { wakeCheck } from './wake.mjs';
import { connectionCheck, panelAdb } from './connection.mjs';
import { recordingsCheck } from './recordings-check.mjs';
import { eyesCheck } from './eyes-check.mjs';
import { isWakeEvidence } from './wake-evidence.mjs';
import { CAMERA_IMAGES, INPUT_VARIANTS, SETTLE_S, SHAKE_SYNC, SHAKE_VARIANTS, SMOOTHING, lowest, pacingSummary, phaseSummary, sampleTable, settledTimeline, signed,
  eyeWidthFaults, eyeWidthGaps, eyeWidthResults, inputsFaults, inputsGaps, inputsResults, presentGaps, presentResults, shakeResults, shakeSyncGap, RENDER_VARIANTS } from './summaries.mjs';
export { INPUT_VARIANTS, RENDER_VARIANTS, SHAKE_VARIANTS, eyeWidthResults, inputsResults, pacingSummary, presentReadings, presentResults, sampleTable, settledTimeline, shakeReadings, shakeResults } from './summaries.mjs';
export { WAKE_WAIT_S } from './wake.mjs';
export { ADB_MISSING, preparationFor, prerequisitesFor } from './parts.mjs';
export { headsetPackageIdentity } from './headset-package.mjs';
export { LIVE_LABELS, LIVE_SAVED_FIELDS, LIVE_STEPS } from './live.mjs';
export { APPEARANCE } from './observations.mjs'; export { VOICE_STEPS } from './voice-check.mjs';
export { analyseTimeline, drawnJitter, HAND_HOLD_MS, handLosses, jitterReadings, poseAges, poseJitter, queuedAhead, refreshRepeats, SPEED_BINS, timelineReport, wristResiduals, wristSteps } from './timeline.mjs';
export const SCRIPT_FOLDER = path.dirname(fileURLToPath(import.meta.url));
const DEV_PANEL_PORTS = [5181, 5192];
const PANEL_PORTS = [5180, ...DEV_PANEL_PORTS];
// Each Eye width is held this long: SETTLE_S for the page to apply it, then the 30 s of readings the comparison asks for.
const EYE_WIDTH_S = 40;
// Each Scene detail level is held this long, with the same settling and 30 s of readings.
const SCENE_S = 40;
// Each Hands preset is held this long, with the same settling and 30 s of readings.
const HAND_PRESET_S = 40;
// Each camera view state is held as long as the hands check records; its run's 60-second hand timeline ends meanwhile.
const CAMERA_VIEW_S = 60;
// A hand tracker's first start on TensorRT builds its models' engines for 1.5 to 4 minutes, and closing the app meanwhile
// throws that build away, so a check waits this long for hand tracking before it gives up.
export const HANDS_WAIT_S = 360;
// The host's hand timeline covers the first 60 s of a run, and a tracker with built engines runs about 6 s after the
// host starts. A timeline run whose hand tracking ran this long after the app started restarts once, so its timeline
// holds tracked hands for most of its 60 s, not for a few seconds at its end or none.
export const HANDS_LATE_S = 15;

// `seconds` is the default of --seconds for the checks that take it; `about` names the length the run will use.
// `debugOnly`: a check that needs a wearer's answers or a choice of steps, so only Debug Tests runs it.
export const CHECKS = [
  { id: 'hands', title: 'Hands', seconds: 60, about: s => `move a hand for ${s} s; records page and hand rates and the app logs`, minutes: 2 },
  { id: 'delay', title: 'Hand delay', about: () => '60-second hand timeline from camera to display', minutes: 2 },
  { id: 'sync', title: 'Sync render with tracking', about: () => 'on for 60 s, then off for 40 s, with the hand timeline', minutes: 3 },
  { id: 'record', title: 'Camera recording', seconds: 20, about: s => `records the cameras for ${s} s for bench:hands to replay; no app runs`, minutes: 2 },
  { id: 'eyewidth', title: 'Eye width Full and Panel', about: () => `Full for ${EYE_WIDTH_S} s, then Panel for ${EYE_WIDTH_S} s, then asks what you saw`, minutes: 3 },
  { id: 'turn', title: 'Turn wait', seconds: 20, about: s => `records the cameras for ${s} s, then replays them with the turn wait off and on`, minutes: 12 },
  { id: 'tune', title: 'Tracker tuning', seconds: 20, about: s => `records the cameras for ${s} s, then compares turn wait, fresh frames, second-hand search, depth sample and smoothing on TensorRT and CUDA`, minutes: 90 },
  { id: 'scene', title: 'Scene detail High, Medium and Low', about: () => `${SCENE_S} s at each level while you move a hand; the app restarts for each level`, minutes: 6 },
  { id: 'cameraview', title: 'Camera view off and on', about: () => `the hands check with the camera view off, then on, ${CAMERA_VIEW_S} s each; records tracking fps and each camera's frames a second`, minutes: 4 },
  { id: 'present', title: 'Present at the next refresh', about: () => 'Sync off with the option off, then on, 60 s each, with the hand timeline; compares the present path and the delay to the display', minutes: 4 },
  { id: 'headset', title: 'Headset by cable and Wi-Fi', seconds: 20, about: s => `starts a disposable Dev server copy on the Quest over cable and Wi-Fi, checking a reload and holding each run for ${s} s`, minutes: 5 },
  { id: 'shake', title: 'Hand shake by speed', about: () => '5 variants of the hand\'s path to the screen, 60 s each with the hand timeline: no layer with Sync off and on, and Smoothing at Prediction 0%, 50% and 100%', minutes: 8 },
  { id: 'handpresets', title: 'Hands presets', about: () => `the app with the first two Hands presets, ${HAND_PRESET_S} s each while you move a hand; the app restarts for each preset`, minutes: 3 },
  { id: 'render', title: 'Headset Render variants', headsetRenderComparison: true, seconds: 2, about: s => `starts a disposable Dev server copy on the Quest once per Render variant (Anti-aliasing, Render scale, Foveation), reads back what the session really uses and holds each for ${s} s, then changes Anti-aliasing and Render scale while one copy runs`, minutes: 13 },
  { id: 'wake', title: 'Play on a sleeping headset', seconds: 20, about: s => `lets the Quest fall asleep, presses Play over the cable without touching the headset, checks that Play wakes it and the app draws, then leaves the headset off for a timed wait with the app open and reports whether the run is still going; holds the run for ${s} s`, minutes: 15 },
  { id: 'headset-package', number: 16, title: 'Embedded Headset package', about: () => 'builds a UI Kit copy, opens it on Quest, checks the server after ten minutes and reopens with Wi-Fi off', minutes: 15 },
  { id: 'mode', number: 17, title: 'Headset VR and MR', seconds: 8, about: s => `starts in MR over cable with XR Build Dev and the Dev server, checks VR, then returns to MR; up to two minutes worn, with ${s} s per appearance`, minutes: 5 },
  { id: 'inputs', number: 18, title: 'Headset Hands and Controllers', seconds: 40, about: s => `starts a disposable Dev server copy on the Quest three times (Hands only, Controllers only, Both), holding each for ${s} s while you pick up and put down controllers and raise your hands, and logs which hands, controllers and only-tracked controllers the session reported`, minutes: 6 },
  { id: 'installed-package', number: 19, title: 'Installed Windows package', seconds: 60, about: s => `runs the installed executable, waits for hands, then records ${s} s and its fresh host log`, minutes: 7 },
  { id: 'recordings', number: 24, debugOnly: true, title: 'Recorder photo and Hands', minutes: 3, about: () => 'takes a photo of the running app and, where the app supports it, a short Hands recording while you move a hand; reads both back from the Recordings library and says what was stored' },
  { id: 'eyes', number: 25, debugOnly: true, title: 'Headset stereo photos', seconds: 5, about: () => `takes a Recordings photo in VR, MR and VR again on the Quest over the cable and over Wi-Fi (XR Build Dev, Dev server), says for each VR photo whether the eyes differ and which side its left-only magenta and right-only cyan box landed in, and whether the MR photo is the Quest's own picture with the room; up to five minutes worn`, minutes: 10 },
  { id: 'webxr-hands', number: 26, debugOnly: true, title: 'WebXR Hands recording', minutes: 15, about: () => 'records a short Hands take in the Browser (ending that run mid-take) and in MR and VR on the Quest over Cable and Wi-Fi, reads each back and logs a refused source with its reason; a lane this Quest cannot run is skipped and named' },
  { id: 'handlook', number: 20, title: 'Hand appearance', minutes: 6, about: () => 'compares hand appearance and touch in VR and MR' },
  { id: 'launch', number: 21, title: 'App launch', minutes: 2, about: () => 'opens and relaunches the selected app with fresh readiness checks; on Browser and Desktop it also stops it while it is launching, presses Play twice and tries each monitor, and records elevation, monitor, step times, the result and leftover processes' },
  { id: 'connection', number: 22, debugOnly: true, title: 'Quest connection by cable and Wi-Fi', minutes: 15, about: () => 'reads the Run badge, adb and the Quest\'s power every 3 s through idle, sleep, wake, Play and unplug on the cable, Play on a sleeping Quest over Wi-Fi, and Cable after Wi-Fi with the cable left in' },
  { id: 'voice-microphone', number: 27, debugOnly: true, title: 'Voice microphone in the headset', minutes: 5, about: () => 'starts a disposable Dev server copy of a Voice Assistant app on the Quest over the cable and asks what its status line says once the microphone is allowed, whether a spoken command reached the app and whether Push to talk works' },
  { id: 'pointer-input', number: 23, debugOnly: true, title: 'Live Pointer and Input', minutes: 10, about: () => 'starts a disposable Dev server copy on the Quest once per step (Realistic models, Live Pointer, Live Input), changes the Controller switch, Ray pointer\'s and Dot\'s Modes, the pointer\'s look and Input while it runs and asks what you see after each change' },
];
/** A check's number: its place in the list unless it names one, so a number another change holds is never reused. */
export const numberOf = (c, i) => c.number ?? i + 1;
function captureSeconds(check, part) {
  if (['turn','tune'].includes(check.id)) return part === 'capture' ? check.seconds : undefined;
  if (check.id === 'eyewidth') return part === 'visual' ? undefined : EYE_WIDTH_S;
  if (check.id === 'sync') return part === 'on' ? 60 : 40;
  if (check.id === 'headset-package') return part === 'ten-min' ? 600 : undefined;
  if (['wake', 'inputs', 'connection', 'pointer-input', 'voice-microphone'].includes(check.id)) return undefined; // Panel observations advance on wearer answers, not the CLI hold timer.
  return {scene:SCENE_S, handpresets:HAND_PRESET_S, cameraview:CAMERA_VIEW_S, delay:60, present:60, shake:60}[check.id] ?? check.seconds;
}
export const catalog = () => CHECKS.map((check, index) => ({ id: check.id, title: check.title, number: numberOf(check, index), parts: partsFor(check.id).map(part => ({...part, seconds:captureSeconds(check, part.id)})), platforms: platformsFor(check.id) }));
const secondsOf = (id, options) => options.seconds ?? CHECKS.find(c => c.id === id).seconds;

const wants = (options, part) => !options.part || options.part === 'all' || options.part === part;
function begin(options, part) {
  if (!wants(options, part)) return false;
  context().signal?.throwIfAborted();
  context().part?.(part);
  return true;
}
const sleep = ms => delay(ms, undefined, { signal: context().signal });
const ask = (question, choices, display) => askObservation(context(), question, choices, display);

// ---------------------------------------------------------------------------------------------------------------
// The local XR Build panel. These are the routes the panel's own Run, Stop and hand timeline download use.

async function api(port, method, route, body, timeoutMs = 120000) {
  const base = `http://127.0.0.1:${port}`;
  const headers = { accept: 'application/json' };
  // The panel refuses a write without a same-origin Origin header.
  if (method !== 'GET') { headers.origin = base; headers['content-type'] = 'application/json'; }
  if (context().sessionHeader) headers['x-xrb-check-session'] = context().sessionHeader;
  const res = await fetch(base + route, { redirect: 'error', method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!res.ok) throw Object.assign(new Error(`${method} ${route} answered ${res.status}: ${data && typeof data === 'object' && data.error ? data.error : String(text).slice(0, 300)}`), { status: res.status });
  if (method === 'POST' && /\/(run|headset-run|preview|package)$/.test(route) && Number.isSafeInteger(data?.id) && data.kind) context().jobs?.set(data.id, port);
  return data;
}
const appName = project => String(project.manifest?.name ?? project.name ?? '') || String(project.id);
const DEBUG_SESSION_ID = 'debug:background';

async function panelLocation(port) {
  const ping = await api(port, 'GET', '/api/ping', undefined, 3000);
  if (ping?.app !== 'ds-control-panel') return null;
  return { port, core: typeof ping.repo === 'string' ? ping.repo : null, workspace: typeof ping.workspace === 'string' ? ping.workspace : null, projectsRoot: typeof ping.projects === 'string' ? ping.projects : null };
}

async function findHeadsetPackagePanel(port) {
  // Installed and development panels both list UI Kit. A name match alone cannot authorize a build in either workspace.
  const checkout = path.resolve(SCRIPT_FOLDER, '../..');
  const candidates = await Promise.all((port ? [port] : DEV_PANEL_PORTS).map(p => panelLocation(p).catch(() => null)));
  const panels = candidates.filter(p => p && path.isAbsolute(p.workspace ?? '') &&
    (port || (p.core && path.isAbsolute(p.core) && path.relative(checkout, p.core) === '')));
  if (!panels.length) throw new Error(port
    ? `No XR Build panel with a workspace answers on port ${port}. Open the intended panel and rerun the test.`
    : `No development panel from this checkout answers on port ${DEV_PANEL_PORTS.join(' or ')}. Open XR Build Dev, then rerun the test.`);
  if (panels.length > 1) throw new Error(`Development panels answer on ports ${panels.map(p => p.port).join(' and ')}. Close the one you do not want, then rerun the test.`);
  const panel = panels[0];
  const { projects = [] } = await api(panel.port, 'GET', '/api/projects');
  const project = projects.find(p => p.id === 'bundled:ui-kit');
  if (!project) throw new Error(`The panel on port ${panel.port} does not list the bundled UI Kit. Open the intended XR Build Dev panel and rerun the test.`);
  return { ...panel, project, label: appName(project) };
}

/** The app to run when --app names none: the one XR Build is running now, else the one it ran last. */
async function currentApp(port, projects) {
  const state = await api(port, 'GET', '/api/run/state');
  const running = state.phase !== 'idle' ? state.projectId : null;
  for (const [id, why] of [[running, 'the app XR Build is running'], [state.last?.projectId, 'the app XR Build ran last']]) {
    const project = id && id !== DEBUG_SESSION_ID ? projects.find(p => p.id === id) : undefined;
    if (project) return { project, label: appName(project), why };
  }
  return { project: null, label: null, why: null };
}

/**
 * The first panel that has the named app. Without a name, the first panel and its current app; without `needApp`
 * (a camera recording), the first panel alone.
 */
async function scanPanels(ports, app, needApp) {
  const seen = [];
  for (const port of ports) {
    try {
      const where = await panelLocation(port);
      if (!where) continue;
      if (!needApp) return { ...where, project: null, label: null, projects: [] };
      const projects = (await api(port, 'GET', '/api/projects')).projects ?? [];
      if (app === null) return { ...where, projects, ...await currentApp(port, projects) };
      seen.push(`port ${port}: ${projects.map(appName).filter(Boolean).join(', ') || 'no apps'}`);
      const want = app.toLowerCase();
      const project = projects.find(p => p.id === app) ?? (context().ownedOnly ? null : projects.find(p => appName(p).toLowerCase() === want) ?? projects.find(p => String(p.id).toLowerCase().split('/').pop() === want));
      if (project) return { ...where, projects, project, label: appName(project), why: null };
    } catch { /* nothing, or not a panel, answers on this port */ }
  }
  return { seen };
}

/** Finds the panel that has the app; opens XR Build when no panel answers, unless --port named one panel. */
async function findPanel(ports, app, log, { open, needApp }) {
  let found = await scanPanels(ports, app, needApp);
  if (found.port) return found;
  if (found.seen.length) throw new Error(`No app named ${app}. Apps found: ${found.seen.join('; ')}. Add --app <name> to choose one.`);
  // The Start menu shortcut opens the panel on its own port, never on the one --port named.
  if (!open) throw new Error(`No XR Build panel answers on port ${ports.join(', ')}. Open that panel, then run this again.`);
  const startMenu = dir => dir && path.join(dir, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'XR Build.lnk');
  const shortcut = [startMenu(process.env.APPDATA), startMenu(process.env.ProgramData), path.join(os.homedir(), 'Desktop', 'XR Build.lnk')]
    .find(file => file && fs.existsSync(file));
  if (!shortcut) throw new Error('XR Build is not open and its Start menu shortcut was not found. Open XR Build, then run this again.');
  log.say(`[${clock()}] XR Build is not open; opening it with its Start menu shortcut.`);
  spawn('explorer.exe', [shortcut], { detached: true, stdio: 'ignore' }).unref();
  for (let i = 0; i < 90; i++) {
    await sleep(2000);
    found = await scanPanels(ports, app, needApp);
    if (found.port) return found;
    if (found.seen.length) throw new Error(`No app named ${app}. Apps found: ${found.seen.join('; ')}. Add --app <name> to choose one.`);
  }
  throw new Error('XR Build did not open within 3 minutes. Open it, then run this again.');
}

/** The commit the panel's core folder is on, so the log says which XR Build ran. */
async function coreVersion(core) {
  if (!core) return 'unknown';
  try {
    return (await promisify(execFile)('git', ['-C', core, 'log', '-1', '--format=%h %cs %s'], { encoding: 'utf8', timeout: 10000, windowsHide: true })).stdout.trim() || 'unknown';
  } catch { return 'unknown (Git did not answer)'; }
}

// ---------------------------------------------------------------------------------------------------------------
// One run of the app: start it, hold phases while sampling its status, close it and collect its logs.

const HAND_STOPS = { 'needs-setup': 'needs setup', failed: 'failed' };
const PLATFORM_NAMES = { desktop: 'Desktop', headset: 'Headset', browser: 'Browser' };
const platformName = platform => PLATFORM_NAMES[platform] ?? String(platform);

/**
 * What a check does with the hand tracking a run's status reports: measure ('ready'), wait ('wait') or stop ('stop'),
 * with the words to show. The host's handState is off without a hand input; handText is the tracker's latest status
 * line, which panels from before it leave out. A missing camera is waited for, as the tracker itself waits for it.
 */
export function handReadiness(status) {
  const state = status?.handState, text = status?.handText || null;
  if (state === undefined || state === 'running') return { kind: 'ready', text: text ?? 'running' };
  if (state === 'off') return { kind: 'ready', text: 'This run has no hand input, so its hand rates stay at zero.' };
  if (state === 'starting' || state === 'device-missing') return { kind: 'wait', text: text ?? (state === 'starting' ? 'starting' : 'a camera is missing') };
  return { kind: 'stop', text: `Hand tracking ${HAND_STOPS[state] ?? state}: ${text ?? 'the tracker gave no reason'}. The check needs a tracked hand: run it again once hands work when you run the app in XR Build.` };
}

export function switchHeadsetModes(run, document, mode, seconds, step, lane, next = null) {
  return switchModes(run, document, mode, seconds, step, lane, next, { api, sleep, context });
}

export class AppRun {
  constructor({ port, project, label, workspace }, log) {
    this.port = port; this.project = project; this.label = label; this.workspace = workspace; this.log = log;
    this.id = project ? String(project.id).split('/').map(encodeURIComponent).join('/') : null;
    this.started = false;
    this.startedMs = null;
    this.epoch = null;
    this.first = null;
    this.timeline = { id: null, phase: null };
    // While the check runs the app on Desktop in place of its saved Run platform: that platform and the slot revision the
    // switch saved, which tells a later choice in the panel from the check's own.
    this.platformSwitch = null;
    // While the check runs the app with a Hands preset of its own: the saved Run values it replaced, and the preset it chose.
    this.handSwitch = null;
  }

  note(text) { this.log.say(`[${clock()}] ${text}`); }
  // A launch shows as many wait stages as the panel's run state passes through, so a wait is said without a step number and the steps keep to the check's total.
  waiting(text, progress) { context().instruction?.(text, undefined, progress?.display, progress?.stage); this.note(text); }
  showHeadsetWait(text, progress, offHead) {
    if (['manual-enter', 'immersive-frame'].includes(progress.stage) && this.wear) {
      if (offHead) return this.waiting('Leave the headset off. Waiting for the app.', { display: 'Leave the headset off', stage: 'launch' });
      this.wear.begin();
    }
    this.waiting(text, progress);
  }
  state() { return api(this.port, 'GET', '/api/run/state'); }

  async stopAny() {
    const state = await this.state();
    if (state.phase === 'idle') return;
    if (context().ownedOnly && (!this.started || state.projectId !== this.project?.id || this.startedMs !== state.startedMs)) throw new Error('Another app is running. Stop it before running this check.');
    this.note(state.projectId === this.project?.id ? `${this.label} is already running; closing it so the check starts with a fresh run.` : `Closing ${state.projectName ?? state.projectId}, which XR Build is running.`);
    await this.stopRun();
  }

  /** Asks the panel to stop the app it runs and waits up to 30 s for it to close. */
  async stopRun() {
    if (context().ownedOnly) {
      const state = await this.state();
      if (state.phase === 'idle' || !this.started || state.projectId !== this.project?.id) return;
      await api(this.port, 'POST', '/api/run/stop-owned', { projectId: this.project.id, startedMs: this.startedMs ?? state.startedMs });
    } else await api(this.port, 'POST', '/api/run/stop', {});
    for (let i = 0; i < 60; i++) { if ((await this.state()).phase === 'idle') return; await sleep(500); }
    throw new Error('Could not close the owned app within 30 seconds.');
  }

  /**
   * Starts the app with its saved Run settings and returns once its hand tracking runs. With the hand timeline, a run
   * whose hand tracking ran late starts once more: a TensorRT build it waited for is kept, so the tracker runs at once.
   * `launch`: host launch options for this run only, `{ syncRender, presentNextRefresh }` (the panel passes them to the host).
   */
  async start({ handTimeline, launch }, again = false) {
    this.timeline = { id: null, phase: null };
    await this.stopAny();
    let view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    if (view.platform !== 'desktop') view = await this.runOnDesktop(view);
    const body = { receipt: view.receipt, ...(handTimeline ? { handTimeline: true } : {}), ...(launch ?? {}) };
    const started = await api(this.port, 'POST', `/api/projects/${this.id}/run`, body, 600000).catch(error => {
      if (launch && /presentNextRefresh|syncRender/.test(error.message)) throw new Error('This XR Build cannot start the app with the present option yet. Use Update in the panel menu, then run this again.');
      throw handTimeline && /handTimeline/.test(error.message) ? new Error('This XR Build has no hand timeline yet. Use Update in the panel menu, then run this again.') : error;
    });
    this.started = true;
    const jobId = started && typeof started.id === 'number' && started.kind ? started.id : null;
    const begun = Date.now();
    let last = '', state;
    for (;;) {
      if (Date.now() - begun > 20 * 60000) throw new Error(`${this.label} did not start within 20 minutes.`);
      state = await this.state();
      if (state.phase === 'running' && state.projectId === this.project.id && state.status) break;
      let job = null;
      if (jobId && state.phase === 'idle') {
        job = await api(this.port, 'GET', `/api/jobs/${jobId}`).catch(() => null);
        if (job && ['failed', 'cancelled'].includes(job.state)) throw new Error(`The panel could not start ${this.label}: ${job.error ?? job.state}. ${(job.lines ?? []).slice(-3).join(' | ')}`);
      }
      const line = job && job.state !== 'done' ? `Preparing ${this.label} (it builds first if it needs to)` : `${this.label} is ${state.phase}`;
      if (line !== last) { this.log.progress(line, true); last = line; }
      if (state.phase === 'idle' && (!jobId || job?.state === 'done') && Date.now() - begun > 20000) throw new Error(`${this.label} stopped before it ran. ${(state.last?.lines ?? []).slice(-5).join(' | ')}`);
      await sleep(1000);
    }
    this.log.clearProgress();
    this.startedMs = state.startedMs ?? null;
    this.epoch = state.capture?.epoch ?? null;
    this.first = state.status;
    const s = this.first;
    this.note(`${this.label} is running: ${s.stereo ? '3D' : '2D'}, ${s.eyeW}x${s.eyeH} per eye, page limit ${s.pageFpsCap ?? '-'} fps.`);
    this.note(`Its saved Sync render with tracking: ${s.frameGovernor === undefined ? 'not switchable in this run' : s.frameGovernor ? 'On' : 'Off'}, Render ${s.frameGovernorMinFps ?? '-'}, Tracking ${s.frameGovernorTargetHz ?? '-'}, Rate step ${s.frameGovernorStepFps ?? '-'}.`);
    await this.waitForHands();
    // The panel's start time is the timeline's clock: the host starts its 60 s as the panel starts it.
    const late = this.startedMs === null ? 0 : Math.floor((Date.now() - this.startedMs) / 1000);
    if (handTimeline && late >= HANDS_LATE_S && !again) {
      this.note(`Restarting ${this.label} once: its hand tracking ran ${late} s after it started, and the 60-second hand timeline counts from the start.`);
      await this.stopRun();
      await this.start({ handTimeline, launch }, true);
    }
  }

  /**
   * Switches the app's Run platform to Desktop, as choosing Desktop under Run > Platform in the panel does, and returns
   * the Run settings with Desktop's receipt. The panel runs only a Desktop app natively, and the person is never asked to
   * switch a setting for a check; restorePlatform puts the platform back when the check ends.
   */
  async runOnDesktop(view, target = 'desktop') {
    const from = platformName(view.platform), to = platformName(target);
    let saved;
    try {
      saved = await api(this.port, 'PUT', `/api/projects/${this.id}/active-run-slot`, { platform: target, revision: view.slotRevision });
    } catch (error) {
      throw new Error(`${this.label}'s Run platform is ${from}, and XR Build did not let the check switch it to ${to} (${error.message}). Set it to ${to} in the panel, then run this again.`);
    }
    this.platformSwitch = { platform: view.platform, revision: saved.revision };
    this.note(target === 'headset' ? `Switched the disposable app from ${from} to ${to}.` : `${this.label}'s Run platform is ${from}. The check runs it on ${to} and puts ${from} back when it ends.`);
    const now = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    if (now.platform !== target) throw new Error(`${this.label}'s Run platform is ${platformName(now.platform)} after the check switched it to ${to}. Set it to ${to} in the panel, then run this again.`);
    return now;
  }

  async runOnHeadset(connection, seconds, source, afterStart = () => {}, options = {}) {
    await this.stopAny();
    let view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    if (view.platform !== 'headset') view = await this.runOnDesktop(view, 'headset');
    const device = await api(this.port, 'GET', `/api/headset/device?connection=${connection}`);
    // `waiting`: a remembered Wi-Fi Quest that does not answer yet; only Play waits for it, so the check lets Play try.
    if (device.problem || device.setup || !device.quest && !(options.waiting && device.waiting)) throw new Error(questReason(device, `No Quest is ready over ${connection}`));
    this.note(`Quest for ${connection}: ${device.quest ? `${device.quest.name} (${device.quest.transport})` : 'the remembered Quest, not answering yet'}. ${options.beforeStart ? 'Leave the headset asleep: Play wakes it.' : 'Leave the headset off until asked.'}`);
    await options.beforeStart?.();
    context().signal?.throwIfAborted();
    const previous = options.evidence ? await this.state() : null;
    let runStartedMs;
    const belongsToAttempt = state => state.projectId === this.project.id && Number.isFinite(state.startedMs)
      && !(previous?.projectId === state.projectId && previous.startedMs === state.startedMs)
      && (runStartedMs === undefined || state.startedMs === runStartedMs);
    this.started = true;
    // `options.drawn` replaces a waiting text the moment the app draws, as freshImmersion's `wait.drawn` does.
    if (!options.drawn) throw new TypeError('A headset launch needs the text the dialog shows once its app draws.');
    // A caller that waits around this launch (Wake) passes its own, so one Next press cuts short every wait of the step.
    const next = options.next ?? movable(context().advance, context().signal);
    const result = { connection, quest: device.quest, lines: [], afterStop: [], lane: null, ended: null, movedOn: false };
    try {
      // XR Build Dev answers this request only at the first frame, so the waits below read the run while it is open.
      let started = null, startFailure = null;
      api(this.port, 'POST', `/api/projects/${this.id}/headset-run`, { receipt: view.receipt, mode: 'dev', connection }, 600000).then(answer => { started = answer; }, error => { startFailure = error; });
      let jobId = null;
      // A reload of an earlier Run, or of this Run before the edit, must never count as the draw that followed the edit.
      const waitForDraw = async (previousDocument, duration) => {
        const timer = previousDocument === null ? new StartTimer() : null;
        let outcome = 'ended before the first drawn frame';
        try { return await watch.call(this); } finally { if (timer) this.log.record(timer.line(connection, outcome)); }
        async function watch() {
          const deadline = Date.now() + duration;
          let shown = '', prompted = false;
          do {
            if (next.moved()) { outcome = 'moved on before the first drawn frame'; return null; }
            if (startFailure) throw startFailure;
            if (started) jobId = typeof started.id === 'number' && started.kind ? started.id : null;
            // Answered before the read: a launch that answered while the read was in flight may not be in what the read saw.
            const answered = !!started;
            const { state } = await api(this.port, 'GET', '/api/run');
            const queued = !!jobId && state.phase === 'idle', text = headsetWaitText(state, this, queued);
            timer?.see(state, this, queued);
            const manual = state.projectId === this.project.id && state.phase !== 'idle' && state.headset?.stage === 'enter' && !state.headset.automatic;
            if ((previousDocument === null || manual) && text !== shown) {
              shown = text;
              const { display, stage } = headsetWaitProgress(state, this, queued);
              this.showHeadsetWait(text, { display, stage }, options.offHead);
            }
            if (manual && !prompted) { prompted = true; this.note('Press Enter in Meta Browser on the headset to continue the check.'); }
            if (state.projectId === this.project.id && (!options.evidence || belongsToAttempt(state))) {
              if (options.evidence) this.startedMs = runStartedMs = state.startedMs;
              const { frameReady, frameDocument, automatic } = state.headset ?? {};
              if (state.phase === 'running' && frameReady && frameDocument && frameDocument !== previousDocument && (previousDocument === null || state.startedMs === runStartedMs)) {
                if (previousDocument === null) this.startedMs = runStartedMs = state.startedMs;
                if (shown) context().instruction?.(options.drawn, undefined, options.drawn);
                outcome = 'drawn';
                return { document: frameDocument, runtime: automatic === true };
              }
            }
            if (state.phase === 'idle' && jobId) {
              const job = await api(this.port, 'GET', `/api/jobs/${jobId}`);
              if (['failed', 'cancelled'].includes(job.state)) throw new LaunchEnded(job.error ?? state.warning ?? job.state);
            } else if (state.phase === 'idle' && answered) throw new LaunchEnded(state.warning || `Dev server did not confirm an immersive draw${previousDocument ? ' in a new document after reload' : ''} over ${connection}.`);
            await sleep(250);
          } while (Date.now() < deadline || !started && !startFailure);
          throw new Error(`Dev server did not confirm an immersive draw${previousDocument ? ' in a new document after reload' : ''} over ${connection}.`);
        }
      };
      const first = await waitForDraw(null, 600000);
      if (!first) { result.movedOn = true; return result; }
      const lane = draw => draw.runtime ? 'XR Build Dev' : 'Meta Browser';
      result.lane = lane(first);
      this.note(`Panel confirmed the first immersive draw over ${connection} (${lane(first)}). Check that the app is visible.`);
      context().reading?.({label:'Initial draw',lane:lane(first),document:first.document});
      await afterStart(next);
      if (options.reload === false) {
        result.movedOn = await countedPause(seconds, 'Stopping the app.', ms => next.pause(ms));
        const kept = await this.state();
        if (kept.phase !== 'running' || kept.projectId !== this.project.id || kept.startedMs !== runStartedMs) {
          if (!options.tolerateEnd) throw new Error(`The Quest run ended over ${connection} (${kept.phase}).`);
          result.ended = kept.phase;
        }
        return result;
      }
      // The reload must follow the test's own edit. A reload that began earlier (for example during the unplug wait) may
      // still be under way, so edit only once this Run shows a drawn document, and take that one as the baseline.
      if (next.moved()) { result.movedOn = true; return result; }
      let baseline;
      for (const settled = Date.now() + 20000; ; await sleep(250)) {
        const { state } = await api(this.port, 'GET', '/api/run');
        const { frameReady, frameDocument } = state.headset ?? {};
        if (state.projectId === this.project.id && state.phase === 'running' && state.startedMs === runStartedMs && frameReady && frameDocument) { baseline = frameDocument; break; }
        if (Date.now() > settled) throw new Error(`The app was still reloading over ${connection}, so the check did not edit its source.`);
      }
      fs.appendFileSync(source, `
<!-- PC check ${connection} full reload -->
`);
      const reload = await waitForDraw(baseline, 45000);
      if (!reload) { result.movedOn = true; return result; }
      context().reading?.({label:'Reload',lane:lane(reload),document:reload.document});
      this.note(`Panel confirmed a fresh immersive draw after the source edit over ${connection} (${lane(reload)}). Check that the app is visible again.`);
      result.movedOn = await countedPause(seconds, 'Stopping the app.', ms => next.pause(ms));
      const after = await this.state();
      if (after.phase !== 'running' || after.projectId !== this.project.id) throw new Error(`The Quest run ended over ${connection} (${after.phase}).`);
      return result;
    } finally {
      if (result.movedOn) context().reading?.({ label: result.lane ? 'Reload' : 'Initial draw', lane: result.lane, movedOn: true });
      if (!options.next) next.end();
      // Stop can itself hand back the sensor. Only this launch's snapshot taken before Stop can qualify the wake.
      const snapshot = options.evidence ? await api(this.port, 'GET', '/api/run') : null;
      const active = snapshot?.state ?? await this.state();
      if (snapshot && !belongsToAttempt(active)) this.started = false;
      if (snapshot && this.started) {
        this.startedMs = runStartedMs = active.startedMs;
        result.lines = snapshot.log.filter(isWakeEvidence);
      }
      if (this.started && active.projectId === this.project.id && active.phase !== 'idle') await this.stopRun();
      const { state, log } = await api(this.port, 'GET', '/api/run');
      if (options.evidence) {
        if (this.started && belongsToAttempt(state)) result.afterStop = log.filter(line => isWakeEvidence(line) && !snapshot.log.includes(line));
        options.evidence(result);
      }
      if (!snapshot || this.started && belongsToAttempt(state))
        for (const line of log.filter(line => line.startsWith('[panel]'))) this.log.record(`${connection}: ${line}`);
      if (state.phase !== 'idle') throw new Error(`The ${connection} check did not leave the panel idle.`);
      this.started = false;
      this.note(`Stop left the panel idle after ${connection}. Check that the headset left XR.`);
    }
  }

  /** `profiler`: a GpuProfiler (gpu-profiler.mjs) traced once per Foveation step, after its readback and before its hold. */
  async runHeadsetRender(render, live = [], seconds, step, { profiler = null } = {}) {
    await this.stopAny();
    let view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    if (view.platform !== 'headset') view = await this.runOnDesktop(view, 'headset');
    await api(this.port, 'PUT', `/api/projects/${this.id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision, values: { ...view.values, render } });
    view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    const device = await api(this.port, 'GET', '/api/headset/device?connection=cable');
    if (device.problem || device.setup || !device.quest) throw new Error(questReason(device, 'No Quest is ready over the cable'));
    this.started = true;
    const next = movable(context().advance, context().signal);
    const readback = async () => {
      const reading = (await api(this.port, 'GET', `/api/projects/${this.id}/runtime-settings`))?.renderingBaseline?.foveation?.readback;
      return reading?.layer === 'projection' || reading?.layer === 'base' ? reading : null;
    };
    try {
      const { head } = await launchHeadset(this, { receipt: view.receipt, mode: 'dev', connection: 'cable' }, api, sleep, undefined, { moved: next.moved, drawn: renderSetting(render) });
      if (!head) { context().reading?.({ label: 'Rendering', movedOn: true }); return { before: null, after: [], movedOn: true }; }
      const read = async () => {
        const {state} = await api(this.port,'GET','/api/run');
        if (state.startedMs !== this.startedMs || state.projectId !== this.project.id || state.headset?.frameDocument !== head.frameDocument || !state.headset.frameReady) throw new Error('The rendered document changed before readback.');
        return readback();
      };
      await countedPause(seconds, 'Reading the rendering.', ms => next.pause(ms));
      let before;
      for (let i=0;i<20 && !(before=await read()) && !next.moved();i++) await next.pause(500);
      if (!before && !next.moved()) throw new Error('No active-layer readback from the fresh immersive session.');
      const gpu = [];
      const trace = async label => {
        if (!profiler || next.moved()) return;
        const traced = await profiler.trace();
        gpu.push(traced ? { step: label, ...traced } : null);
        this.note(`${label}: ${traced ? gpuTraceLine(traced) : `no GPU trace (${profiler.reason})`}`);
      };
      if (before && typeof render.foveation === 'number') await trace(`Foveation ${render.foveation}`);
      const after = [];
      let previous = before;
      for (const change of live) {
        // A change is judged against the readback before it; once moved on without one, the rest is missing, not measured.
        if (next.moved() || !before) { after.push(null); continue; }
        const patch = renderPatch(change);
        step(renderSetting(patch));
        await this.setRendering(patch);
        let observed = null;
        // A return to 0 with no report for the preceding choice could still be the startup report.
        if (previous && !renderChosen(previous, patch)) {
          for (let i = 0; i < 20; i++) {
            const reading = await read();
            if (renderChosen(reading, patch)) {
              observed = reading;
              if (renderDrawn(reading, patch)) break;
            }
            if (await next.pause(500)) break;
          }
        }
        if (observed && typeof patch.foveation === 'number') await trace(`Foveation ${patch.foveation}`);
        await countedPause(seconds, change === live.at(-1) ? 'Stopping the app.' : 'Changing the next setting.', ms => next.pause(ms));
        after.push(observed);
        previous = observed;
      }
      context().reading?.({label:'Rendering',document:head.frameDocument,lane:head.automatic ? 'XR Build Dev':'Meta Browser',before,after,...(gpu.length ? { gpu } : {}),...(next.moved() ? { movedOn: true } : {})});
      return { before, after, ...(gpu.length ? { gpu } : {}), ...(next.moved() ? { movedOn: true } : {}) };
    } finally {
      next.end();
      const active = await this.state();
      if (active.projectId === this.project.id && active.phase !== 'idle') await this.stopRun();
      this.started = false;
    }
  }

  /** One lane of the Headset VR and MR matrix (mode-lane.mjs); `native` holds a page that keeps VR native instead of switching. */
  runHeadsetLane(lane, seconds, step, options = {}) { return runLane(this, lane, seconds, step, { api, launchHeadset, sleep, movable, context, ...options }); }

  /**
   * One Input choice on the Quest, by itself: the disposable app saves the ticks (`inputs`, the Display > Input list; null keeps
   * both), starts over the cable, and for `seconds` the panel's reading of what the page's session reported is polled twice a
   * second. Resolves to every distinct reading in the order first seen, and the lane.
   */
  async runHeadsetInputs(inputs, seconds) {
    await this.stopAny();
    let view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    if (view.platform !== 'headset') view = await this.runOnDesktop(view, 'headset');
    const { inputs: _saved, ...general } = view.values.general ?? {};
    await api(this.port, 'PUT', `/api/projects/${this.id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision, values: { ...view.values, general: inputs ? { ...general, inputs } : general } });
    view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    const device = await api(this.port, 'GET', '/api/headset/device?connection=cable');
    if (device.problem || device.setup || !device.quest) throw new Error(questReason(device, 'No Quest is ready over the cable'));
    this.started = true;
    try {
      await api(this.port, 'POST', `/api/projects/${this.id}/headset-run`, { receipt: view.receipt, mode: 'dev', connection: 'cable' }, 600000);
      let drawn = null, prompted = false;
      for (const deadline = Date.now() + 240000; Date.now() < deadline && !drawn; await sleep(500)) {
        const { state } = await api(this.port, 'GET', '/api/run');
        if (state.projectId !== this.project.id) continue;
        if (state.phase === 'running' && state.headset?.frameReady) drawn = state.headset;
        else if (!prompted && state.headset?.stage === 'enter' && !state.headset.automatic) { prompted = true; this.waiting('Press Enter in Meta Browser on the headset to continue.', headsetWaitProgress(state, this)); }
      }
      if (!drawn) throw new Error('The app did not draw an immersive frame in 240 s.');
      const seen = [];
      let running = true;
      countDown(seconds, 'Stopping the app.');
      for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(500)) {
        const { state } = await api(this.port, 'GET', '/api/run');
        running = state.projectId === this.project.id && state.phase === 'running';
        const now = state.projectId === this.project.id ? state.headset?.inputs : null;
        if (now && !seen.some(r => r.hands === now.hands && r.controllers === now.controllers && r.tracked === now.tracked)) seen.push({ hands: now.hands, controllers: now.controllers, tracked: now.tracked });
      }
      return { lane: drawn.automatic ? 'XR Build Dev' : 'Meta Browser', seen, stillRunning: running };
    } finally {
      const active = await this.state();
      if (active.projectId === this.project.id && active.phase !== 'idle') await this.stopRun();
      this.started = false;
    }
  }

  /**
   * Saves a Hands preset as the app's own for the next start, on Desktop where hands run, and keeps the values it replaced for
   * restoreHandPreset. Nothing else of the app's Run values changes.
   */
  async chooseHandPreset(preset) {
    let view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    if (view.platform !== 'desktop') view = await this.runOnDesktop(view);
    if (!this.handSwitch) this.handSwitch = { values: structuredClone(view.values ?? {}) };
    this.handSwitch.chosen = preset.id;
    await api(this.port, 'PUT', `/api/projects/${this.id}/portable-run`, { action: 'write', platform: 'desktop', revision: view.workingRevision, values: { ...view.values, hands: { presetId: preset.id } } });
    this.note(`${this.label} will start with the Hands preset ${preset.name}.`);
  }

  /** Puts back the Run values chooseHandPreset replaced, unless a Hands preset was chosen in the panel meanwhile, which stays. */
  async restoreHandPreset(timeoutMs) {
    const was = this.handSwitch;
    if (!was) return;
    this.handSwitch = null;
    try {
      const view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`, undefined, timeoutMs);
      if (view.platform !== 'desktop' || view.values?.hands?.presetId !== was.chosen) { this.note(`The Hands preset of ${this.label} was changed in the panel during the check, so the check left it as chosen.`); return; }
      await api(this.port, 'PUT', `/api/projects/${this.id}/portable-run`, { action: 'write', platform: 'desktop', revision: view.workingRevision, values: was.values }, timeoutMs);
      this.note(`Put ${this.label}'s Hands preset back.`);
    } catch (error) {
      this.note(`The check could not put ${this.label}'s Hands preset back (${error.message}). Choose it again in the panel under Hands.`);
    }
  }

  /**
   * Puts back the Run platform runOnDesktop switched, unless someone chose a platform in the panel meanwhile, which stays.
   * Resolves to the line the window should end with when the person has to put it back, else null.
   */
  async restorePlatform(timeoutMs) {
    await this.restoreHandPreset(timeoutMs);
    const was = this.platformSwitch;
    if (!was) return null;
    this.platformSwitch = null;
    const name = platformName(was.platform), route = `/api/projects/${this.id}/active-run-slot`;
    try {
      await api(this.port, 'PUT', route, { platform: was.platform, revision: was.revision }, timeoutMs);
      this.note(`Put ${this.label}'s Run platform back to ${name}.`);
      return null;
    } catch (error) {
      // The panel refuses a save over a revision other than its own: the platform was chosen again since the switch.
      const chosen = error.status === 409 ? await api(this.port, 'GET', route, undefined, timeoutMs).catch(() => null) : null;
      if (chosen) {
        this.note(`${this.label}'s Run platform was changed in the panel during the check, so the check left it at ${platformName(chosen.platform)}.`);
        return null;
      }
      const line = `The check could not put ${this.label}'s Run platform back to ${name} (${error.message}). Set it to ${name} in the panel.`;
      this.note(line);
      return line;
    }
  }

  /**
   * Waits for the app's hand tracking to run, saying each new status the tracker gives meanwhile (a TensorRT first start
   * says how long its build takes). Throws when the tracker reports a failure, the app stops or HANDS_WAIT_S pass. The
   * app keeps running throughout: closing it would throw away a TensorRT build.
   */
  async waitForHands() {
    const begun = Date.now(), count = countDown(HANDS_WAIT_S, 'Hand tracking did not start. Stopping.', { upTo: true });
    let said = null, kept = -10;
    for (;;) {
      const state = await this.state();
      if (state.phase !== 'running' || state.projectId !== this.project.id) throw new Error(`${this.label} stopped while its hand tracking was starting. ${(state.last?.lines ?? []).slice(-5).join(' | ')}`);
      const s = state.status ?? {}, hands = handReadiness(s), waited = Math.floor((Date.now() - begun) / 1000);
      if (hands.kind === 'stop') throw new Error(hands.text);
      if (hands.kind === 'ready') {
        this.log.clearProgress(); count.end();
        this.note(s.handState === 'off' ? hands.text : `Hand tracking runs${waited ? ` after ${waited} s` : ''}: ${hands.text}`);
        return;
      }
      if (waited >= HANDS_WAIT_S) throw new Error(`Hand tracking did not start within ${HANDS_WAIT_S / 60} minutes. Its last status: ${hands.text}`);
      // The tracker repeats its preparing status with the seconds so far: say it again only when its words change.
      const words = hands.text.replace(/\d+/g, '#');
      if (words !== said) { said = words; this.note(`Waiting for hand tracking: ${hands.text}`); }
      const keep = waited >= kept + 10;
      if (keep) kept = waited - (waited % 10);
      this.log.progress(`Waiting for hand tracking: ${waited} s, at most ${HANDS_WAIT_S} s`, keep);
      await sleep(1000);
    }
  }

  /** Holds one phase for `seconds`, sampling page fps and hand rate every second, with a countdown on screen. */
  async hold(name, seconds) {
    const samples = [], begun = Date.now();
    let kept = -10, nudged = false;
    countDown(seconds, 'Saving this phase.');
    while (Date.now() - begun < seconds * 1000) {
      const state = await this.state();
      if (state.phase !== 'running' || state.projectId !== this.project.id || context().ownedOnly && state.startedMs !== this.startedMs) throw new Error(`${this.label} stopped during "${name}". ${(state.last?.lines ?? []).slice(-5).join(' | ')}`);
      const t = state.handTimeline;
      if (t && t.projectId === this.project.id) { this.timeline.id = t.id; this.timeline.phase = t.phase; }
      const elapsed = Math.floor((Date.now() - begun) / 1000), s = state.status ?? {};
      samples.push({ t: elapsed, pageFps: s.pageFps ?? null, frameMs: s.frameMs ?? null, handsHz: s.handsHz ?? null, hands: s.hands ?? null, handState: s.handState ?? '', handText: s.handState === 'running' ? null : s.handText ?? null, eyeW: s.eyeW ?? null, eyeH: s.eyeH ?? null });
      const line = `${name}: ${elapsed} of ${seconds} s | page ${fmt(s.pageFps)} fps | hands ${fmt(s.handsHz)} fps | ${s.hands ?? 0} hand(s) seen`;
      const keep = elapsed >= kept + 10;
      if (keep) kept = elapsed - (elapsed % 10);
      this.log.progress(line, keep);
      if (!nudged && elapsed >= 10 && !samples.some(x => x.hands > 0)) {
        const tracking = s.handState === undefined || s.handState === 'running';
        this.log.say(`[${clock()}] No hand seen yet. ${tracking ? 'Hold one hand in front of the cameras and keep it moving.' : `Hand tracking is ${s.handState}: ${s.handText ?? 'the tracker gave no reason'}.`}`);
        nudged = true;
      }
      await sleep(1000);
    }
    this.log.endProgress();
    return { name, samples, beganMs: begun };
  }

  /**
   * Changes Render settings for this run only, as the panel's Render tab does while an app runs: the panel drops the
   * change when the run ends and never saves it.
   */
  async setRendering(rendering) {
    return api(this.port, 'PUT', `/api/projects/${this.id}/runtime-settings`, { run: this.startedMs, rendering });
  }

  /** Changes App settings for this run only, as the panel's App tab does while an app runs; the panel never saves it. */
  async setAppSettings(appSettings) {
    return api(this.port, 'PUT', `/api/projects/${this.id}/runtime-settings`, { run: this.startedMs, appSettings });
  }

  /**
   * One eye's width on the page and the width the display's window shows, as the running page reported them; null when
   * the page has not said within `seconds` (a host or app runtime from before Eye width).
   */
  async eyeWidthReport(seconds) {
    for (let i = 0; ; i++) {
      const report = (await api(this.port, 'GET', `/api/projects/${this.id}/runtime-settings`))?.renderingBaseline?.eyeWidth;
      if (report && Number.isInteger(report.page) && Number.isInteger(report.shown)) return { page: report.page, shown: report.shown };
      if (i >= seconds) return null;
      await sleep(1000);
    }
  }

  /**
   * Switches the camera view for this run only: the host streams the cameras' images, as it does while a Debug Cameras
   * card shows them, or stops. Resolves to the panel's run state.
   */
  async setCameraView(on) {
    return api(this.port, 'POST', '/api/run/cameras', { enabled: on });
  }

  async setSync(body) {
    if (!this.epoch) throw new Error('This run has no capture epoch, so Sync render with tracking cannot be switched.');
    return api(this.port, 'POST', '/api/run/frame-governor', { projectId: this.project.id, runEpoch: this.epoch, ...body });
  }

  /**
   * Sets the running app's skeleton layers for this run only, through the panel's run-bound Hands settings that the Hands
   * page edits while an app runs: nothing is saved and the next start begins from the saved layers again. `smoothing`
   * null turns every layer off; else Smoothing runs alone with those values (the other settings at their defaults).
   * Resolves once the app has taken the layers.
   */
  async setHandLayers(smoothing) {
    const stale = 'This XR Build cannot set hand layers for one run. Use Update in the panel menu, then run this again.';
    const runtime = await api(this.port, 'GET', '/api/hands/runtime').catch(() => { throw new Error(stale); });
    const presetId = runtime?.presetId;
    if (typeof presetId !== 'string' || !presetId.startsWith('run:')) throw new Error(`XR Build gave ${this.label} no run-only hand settings (${presetId ?? 'none'}), so the check cannot set its layers. ${stale}`);
    const route = `/api/hands/correction?presetId=${encodeURIComponent(presetId)}`;
    const view = await api(this.port, 'GET', route);
    if (smoothing && !view.plugins.some(p => p.owner === SMOOTHING.owner && p.id === SMOOTHING.id && p.available)) throw new Error('Smoothing is not available in this XR Build. Use Update, then Rebuild in the panel, and run this again.');
    let revision = view.revision;
    // The panel refuses a save while it prepares hands; that passes within seconds.
    const save = async body => {
      for (let attempt = 0; ; attempt++) {
        try { return await api(this.port, 'PUT', '/api/hands/correction', { presetId, registryRevision: view.registryRevision, revision, ...body }); }
        catch (error) { if (error.status !== 409 || attempt >= 10 || !/Wait for Hands preparation/.test(error.message)) throw error; await sleep(1000); }
      }
    };
    const wanted = smoothing ? SMOOTHING : null;
    for (const layer of view.choice.layers) {
      if (!layer.enabled || (wanted && layer.key.owner === wanted.owner && layer.key.id === wanted.id)) continue;
      revision = (await save({ selected: layer.key, layer: layer.key, enabled: false, values: {} })).revision;
    }
    let delivery = null;
    if (wanted) delivery = (await save({ selected: wanted, layer: wanted, enabled: true, values: smoothing })).delivery;
    else delivery = (await api(this.port, 'GET', route)).delivery;
    for (let i = 0; delivery && delivery.phase !== 'Ready'; i++) {
      if (delivery.phase === 'Failed') throw new Error(`${this.label} did not take the hand layers: ${delivery.reason || 'the panel gave no reason'}.`);
      if (i >= 30) throw new Error(`${this.label} had not taken the hand layers after 30 s (${delivery.phase}).`);
      await sleep(1000);
      delivery = (await api(this.port, 'GET', route)).delivery;
    }
  }

  /**
   * Waits for the 60-second hand timeline of this run to finish and returns it; null when there is none or it did not open.
   * Every check that reads a timeline reports it as a Hand timeline reading, so a missing or broken export reaches the outcome.
   */
  async timelineTrace() {
    for (let i = 0; i < 30 && this.timeline.phase === 'capturing'; i++) {
      await sleep(1000);
      const t = (await this.state()).handTimeline;
      if (t && t.projectId === this.project.id) { this.timeline.id = t.id; this.timeline.phase = t.phase; }
    }
    const trace = this.timeline.phase !== 'ready' ? null
      : await api(this.port, 'GET', `/api/projects/${this.id}/hand-timeline/${this.timeline.id}`).catch(error => { this.timeline.error = error.message; return null; });
    context().reading?.(timelineReading(this.timeline, trace));
    return trace;
  }

  /** Waits for the hand timeline and saves it beside the log. */
  async saveTimeline(file) {
    const trace = await this.timelineTrace();
    if (!trace) return null;
    fs.writeFileSync(file, JSON.stringify({ meta: { app: this.label, savedAt: new Date().toISOString(), host: this.first }, ...trace }));
    return trace;
  }

  /** Closes the app if this run started it, then reads its panel log lines and its host.log. */
  async close() {
    let panelLines = [];
    if (this.started) {
      try { panelLines = ((await api(this.port, 'GET', '/api/run')).log ?? []).filter(line => line.startsWith('[panel]')); } catch { panelLines = []; }
    }
    if (this.started) {
      try { await this.stopRun(); } catch (error) { if (context().ownedOnly) throw error; this.note(`Could not close ${this.label}: ${error.message}`); }
    }
    // Before this run started the app, host.log still holds an earlier run.
    return { panelLines, hostLines: this.started ? await readHostLog(this.workspace, this.project?.id) : null };
  }
}

/**
 * The host's log of its last run; the host keeps it open while it runs. The panel writes it to
 * <workspace>\logs\apps\<app id>\host.log (the id with \ / : * ? " < > | cut to -, as the panel does); a panel from before
 * that kept it in %LOCALAPPDATA%\XRBuild\logs.
 */
export async function readHostLog(workspace, projectId) {
  const name = String(projectId ?? '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^\.+|[. ]+$/g, '').slice(0, 80) || 'app';
  const legacy = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'XRBuild', 'logs', 'host.log');
  for (const file of [...(workspace ? [path.join(workspace, 'logs', 'apps', name, 'host.log')] : []), legacy]) {
    for (let i = 0; i < 20; i++) {
      try { return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean); }
      catch (error) { if (error.code === 'ENOENT') break; await sleep(500); }
    }
  }
  return null;
}


// ---------------------------------------------------------------------------------------------------------------
// The checks. Each one starts the app, holds its phases and returns the lines of its Results section.
// docs/pc-checks.md says how to add one.

const MOVE = 'Sit in front of the display and keep one hand moving in front of the cameras, at medium to fast speed.';

// How long an unattended run waits for the cable to be unplugged, and a person at the window.
const UNPLUG_WAIT_S = 120, UNPLUG_ASKED_S = 30;
async function withRelaunch(run, launch) {
  try { return await launch(); }
  catch (error) {
    const {recover,signal,jobs} = context();
    if (!recover || signal?.aborted || !(error instanceof LaunchEnded) && !/did not (draw|confirm|become ready)|without an immersive frame|did not report a fresh|manual entry did not/i.test(error.message)) throw error;
    for (const [id,port] of jobs) {
      const job = await api(port,'GET',`/api/jobs/${id}`);
      if (['queued','running'].includes(job.state)) throw error;
    }
    if (run.started) { await run.stopRun(); run.started = false; }
    if ((await run.state()).phase !== 'idle' || !await recover(error.message, signal)) throw error;
    signal?.throwIfAborted();
    return launch();
  }
}
const observationIO = (run, step) => ({ step, api, sleep, ask, signal: context().signal, advance: () => context().advance?.(), relaunch: action=>withRelaunch(run, action), reading: value => {
  run.log.record(JSON.stringify(value)); context().reading?.(value);
} });
const RUNNERS = {
  wake: (run, options, step) => wakeCheck(run, secondsOf('wake', options), { ...observationIO(run, step), answer: context().answer ? ask : null }),
  connection: (run, options, step) => connectionCheck(run, { ...observationIO(run, step), begin: part => begin(options, part), instruction: (text, display, wait) => context().instruction?.(text, undefined, display, undefined, wait), countdown: (...count) => context().countdown?.(...count), signal: context().signal }),
  async 'headset-package'(run, options, step) {
    return headsetPackageCheck(run, step, api, sleep, { advance: () => context().advance?.(), signal: context().signal, reading:context().reading, watchPackage:context().watchPackage, begin: part => begin(options, part), wants: part => wants(options, part), answer: context().answer ? ask : null });
  },
  async 'pointer-input'(run, options, step) {
    const rows = [];
    for (const part of selectedParts('pointer-input', options.part)) {
      begin(options, part.id);
      step(`${part.name}: starting ${run.label} on the Quest over the cable. Keep both controllers near you.`);
      rows.push(...(await collectLive(run, part.id, observationIO(run, step))).map(row => ({ ...row, part: part.id })));
    }
    return { phases: [], results: liveResults(rows), faults: selectedParts('pointer-input', options.part).flatMap(part => liveFaults(rows.filter(row => row.part === part.id)).map(text => ({ part: part.id, text }))) };
  },
  'voice-microphone': async (run, options, step) => (await import('./voice-check.mjs')).voiceMicrophoneCheck(run, step, observationIO(run, step), () => begin(options, 'headset')),
  recordings: (run, options, step) => recordingsCheck(run, { step, api, sleep, move: MOVE, reading: context().reading }),
  eyes: (run, options, step) => eyesCheck(run, options, { step, api, begin, withRelaunch, seconds: secondsOf('eyes', options) }),
  'webxr-hands': async (run, options, step) => (await import('./webxr-hands-check.mjs')).webxrHandsCheck(run, options, { step, api, sleep, begin, withRelaunch, move: MOVE, reading: context().reading, launchBrowser: () => RUNNERS.launch(run, { ...options, platform: 'browser', part: 'open' }, step) }),
  async handlook(run, options, step) {
    const { presets } = await api(run.port, 'GET', '/api/hands/presets');
    const results = [], missing = [];
    for (const part of selectedParts('handlook', options.part)) {
      begin(options, part.id);
      const result = await collectAppearance(run, part, presets, observationIO(run, step), Math.min(12, options.seconds ?? 12));
      if (result.metaHands === false) missing.push({ part: part.id, text: `${part.id.toUpperCase()}: the Meta hands were not seen, so nothing was compared.` });
      results.push(JSON.stringify(result));
    }
    return { results, missing };
  },
  async launch(run, options, step) {
    const platform = options.platform ?? 'desktop';
    if (platform !== 'headset') return launchCheck(run, options, { api, sleep, ask, begin, step, context, withRelaunch, movable, parts: selectedParts('launch', options.part) }, { ...launchReadings, ...context().launchReadings });
    let previous = null;
    // Next ends this launch's wait for the app, so the step goes on with what the app had shown by then.
    const launch = async () => {
      const next = movable(context().advance, context().signal);
      try { return await open(next); } finally { next.end(); }
    };
    const open = async next => {
      await run.stopAny();
      let view = await api(run.port, 'GET', `/api/projects/${run.id}/portable-run`);
      if (view.platform !== platform) view = await run.runOnDesktop(view, platform);
      const route = platform === 'headset' ? 'headset-run' : platform === 'browser' ? 'preview' : 'run';
      const request = { receipt: view.receipt, mode: run.project.manifest?.scripts?.dev ? 'dev' : 'built', ...(platform === 'headset' ? { connection: 'cable' } : {}), ...(platform !== 'desktop' ? { token: randomUUID() } : {}) };
      if (platform === 'headset') {
        run.started = true; run.startedMs = null;
        const { head } = await launchHeadset(run, request, api, sleep, previous, { moved: next.moved, drawn: 'App open' });
        if (head) previous = head.frameDocument;
      } else {
        const job = await api(run.port, 'POST', `/api/projects/${run.id}/${route}`, request, 600000);
        run.started = true; run.startedMs = null;
        const deadline = Date.now() + 240000;
        for (;;) {
          const state = await run.state();
          if (state.projectId === run.project.id && state.phase === 'running' && state.startedMs && state.startedMs !== previous && (platform === 'browser' || state.status?.pageFps > 0)) {
            run.startedMs = previous = state.startedMs; break;
          }
          if (job?.id && state.phase === 'idle') {
            const status = await api(run.port, 'GET', `/api/jobs/${job.id}`);
            if (['failed','cancelled'].includes(status.state)) throw new Error(status.error || status.state);
          }
          if (Date.now() > deadline) throw new Error('The selected app did not become ready.');
          if (await next.pause(500)) break;
        }
        if (platform === 'browser' && await ask('Is the newly opened app visible and drawing?', ['Visible','Not visible','Could not tell']) !== 'Visible') throw new Error('The new browser view was not confirmed.');
      }
      return next.moved();
    };
    const results = [];
    for (const part of selectedParts('launch', options.part).filter(part => HEADSET_LAUNCH_PARTS.includes(part.id))) {
      if (part.id === 'reopen') {
        if (!run.started) { step('Preparing an owned launch to relaunch.'); await launch(); }
        await run.stopRun(); run.started = false;
      }
      begin(options, part.id); step(`${part.name} on ${platform}.`);
      const moved = await withRelaunch(run, launch);
      context().reading?.({label:part.id === 'open'?'Open':'Relaunch',document:String(previous),...(moved ? { movedOn: true } : {})});
      results.push(moved ? `${part.name}: moved on by the person before the new ${platform} run was confirmed.` : `${part.name}: confirmed a new ${platform} run.`);
    }
    return { results };
  },
  async headset(run, options, step) {
    const seconds = Math.min(2, secondsOf('headset', options)), results = [];
    if (begin(options, 'cable')) {
    const cable = await withRelaunch(run, () => run.runOnHeadset('cable', seconds, run.headsetSource, () => step('checking immersive entry and a full reload over the cable.'), { drawn: 'Connection: Cable' }));
    results.push(cable.movedOn ? `Cable: ${cable.quest.name} moved on by the person before startup, reload and Stop were all confirmed.` : `Cable: ${cable.quest.name} confirmed startup, reload and Stop.`);
    }
    if (!begin(options, 'wifi')) return { results };
    step('starting Dev server on the Wi-Fi link while the USB cable is still connected.');
    const wifi = await withRelaunch(run, () => run.runOnHeadset('wifi', seconds, run.headsetSource, async next => {
      step('unplug the USB cable from the Quest. Leave the headset on the same Wi-Fi as this PC.');
      if (context().answer) {
        await ask('Unplug the cable, then continue.', ['Continue']);
      } else run.note(`Unattended run: waiting up to ${UNPLUG_WAIT_S} s for the cable to be unplugged.`);
      const waited = Date.now(), limit = (context().answer ? UNPLUG_ASKED_S : UNPLUG_WAIT_S) * 1000;
      const count = countDown(limit / 1000, 'Still on the cable. Stopping.', { upTo: true, show: wait => context().instruction?.('Checking the cable is out', undefined, 'Checking the cable is out', undefined, wait) });
      for (;;) {
        const usb = await api(run.port, 'GET', '/api/headset/device?connection=cable');
        if (!usb.quest || usb.quest.transport !== 'usb') break;
        if (Date.now() - waited > limit) throw new Error('The Quest is still on the cable. Unplug it, then run this again.');
        if (await next.pause(2000)) return count.end();
      }
      count.end(); step('checking a full immersive reload over Wi-Fi with the cable unplugged.');
    }, { drawn: 'Connection: Wi-Fi' }));
    results.push(wifi.movedOn ? `Wi-Fi: ${wifi.quest.name} moved on by the person before startup, reload without the cable and Stop were all confirmed.` : `Wi-Fi: ${wifi.quest.name} confirmed startup, reload without the cable and Stop.`);
    return { phases: [], results };
  },

  async hands(run, options, step) {
    step(`starting ${run.label} with its saved settings. The first start after an update can take a few minutes.`);
    await run.start({ handTimeline: false });
    const seconds = secondsOf('hands', options);
    step(`recording for ${seconds} seconds. ${MOVE}`);
    const phase = await run.hold('Hands', seconds);
    return { phases: [phase], results: [phaseSummary(phase)] };
  },

  async delay(run, options, step) {
    step(`starting ${run.label} with the hand timeline. The first start after an update can take a few minutes.`);
    await run.start({ handTimeline: true });
    step(`recording the hand timeline for 60 seconds. ${MOVE}`);
    const phase = await run.hold('Delay', 62);
    const results = [phaseSummary(phase), ''];
    const file = options.logFile.replace(/\.txt$/, '-hand-timeline.json');
    const trace = await run.saveTimeline(file);
    results.push(...(trace ? [timelineReport(analyseTimeline(trace), run.label), `Timeline export: ${path.basename(file)}`] : [`No hand timeline export (${run.timeline.phase ?? 'none started'}). Update XR Build, then run this again.`]));
    return { phases: [phase], results, files: trace ? [file] : [] };
  },

  async sync(run, options, step) {
    step(`starting ${run.label} with the hand timeline. The first start after an update can take a few minutes.`);
    await run.start({ handTimeline: true });
    const s = run.first;
    if (options.part === 'off') {
      begin(options, 'off');
      step('Sync render with tracking off. Keep one hand moving.', undefined, dialogSettings(['Sync render with tracking', false]));
      await run.setSync({ enabled: false });
      const phase = await run.hold('Sync OFF', 40);
      return { phases: [phase], results: [phaseSummary(phase)] };
    }
    begin(options, 'on');
    const switchable = s.frameGovernor !== undefined && typeof s.frameGovernorMinFps === 'number';
    // Without the switch both steps keep the saved setting, which the host does not report: neither is a reading of its Sync.
    const missing = switchable ? [] : ['on', 'off'].map(part => ({ part, text: 'Sync render with tracking not switchable.' }));
    const tuning = options.render !== null
      ? { frameGovernorMinFps: options.render, frameGovernorTargetHz: options.tracking, frameGovernorStepFps: options.step }
      : { frameGovernorMinFps: s.frameGovernorMinFps, frameGovernorTargetHz: s.frameGovernorTargetHz, frameGovernorStepFps: s.frameGovernorStepFps };
    step(`Sync render with tracking ON (Render ${tuning.frameGovernorMinFps ?? '-'}, Tracking ${tuning.frameGovernorTargetHz ?? '-'}, Rate step ${tuning.frameGovernorStepFps ?? '-'}) for 60 seconds. ${MOVE}`, undefined, dialogSettings(['Sync render with tracking', true]));
    if (switchable) { await run.setSync({ enabled: true }); if (options.render !== null) await run.setSync({ tuning }); }
    else run.note('This XR Build cannot switch Sync render with tracking during a run, so this step keeps the saved setting.');
    const on = await run.hold('Sync ON', 60);
    if (options.part === 'on') {
      const file = options.logFile.replace(/\.txt$/, '-hand-timeline.json');
      const trace = await run.saveTimeline(file);
      return { phases: [on], results: [phaseSummary(on), trace ? timelineReport(analyseTimeline(trace), run.label) : 'No timeline reading.'], files: trace ? [file] : [], missing };
    }
    begin(options, 'off');
    step('Sync render with tracking OFF for 40 seconds. Keep moving the hand.', undefined, dialogSettings(['Sync render with tracking', false]));
    let off = null;
    if (switchable) { await run.setSync({ enabled: false }); off = await run.hold('Sync OFF', 40); }
    else run.note('Skipped: Sync render with tracking cannot be switched in this run.');
    const phases = [on, off].filter(Boolean);
    const results = [`Status samples after ${SETTLE_S} s settling (median, lowest):`, ...phases.map(phaseSummary), ''];
    const file = options.logFile.replace(/\.txt$/, '-hand-timeline.json');
    const trace = await run.saveTimeline(file);
    results.push('Hand delay, from the 60-second hand timeline (during Sync ON):');
    results.push(...(trace ? [timelineReport(analyseTimeline(trace), run.label), `Timeline export: ${path.basename(file)}`] : [`No hand timeline export (${run.timeline.phase ?? 'none started'}). Update XR Build, then run this again.`]));
    return { phases, results, files: trace ? [file] : [], missing };
  },

  // Both variants start with Sync render with tracking off, which is where the option acts, and differ in the option alone.
  async present(run, options, step) {
    const variants = [];
    for (const [name, label, presentNextRefresh] of [['off', 'Option OFF', false], ['on', 'Option ON', true]]) {
      if (!begin(options, name)) continue;
      step(`starting ${run.label} with Sync render with tracking off and the present option ${name}. The first start after an update can take a few minutes.`);
      await run.start({ handTimeline: true, launch: { syncRender: false, presentNextRefresh } });
      if (run.first.frameGovernor !== false) run.note('The host reports Sync render with tracking on; the option does nothing then, so this run will say it was not tested.');
      step(`recording the hand timeline for 60 seconds with the option ${name}. ${MOVE}`, undefined, dialogSettings(['Present at the next refresh', presentNextRefresh]));
      const phase = await run.hold(label, options.holdSeconds ?? 62);
      const file = options.logFile.replace(/\.txt$/, `-${name}-hand-timeline.json`);
      const trace = await run.saveTimeline(file);
      const logs = await run.close();
      const host = (logs.hostLines ?? []).filter(line => /\[host\] present(ation mode)? /.test(line));
      variants.push({ name, phase, file: trace ? file : null, trace, host, sync: run.first.frameGovernor !== false, optionSeen: host.some(line => /\[host\] present at the next display refresh/.test(line)) });
      run.log.record('');
      if (!context().ownedOnly) run.log.record(`host.log of the run with the option ${name}, present lines: ${host.join(' | ') || 'none'}`);
    }
    for (const v of variants) v.analysis = v.trace ? analyseTimeline(settledTimeline(v.trace)) : null;
    const [off, on] = variants;
    const results = [];
    for (const v of variants) results.push(v.analysis ? timelineReport(v.analysis, `${run.label}, option ${v.name}, after ${SETTLE_S} s`) : `Option ${v.name}: no hand timeline export. Update XR Build, then run this again.`, '');
    if (off.analysis && on?.analysis) results.push(...presentResults({ off, on }));
    else if (variants.length === 2) results.push('Verdict: Not tested: a hand timeline export is missing.');
    return { phases: variants.map(v => v.phase), results, files: variants.map(v => v.file).filter(Boolean), missing: presentGaps(variants).map(text => ({ part: /^Option (off|on):/.exec(text)?.[1] ?? null, text })) };
  },

  async render(run, options, step) {
    const seconds = Math.min(2, secondsOf('render', options)), variants = [];
    // Meta's GPU profiler reads the Quest over the cable during each Foveation lane; without one the lanes still run on the readback.
    const { profiler, reason } = RENDER_VARIANTS.some(v => v.lane && wants(options, partsFor('render')[RENDER_VARIANTS.indexOf(v)].id)) ? await openGpuProfiler(await panelAdb(run.workspace)) : {};
    if (reason) run.note(`GPU profiler unavailable: ${reason}.`);
    const original = fs.readFileSync(run.headsetSource, 'utf8');
    try {
      for (const variant of RENDER_VARIANTS) {
        if (!begin(options, partsFor('render')[RENDER_VARIANTS.indexOf(variant)].id)) continue;
        step(`${variant.name}: starting ${run.label} on the Quest over the cable.`);
        // Test-only page marker: the runtime makes the projection layer without a depth format (three.js keeps its own depth).
        if (variant.noDepth) fs.appendFileSync(run.headsetSource, '<meta name="app-xr-no-depth" content="on">');
        try { variants.push({ ...variant, ...await withRelaunch(run, () => run.runHeadsetRender(variant.render, variant.live, seconds, step, { profiler: variant.lane ? profiler ?? null : null })) }); }
        finally { fs.writeFileSync(run.headsetSource, original); }
      }
    } finally { await profiler?.finish(); }
    return { phases: [], results: renderResults(variants), faults: underSteps(variants, v => stepAt('render', RENDER_VARIANTS, v), renderFaults), missing: underSteps(variants, v => stepAt('render', RENDER_VARIANTS, v), renderGaps) };
  },

  async mode(run, options, step) {
    const lane = MODE_PARTS[0];
    begin(options, lane.id);
    step(`${lane.name}: starting ${run.label}. Leave the headset off until asked.`);
    const original = fs.readFileSync(run.headsetSource, 'utf8');
    fs.appendFileSync(run.headsetSource, '<meta name="app-xr-frame-times" content="on">');
    try {
      const row = await withRelaunch(run, () => run.runHeadsetLane(lane, Math.min(8, secondsOf('mode', options)), step, {
        measure: true,
        ready: context().answer ? async () => await ask('Put on the headset. Can you see the room?', ['Yes', 'No', 'Could not tell']) === 'Yes' : null,
        finish: context().answer ? () => ask('Did VR show the app background, and is the room visible again in MR?', ['Yes, both', 'The room was missing in MR', "The app's background was missing in VR", 'Could not tell'], { question: 'Did VR show the app and MR show the room again?' }) : null,
      }));
      if (row.skipped) context().reading?.({ label: 'Output', skipped: true, link: lane.connection, server: lane.server });
      const missing = row.skipped ? [{ part: lane.id, text: row.skipped }] : row.measured ? [] : [{ part: null, text: row.gap ? `Frame times missing: ${row.gap}.` : 'Frame times missing.' }];
      return { phases: [], results: matrixResults([row]), missing };
    } finally { fs.writeFileSync(run.headsetSource, original); }
  },

  // Each choice starts the app again, so the ticks of one never reach the next.
  async inputs(run, options, step) {
    const seconds = secondsOf('inputs', options), variants = [];
    for (const variant of INPUT_VARIANTS) {
      if (!begin(options, partsFor('inputs')[INPUT_VARIANTS.indexOf(variant)].id)) continue;
      step(`${variant.name}: starting ${run.label} on the Quest over the cable. ${variant.cue}`);
      if (context().answer) {
        const rows = await collectInputs(run, variant, observationIO(run, step));
        variants.push({ ...variant, reading: { lane: rows[0]?.lane, stillRunning: true, seen: rows } });
        continue;
      }
      variants.push({ ...variant, reading: await run.runHeadsetInputs(variant.inputs, seconds) });
    }
    return { phases: [], results: inputsResults(variants), faults: underSteps(variants, v => stepAt('inputs', INPUT_VARIANTS, v), inputsFaults), missing: underSteps(variants, v => stepAt('inputs', INPUT_VARIANTS, v), inputsGaps) };
  },

  async shake(run, options, step) {
    const readings = [];
    for (const variant of SHAKE_VARIANTS) {
      if (!begin(options, variant.file)) continue;
      step(`starting ${run.label}: ${variant.title}. The first start after an update can take a few minutes.`);
      await run.start({ handTimeline: true, launch: { syncRender: variant.sync } });
      let s = run.first;
      if (variant.sync) {
        await run.setSync({ tuning: SHAKE_SYNC });
        s = (await run.state()).status ?? {};
        run.note(`Sync render with tracking for this run: ${s.frameGovernor ? 'On' : 'Off'}, Render ${s.frameGovernorMinFps ?? '-'}, Tracking ${s.frameGovernorTargetHz ?? '-'}, Rate step ${s.frameGovernorStepFps ?? '-'}.`);
      } else if (run.first.frameGovernor !== false) run.note('The host reports Sync render with tracking on for a run that should have it off; read this variant with that in mind.');
      await run.setHandLayers(variant.layer);
      run.note(variant.layer ? `Hand layers for this run: Smoothing alone, Prediction ${variant.layer.prediction}%, its other settings at their defaults.` : 'Hand layers for this run: none.');
      step(`recording the hand timeline for 60 seconds: ${variant.title}. ${MOVE}`);
      const phase = await run.hold(variant.column, options.holdSeconds ?? 62);
      const file = options.logFile.replace(/\.txt$/, `-${variant.file}-hand-timeline.json`);
      const trace = await run.saveTimeline(file);
      readings.push({ ...variant, phase, trace, file: trace ? file : null, analysis: trace ? analyseTimeline(settledTimeline(trace)) : null, gap: shakeSyncGap(variant, s) });
    }
    const done = readings.filter(v => v.trace);
    const results = [];
    if (done.length === readings.length) results.push(...shakeResults(readings));
    else results.push(`Not compared: ${readings.length - done.length} of ${readings.length} variants have no hand timeline export. Update XR Build, then run this again.`);
    for (const v of readings) results.push('', v.trace ? timelineReport(v.analysis, `${run.label}, ${v.title}, after ${SETTLE_S} s`) : `${v.title}: no hand timeline export.`);
    return { phases: readings.map(v => v.phase), results, files: readings.map(v => v.file).filter(Boolean), missing: readings.filter(v => v.gap).map(v => ({ part: v.file, text: v.gap })) };
  },

  async record(run, options, step) {
    begin(options, 'capture');
    const folder = await recordStep(run, options, step);
    const { files, bytes } = folderSize(folder);
    return {
      phases: [],
      results: [
        `Recording: ${folder}`,
        `${files} files, ${(bytes / 1e9).toFixed(2)} GB (about 1 GB per camera for 20 s).`,
        'It holds camera images and stays on this PC: keep the raw files local. The agent replays the recording here with bench:hands run --recording <that folder>.',
      ],
    };
  },

  // Every engine and turn wait setting replays the same recording in one bench:hands turn call, so the runs differ by
  // those settings alone. bench:hands starts its own host with Sync render with tracking on, not the panel's app.
  async turn(run, options, step) {
    step('checking that this PC has what the comparison needs');
    const needs = await benchPreflight(run, { requires: ['turn'] });
    begin(options, 'capture');
    const folder = await recordStep(run, options, step);
    if (options.part === 'capture') return { results: [`Recording: ${folder}`] };
    const engines = TURN_ENGINES.filter(engine => wants(options, engine === 'cuda' ? 'cuda' : 'trt'));
    const total = engines.length * 2;
    step(`replaying the recording ${total} times: ${TURN_ENGINES.map(e => ENGINE_NAMES[e]).join(', then ')}, each with the turn wait off, then on. You can stop moving: each run shows the app on the display for about a minute, after the graphics card cools. Leave this window open.`);
    const tag = tagOf(options);
    const replay = await replayComparison(run, 'turn', { args: replayArgs('turn', folder, tag, needs, `--engines ${engines.join(',')}`), total, tag });
    return { phases: [], results: turnResults({ recording: { folder, ...folderSize(folder) }, table: replay.table, runs: replay.runs, saved: replay.saved }), appendix: runReports(replay.runs), faults: replay.faults, missing: replay.missing };
  },

  // One recording, every comparison. The turn and fresh frames replays and one sweep per engine run one after another,
  // each on its own, so a command this workspace lacks, or one that stops, leaves the others to finish.
  async tune(run, options, step) {
    step('checking that this PC has what the comparisons need');
    const needs = await benchPreflight(run, { requires: [], anyOf: ['turn', 'fresh', 'sweep'] });
    begin(options, 'capture');
    const folder = await recordStep(run, options, step);
    const tag = tagOf(options);
    const sweepMissing = !needs.commands.sweep ? 'bench:hands has no sweep command' : !needs.commands.latencyVariants ? 'bench:hands sweep has no --latency-variants option' : null;
    const engines = `--engines ${TURN_ENGINES.join(',')}`;
    if (options.part === 'capture') return { results: [`Recording: ${folder}`] };
    const wanted = [
      { command: 'turn', name: 'turn wait', extra: engines, total: 4, missing: needs.commands.turn ? null : 'bench:hands has no turn command' },
      { command: 'fresh', name: 'fresh frames', extra: engines, total: 4, missing: needs.commands.fresh ? null : 'bench:hands has no fresh command' },
      ...TURN_ENGINES.map(engine => ({ command: 'sweep', engine, name: `the sweep variants on ${ENGINE_NAMES[engine]}`, extra: `--inference ${engine} --latency-variants`, total: SWEEP_RUNS, missing: sweepMissing })),
    ];
    if (options.part && options.part !== 'all') {
      const [index, engine] = options.part.split('-');
      const command = ['turn','fresh','sweep'][Number(index)];
      const choice = wanted.find(w => w.command === command && (!w.engine || w.engine === engine));
      if (!choice) throw new Error('Unavailable benchmark part.');
      if (choice.missing) throw new Error(choice.missing);
      const result = await replayComparison(run, command, { args: replayArgs(command, folder, tag, needs, command === 'sweep' ? choice.extra : `--engines ${engine}`), total: command === 'sweep' ? SWEEP_RUNS : 2, tag, engine });
      return { results: comparisonSection({ ...choice, ...result }), appendix: runReports(result.runs), faults: result.faults, missing: result.missing };
    }
    const replays = wanted.filter(w => !w.missing).reduce((sum, w) => sum + w.total, 0);
    step(`replaying the recording ${replays} times: turn wait, fresh frames, then the second-hand search, depth sample and smoothing variants on TensorRT and CUDA. You can stop moving: each run shows the app on the display for about a minute, after the graphics card cools. Leave this window open for about ${CHECKS.find(c => c.id === 'tune').minutes} minutes.`);
    const done = [];
    for (const w of wanted) {
      if (w.missing) { run.note(`Not compared, ${w.name}: ${w.missing}. Use Update in the panel menu, then run this again to include it.`); done.push({ ...w, unavailable: `${w.missing}; use Update in the panel menu` }); continue; }
      run.log.say(`[${clock()}] Comparing ${w.name}.`);
      try { done.push({ ...w, ...await replayComparison(run, w.command, { args: replayArgs(w.command, folder, tag, needs, w.extra), total: w.total, tag, engine: w.engine }) }); }
      // A comparison that stops fails the run as it fails the part run alone; a command this workspace lacks only leaves it out.
      catch (error) { run.note(`Not compared, ${w.name}: ${error.message}`); done.push({ ...w, unavailable: error.message, faults: [`${w.name[0].toUpperCase()}${w.name.slice(1)}: ${error.message.split(': ')[0].replace(/( \(.*\))?\.$/, '')}.`] }); }
    }
    const of = command => done.find(d => d.command === command);
    const comparison = d => (d.unavailable ? { unavailable: d.unavailable } : { table: d.table });
    const sweeps = Object.fromEntries(done.filter(d => d.command === 'sweep').map(d => [ENGINE_NAMES[d.engine], d.unavailable ? { unavailable: d.unavailable } : { rows: sweepRows(d.table) }]));
    const finished = done.flatMap(d => (d.runs ?? []).map(r => ({ engine: r.engine ?? d.engine, notes: r.result?.notes ?? [] })));
    const verdicts = tuneVerdicts({ turn: comparison(of('turn')), fresh: comparison(of('fresh')), sweeps, runs: finished });
    const { files, bytes } = folderSize(folder);
    const results = [
      `Recording: ${folder} (${files} files, ${(bytes / 1e9).toFixed(2)} GB). It holds camera images and stays on this PC: keep the raw files local.`,
      ...done.flatMap(comparisonSection),
      '',
      'Verdicts, one per setting, keep or change with the numbers behind it:',
      ...verdicts,
    ];
    return { phases: [], results, appendix: done.filter(d => d.command !== 'sweep').flatMap(d => runReports(d.runs ?? [])), closing: ['Verdicts, one per setting:', ...verdicts], faults: done.flatMap(d => d.faults ?? []), missing: [...new Set(done.flatMap(d => d.missing ?? []))] };
  },

  // Both Eye widths run in one app run, switched for that run only, so the two readings differ by Eye width alone.
  async eyewidth(run, options, step) {
    step(`starting ${run.label} with its saved settings. The first start after an update can take a few minutes.`);
    await run.start({ handTimeline: false });
    const report = await run.eyeWidthReport(10);
    run.note(!report ? 'The page has not said how wide the display shows each eye.'
      : report.shown < report.page ? `The display shows ${report.shown} of each ${report.page}-pixel eye.` : `The display shows each ${report.page}-pixel eye at its whole width.`);
    const phases = {};
    for (const mode of ['full', 'panel']) {
      if (!begin(options, mode)) continue;
      step(`Eye width ${EYE_WIDTH_NAMES[mode]} for ${EYE_WIDTH_S} seconds. ${MOVE} Watch thin edges, small text and your hand.`, undefined, dialogSettings(['Eye width', EYE_WIDTH_NAMES[mode]]));
      await switchEyeWidth(run, mode);
      phases[mode] = await run.hold(EYE_WIDTH_NAMES[mode], EYE_WIDTH_S);
    }
    if (!begin(options, 'visual')) return { phases: Object.values(phases), results: Object.values(phases).map(phaseSummary), missing: phases.panel ? eyeWidthGaps(report).map(text => ({ part: 'panel', text })) : [] };
    if (!phases.panel) await switchEyeWidth(run, 'panel');
    step('what you saw. The app stays at Panel while you look and answer.');
    const verdict = await askEyeWidthVerdict(run);
    if (!phases.full) return { results: [`Observation: ${verdict ?? 'not recorded'}`], missing: eyeWidthGaps(report) };
    return { phases: [phases.full, phases.panel], results: eyeWidthResults({ full: phases.full, panel: phases.panel, report, verdict }), faults: eyeWidthFaults({ panel: phases.panel, report }).map(text => ({ part: 'panel', text })), missing: eyeWidthGaps(report).map(text => ({ part: 'panel', text })) };
  },

  // Each level runs in its own start of the app, switched for that run only: the hand timeline covers 60 s from the
  // start of a run, so one run per level gives each level its own hand delay.
  async scene(run, options, step) {
    const levels = sceneLevels(run.project, run.label);
    const results = [];
    for (const level of levels) {
      if (!begin(options, level.name.toLowerCase())) continue;
      step(`Scene detail ${level.name} for ${SCENE_S} seconds: starting ${run.label}, which restarts for each level. The first start after an update can take a few minutes. ${MOVE}`, undefined, dialogSettings(['Scene detail', level.name]));
      await run.start({ handTimeline: true });
      await switchSceneDetail(run, level);
      const gpu = new GpuSampler();
      gpu.start();
      let phase;
      try { phase = await run.hold(level.name, SCENE_S); } finally { gpu.stop(); }
      run.note(`Scene detail ${level.name} done; the app stays at this level while the hand timeline finishes.`);
      const trace = await run.timelineTrace();
      results.push({ name: level.name, phase, gpu: gpu.between(phase.beganMs + SETTLE_S * 1000, phase.beganMs + SCENE_S * 1000), gpuAvailable: gpu.available(), delay: trace ? analyseTimeline(trimTimeline(trace, SCENE_DELAY_S)) : null });
    }
    return { phases: results.map(r => r.phase), results: sceneResults(results) };
  },

  // Each preset runs in its own start of the app: the panel reads an app's Hands preset when it starts it. The saved choice is
  // put back when the check ends.
  async handpresets(run, options, step) {
    const listed = (await api(run.port, 'GET', '/api/hands/presets')).presets.filter(preset => preset.id !== 'default');
    if (listed.length < 2) throw new Error(`XR Build lists ${listed.length === 1 ? 'one Hands preset' : 'no Hands presets'}, and this check runs the app with the first two. Add presets under Hands, then run this again.`);
    const seconds = options.holdSeconds ?? HAND_PRESET_S, runs = [];
    for (const preset of listed.slice(0, 2)) {
      if (!begin(options, preset === listed[0] ? 'first' : 'second')) continue;
      step(`Hands preset ${preset.name} for ${seconds} seconds: starting ${run.label} with it, which restarts for each preset. The first start after an update can take a few minutes. ${MOVE}`, undefined, dialogSettings(['Hands preset', preset.name]));
      await run.chooseHandPreset(preset);
      await run.start({ handTimeline: false });
      runs.push({ preset, phase: await run.hold(preset.name, seconds) });
    }
    return { phases: runs.map(item => item.phase), results: handPresetResults(runs) };
  },

  // Each camera view state runs in its own start of the app: a camera's frames come only from the hand timeline, which
  // covers 60 s from the start of a run. Each run is stopped and its host.log read before the next start replaces it.
  async cameraview(run, options, step) {
    step('checking that the host and the hand tracker builds are current');
    await trackerPreflight(run);
    const views = [];
    for (const view of CAMERA_VIEWS) {
      if (!begin(options, view.on ? 'on' : 'off')) continue;
      step(`camera view ${view.on ? 'ON' : 'OFF'} for ${CAMERA_VIEW_S} seconds: starting ${run.label}${view.on ? ' again' : ', which restarts for the camera view on'}. The first start after an update can take a few minutes. ${MOVE}`, undefined, dialogSettings(['Camera view', view.on]));
      await run.start({ handTimeline: true });
      await switchCameraView(run, view.on);
      const phase = await run.hold(view.name, options.holdSeconds ?? CAMERA_VIEW_S);
      const trace = await run.timelineTrace();
      await run.stopRun();
      views.push({ ...view, phase, cameras: trace ? cameraRates(trimTimeline(trace, CAMERA_WINDOW_S)) : null, cameraDrops: trace?.drops?.[CAMERA_RECORD - 1] ?? 0, hostLines: await readHostLog(run.workspace, run.project.id) });
    }
    return {
      phases: views.map(v => v.phase),
      results: cameraViewResults(views),
      missing: cameraViewGaps(views).map(text => { const view = views.find(v => text.startsWith(`${v.name}:`)); return view ? { part: view.on ? 'on' : 'off', text } : text; }),
      pacing: views.flatMap(v => pacingSummary(v.hostLines, `camera view ${v.on ? 'on' : 'off'}`)),
      // The log's own host.log section is read after the check, so it holds the camera view on run's only.
      appendix: views[0].hostLines ? ['', `host.log of the camera view off run (${views[0].hostLines.length} lines):`, ...views[0].hostLines.slice(-3000)] : [],
    };
  },
};

/** The results of the handpresets check: each preset's page and hand tracking rates after settling, and how the second differs from the first. */
export function handPresetResults(runs) {
  const rates = ({ phase }) => { const settled = phase.samples.filter(s => s.t >= SETTLE_S); return { page: median(settled.map(s => s.pageFps)), hands: median(settled.map(s => s.handsHz)) }; };
  const out = runs.map(item => phaseSummary({ ...item.phase, name: item.preset.name }));
  if (runs.length < 2) return out;
  const [first, second] = runs.map(rates);
  out.push('', `Second preset against the first: page ${signed(second.page - first.page)} fps | hands ${signed(second.hands - first.hands)} fps`);
  return out;
}

const CAMERA_VIEWS = [{ name: 'View off', on: false }, { name: 'View on', on: true }];
// Camera frames a second are read over the last 30 s of each run's hand timeline, when its camera view is switched and
// settled.
const CAMERA_WINDOW_S = 30;
// The hand tracker streams its cameras at 60 fps.
const CAMERA_FPS = 60;
// Tracking fps holds when the reading with the camera view on is within this share of the reading with it off; a
// camera's frames a second are about 60 within the same share of 60.
const VIEW_TOLERANCE = 0.05;
// A hand timeline camera record: [6, input, camera, frame number, 0, arrival ms, 0] (native/host/src/hand_timeline.h).
const CAMERA_RECORD = 6;

/**
 * Checks before any app starts that the host and the hand tracker are built from the workspace's current source, so the
 * readings are of the tracker that Update brought. A panel that does not say leaves the builds as they are.
 */
async function trackerPreflight(run) {
  let host;
  try { host = await api(run.port, 'GET', '/api/host'); }
  catch (error) { run.note(`The panel did not say which host and hand tracker builds it runs (${error.message}), so the check runs them as they are.`); return; }
  const rebuild = rebuildNeeded(host);
  if (rebuild) throw new Error(rebuild);
  run.note(trackerBuilds(host).length ? `Host: ${host.exe}, with a current hand tracker build.` : `Host: ${host.exe}; the panel lists no hand tracker build.`);
}

/** Switches the camera view for this run only, and checks the panel's answer holds it. */
async function switchCameraView(run, on) {
  let state;
  try { state = await run.setCameraView(on); }
  catch (error) {
    if (/no input camera views/.test(error.message)) throw new Error(`${run.label} runs with no camera input, so it has no camera view to switch. Run this check with an app whose hands come from the hand tracker: add --app <name>.`);
    throw new Error(`Could not switch the camera view ${on ? 'on' : 'off'} (${error.message}).`);
  }
  if (state?.cameraView !== on) throw new Error(`The panel did not keep the camera view ${on ? 'on' : 'off'} for this run.`);
  run.note(`Camera view ${on ? 'on' : 'off'} for this run.`);
}

/**
 * Each camera's frames a second over a hand timeline, from its camera records, one per frame the hand tracker took
 * from that camera: [{ input, camera, frames, fps }] in input and camera order.
 */
export function cameraRates(trace) {
  const seconds = (trace.endQpcMs - trace.startQpcMs) / 1000;
  const frames = new Map();
  for (const e of trace.events) {
    if (e[0] !== CAMERA_RECORD) continue;
    const key = `${e[1]}:${e[2]}`;
    frames.set(key, (frames.get(key) ?? 0) + 1);
  }
  return [...frames].map(([key, count]) => { const [input, camera] = key.split(':').map(Number); return { input, camera, frames: count, fps: count / seconds }; })
    .sort((a, b) => a.input - b.input || a.camera - b.camera);
}

/** When the host streamed the cameras' images in a run, from its host.log: [{ at (s after it started), on }]. */
function cameraImages(hostLines) {
  return (hostLines ?? []).map(line => CAMERA_IMAGES.exec(line)).filter(Boolean).map(m => ({ at: Number(m[1]), on: m[2] === 'on' }));
}

/**
 * The results of the cameraview check. `views` are the off and on runs, each { name, on, phase, cameras (cameraRates of
 * its timeline's last seconds, null without a timeline), cameraDrops (camera records the timeline dropped), hostLines }.
 */
export function cameraViewResults(views) {
  const inputs = new Set(views.flatMap(v => (v.cameras ?? []).map(c => c.input)));
  const cameraName = c => `${inputs.size > 1 ? `input ${c.input + 1} ` : ''}camera ${c.camera + 1}`;
  const camerasOf = v => {
    if (!v.cameras) return 'camera frames: no hand timeline';
    if (!v.cameras.length) return 'camera frames: none in the hand timeline';
    return `camera frames a second: ${v.cameras.map(c => `${cameraName(c)} ${fmt(c.fps)}`).join(', ')}${v.cameraDrops ? ` (the timeline dropped ${v.cameraDrops} camera records)` : ''}`;
  };
  const out = [`Status samples after ${SETTLE_S} s settling (median, lowest); camera frames a second from the last ${CAMERA_WINDOW_S} s of each run's hand timeline:`,
    ...views.map(v => `${phaseSummary(v.phase)} | ${camerasOf(v)}`)];
  for (const v of views) {
    const streamed = cameraImages(v.hostLines).find(change => change.on);
    if (!v.hostLines) out.push(`${v.name}: host.log was not readable, so it does not say whether the host streamed the camera images.`);
    else if (!v.on) out.push(streamed ? `${v.name}: the host streamed the camera images from ${fmt(streamed.at)} s: a Cameras card in Debug or in the app showed them, so this run is not a reading with the camera view off. Close that card, then run this again.` : `${v.name}: the host streamed no camera images.`);
    else out.push(streamed ? `${v.name}: the host streamed the camera images from ${fmt(streamed.at)} s after it started.` : `${v.name}: host.log does not say the host streamed the camera images, so this run may not be a reading with the camera view on.`);
  }
  if (views.length < 2) return out;
  out.push('', `Verdict, does tracking fps hold with the camera view on, and do the cameras give about ${CAMERA_FPS} frames a second:`);
  const [off, on] = views;
  const tracking = v => median(v.phase.samples.filter(s => s.t >= SETTLE_S).map(s => s.handsHz));
  const offHz = tracking(off), onHz = tracking(on);
  if (!offHz || !onHz) out.push(`Tracking fps: no verdict, the hand tracker reported no rate with the camera view ${offHz ? 'on' : 'off'}. Keep a hand moving in front of the cameras and run this again.`);
  else {
    const change = (onHz - offHz) / offHz;
    const share = `${VIEW_TOLERANCE * 100}%`;
    const words = Math.abs(change) <= VIEW_TOLERANCE ? `within ${share} of off, so it holds` : change < 0 ? `more than ${share} below off, so it does not hold` : `more than ${share} above off`;
    out.push(`Tracking fps with the camera view on: ${fmt(onHz)} against ${fmt(offHz)} with it off, ${signed(change * 100)}%: ${words}.`);
  }
  const without = views.filter(v => !v.cameras?.length);
  if (without.length) out.push(`Camera frames a second: no verdict, ${without.map(v => `the camera view ${v.on ? 'on' : 'off'} run ${v.cameras ? 'has no camera frames in its hand timeline' : 'has no hand timeline'}`).join(' and ')}.`);
  else {
    const low = CAMERA_FPS * (1 - VIEW_TOLERANCE), high = CAMERA_FPS * (1 + VIEW_TOLERANCE);
    const outside = views.flatMap(v => v.cameras.filter(c => c.fps < low || c.fps > high).map(c => `with the camera view ${v.on ? 'on' : 'off'}, ${cameraName(c)} gave ${fmt(c.fps)}`));
    const all = views.flatMap(v => v.cameras.map(c => c.fps));
    if (!outside.length) out.push(`Camera frames a second: about ${CAMERA_FPS} per camera in both, ${fmt(Math.min(...all))} to ${fmt(Math.max(...all))}.`);
    else out.push(`Camera frames a second: not about ${CAMERA_FPS} (${fmt(low)} to ${fmt(high)}): ${outside.join('; ')}. Above ${fmt(high)}, the hand tracker counted deliveries that carried no new camera frame; below ${fmt(low)}, the camera gave fewer frames.`);
  }
  return out;
}

/**
 * Why the cameraview check's runs are no reading of the camera view they set, each a short sentence: a run the host.log
 * does not show in its state, a timeline without camera frames, or no tracking rate to compare. A hand timeline that did
 * not come is its own reading.
 */
export function cameraViewGaps(views) {
  const gaps = [];
  for (const v of views) {
    const streamed = cameraImages(v.hostLines).some(change => change.on);
    if (!v.hostLines) gaps.push(`${v.name}: host.log not readable.`);
    else if (streamed !== v.on) gaps.push(`${v.name}: camera images ${streamed ? 'streamed' : 'not streamed'}.`);
    if (v.cameras && !v.cameras.length) gaps.push(`${v.name}: no camera frames.`);
  }
  const tracking = v => median(v.phase.samples.filter(s => s.t >= SETTLE_S).map(s => s.handsHz));
  if (views.length === 2) for (const v of views) if (!tracking(v)) gaps.push(`${v.name}: no tracking rate.`);
  return gaps;
}

const SCENE_LEVELS = ['High', 'Medium', 'Low'];
// A level's hand delay uses the last 30 s of its hand timeline, after the level is on and settled; the app stays at the
// level until the timeline ends.
const SCENE_DELAY_S = 30;

/**
 * The app's Scene detail App setting and the choice for each level. Throws the message the check ends with when the app
 * declares no such setting or lacks a level.
 */
export function sceneLevels(project, label) {
  const setting = (project?.manifest?.appSettings ?? []).find(s => s.id === 'sceneDetail' && s.type === 'enum');
  if (!setting) throw new Error(`${label} has no Scene detail App setting (sceneDetail), so there is nothing to compare. Run this check with an app that has one, such as Ascendis: add --app Ascendis.`);
  return SCENE_LEVELS.map(name => {
    const choice = (setting.choices ?? []).find(c => [c.id, c.label].some(word => String(word).toLowerCase() === name.toLowerCase()));
    if (!choice) throw new Error(`${label}'s Scene detail setting has no ${name} choice (it has ${(setting.choices ?? []).map(c => c.label ?? c.id).join(', ') || 'none'}), so the three levels cannot be compared.`);
    return { name, id: choice.id };
  });
}

/** Switches Scene detail for this run only, and checks the panel's answer holds the level. */
async function switchSceneDetail(run, level) {
  let answer;
  try { answer = await run.setAppSettings({ sceneDetail: level.id }); }
  catch (error) { throw new Error(`Could not switch Scene detail to ${level.name} (${error.message}).`); }
  if (answer?.appSettings?.sceneDetail !== level.id) throw new Error(`The panel did not keep Scene detail at ${level.name} for this run.`);
}

/** The last `seconds` of a hand timeline, for hand delay readings that start after a level has settled. */
export function trimTimeline(trace, seconds) {
  const from = trace.endQpcMs - seconds * 1000;
  if (from <= trace.startQpcMs) return trace;
  return { ...trace, startQpcMs: from, events: trace.events.filter(e => e[5] >= from) };
}

/**
 * The busiest GPU engine from one row of `typeperf "\GPU Engine(*)\Utilization Percentage"`. An engine is an adapter,
 * physical GPU and engine number; its load is the sum over processes, as Task Manager's engine graphs show it, and the
 * busiest engine is the figure the Debug Machine card shows. Null when no column names an engine.
 */
export function busiestGpuEngine(header, row) {
  const cells = line => line.trim().replace(/^"|"$/g, '').split('","');
  const names = cells(header), values = cells(row);
  const engines = new Map();
  for (let i = 1; i < names.length; i++) {
    const engine = /luid_(0x[0-9a-f]+_0x[0-9a-f]+)_phys_(\d+)_eng_(\d+)/i.exec(names[i]);
    const value = Number(values[i]);
    if (!engine || !Number.isFinite(value)) continue;
    const key = engine.slice(1).join('/');
    engines.set(key, (engines.get(key) ?? 0) + value);
  }
  return engines.size ? Math.min(100, Math.max(...engines.values())) : null;
}

/** Reads the busiest GPU engine once a second through Windows' own counters, from start to stop. */
class GpuSampler {
  constructor() { this.rows = []; this.child = null; this.header = null; this.pending = ''; }
  start() {
    if (process.platform !== 'win32') return;
    this.child = spawn('typeperf', ['\\GPU Engine(*)\\Utilization Percentage', '-si', '1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    this.child.on('error', () => { this.child = null; });
    this.child.stdout.setEncoding('utf8').on('data', chunk => {
      this.pending += chunk;
      const lines = this.pending.split(/\r?\n/);
      this.pending = lines.pop();
      for (const line of lines) {
        if (line.startsWith('"(PDH-CSV')) this.header = line;
        else if (this.header && /^"\d/.test(line)) {
          const load = busiestGpuEngine(this.header, line);
          if (load !== null) this.rows.push({ at: Date.now(), load });
        }
      }
    });
  }
  stop() { this.child?.kill(); }
  available() { return this.rows.length > 0; }
  /** The loads read between two times, in ms since 1970. */
  between(from, to) { return this.rows.filter(r => r.at >= from && r.at <= to).map(r => r.load); }
}

const percentChange = (value, base) => Math.round(((value - base) / base) * 100);

/**
 * The results of the scene check: per level the page and hand tracking rates after settling, the hand delay from camera
 * to display, the GPU load of the busiest engine and the page's frame time, then how much each level sped up hands
 * against High. `levels` are { name, phase, gpu (loads in the settled window), gpuAvailable, delay (the hand timeline
 * analysis, or null) } in the order High, Medium, Low.
 */
export function sceneResults(levels) {
  const settled = (phase, key) => phase.samples.filter(s => s.t >= SETTLE_S).map(s => s[key]);
  const delayOf = delay => {
    if (!delay) return 'hand delay camera to display: no hand timeline';
    const fast = delay.captureToSyncFast, slow = delay.captureToSyncSlow;
    if (!fast.length && !slow.length) return 'hand delay camera to display: no hand seen in the timeline';
    return `hand delay camera to display p50 ${fmt(pct(fast, .5))} ms fast, ${fmt(pct(slow, .5))} ms slow (p95 ${fmt(pct(fast, .95))} and ${fmt(pct(slow, .95))})`;
  };
  const out = [`Status samples after ${SETTLE_S} s settling (median, lowest); hand delay from the last ${SCENE_DELAY_S} s of each level's hand timeline:`];
  for (const level of levels) {
    const gpu = level.gpu.length ? `GPU load ${fmt(median(level.gpu))}% median, ${fmt(Math.max(...level.gpu))}% highest`
      : level.gpuAvailable ? 'GPU load: no reading in the settled seconds' : 'GPU load: not available on this PC';
    out.push(`${phaseSummary(level.phase)} | ${delayOf(level.delay)} | ${gpu} | page frame time ${fmt(median(settled(level.phase, 'frameMs')))} ms`);
  }
  out.push('Page frame time is the page\'s median time per frame; the page does not report its GPU time per frame separately.');
  const [base, ...others] = levels;
  const baseHands = median(settled(base.phase, 'handsHz')), basePage = median(settled(base.phase, 'pageFps'));
  out.push('', `Verdict, how much each level sped up hands against ${base.name} (medians):`);
  if (!baseHands) out.push(`No verdict: the hand tracker reported no rate at ${base.name}. Keep a hand moving in front of the cameras and run this again.`);
  else for (const level of others) {
    const hands = median(settled(level.phase, 'handsHz')), page = median(settled(level.phase, 'pageFps'));
    const gain = hands - baseHands;
    const effect = Math.abs(gain) < 0.5 ? 'hands did not speed up' : gain > 0 ? 'hands sped up' : 'hands slowed down';
    const before = base.delay && pct(base.delay.captureToSyncFast, .5), now = level.delay && pct(level.delay.captureToSyncFast, .5);
    const delay = Number.isFinite(before) && Number.isFinite(now) ? `, hand delay ${signed(now - before)} ms` : '';
    out.push(`${level.name}: ${effect}, ${signed(gain)} fps (${percentChange(hands, baseHands) >= 0 ? '+' : ''}${percentChange(hands, baseHands)}%, ${fmt(baseHands)} to ${fmt(hands)} fps); page ${signed(page - basePage)} fps${delay}.`);
  }
  return out;
}

const EYE_WIDTH_NAMES = { full: 'Full', panel: 'Panel' };

/** Switches Eye width for this run; a panel from before Eye width refuses the field. */
async function switchEyeWidth(run, mode) {
  try { await run.setRendering({ eyeWidth: mode }); }
  catch (error) {
    throw / answered 400:/.test(error.message) ? new Error(`This XR Build cannot switch Eye width during a run (${error.message}). Use Update in the panel menu, then run this again.`) : error;
  }
}

/**
 * Asks what the person saw at Panel. Enter alone switches between Panel and Full, so they can compare the two on the
 * display; the words they type end it. Null in an unattended run, which asks nothing.
 */
async function askEyeWidthVerdict(run) {
  if (!context().answer) { run.note('Unattended run: the question is skipped.'); return null; }
  let mode = 'panel';
  for (;;) {
    const reply = await ask(`Look at thin edges, small text and your hand at ${EYE_WIDTH_NAMES[mode]}. What changed?`, ['Switch width', 'No difference', 'Shimmer', 'Different depth', 'Could not tell']);
    if (reply && reply !== 'Switch width') return reply;
    mode = mode === 'full' ? 'panel' : 'full';
    await run.setRendering({ eyeWidth: mode });
  }
}

/** One cue per third of the recording, so it holds a hand at rest, slow moves and fast moves. */
export function recordingCue(elapsed, seconds) {
  if (elapsed < seconds / 3) return 'Hold your hand still in front of the cameras.';
  if (elapsed < (2 * seconds) / 3) return 'Now move your hand slowly.';
  return 'Now move your hand fast, half a metre per second or more.';
}

/** Runs the workspace's `pnpm bench:hands record` into `folder`, prompting the person while it records. */
function recordCameras(workspace, folder, seconds, log) {
  let cue = null;
  const { wait } = countDown(seconds, 'Saving the recording.');
  return runBench(workspace, `record --seconds ${seconds} --out "${folder}"`, log, {
    tick: (elapsed, say) => {
      const next = recordingCue(elapsed, seconds);
      if (next !== cue) { cue = next; context().instruction?.(cue, undefined, undefined, undefined, wait); say(`[${clock()}] ${cue}`); }
      log.progress(`Recording: ${elapsed} of about ${seconds} s`, elapsed % 10 === 0);
    },
  });
}

/**
 * Runs the workspace's `pnpm bench:hands <args>` and resolves to its exit code and lines. Each line goes to the window
 * and the log unless `quiet`, then to `onLine`; `tick` runs every second while it runs, for a countdown or a cue.
 */
async function runBench(workspace, args, log, { quiet = false, onLine, tick } = {}) {
  const command = `corepack pnpm bench:hands ${args}`.trim();
  if (!quiet) log.say(`[${clock()}] Running in ${workspace}: ${command}`);
  // cmd.exe finds corepack's .cmd shim; /s with outer quotes keeps the quoted folders intact.
  const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${command}"`], { cwd: workspace, windowsHide: true, windowsVerbatimArguments: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const signal = context().signal;
  const cancel = () => {
    if (!child.pid || child.exitCode !== null) return;
    if (process.platform !== 'win32') child.kill();
    else spawn('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
  };
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  const lines = [];
  let pending = '';
  // The countdown is redrawn every second, so a bench line or cue replaces it instead of stacking under it.
  const say = text => { log.clearProgress(); log.say(text); };
  const take = line => { lines.push(line); if (!quiet) say(`  ${line}`); onLine?.(line, say); };
  const feed = chunk => {
    pending += chunk;
    const parts = pending.split(/\r?\n/);
    pending = parts.pop();
    for (const line of parts) if (line.trim()) take(line);
  };
  child.stdout.setEncoding('utf8').on('data', feed);
  child.stderr.setEncoding('utf8').on('data', feed);
  const begun = Date.now();
  const timer = tick ? setInterval(() => tick(Math.floor((Date.now() - begun) / 1000), say), 1000) : null;
  const code = await new Promise(resolve => { child.on('error', () => resolve(-1)); child.on('close', exit => resolve(exit ?? 1)); });
  signal?.removeEventListener('abort', cancel);
  if (timer) clearInterval(timer);
  signal?.throwIfAborted();
  if (pending.trim()) take(pending);
  log.clearProgress();
  return { code, lines };
}

/** Closes any app and records the cameras into a folder named after the log, for the record and turn checks. */
async function recordStep(run, options, step) {
  const seconds = secondsOf(options.check, options);
  // The recorder opens the cameras itself, so no app may hold them while it runs.
  step('closing any app XR Build is running, so the recorder can open the cameras', prep.recording);
  await run.stopAny();
  run.note('If the Hands page in XR Build shows Stop, press it too: its live view holds the cameras as well.');
  if (!hasBench(run.workspace)) throw new Error(`The XR Build workspace (${run.workspace ?? 'unknown'}) has no bench:hands command, so this check cannot record the cameras.`);
  requireBenchExe(run.workspace);
  const folder = options.logFile.replace(/\.txt$/, '-recording');
  step(`recording the cameras for ${seconds} seconds. Sit in front of the display with one hand in front of the cameras and follow the prompts.`);
  const recorder = await recordCameras(run.workspace, folder, seconds, run.log);
  if (recorder.code !== 0) {
    if (fs.existsSync(folder) && !fs.readdirSync(folder).length) fs.rmdirSync(folder);
    throw new Error(`The camera recorder stopped with code ${recorder.code}: ${recorder.lines.slice(-3).join(' | ')}`);
  }
  const {files,bytes} = folderSize(folder);
  context().reading?.({label:'Camera recording',files,bytes});
  if (!files || !bytes) throw new Error('No camera recording was saved.');
  if (wants(options,'capture')) context().completed?.('capture');
  return folder;
}

const hasBench = workspace => !!readJson(path.join(workspace ?? '', 'package.json'))?.scripts?.['bench:hands'];

const BENCH_EXE = 'input-tracker-bench.exe';
const benchExeFolder = workspace => path.join(workspace ?? '', 'plugins', 'input-tracker', 'bin');

/**
 * The hand tracker's camera recorder that `bench:hands record` runs. The places and their order are those of
 * findBenchExe in the workspace's tools/bench-hands/lib/record.mjs, given no --bench-exe: the file XRB_TRACKER_BENCH_EXE
 * names (bench:hands inherits this script's environment), then the plugin's bin folder, where a development build of
 * the tracker copies it. Throws, naming the step to take, when neither holds it.
 */
function requireBenchExe(workspace) {
  const exe = [process.env.XRB_TRACKER_BENCH_EXE, path.join(benchExeFolder(workspace), BENCH_EXE)].filter(Boolean).find(file => fs.existsSync(file));
  if (!exe) throw new Error(`The hand tracker has no ${BENCH_EXE} in ${benchExeFolder(workspace)}, and bench:hands records the cameras with it. Use Update in the panel menu, then press Rebuild in the panel to rebuild the hand tracker, then run this again.`);
  return exe;
}

// The engines the turn check compares, in the order bench:hands runs them; each runs with the wait off, then on.
const TURN_ENGINES = ['tensorrt', 'cuda'];

// The panel lists each CMake project of a plugin: input-tracker and input-tracker/<part>.
const trackerBuilds = host => (host.plugins ?? []).filter(p => String(p.dir ?? '').split('/')[0] === 'input-tracker');

/** Why the host or its hand tracker needs Rebuild, from the panel's GET /api/host; null when both builds are current. */
function rebuildNeeded(host) {
  if (!host.exists) return `XR Build's host is not built${host.hostProblem ? ` (${host.hostProblem})` : ''}. Press Rebuild in the panel, then run this again.`;
  const stale = trackerBuilds(host).find(p => !p.built || p.outdated);
  if (stale) return `The hand tracker plugin needs Rebuild${stale.newestSource ? ` (${stale.newestSource} changed since it was built)` : stale.problem ? ` (${stale.problem})` : ''}. Press Rebuild in the panel, then run this again.`;
  return null;
}

/**
 * Checks what the bench:hands replays need before the person records, so a missing piece stops the check before they
 * move a hand: the host the panel runs, a current hand tracker build, the tracker's camera recorder, a built Ascendis
 * (which the replays show) and every command in `requires`, or one of `anyOf`. Resolves to the host (null when the panel
 * does not say), Ascendis's build folder and which commands this workspace's bench:hands has.
 */
async function benchPreflight(run, { requires = [], anyOf = [] }) {
  const { workspace } = run;
  if (!hasBench(workspace)) throw new Error(`The XR Build workspace (${workspace ?? 'unknown'}) has no bench:hands command, so this check cannot record or replay the cameras.`);
  let host = null;
  try { host = await api(run.port, 'GET', '/api/host'); }
  catch (error) { run.note(`The panel did not say which host it runs (${error.message}), so bench:hands uses its own default host.`); }
  if (host) {
    const rebuild = rebuildNeeded(host);
    if (rebuild) throw new Error(rebuild);
    run.note(`Host: ${host.exe}${trackerBuilds(host).length ? ', with a current hand tracker build' : '; the panel lists no hand tracker build, so bench:hands will say if the host cannot load one'}.`);
    if (host.outdated) run.note(`The panel says another part needs Rebuild (${host.newestSource ?? 'unknown'}); the replays use the builds as they are.`);
  }
  run.note(`Camera recorder: ${requireBenchExe(workspace)}`);
  const appDir = path.join(workspace, 'projects', 'apps', 'ascendis', 'dist');
  if (!fs.existsSync(path.join(appDir, 'index.html'))) throw new Error(`Ascendis has no build in ${appDir}, and the replays show Ascendis. Run Ascendis once in XR Build so it builds, then run this again.`);
  run.note(`Ascendis build: ${appDir}`);
  const usage = await runBench(workspace, '', run.log, { quiet: true });
  if (usage.code !== 0) throw new Error(`bench:hands did not run (code ${usage.code}): ${usage.lines.slice(-3).join(' | ')}`);
  const has = name => usage.lines.some(line => new RegExp(`^\\s*${name}\\s`).test(line));
  const commands = { turn: has('turn'), fresh: has('fresh'), sweep: has('sweep'), latencyVariants: usage.lines.some(line => /^\s*sweep\s.*--latency-variants/.test(line)) };
  for (const name of requires) if (!commands[name]) throw new Error(`This workspace's bench:hands has no ${name} command. Use Update in the panel menu, then run this again.`);
  if (anyOf.length && !anyOf.some(name => commands[name])) throw new Error(`This workspace's bench:hands has none of the ${anyOf.join(', ')} commands. Use Update in the panel menu, then run this again.`);
  const present = ['turn', 'fresh', 'sweep'].filter(name => commands[name]);
  run.note(`The workspace's bench:hands has the ${present.join(', ') || 'no replay'} command${present.length === 1 ? '' : 's'}.`);
  return { host: host?.exe ?? null, appDir, commands };
}

// Each replay's result files carry this tag so they sit in the workspace's bench/results beside earlier runs.
const tagOf = options => path.basename(options.logFile, '.txt').replace(/^pc-check-(?:turn|tune)-/, 'pc-check-');

// `bench:hands sweep --latency-variants` runs 7 configurations at each of its 2 tracking rates.
const SWEEP_RUNS = 14;

const replayArgs = (command, folder, tag, needs, extra) => [`${command} --recording "${folder}" ${extra} --tag ${tag} --app-dir "${needs.appDir}"`, needs.host ? `--host "${needs.host}"` : ''].filter(Boolean).join(' ');

// How each replay command's runs are named in the window, from the label it prints as a run starts.
const RUN_NAMES = {
  turn: label => { const m = /^turn-(tensorrt|cuda)-wait-(on|off)\b/.exec(label); return m && `${ENGINE_NAMES[m[1]]}, turn wait ${m[2]}`; },
  fresh: label => { const m = /^fresh-(tensorrt|cuda)-frames-(on|off)\b/.exec(label); return m && `${ENGINE_NAMES[m[1]]}, fresh frames ${m[2]}`; },
  sweep: (label, engine, tag) => `${ENGINE_NAMES[engine]}, ${label.replace(/^sweep-/, '').replace(`-${tag}`, '')}`,
};

/**
 * Runs `bench:hands <command>`, logging each run as it starts and a seconds count while it runs. Resolves to its table,
 * its lines and each run's result file (and, for turn and fresh, report and the comparison file saved). Throws when it stops.
 */
async function replayComparison(run, command, { args, total, tag, engine }) {
  const io=context(), partFor=key=>io.check==='turn' ? (key==='cuda'?'cuda':'trt') : `${['turn','fresh','sweep'].indexOf(command)}-${key}`;
  let current = null, n = 0, lastPart;
  const startPart=key=>{
    if (!TURN_ENGINES.includes(key)) return;
    const part=partFor(key);
    if (part!==lastPart) { lastPart=part; io.part?.(part); }
  };
  if (engine) startPart(engine);
  const bench = await runBench(run.workspace, args, run.log, {
    onLine: (line, say) => {
      const started = new RegExp(`^${command}: (\\S+)`).exec(line);
      const name = started && RUN_NAMES[command](started[1], engine, tag);
      if (!name) return;
      const key = command === 'sweep' ? engine : new RegExp(`^${command}-(tensorrt|cuda)-`).exec(started[1])?.[1];
      startPart(key);
      current = { name, begun: Date.now() };
      say(`[${clock()}] Run ${++n} of ${total}: ${name}.`);
    },
    tick: () => {
      if (!current) return;
      const elapsed = Math.floor((Date.now() - current.begun) / 1000);
      run.log.progress(`Run ${n} of ${total} (${current.name}): ${elapsed} s`, elapsed % 30 === 0);
    },
  });
  if (bench.code !== 0) throw new Error(`bench:hands ${command} stopped with code ${bench.code}: ${bench.lines.slice(-6).join(' | ')}`);
  const table = bench.lines.filter(line => line.trim().startsWith('|'));
  let runs, saved;
  if (command === 'sweep') runs = sweepRuns(bench.lines, engine);
  else {
    saved = bench.lines.map(line => /^saved (.+\.json)\s*$/.exec(line.trim())?.[1]).filter(Boolean).at(-1);
    const comparison = saved && readJson(saved);
    if (!comparison?.entries) throw new Error(`bench:hands ${command} finished without a readable comparison file${saved ? ` (${saved})` : ''}.`);
    runs = comparison.entries.map(entry => {
      const file = path.join(path.dirname(saved), entry.resultFile);
      return { ...entry, engine: entry.inference, result: readJson(file), report: readText(file.replace(/\.json$/, '.md')) };
    });
  }
  // Progress lines start parts, but only saved results prove completion. A stopped compound replay may have printed every start.
  for (const key of TURN_ENGINES) {
    const part = partFor(key), rows = runs.filter(r=>r.engine===key);
    for (const r of rows) io.reading?.({label:'Benchmark replay',engine:key,command,pageRate:r.result?.metrics?.pageFps?.p50,trackingRate:r.result?.metrics?.trackingHz?.p50},part);
    const measured = rows.filter(r=>Number.isFinite(r.result?.metrics?.trackingHz?.p50));
    const sides = measured.map(r=>command==='turn'?r.turnWait:r.freshFrames);
    if (command==='sweep' ? new Set(measured.map(r=>`${r.trackingFps}:${r.name}`)).size===SWEEP_RUNS : sides.includes(true) && sides.includes(false)) io.completed?.(part);
  }
  return { table, lines: bench.lines, saved, runs, faults: replayFaults(runs), missing: tensorrtGaps(runs) };
}

/** The result files of a sweep, found from the table file its `wrote <table>.md` line names; the sweep's json sits beside it. */
function sweepRuns(lines, engine) {
  const table = lines.map(line => /^wrote (.+\.md)\s*$/.exec(line.trim())?.[1]).filter(Boolean).at(-1);
  const file = table?.replace(/\.md$/, '.json'), sweep = file && readJson(file);
  if (!sweep?.entries) throw new Error(`bench:hands sweep finished without a readable result file${file ? ` (${file})` : ''}.`);
  return sweep.entries.map(entry => ({ ...entry, engine, result: readJson(path.join(path.dirname(table), entry.resultFile)) }));
}

const runReports = runs => runs.filter(r => r.report).flatMap(r => ['', `bench:hands report of ${r.label}:`, ...r.report.split(/\r?\n/)]);

/** One comparison's part of the tune log: its table and runs, or why it was not compared. */
function comparisonSection(d) {
  const title = { turn: 'Turn wait, off and on', fresh: 'Fresh frames, off and on', sweep: `Second-hand search, depth sample and smoothing variants, ${ENGINE_NAMES[d.engine]}` }[d.command];
  if (d.unavailable) return ['', `${title}: not compared. ${d.unavailable}.`];
  const runLines = d.command === 'turn' ? d.runs.map(turnRunLine) : d.command === 'fresh' ? d.runs.map(freshRunLine) : [];
  const reproduction = d.lines.filter(line => /shipped settings/.test(line));
  return ['', `${title}:`, ...reproduction, ...d.table, ...(runLines.length ? ['', ...runLines] : [])];
}

/** One fresh frames run: tracking rate, pose age at publish and how many passes waited for a fresher frame. */
function freshRunLine(run) {
  const name = `${ENGINE_NAMES[run.inference] ?? run.inference}, fresh frames ${run.freshFrames ? 'on' : 'off'}`;
  if (!run.result) return `${name}: its result file ${run.resultFile} was not readable.`;
  const { metrics: m = {}, notes = [] } = run.result;
  const wait = m.freshWait ? `${m.freshWait.passesWaited} passes waited for a fresher frame` : 'no pass waited for a fresher frame';
  return [`${name}: tracking ${fmt(m.trackingHz?.p50)} fps, pose age at publish ${fmt(m.poseAgeMs?.p50)} / ${fmt(m.poseAgeMs?.p95)} ms (median / 95th percentile)`, wait, notes.find(note => /^TensorRT was requested/.test(note))].filter(Boolean).join(' | ');
}

/**
 * The verdict per engine from the table bench:hands turn prints, read from its Engine and Wait helps columns by their
 * headings; null when the table has neither.
 */
export function turnVerdicts(table) {
  const { header, rows } = parseTable(table);
  const engine = header.indexOf('Engine'), verdict = header.indexOf('Wait helps');
  if (engine < 0 || verdict < 0) return null;
  return rows.map(cells => ({ engine: ENGINE_NAMES[cells[engine]] ?? cells[engine], verdict: cells[verdict] }));
}

/** One run: its rates, the tracker's turn wait totals, how often the host followed tracking, and any engine fallback. */
function turnRunLine(run) {
  const name = `${ENGINE_NAMES[run.inference] ?? run.inference}, turn wait ${run.turnWait ? 'on' : 'off'}`;
  if (!run.result) return `${name}: its result file ${run.resultFile} was not readable.`;
  const { metrics: m = {}, settings = {}, notes = [] } = run.result;
  const wait = m.turnWait ? `turn wait: ${m.turnWait.passesWaited} passes waited, ${m.turnWait.timedOut} timed out, mean ${fmt(m.turnWait.meanMs)} ms` : 'turn wait: no pass waited';
  const following = Number.isFinite(m.followingShare) ? `host followed tracking in ${Math.round(m.followingShare * 100)}% of its pacing reports` : 'no host pacing reports';
  const fallback = notes.find(note => /^TensorRT was requested/.test(note));
  return [`${name}: tracking ${fmt(m.trackingHz?.p50)} fps, page ${fmt(m.pageFps?.p50)} fps, Sync render ${settings.syncRender ? 'on' : 'off'}`, wait, following, fallback].filter(Boolean).join(' | ');
}

/**
 * The results of the turn check: the recording, the table bench:hands turn printed, one line per run and the verdict
 * per engine. `runs` are the comparison file's entries, each with its parsed result file (null when unreadable).
 */
export function turnResults({ recording, table, runs, saved }) {
  const verdicts = turnVerdicts(table);
  return [
    `Recording: ${recording.folder} (${recording.files} files, ${(recording.bytes / 1e9).toFixed(2)} GB). It holds camera images and stays on this PC: keep the raw files local.`,
    "bench:hands turn replayed it with Sync render with tracking on, once per engine with the tracker's turn wait off and once on:",
    ...table,
    '',
    "Each run (median tracking and page fps; turn wait totals from the tracker's turn wait lines; following from the host's pacing lines):",
    ...runs.map(turnRunLine),
    '',
    'Verdict, does the turn wait help:',
    ...(verdicts?.length ? verdicts.map(v => `${v.engine}: ${v.verdict}`) : ['The table has no Wait helps column to read: judge from the runs above.']),
    `Comparison file: ${saved}`,
  ];
}

const readText = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function folderSize(folder) {
  let files = 0, bytes = 0;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    files++;
    bytes += fs.statSync(path.join(entry.parentPath, entry.name)).size;
  }
  return { files, bytes };
}

// A full run's numbered steps: finding the panel, closing the app and the results, and the check's own. Mode: its lane's start, three worn holds and two live switches; Embedded package: preparing, building, installing, verifying and restoring, one put-on for its library and Wi-Fi off steps, and the Wi-Fi off and 10-minute steps' own; Microphone: its start and the headset's Stop;
// Input choices: each start, and when the person answers, what collectInputs numbers; App launch: Open, Relaunch and, on Browser and Desktop, Stop while launching, a second press and each monitor (one step for all monitors), which with finding the panel, closing and the results make 8 on Browser and Desktop and 5 on Headset; Recorder photo and Hands: its five; Headset stereo photos: on each link, its start and four live switches; WebXR Hands: the Browser's start, App launch's Open, its take and its ending, and on each link its start, two live switches and two takes. A relaunch repeats steps, so the total grows rather than being passed.
const STEP_COUNTS = { wake: 5, connection: 6, 'headset-package': (_, options) => { const ids = selectedParts('headset-package', options.part).map(part => part.id); return 8 + ids.filter(id => id !== 'library').length + (ids.some(id => id !== 'ten-min') ? 1 : 0); }, 'installed-package': 5, hands: 5, delay: 5, sync: 6, record: 5, eyewidth: 7, turn: 7, tune: 7, scene: 6, cameraview: 6, present: 7, headset: 7, handpresets: 5, shake: 13, render: 3 + RENDER_VARIANTS.reduce((n, v) => n + 1 + (v.live?.length ?? 0), 0), mode: 9, inputs: answered => 3 + INPUT_VARIANTS.reduce((n, v) => n + 1 + (answered ? inputSteps(v) : 0), 0), handlook: (_, options) => 3 + selectedParts('handlook', options.part).reduce((n, part) => n + (part.id === 'vr' ? 4 : 1), 0), 'pointer-input': 9, launch: (_, options) => options.platform === 'headset' ? 5 : 8, recordings: 8, eyes: (_, options) => 3 + 5 * selectedParts('eyes', options.part).length, 'webxr-hands': (_, options) => 3 + selectedParts('webxr-hands', options.part).reduce((n, part) => n + (part.id === 'browser' ? 4 : 5), 0), 'voice-microphone': 5 };
const LINE = '-'.repeat(72);

/** Runs one check and writes its log. Resolves to the saved local files, or throws after logging why it stopped. */
export function executeCheck(options, interaction = {}) {
  return execution.run({ ...followSubsteps(options, interaction), check:options.check, jobs: new Map() }, () => captureCheck(options));
}


async function captureCheck(options) {
  const check = CHECKS.find(c => c.id === options.check);
  if (!check) throw new Error('Unknown PC check');
  selectedParts(check.id, options.part);
  if (check.id === 'launch' && options.platform === 'headset' && options.part && options.part !== 'all' && !HEADSET_LAUNCH_PARTS.includes(options.part)) throw new Error('This App launch step is for Browser and Desktop; Headset has Open app and Relaunch app.');
  if (options.platform && !platformsFor(check.id).includes(options.platform)) throw new Error('This check cannot use the selected platform.');
  const startedAt = new Date();
  options.logFile = logFileFor(check.id, options.out, startedAt);
  if (Number.isSafeInteger(options.attempt) && options.attempt > 1) options.logFile = options.logFile.replace(/\.txt$/, `-attempt-${options.attempt}.txt`);
  const log = context().createLog?.(options.logFile) ?? new RunLog(options.logFile);
  context().log = log;
  const counted = STEP_COUNTS[check.id];
  let n = 0, total = typeof counted === 'function' ? counted(!!context().answer, options) : counted ?? selectedParts(check.id, options.part).length;
  const step = (text, preparation, displayInstruction) => { context().instruction?.(text, preparation, displayInstruction); total = Math.max(total, ++n); log.say(`\n[${clock()}] Step ${n} of ${total}: ${text}`); };
  const envPort = Number(process.env.XRB_PANEL_PORT) || null;
  const ports = options.port ? [options.port] : [...new Set([envPort, ...PANEL_PORTS].filter(Boolean))];

  log.say(`XR Build PC check: ${check.title} (${check.id}), about ${check.minutes} minutes: ${check.about(options.seconds ?? check.seconds)}.`);
  log.record(`Started ${startedAt.toString()}`);
  log.record(`${context().ownedOnly ? '' : `Computer ${os.hostname()} | `}Windows ${os.release()} | Node.js ${process.version}`);
  log.say(`Log file: ${shownPath(options.logFile, context().ownedOnly)}`);
  log.say('The check leaves your saved settings as it found them.');

  let run = null, outcome = null, failure = null, sample = null;
  const installed = check.id === 'installed-package';
  const deleteSample = async timeout => {
    if (!sample) return;
    await api(sample.port, 'POST', `/api/projects/${sample.id}/delete`, {}, timeout);
    sample = null;
  };
  const capture = async () => {
    context().signal?.throwIfAborted();
    if (installed) {
      step('verifying the installed Windows package executable');
      const exe = options.exe ?? await context().chooseExe(context().signal);
      outcome = await captureInstalledPackage(exe, {
        seconds: secondsOf(check.id, options), waitSeconds: HANDS_WAIT_S, signal: context().signal, log, step, move: MOVE, reading: context().reading,
        includeTranscript: !context().ownedOnly, prepared: () => begin(options, 'installed'),
      });
      return;
    }
    step('finding the XR Build control panel');
    const needApp = !['record', 'turn', 'tune'].includes(check.id);
    // Only an app with a Scene detail App setting can be compared, and Ascendis is the one that has it.
    let panel = check.id === 'headset-package' ? await findHeadsetPackagePanel(options.port ?? envPort) : await findPanel(ports, options.app ?? (check.id === 'scene' ? 'Ascendis' : null), log, { open: !options.port, needApp });
    if (needApp && !panel.project) {
      if (!context().chooseApp) throw new Error('The selected workspace app is unavailable.');
      panel = { ...panel, ...await context().chooseApp(panel.projects) };
    }
    log.say(context().ownedOnly ? `[${clock()}] Found the panel.` : `[${clock()}] Found the panel on port ${panel.port}; its workspace is ${panel.workspace ?? 'unknown'}.`);
    if (panel.project) log.say(`[${clock()}] The app: ${panel.label}${panel.why ? `, ${panel.why}. Add --app <name> to run another` : ''}.`);
    log.say(`[${clock()}] XR Build core: ${await coreVersion(panel.core)}`);
    let packageAdb = null;
    if (check.id === 'headset-package') {
      if (context().ownedOnly && options.app !== panel.project.id) throw new Error('Select the bundled UI Kit for the embedded package check.');
      // Installs and licenses are prerequisites the panel asked for before Play; this only confirms they are still there.
      await context().prerequisites?.();
      context().signal?.throwIfAborted();
      packageAdb = await headsetPackageAdb(panel.workspace);
    }
    const platform = options.platform ?? platformsFor(check.id)[0];
    const frozen = context().ownedOnly && needApp ? await api(panel.port, 'GET', `/api/projects/${panel.project.id.split('/').map(encodeURIComponent).join('/')}/portable-run/platform/${platform}`) : null;
    if (check.id === 'headset-package') {
      const id = panel.project.id.split('/').map(encodeURIComponent).join('/');
      context().instruction?.('Copying UI Kit and preparing its package settings.', prep.fixture);
      const folder = `pc-headset-package-${context().ownedOnly ? options.id : randomUUID().slice(0, 8)}`, name = 'Embedded Check';
      const project = await api(panel.port, 'POST', `/api/projects/${id}/duplicate`, { folder, name });
      sample = { port: panel.port, id: project.id.split('/').map(encodeURIComponent).join('/') };
      run = new AppRun({ ...panel, project, label: name }, log);
      run.packageAdb = packageAdb;
      run.headsetSource = headsetCheckSource(panel.projectsRoot, project.dir, folder);
    } else if (platform === 'headset') {
      if (!panel.projectsRoot || !panel.project?.manifest?.scripts?.dev) throw new Error('Choose a Vite app with a Dev server script for the headset check.');
      const id = panel.project.id.split('/').map(encodeURIComponent).join('/');
      context().instruction?.('Preparing the disposable Dev server app.', prep.copy);
      const folder = `pc-headset-${context().ownedOnly ? options.id : randomUUID().slice(0, 8)}`, name = `${panel.label} (headset check)`;
      const project = await api(panel.port, 'POST', `/api/projects/${id}/duplicate`, { folder, name });
      sample = { port: panel.port, id: project.id.split('/').map(encodeURIComponent).join('/') };
      run = new AppRun({ ...panel, project, label: name }, log);
      run.headsetSource = headsetCheckSource(panel.projectsRoot, project.dir, folder);
      if (['inputs','pointer-input'].includes(check.id)) fs.appendFileSync(run.headsetSource, '<meta name="app-input-diagnostics" content="counts">');
    } else if (context().ownedOnly && needApp) {
      const id = panel.project.id.split('/').map(encodeURIComponent).join('/');
      context().instruction?.('Copying the selected app with its saved settings.', prep.copy);
      const folder = `pc-test-${options.id}`, name = `${panel.label} (test)`;
      const project = await api(panel.port, 'POST', `/api/projects/${id}/duplicate`, { folder, name });
      sample = { port: panel.port, id: project.id.split('/').map(encodeURIComponent).join('/') };
      run = new AppRun({ ...panel, project, label: name }, log);
    } else run = new AppRun(panel, log);
    if (sample && (frozen || platform === 'headset')) {
      let view = await api(panel.port, 'GET', `/api/projects/${run.id}/portable-run`);
      if (view.platform !== platform) view = await run.runOnDesktop(view, platform);
      const values = debugRunValues(frozen?.values ?? view.values, platform, check.headsetRenderComparison, run.headsetSource);
      await api(panel.port, 'PUT', `/api/projects/${run.id}/portable-run`, {action:'write',platform,revision:view.workingRevision,values});
    }
    run.wear = context().wear;
    if (!['record', 'mode'].includes(check.id) && partsFor(check.id).length === 1) begin(options, partsFor(check.id)[0].id);
    outcome = await RUNNERS[check.id](run, options, step);
    context().signal?.throwIfAborted();
  };
  const io = context(), headset = (options.platform ?? platformsFor(check.id)[0]) === 'headset';
  const wear = headset && io.ownedOnly ? headsetWear(check.id, text => io.instruction?.(text, undefined, text)) : null;
  if (wear) io.wear = wear;
  try { await execution.run(wear ? { ...io, signal: io.signal ? AbortSignal.any([io.signal, wear.signal]) : wear.signal } : io, capture); }
  catch (error) { failure = wear?.signal.aborted && !io.signal?.aborted ? wear.expired : error; }
  finally { wear?.end(); }
  return execution.run({ ...context(), signal: undefined }, async () => {
    if (!installed) step(run?.started ? `closing ${run.label} and reading its logs.` : 'reading the logs', undefined, wear?.began ? 'You can take off the headset.' : undefined);
    if (failure) for (const [id, port] of context().jobs) {
      try {
        let job = await api(port, 'GET', `/api/jobs/${id}`);
        if (!['queued','running'].includes(job.state)) continue;
        await api(port, 'POST', `/api/jobs/${id}/cancel`, {});
        const limit = Date.now() + 120000;
        do { job = await api(port, 'GET', `/api/jobs/${id}`); if (!['queued','running'].includes(job.state)) break; await sleep(250); } while (Date.now() < limit);
        if (['queued','running'].includes(job.state)) throw new Error('Owned preparation has not stopped.');
      } catch (error) { log.record(error.message); throw new Error('Could not confirm cancellation of the owned preparation. The disposable copy was preserved.'); }
    }
    const logs = run ? await run.close() : { panelLines: [], hostLines: null };
    const putBack = !['headset', 'render', 'wake', 'mode', 'eyes', 'inputs', 'connection', 'pointer-input', 'voice-microphone'].includes(check.id) && run ? await run.restorePlatform() : null;
    try { await deleteSample(); } catch (error) { failure ??= error; log.record(`Could not remove the disposable headset project: ${error.message}`); }
    step('results');
    log.say(LINE);
    if (failure) log.say(`${context().signal?.aborted ? 'Result: stopped before the end.' : 'Result: FAILED.'}\nStopped: ${failure.message}`);
    else log.say(outcome.results.join('\n'));
    // A check that ran the app more than once gives each run's pacing; this host.log holds only the last run's.
    const pacing = outcome?.pacing ?? (logs.hostLines ? pacingSummary(logs.hostLines) : null);
    if (pacing) log.say(pacing.join('\n'));
    log.say(LINE);
    for (const phase of outcome?.phases ?? []) { log.record(''); for (const line of sampleTable(phase)) log.record(line); }
    if (!context().ownedOnly) for (const line of outcome?.appendix ?? []) log.record(line);
    if (!installed && !context().ownedOnly) {
      log.record('');
      log.record(`Panel lines of this run (${logs.panelLines.length}):`);
      for (const line of logs.panelLines) log.record(line);
      log.record('');
      if (logs.hostLines) {
        log.record(`host.log of this run (${logs.hostLines.length} lines):`);
        for (const line of logs.hostLines.slice(-3000)) log.record(line);
      } else log.record('host.log: not found');
      log.record('');
    }
    const files = [options.logFile, ...(outcome?.files ?? [])];
    // A stop ends the window with its reason, in front of the person until they press Enter (see showFiles).
    if (failure) {
      log.say(`[${clock()}] The check stopped: ${failure.message}`);
      log.say('Local file saved up to the stop:');
    } else log.say(`[${clock()}] Finished. Saved locally:`);
    for (const file of files) log.say(`  ${shownPath(file, context().ownedOnly)}`);
    if (putBack) log.say(putBack);
    // The last lines of the log, so a reader finds the answer without scrolling past the host log.
    for (const line of outcome?.closing ?? []) log.record(line);
    if (!failure) context().measurements?.(outcome);
    if (failure) throw Object.assign(failure, { logged: true, files });
    return files;
  });
}
