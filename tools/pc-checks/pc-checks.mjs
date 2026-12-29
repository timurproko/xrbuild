#!/usr/bin/env node
// PC checks: the one script for checks that need the PC with the 3D display, hand tracker and cameras
// (docs/pc-checks.md). pc-checks.cmd beside it starts it. Every run starts an app through the local XR Build panel
// (or, for a camera recording and its replays, the workspace's bench:hands), asks the person to move a hand, and writes
// one log and any timeline export or recording into this folder. It leaves saved settings as it found them: Sync render
// with tracking, Eye width, Scene detail and the camera view are switched for the current run only, and an app whose Run
// platform is not Desktop runs on Desktop and gets its platform back when the check ends.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ENGINE_NAMES, parseTable, sweepRows, tuneVerdicts } from './tune.mjs';

export const SCRIPT_FOLDER = path.dirname(fileURLToPath(import.meta.url));
const PANEL_PORTS = [5180, 5181, 5192];
const SETTLE_S = 10;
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
  { id: 'render', title: 'Headset Render variants', seconds: 20, about: s => `starts a disposable Dev server copy on the Quest once per Render variant (Anti-aliasing, Render scale, Foveation), reads back what the session really uses and holds each for ${s} s`, minutes: 8 },
  { id: 'wake', title: 'Play on a sleeping headset', seconds: 20, about: s => `lets the Quest fall asleep, presses Play over the cable without touching the headset, checks that Play wakes it and the app draws, then measures whether the app survives the headset sleeping again; holds the run for ${s} s`, minutes: 15 },
  { id: 'mode', number: 17, title: 'Headset VR and MR', seconds: 15, about: s => `starts a disposable Dev server copy on the Quest once in VR and once in MR, holding each for ${s} s, and reads which session the panel saw it use and the lane (XR Build Dev or Meta Browser)`, minutes: 4 },
  { id: 'inputs', number: 18, title: 'Headset Hands and Controllers', seconds: 40, about: s => `starts a disposable Dev server copy on the Quest three times (Hands only, Controllers only, Both), holding each for ${s} s while you pick up and put down controllers and raise your hands, and logs which hands, controllers and only-tracked controllers the session reported`, minutes: 6 },
];
/** A check's menu number: its place in the list unless it names one, so a number another change holds is never reused. */
const numberOf = (c, i) => c.number ?? i + 1;
const secondsOf = (id, options) => options.seconds ?? CHECKS.find(c => c.id === id).seconds;
const ID_WIDTH = Math.max(...CHECKS.map(c => c.id.length));

export const USAGE = [
  'Usage: pc-checks.cmd [check] [options]   (double-click for a menu)',
  `Checks: ${CHECKS.map((c, i) => `${numberOf(c, i)} ${c.id}`).join(', ')}`,
  '  --app <name>       the app to run (default: the app XR Build is running, else the one it ran last; the scene check runs Ascendis)',
  '  --seconds <n>      how long the hands check (default 60) or the record, turn and tune checks (default 20) record, 10 to 600',
  '  --render <fps> --tracking <hz> --step <fps>   Sync render with tracking values for the sync check (default: the saved ones)',
  '  --port <n>         the XR Build panel port (default: XRB_PANEL_PORT, else 5180, 5181 and 5192)',
  '  --out <folder>     where the log goes (default: the folder of this script)',
  '  --file <export>    print the summary of a saved hand timeline export and stop',
  '  --list             list the checks',
].join('\n');

const VALUE_OPTIONS = new Set(['app', 'seconds', 'render', 'tracking', 'step', 'port', 'out', 'file']);
const NUMBER_RANGES = { seconds: [10, 600], render: [1, 240], tracking: [1, 240], step: [1, 120], port: [1, 65535] };

/**
 * Reads the words typed after pc-checks.cmd, or into its menu: a check (by name or menu number) and options.
 * Throws an Error whose message says what was wrong, for the menu to show before asking again.
 */
export function parseCommand(words) {
  const options = { check: null, app: null, seconds: null, render: null, tracking: null, step: null, port: null, out: SCRIPT_FOLDER, file: null, list: false, help: false };
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word) continue;
    if (word === '--list') { options.list = true; continue; }
    if (word === '--help' || word === '-h' || word === '/?') { options.help = true; continue; }
    const option = /^--([a-z]+)(?:=(.*))?$/.exec(word);
    if (option) {
      const [, name, inline] = option;
      if (!VALUE_OPTIONS.has(name)) throw new Error(`Unknown option --${name}.`);
      const value = inline ?? words[++i];
      if (value === undefined || value === '') throw new Error(`--${name} needs a value.`);
      if (name in NUMBER_RANGES) {
        const [low, high] = NUMBER_RANGES[name], number = Number(value);
        if (!Number.isInteger(number) || number < low || number > high) throw new Error(`--${name} must be a whole number from ${low} to ${high}.`);
        options[name] = number;
      } else options[name] = name === 'out' || name === 'file' ? path.resolve(value) : value;
      continue;
    }
    if (options.check) throw new Error(`Choose one check; got ${options.check} and ${word}.`);
    const byNumber = /^\d+$/.test(word) ? CHECKS.find((c, i) => numberOf(c, i) === Number(word)) : undefined;
    const check = byNumber ?? CHECKS.find(c => c.id === word.toLowerCase());
    if (!check) throw new Error(`There is no check ${word}. Choose ${CHECKS.map((c, i) => `${numberOf(c, i)} (${c.id})`).join(', ')}.`);
    options.check = check.id;
  }
  const tuning = [options.render, options.tracking, options.step];
  if (tuning.some(v => v !== null) && tuning.some(v => v === null)) throw new Error('--render, --tracking and --step go together.');
  if (tuning.some(v => v !== null) && options.check && options.check !== 'sync') throw new Error('--render, --tracking and --step apply to the sync check only.');
  if (options.seconds !== null && options.check && !['hands', 'record', 'turn', 'tune'].includes(options.check)) throw new Error('--seconds applies to the hands, record, turn and tune checks only.');
  return options;
}

const pad2 = n => String(n).padStart(2, '0');
/** Local time, safe in a file name: 2026-12-22-201157. */
export function fileStamp(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
}

/** The log of one run, named by its check and start time, in the output folder (this script's folder by default). */
export function logFileFor(check, outFolder, startedAt) {
  return path.join(outFolder, `pc-check-${check}-${fileStamp(startedAt)}.txt`);
}

// ---------------------------------------------------------------------------------------------------------------
// The log: every line goes to the console and to the file at once, so a run that stops halfway still leaves its log.

export class RunLog {
  constructor(file) {
    this.file = file;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
    this.progressShown = false;
  }
  /** A line for the person and the log. */
  say(text = '') { this.endProgress(); console.log(fitConsole(text)); this.write(text); }
  /** A line for the log only, such as collected log files. */
  record(text = '') { this.write(text); }
  /** A line the console rewrites in place (a countdown); the log keeps one copy of it every 10 s. */
  progress(text, keep) {
    process.stdout.write(`\r${text.padEnd(79)}`);
    this.progressShown = true;
    if (keep) this.write(`[${clock()}] ${text}`);
  }
  endProgress() { if (this.progressShown) { process.stdout.write('\n'); this.progressShown = false; } }
  /** Removes the progress line from the window, for a step whose next line says the same with its time. */
  clearProgress() { if (this.progressShown) { process.stdout.write(`\r${' '.repeat(79)}\r`); this.progressShown = false; } }
  write(text) { fs.appendFileSync(this.file, `${text}\n`); }
}

/** Breaks lines at spaces to fit the window, which would otherwise split words; the log keeps whole lines. */
function fitConsole(text) {
  const width = process.stdout.isTTY ? (process.stdout.columns || 80) - 1 : 0;
  if (width < 20) return text;
  return text.split('\n').map(line => {
    const parts = [];
    let rest = line;
    while (rest.length > width) {
      const cut = rest.lastIndexOf(' ', width);
      if (cut <= 0) break; // one word longer than the window, such as a folder path: the window wraps it
      parts.push(rest.slice(0, cut));
      rest = rest.slice(cut + 1);
    }
    parts.push(rest);
    return parts.join('\n');
  }).join('\n');
}

const clock = () => new Date().toTimeString().slice(0, 8);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------------------------------------------
// The local XR Build panel. These are the routes the panel's own Run, Stop and hand timeline download use.

async function api(port, method, route, body, timeoutMs = 120000) {
  const base = `http://127.0.0.1:${port}`;
  const headers = { accept: 'application/json' };
  // The panel refuses a write without a same-origin Origin header.
  if (method !== 'GET') { headers.origin = base; headers['content-type'] = 'application/json'; }
  const res = await fetch(base + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!res.ok) throw Object.assign(new Error(`${method} ${route} answered ${res.status}: ${data && typeof data === 'object' && data.error ? data.error : String(text).slice(0, 300)}`), { status: res.status });
  return data;
}

const appName = project => String(project.manifest?.name ?? project.name ?? '') || String(project.id);
const DEBUG_SESSION_ID = 'debug:background';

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
      const ping = await api(port, 'GET', '/api/ping', undefined, 3000);
      if (ping?.app !== 'ds-control-panel') continue;
      const where = { port, core: typeof ping.repo === 'string' ? ping.repo : null, workspace: typeof ping.workspace === 'string' ? ping.workspace : null, projectsRoot: typeof ping.projects === 'string' ? ping.projects : null };
      if (!needApp) return { ...where, project: null, label: null, projects: [] };
      const projects = (await api(port, 'GET', '/api/projects')).projects ?? [];
      if (app === null) return { ...where, projects, ...await currentApp(port, projects) };
      seen.push(`port ${port}: ${projects.map(appName).filter(Boolean).join(', ') || 'no apps'}`);
      const want = app.toLowerCase();
      const project = projects.find(p => appName(p).toLowerCase() === want) ?? projects.find(p => String(p.id).toLowerCase().split('/').pop() === want);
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
function coreVersion(core) {
  if (!core) return 'unknown';
  try {
    return execFileSync('git', ['-C', core, 'log', '-1', '--format=%h %cs %s'], { encoding: 'utf8', timeout: 10000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 'unknown';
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
  state() { return api(this.port, 'GET', '/api/run/state'); }

  async stopAny() {
    const state = await this.state();
    if (state.phase === 'idle') return;
    this.note(state.projectId === this.project?.id ? `${this.label} is already running; closing it so the check starts with a fresh run.` : `Closing ${state.projectName ?? state.projectId}, which XR Build is running.`);
    await this.stopRun();
  }

  /** Asks the panel to stop the app it runs and waits up to 30 s for it to close. */
  async stopRun() {
    await api(this.port, 'POST', '/api/run/stop', {});
    for (let i = 0; i < 60 && (await this.state()).phase !== 'idle'; i++) await sleep(500);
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

  /**
   * `options.beforeStart` runs once the Quest is read and before Play; `options.reload: false` skips the source edit and reload;
   * `options.tolerateEnd` returns a run that ended instead of throwing. The result's `lines` are the allowlisted power and hand-back
   * lines of the run log, `lane` the way the app opened and `enterPrompted` whether the page waited for a manual Enter.
   */
  async runOnHeadset(connection, seconds, source, afterStart = () => {}, options = {}) {
    await this.stopAny();
    let view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    if (view.platform !== 'headset') view = await this.runOnDesktop(view, 'headset');
    const device = await api(this.port, 'GET', `/api/headset/device?connection=${connection}`);
    if (device.problem || device.setup || !device.quest) throw new Error(device.reason ?? `No Quest is ready over ${connection}`);
    this.note(`Quest for ${connection}: ${device.quest.name} (${device.quest.transport}). ${options.beforeStart ? 'Leave the headset asleep: Play wakes it.' : 'Put on the headset before Dev server starts.'}`);
    this.started = true;
    await options.beforeStart?.();
    const result = { connection, quest: device.quest, lines: [], lane: null, enterPrompted: false, ended: null };
    try {
      const started = await api(this.port, 'POST', `/api/projects/${this.id}/headset-run`, { receipt: view.receipt, mode: 'dev', connection }, 600000);
      const jobId = started && typeof started.id === 'number' && started.kind ? started.id : null;
      // A reload of an earlier Run, or of this Run before the edit, must never count as the draw that followed the edit.
      let runStartedMs;
      const waitForDraw = async (previousDocument, duration) => {
        const deadline = Date.now() + duration;
        let prompted = false;
        do {
          const { state } = await api(this.port, 'GET', '/api/run');
          if (state.projectId === this.project.id) {
            const { frameReady, frameDocument, automatic } = state.headset ?? {};
            if (state.phase === 'running' && frameReady && frameDocument && frameDocument !== previousDocument && (previousDocument === null || state.startedMs === runStartedMs)) {
              if (previousDocument === null) runStartedMs = state.startedMs;
              return { document: frameDocument, runtime: automatic === true };
            }
            if (!prompted && state.headset?.stage === 'enter' && !state.headset.automatic) {
              prompted = result.enterPrompted = true;
              this.note('Press Enter in Meta Browser on the headset to continue the check.');
            }
          }
          if (state.phase === 'idle' && jobId) {
            const job = await api(this.port, 'GET', `/api/jobs/${jobId}`);
            if (['failed', 'cancelled'].includes(job.state)) throw new Error(job.error ?? job.state);
          } else if (state.phase === 'idle') break;
          await sleep(250);
        } while (Date.now() < deadline);
        throw new Error(`Dev server did not confirm an immersive draw${previousDocument ? ' in a new document after reload' : ''} over ${connection}.`);
      };
      const first = await waitForDraw(null, 600000);
      const lane = draw => draw.runtime ? 'XR Build Dev' : 'Meta Browser';
      result.lane = lane(first);
      this.note(`Panel confirmed the first immersive draw over ${connection} (${lane(first)}). Check that the app is visible.`);
      await afterStart();
      if (options.reload === false) {
        await sleep(seconds * 1000);
        const kept = await this.state();
        if (kept.phase !== 'running' || kept.projectId !== this.project.id) {
          if (!options.tolerateEnd) throw new Error(`The Quest run ended over ${connection} (${kept.phase}).`);
          result.ended = kept.phase;
        }
        return result;
      }
      // The reload must follow the test's own edit. A reload that began earlier (for example during the unplug wait) may
      // still be under way, so edit only once this Run shows a drawn document, and take that one as the baseline.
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
      this.note(`Panel confirmed a fresh immersive draw after the source edit over ${connection} (${lane(reload)}). Check that the app is visible again.`);
      await sleep(seconds * 1000);
      const after = await this.state();
      if (after.phase !== 'running' || after.projectId !== this.project.id) throw new Error(`The Quest run ended over ${connection} (${after.phase}).`);
      return result;
    } finally {
      const active = await this.state();
      if (active.projectId === this.project.id && active.phase !== 'idle') await this.stopRun();
      const { state, log } = await api(this.port, 'GET', '/api/run');
      const power = log.filter(line => options.beforeStart && /headset power|headset (?:asleep|awake)|proximity/.test(line));
      result.lines = power;
      for (const line of log.filter(line => line.startsWith('[panel]') || power.includes(line))) this.log.record(`${connection}: ${line}`);
      if (state.phase !== 'idle') throw new Error(`The ${connection} check did not leave the panel idle.`);
      this.started = false;
      this.note(`Stop left the panel idle after ${connection}. Check that the headset left XR.`);
    }
  }

  /**
   * One Render variant on the Quest, by itself: the variant's values are saved for the disposable app, the app starts over the
   * cable, and the page's own readback of its session is read once it has drawn. `live` then changes Foveation in the running
   * app and reads the session again. Resolves to `{ before, after }`, each a readback or null when the page sent none.
   */
  async runHeadsetRender(render, live, seconds, step) {
    await this.stopAny();
    let view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    if (view.platform !== 'headset') view = await this.runOnDesktop(view, 'headset');
    await api(this.port, 'PUT', `/api/projects/${this.id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision, values: { ...view.values, render } });
    view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    const device = await api(this.port, 'GET', '/api/headset/device?connection=cable');
    if (device.problem || device.setup || !device.quest) throw new Error(device.reason ?? 'No Quest is ready over the cable');
    this.started = true;
    const readback = async () => (await api(this.port, 'GET', `/api/projects/${this.id}/runtime-settings`))?.renderingBaseline?.foveation?.readback ?? null;
    try {
      await api(this.port, 'POST', `/api/projects/${this.id}/headset-run`, { receipt: view.receipt, mode: 'dev', connection: 'cable' }, 600000);
      let before = null;
      for (const deadline = Date.now() + 240000; Date.now() < deadline; await sleep(1000)) {
        const { state } = await api(this.port, 'GET', '/api/run');
        if (state.projectId === this.project.id && state.phase === 'running' && state.headset?.frameReady && (before = await readback())) { this.startedMs = state.startedMs; break; }
      }
      await sleep(seconds * 1000);
      before = (await readback()) ?? before;
      let after = null;
      if (live && before) {
        step(`changing Foveation to ${live.foveation} while the app runs.`);
        await this.setRendering(live);
        for (let i = 0; i < 20 && after?.chosen?.foveation !== live.foveation; i++) { await sleep(500); after = await readback(); }
        await sleep(seconds * 1000);
        after = (await readback()) ?? after;
      }
      return { before, after };
    } finally {
      const active = await this.state();
      if (active.projectId === this.project.id && active.phase !== 'idle') await this.stopRun();
      this.started = false;
    }
  }


  /**
   * One Mode on the Quest, by itself: the disposable app saves the Mode, starts over the cable, and the panel's own reading of the
   * run is taken once the app has drawn. Resolves to what the run really used: the lane (XR Build Dev or Meta Browser), whether
   * the panel saw a fallback from MR to VR, and whether XR Build Dev is installed on the Quest.
   */
  async runHeadsetMode(mode, seconds, step) {
    await this.stopAny();
    let view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    if (view.platform !== 'headset') view = await this.runOnDesktop(view, 'headset');
    const { mode: _saved, ...general } = view.values.general ?? {};
    await api(this.port, 'PUT', `/api/projects/${this.id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision, values: { ...view.values, general: mode === 'vr' ? { ...general, mode } : general } });
    view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    const device = await api(this.port, 'GET', '/api/headset/device?connection=cable');
    if (device.problem || device.setup || !device.quest) throw new Error(device.reason ?? 'No Quest is ready over the cable');
    this.started = true;
    try {
      await api(this.port, 'POST', `/api/projects/${this.id}/headset-run`, { receipt: view.receipt, mode: 'dev', connection: 'cable' }, 600000);
      let drawn = null, prompted = false;
      for (const deadline = Date.now() + 240000; Date.now() < deadline && !drawn; await sleep(500)) {
        const { state } = await api(this.port, 'GET', '/api/run');
        if (state.projectId !== this.project.id) continue;
        if (state.phase === 'running' && state.headset?.frameReady) drawn = state.headset;
        else if (!prompted && state.headset?.stage === 'enter' && !state.headset.automatic) { prompted = true; step('press Enter in Meta Browser on the headset to continue.'); }
      }
      if (!drawn) throw new Error('The app did not draw an immersive frame in 240 s.');
      await sleep(seconds * 1000);
      const { state } = await api(this.port, 'GET', '/api/run');
      const now = state.projectId === this.project.id ? state.headset : null;
      return { lane: drawn.automatic ? 'XR Build Dev' : 'Meta Browser', runtimeInstalled: device.runtime?.installed ?? null, drawn: !!now?.frameReady, fellBack: !!now?.mrFallback, stillRunning: state.phase === 'running' };
    } finally {
      const active = await this.state();
      if (active.projectId === this.project.id && active.phase !== 'idle') await this.stopRun();
      this.started = false;
    }
  }

  /**
   * One Input choice on the Quest, by itself: the disposable app saves the ticks (`inputs`, the Display > Input list; null keeps
   * both), starts over the cable, and for `seconds` the panel's reading of what the page's session reported is polled twice a
   * second. Resolves to every distinct reading in the order first seen, and the lane.
   */
  async runHeadsetInputs(inputs, seconds, step) {
    await this.stopAny();
    let view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    if (view.platform !== 'headset') view = await this.runOnDesktop(view, 'headset');
    const { inputs: _saved, ...general } = view.values.general ?? {};
    await api(this.port, 'PUT', `/api/projects/${this.id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision, values: { ...view.values, general: inputs ? { ...general, inputs } : general } });
    view = await api(this.port, 'GET', `/api/projects/${this.id}/portable-run`);
    const device = await api(this.port, 'GET', '/api/headset/device?connection=cable');
    if (device.problem || device.setup || !device.quest) throw new Error(device.reason ?? 'No Quest is ready over the cable');
    this.started = true;
    try {
      await api(this.port, 'POST', `/api/projects/${this.id}/headset-run`, { receipt: view.receipt, mode: 'dev', connection: 'cable' }, 600000);
      let drawn = null, prompted = false;
      for (const deadline = Date.now() + 240000; Date.now() < deadline && !drawn; await sleep(500)) {
        const { state } = await api(this.port, 'GET', '/api/run');
        if (state.projectId !== this.project.id) continue;
        if (state.phase === 'running' && state.headset?.frameReady) drawn = state.headset;
        else if (!prompted && state.headset?.stage === 'enter' && !state.headset.automatic) { prompted = true; step('press Enter in Meta Browser on the headset to continue.'); }
      }
      if (!drawn) throw new Error('The app did not draw an immersive frame in 240 s.');
      const seen = [];
      let running = true;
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
    const begun = Date.now();
    let said = null, kept = -10;
    for (;;) {
      const state = await this.state();
      if (state.phase !== 'running' || state.projectId !== this.project.id) throw new Error(`${this.label} stopped while its hand tracking was starting. ${(state.last?.lines ?? []).slice(-5).join(' | ')}`);
      const s = state.status ?? {}, hands = handReadiness(s), waited = Math.floor((Date.now() - begun) / 1000);
      if (hands.kind === 'stop') throw new Error(hands.text);
      if (hands.kind === 'ready') {
        this.log.clearProgress();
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
    while (Date.now() - begun < seconds * 1000) {
      const state = await this.state();
      if (state.phase !== 'running' || state.projectId !== this.project.id) throw new Error(`${this.label} stopped during "${name}". ${(state.last?.lines ?? []).slice(-5).join(' | ')}`);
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

  /** Waits for the 60-second hand timeline of this run to finish and returns it; null when there is none. */
  async timelineTrace() {
    for (let i = 0; i < 30 && this.timeline.phase === 'capturing'; i++) {
      await sleep(1000);
      const t = (await this.state()).handTimeline;
      if (t && t.projectId === this.project.id) { this.timeline.id = t.id; this.timeline.phase = t.phase; }
    }
    if (this.timeline.phase !== 'ready') return null;
    return api(this.port, 'GET', `/api/projects/${this.id}/hand-timeline/${this.timeline.id}`).catch(() => null);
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
      try { await this.stopRun(); } catch (error) { this.note(`Could not close ${this.label}: ${error.message}`); }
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
// Summaries

const pct = (values, p) => { const s = values.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.max(0, Math.ceil(s.length * p) - 1)] : null; };
const fmt = x => x === null || x === undefined || !Number.isFinite(x) ? '-' : x.toFixed(1);
const median = values => pct(values, 0.5);
const lowest = values => pct(values, 0);

function phaseSummary(phase) {
  const settled = phase.samples.filter(s => s.t >= SETTLE_S);
  const page = settled.map(s => s.pageFps), hands = settled.map(s => s.handsHz);
  const seen = phase.samples.filter(s => s.hands > 0).length;
  return `${phase.name.padEnd(9)} page ${fmt(median(page))} fps (lowest ${fmt(lowest(page))}) | hands ${fmt(median(hands))} fps (lowest ${fmt(lowest(hands))}) | a hand seen in ${seen} of ${phase.samples.length} s`;
}

export function sampleTable(phase) {
  return [`${phase.name}, every second: s | page fps | hand fps | hands | hand state`,
    ...phase.samples.map(s => `${String(s.t).padStart(4)} | ${fmt(s.pageFps).padStart(6)} | ${fmt(s.handsHz).padStart(6)} | ${s.hands ?? '-'} | ${s.handState}${s.handText ? `: ${s.handText}` : ''}`)];
}

// Hosts name tracking rates in fps; hosts built before that change wrote Hz.
function pacingByPhase(lines) {
  const phases = new Map();
  let sync = null, eye = null, images = null;
  for (const line of lines) {
    const g = /frame governor (on|off), lowest (\d+) fps, tracking target (\d+) (?:fps|Hz), step (\d+) fps/.exec(line);
    if (g) { sync = g[1] === 'off' ? 'Sync off' : `Sync on (Render ${g[2]}, Tracking ${g[3]}, Rate step ${g[4]})`; continue; }
    // The page logs Eye width only when it changes what it draws, so a run at Full has no such line until Panel.
    const e = /\[render\] eye width (?:full\b|panel: drawn (\d+x\d+))/.exec(line);
    if (e) { eye = e[1] ? `Eye width Panel (drawn ${e[1]} per eye)` : 'Eye width Full'; continue; }
    const c = CAMERA_IMAGES.exec(line);
    if (c) { images = `camera images ${c[2]}`; continue; }
    const p = /pacing \(([^)]*)\): page ([\d.]+) fps, tracking ([\d.]+) (?:fps|Hz), pass ([\d.]+) ms/.exec(line);
    if (!p) continue;
    const current = [sync, eye, images].filter(Boolean).join(', ') || 'start (saved settings)';
    if (!phases.has(current)) phases.set(current, []);
    phases.get(current).push({ page: Number(p[2]), tracking: Number(p[3]), pass: Number(p[4]) });
  }
  return phases;
}

/**
 * The host's pacing reports from host.log, one line per state of Sync render with tracking, Eye width and the camera
 * images; `run` names the run when a check reads the host.log of more than one.
 */
export function pacingSummary(hostLines, run = null) {
  const out = [`Host pacing reports${run ? ` of the ${run} run` : ''}, every 5 s (median page fps, tracking fps, tracker pass ms; pass max):`];
  if (!hostLines) return [...out, 'host.log was not readable.'];
  const phases = pacingByPhase(hostLines);
  if (!phases.size) out.push('No pacing reports: the host paced frames by its clock (no hand input or no host-driven frames).');
  for (const [name, rows] of phases) out.push(`${name}: page ${fmt(median(rows.map(r => r.page)))} | tracking ${fmt(median(rows.map(r => r.tracking)))} fps | pass ${fmt(median(rows.map(r => r.pass)))} ms (max ${fmt(Math.max(...rows.map(r => r.pass)))}) | ${rows.length} reports`);
  return out;
}

const signed = x => x === null || !Number.isFinite(x) ? '-' : `${x >= 0 ? '+' : ''}${x.toFixed(1)}`;

/** The width x height per eye the page drew in most settled seconds of a phase, from the host's status. */
function drawnSize(phase) {
  const counts = new Map();
  for (const s of phase.samples) if (s.t >= SETTLE_S && s.eyeW && s.eyeH) { const k = `${s.eyeW}x${s.eyeH}`; counts.set(k, (counts.get(k) ?? 0) + 1); }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * The results of the eyewidth check: the two rates the header fps widgets show (page and hand tracking) at Full and at
 * Panel, how wide each eye was drawn, the difference, whether this display squeezes each eye at all, and the verdict.
 * `report` is the run's { page, shown } eye width, or null when the page did not say; `verdict` is null when unasked.
 */
export function eyeWidthResults({ full, panel, report, verdict }) {
  const settled = (phase, key) => median(phase.samples.filter(s => s.t >= SETTLE_S).map(s => s[key]));
  const gap = key => { const a = settled(panel, key), b = settled(full, key); return a === null || b === null ? null : a - b; };
  const drawn = { full: drawnSize(full), panel: drawnSize(panel) };
  const out = [`Status samples after ${SETTLE_S} s settling (median, lowest):`,
    `${phaseSummary(full)} | drawn ${drawn.full ?? '-'} per eye`,
    `${phaseSummary(panel)} | drawn ${drawn.panel ?? '-'} per eye`,
    `Panel minus Full (medians): page ${signed(gap('pageFps'))} fps | hands ${signed(gap('handsHz'))} fps`];
  if (!report) out.push('The page did not say how wide the display shows each eye, so Panel drew the whole width like Full. Update XR Build, then run this again.');
  else if (report.shown >= report.page) out.push(`This display shows each eye at the page's whole width (${report.page} px), so Panel draws the same as Full here.`);
  else {
    out.push(`The display shows ${report.shown} of each ${report.page}-pixel eye, so Panel draws ${Math.round((100 * report.shown) / report.page)}% of the pixels Full draws.`);
    const width = Number(drawn.panel?.split('x')[0]);
    if (width >= report.page) out.push(`Panel did not take effect: the page kept drawing ${drawn.panel} per eye.`);
  }
  out.push(verdict === null ? 'What you saw at Panel: not asked (unattended run).' : `What you saw at Panel: ${verdict}`);
  return out;
}

// Hand timeline summary. The event layout (kind codes and fields) is the panel's hand timeline export (docs/debug.md).
const row = (label, values) => `${label.padEnd(26)} p50 ${fmt(pct(values, .5)).padStart(6)}  p95 ${fmt(pct(values, .95)).padStart(6)}  p5 ${fmt(pct(values, .05)).padStart(6)}  n ${values.filter(Number.isFinite).length}`;
const firstAtOrAfter = (sorted, t, key) => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (key(sorted[m]) < t) lo = m + 1; else hi = m; } return lo; };

/** Hand timeline record kinds; a wrist kind adds x, y, z in micrometres, panel frame. */
const K = { paint: 1, copy: 2, complete: 3, present: 4, sync: 5, camera: 6, member: 7, inference: 8, raw: 9, wire: 10, admit: 11, draw: 12, sample: 13, anchor: 14, drawnWrist: 17, poseWrist: 18 };
/** A host that records no wrist counts drops per kind up to `pageIpc` (16). */
const DROPS_BEFORE_WRISTS = 16;
const metres = e => [e[7] / 1e6, e[8] / 1e6, e[9] / 1e6];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * How evenly the drawn wrist steps, as `packages/sdk/test/hand-steps.test.ts` measures a replay. The hand's true path is
 * the tracker's own wrist at each pose's capture time, each pose the mean of the 7 poses centred on it within 70 ms, read
 * at each draw's display target. A step counts between consecutive draws of a hand that is not coasting, while the true
 * wrist moves faster than 0.3 m/s. `uneven`: the share of steps along the direction of travel under half or over 1.5 times
 * the true one; `errorMm`: their root mean square difference; `lagMm`: how far the drawn wrist trails the true one on
 * average. Capture times are frame arrivals, a few ms after exposure, so the lag reads a little short.
 */
export function wristSteps(drawn, poses) {
  const byHand = rows => {
    const m = new Map();
    for (const r of rows) { const k = `${r[1]}:${r[3]}`; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return m;
  };
  const posesOf = byHand(poses);
  let draws = 0, uneven = 0, error2 = 0, lag = 0;
  for (const [hand, rows] of byHand(drawn)) {
    const track = [...new Map((posesOf.get(hand) ?? []).map(p => [p[2], p])).values()].sort((a, b) => a[5] - b[5]);
    const path = track.map((p, i) => {
      const near = track.slice(Math.max(0, i - 3), i + 4).filter(q => Math.abs(q[5] - p[5]) < 70).map(metres);
      return { t: p[5], at: [0, 1, 2].map(k => near.reduce((sum, q) => sum + q[k], 0) / near.length) };
    });
    const truthAt = t => {
      const i = firstAtOrAfter(path, t, p => p.t);
      if (path[i]?.t === t) return path[i].at;
      const a = path[i - 1], b = path[i];
      if (!a || !b || b.t - a.t > 50) return null;
      const k = (t - a.t) / (b.t - a.t);
      return [0, 1, 2].map(j => a.at[j] + (b.at[j] - a.at[j]) * k);
    };
    let before = null;
    for (const d of [...rows].sort((a, b) => a[2] - b[2])) {
      const truth = d[4] === 0 && d[6] > 0 ? truthAt(d[6]) : null;
      const now = truth ? { id: d[2], t: d[6], drawn: metres(d), truth } : null, from = before;
      before = now;
      if (!now || !from || now.id !== from.id + 1 || now.t <= from.t) continue;
      const real = dist3(now.truth, from.truth);
      if (real / ((now.t - from.t) / 1000) < 0.3) continue;
      const along = (a, b) => [0, 1, 2].reduce((sum, k) => sum + (b[k] - a[k]) * (now.truth[k] - from.truth[k]) / real, 0);
      const step = along(from.drawn, now.drawn);
      draws++;
      if (step < 0.5 * real || step > 1.5 * real) uneven++;
      error2 += (step - real) ** 2;
      lag += along(now.drawn, now.truth);
    }
  }
  return { draws, uneven: draws ? uneven / draws : null, errorMm: draws ? Math.sqrt(error2 / draws) * 1000 : null, lagMm: draws ? lag / draws * 1000 : null };
}

/**
 * The display refreshes between the first and last picture the display took, and how many of them showed a picture that an
 * earlier refresh already showed. A refresh is counted from the time of its DXGI sync, on the grid of the median gap between
 * syncs (the display's refresh counters read 0 on some displays), and the pictures are the page copies the syncs belong to.
 */
export function refreshRepeats(syncs, presentById) {
  const rows = [...syncs].sort((a, b) => a[5] - b[5]);
  if (rows.length < 2) return { total: 0, repeated: 0, pictures: 0 };
  const gaps = rows.slice(1).map((e, i) => e[5] - rows[i][5]).filter(g => g < 25);
  const period = median(gaps) ?? 1000 / 60;
  const pictures = new Set();
  for (const sync of rows) {
    const present = presentById.get(sync[1]);
    pictures.add(present ? present[2] : `sync-${sync[1]}`);
  }
  const total = Math.round((rows.at(-1)[5] - rows[0][5]) / period) + 1;
  return { total, repeated: Math.max(0, total - pictures.size), pictures: pictures.size };
}

/**
 * Presents made while an earlier picture was still unshown (XR2-593: one queued picture doubled present to sync to two refreshes).
 * `presents` are sorted by start (field 5); an earlier present counts as queued while its sync (field 5 of `syncByPresent`) is later
 * than this start. A present with no sync was replaced before it showed, so it queues nothing.
 */
export function queuedAhead(presents, syncByPresent) {
  let queued = 0;
  presents.forEach((p, i) => {
    for (let j = i - 1; j >= 0 && j >= i - 8; j--) {
      const s = syncByPresent.get(presents[j][1]);
      if (s && s[5] > p[5]) { queued++; return; }
    }
  });
  return { presents: presents.length, queued, share: presents.length ? (100 * queued) / presents.length : null };
}

/** Wrist speed bins of the jitter readings, m/s (XR2-660): the tracker's noise grows with speed, so one figure would hide it. */
export const SPEED_BINS = [0, 0.05, 0.15, 0.3, 0.5, 0.8, Infinity];
const binName = i => i === SPEED_BINS.length - 2 ? `over ${SPEED_BINS[i]}` : `${SPEED_BINS[i]}-${SPEED_BINS[i + 1]}`;
const rmsOf = values => values.length ? Math.sqrt(values.reduce((sum, x) => sum + x * x, 0) / values.length) : null;

/**
 * The residual of each wrist from the quadratic through the 7 around it (least squares per axis), with the speed that
 * quadratic gives at that wrist. A wrist whose 7 span more than 140 ms (a gap in the track) gives none. `points` are
 * `{ t, p }`, time in ms and position in metres, sorted by time. Residuals and speeds are in metres and m/s.
 */
export function wristResiduals(points) {
  const det = A => A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
  const out = [];
  for (let i = 3; i + 3 < points.length; i++) {
    const w = points.slice(i - 3, i + 4);
    if (w[6].t - w[0].t > 140) continue;
    const t0 = points[i].t, fit = [], vel = [];
    for (let axis = 0; axis < 3; axis++) {
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0;
      for (const q of w) { const x = (q.t - t0) / 1000, y = q.p[axis]; s0++; s1 += x; s2 += x * x; s3 += x ** 3; s4 += x ** 4; y0 += y; y1 += x * y; y2 += x * x * y; }
      const M = [[s0, s1, s2], [s1, s2, s3], [s2, s3, s4]], Y = [y0, y1, y2], D = det(M);
      const column = k => M.map((row, r) => row.map((v, c) => c === k ? Y[r] : v));
      fit.push(det(column(0)) / D); vel.push(det(column(1)) / D);
    }
    out.push({ t: t0, r: Math.hypot(...[0, 1, 2].map(k => points[i].p[k] - fit[k])), speed: Math.hypot(...vel) });
  }
  return out;
}

/** RMS of residuals in mm: per speed bin, while moving (over 0.3 m/s) and while still (under 0.05 m/s). RMS is null with no residual. */
export function jitterReadings(residuals) {
  const mm = keep => residuals.filter(keep).map(x => x.r * 1000);
  const reading = values => ({ rms: rmsOf(values), n: values.length });
  return {
    bins: SPEED_BINS.slice(0, -1).map((low, i) => ({ name: binName(i), ...reading(mm(x => x.speed >= low && x.speed < SPEED_BINS[i + 1])) })),
    moving: reading(mm(x => x.speed > 0.3)),
    still: reading(mm(x => x.speed < 0.05)),
  };
}

/** The tracker's wrists of each hand as one track: a pose counted once by its sequence, ordered by capture time (field 5). */
function poseTracks(poses) {
  const hands = new Map();
  for (const p of poses) { const k = `${p[1]}:${p[3]}`; if (!hands.has(k)) hands.set(k, new Map()); hands.get(k).set(p[2], p); }
  return new Map([...hands].map(([hand, bySequence]) => [hand, [...bySequence.values()].sort((a, b) => a[5] - b[5])]));
}

/** The hand tracker's wrist jitter by speed, from the tracker wrists of every hand (a window never spans two hands). */
export function poseJitter(poses) {
  const residuals = [];
  for (const track of poseTracks(poses).values()) residuals.push(...wristResiduals(track.map(p => ({ t: p[5], p: metres(p) }))));
  return jitterReadings(residuals);
}

/** The drawn wrist's jitter: the same residual over the 7 draws around each, at their display targets, coasting draws left out. */
export function drawnJitter(drawn) {
  const hands = new Map();
  for (const d of drawn) if (d[4] === 0 && d[6] > 0) { const k = `${d[1]}:${d[3]}`; if (!hands.has(k)) hands.set(k, []); hands.get(k).push(d); }
  const residuals = [];
  for (const rows of hands.values()) residuals.push(...wristResiduals(rows.sort((a, b) => a[2] - b[2]).map(d => ({ t: d[6], p: metres(d) }))));
  return jitterReadings(residuals);
}

/**
 * How old the pose a draw used was, in ms: at the page's sample and at the draw's display target. The pose is the newest
 * one the page had admitted of the drawn hand when it sampled. `admits` maps a pose's sequence to its admission time and
 * `samples` a draw (`document:id`) to its sample record (time in field 5, display target in field 6).
 */
export function poseAges(drawn, poses, admits, samples) {
  const lists = new Map();
  for (const [hand, track] of poseTracks(poses)) lists.set(hand, track.filter(p => admits.has(p[2])).map(p => ({ admit: admits.get(p[2]), capture: p[5] })).sort((a, b) => a.admit - b.admit));
  const atSample = [], atTarget = [];
  for (const d of drawn) {
    const s = d[4] === 0 ? samples.get(`${d[1]}:${d[2]}`) : null, list = lists.get(`${d[1]}:${d[3]}`);
    if (!s || !list) continue;
    const pose = list[firstAtOrAfter(list, s[5] + 1e-6, q => q.admit) - 1];
    if (!pose) continue;
    atSample.push(s[5] - pose.capture);
    if (s[6] > 0) atTarget.push(s[6] - pose.capture);
  }
  return { atSample, atTarget };
}

/** How long the page holds a hand that left the tracker's results (`graceMs` of the hand filter, packages/runtime/src/hands.ts). */
export const HAND_HOLD_MS = 400;

/**
 * Hands the tracker lost, counted as the page's Hand drops reading counts them (hand-display-timing.ts): a hand missing
 * from tracker results that kept coming, and back within the hold, is a drop; back only after the hold, a lost hand. A
 * hand is missing between two of its poses when they are 1.5 results apart or more and a result lies between them.
 * `results` are the capture times of every tracker result, ms.
 */
export function handLosses(poses, results) {
  const times = [...results].sort((a, b) => a - b);
  const interval = median(times.slice(1).map((t, i) => t - times[i]).filter(g => g < 100));
  const out = { results: times.length, drops: 0, lost: 0 };
  if (interval === null) return out;
  for (const track of poseTracks(poses).values()) {
    for (let i = 1; i < track.length; i++) {
      const from = track[i - 1][5], to = track[i][5];
      if (to - from < 1.5 * interval) continue;
      const between = firstAtOrAfter(times, to - interval / 2, t => t) - firstAtOrAfter(times, from + interval / 2, t => t);
      if (between < 1) continue;
      if (to - from <= HAND_HOLD_MS) out.drops++; else out.lost++;
    }
  }
  return out;
}

export function analyseTimeline(trace) {
  const by = Object.fromEntries(Object.keys(K).map(k => [k, []]));
  const names = Object.fromEntries(Object.entries(K).map(([k, v]) => [v, k]));
  for (const e of trace.events) if (names[e[0]]) by[names[e[0]]].push(e);
  const seconds = (trace.endQpcMs - trace.startQpcMs) / 1000;
  // An ID seen twice is ambiguous and joins nothing.
  const unique = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); m.set(k, m.has(k) ? null : r); } return m; };
  const out = {};

  // Camera to page: oldest camera arrival of the frame set behind a hand publication, to the page's admission of it.
  const cameraFrames = unique(by.camera, e => `${e[1]}:${e[2]}:${e[3]}`);
  const setArrivals = new Map();
  for (const m of by.member) {
    const f = cameraFrames.get(`${m[1]}:${m[3]}:${m[4]}`); if (!f) continue;
    const k = `${m[1]}:${m[2]}`; setArrivals.set(k, Math.min(setArrivals.get(k) ?? Infinity, f[5]));
  }
  const raw = unique(by.raw, e => `${e[1]}:${e[2]}`), wire = unique(by.wire, e => e[3]);
  out.cameraToPage = []; out.captureToPage = []; out.cameraToPublish = []; out.inference = by.inference.map(e => e[6] - e[5]);
  for (const a of by.admit) {
    const w = wire.get(a[2]), r = w && raw.get(`${w[1]}:${w[2]}`); if (!r) continue;
    const oldest = r[3] ? setArrivals.get(`${r[1]}:${r[3]}`) : undefined;
    if (oldest !== undefined) out.cameraToPage.push(a[5] - oldest);
    if (r[6] > 0) out.captureToPage.push(a[5] - r[6]);
  }
  for (const r of by.raw) { const oldest = r[3] ? setArrivals.get(`${r[1]}:${r[3]}`) : undefined; if (oldest !== undefined) out.cameraToPublish.push(r[5] - oldest); }

  // Exact native chain: paint -> copy -> first Present of that copy -> matched DXGI sync.
  const paints = [...by.paint].sort((a, b) => a[5] - b[5]);
  const copyByPaint = unique(by.copy, e => e[2]);
  const presents = [...by.present].filter(e => e[4] === 0).sort((a, b) => a[5] - b[5]);
  const firstPresentOfCopy = new Map();
  for (const p of presents) if (p[2] && !firstPresentOfCopy.has(p[2])) firstPresentOfCopy.set(p[2], p);
  const syncByPresent = unique(by.sync, e => e[1]);
  const completeByCopy = unique(by.complete, e => e[1]);
  out.paintToCopy = []; out.copyToComplete = []; out.copyToPresent = []; out.presentToSync = []; out.presentCall = [];
  const chainOfPaint = new Map();
  for (const p of paints) {
    const c = copyByPaint.get(p[1]); if (!c) continue;
    out.paintToCopy.push(c[5] - p[5]);
    const done = completeByCopy.get(c[1]); if (done) out.copyToComplete.push(done[5] - c[5]);
    const pr = firstPresentOfCopy.get(c[1]); if (!pr) continue;
    out.copyToPresent.push(pr[5] - c[5]); out.presentCall.push(pr[6] - pr[5]);
    const s = syncByPresent.get(pr[1]);
    if (s) out.presentToSync.push(s[5] - pr[5]);
    chainOfPaint.set(p[1], { present: pr[5], sync: s ? s[5] : null });
  }

  // Draw to paint has no shared ID, so it is bounded: the first paint after the draw ended (fast) or the second (slow).
  const draws = [...by.draw].filter(e => e[6] >= e[5]).sort((a, b) => a[6] - b[6]);
  const samples = unique(by.sample, e => `${e[1]}:${e[2]}`);
  const anchorsOf = new Map();
  for (const a of by.anchor) { const k = `${a[1]}:${a[2]}`; if (!anchorsOf.has(k)) anchorsOf.set(k, []); anchorsOf.get(k).push(a[3]); }
  const presentStarts = presents.map(p => p[5]);
  const lead = [];
  for (const k of ['drawToPaintFast', 'drawToPaintSlow', 'sampleToDraw', 'drawCpu', 'sampleToSyncFast', 'sampleToSyncSlow', 'missFast', 'missSlow', 'eyeToSyncFast', 'eyeToSyncSlow', 'captureToSyncFast', 'captureToSyncSlow']) out[k] = [];
  for (const d of draws) {
    const s = samples.get(`${d[1]}:${d[2]}`);
    out.drawCpu.push(d[6] - d[5]);
    const i = firstAtOrAfter(paints, d[6], e => e[5]);
    const fast = paints[i], slow = paints[i + 1];
    if (fast) out.drawToPaintFast.push(fast[5] - d[6]);
    if (slow) out.drawToPaintSlow.push(slow[5] - d[6]);
    if (!s) continue;
    out.sampleToDraw.push(d[6] - s[5]);
    if (s[6] > 0) lead.push(s[6] - s[5]);
    // The eyes the page drew with were published just before the last Present that started before its sample.
    const j = firstAtOrAfter(presentStarts, s[5], t => t) - 1;
    const eyeAt = j >= 0 ? presentStarts[j] : null;
    const captures = (anchorsOf.get(`${d[1]}:${d[2]}`) ?? []).map(seq => { const w = wire.get(seq), r = w && raw.get(`${w[1]}:${w[2]}`); return r && r[6] > 0 ? r[6] : null; }).filter(x => x !== null);
    const capture = captures.length ? Math.max(...captures) : null;
    for (const [name, paint] of [['Fast', fast], ['Slow', slow]]) {
      const chain = paint && chainOfPaint.get(paint[1]);
      if (!chain || chain.sync === null) continue;
      out[`sampleToSync${name}`].push(chain.sync - s[5]);
      if (s[6] > 0) out[`miss${name}`].push(chain.sync - s[6]);
      if (eyeAt !== null) out[`eyeToSync${name}`].push(chain.sync - eyeAt);
      if (capture !== null) out[`captureToSync${name}`].push(chain.sync - capture);
    }
  }
  out.lookAhead = lead;
  out.queuedAhead = queuedAhead(presents, syncByPresent);
  out.refreshes = refreshRepeats(by.sync, unique(by.present, e => e[1]));
  const gaps = list => list.slice(1).map((t, i) => t - list[i]);
  out.presentGap = gaps(presentStarts);
  const rate = n => seconds > 0 ? n / seconds : 0;
  out.rates = { draw: rate(draws.length), paint: rate(paints.length), present: rate(presents.length), sync: rate(by.sync.length), raw: rate(by.raw.length), admit: rate(by.admit.length) };
  out.counts = { draws: draws.length, samples: by.sample.length, paints: paints.length, copies: by.copy.length, wholeCopies: by.copy.filter(e => e[3] === 1).length, presents: presents.length, syncs: by.sync.length, cameras: by.camera.length, raws: by.raw.length, admits: by.admit.length, anchors: by.anchor.length, drawnWrists: by.drawnWrist.length, poseWrists: by.poseWrist.length };
  out.wristsRecorded = (trace.drops ?? []).length > DROPS_BEFORE_WRISTS;
  out.wristSteps = wristSteps(by.drawnWrist, by.poseWrist);
  out.poseJitter = poseJitter(by.poseWrist);
  out.drawnJitter = drawnJitter(by.drawnWrist);
  out.poseAge = poseAges(by.drawnWrist, by.poseWrist, new Map(by.admit.map(e => [e[2], e[5]])), samples);
  out.handLoss = handLosses(by.poseWrist, [...raw.values()].filter(r => r && r[6] > 0).map(r => r[6]));
  out.seconds = seconds;
  out.drops = trace.drops ?? [];
  out.pageTailUnknown = trace.pageTailUnknown;
  return out;
}

const wristRow = a => `${'wrist steps'.padEnd(26)} ${
  !a.wristsRecorded ? 'not recorded: this host records no wrist. Use Update, then Rebuild in the panel, and run the check again.'
  : !a.counts.drawnWrists ? 'no drawn wrist: no hand was drawn, or the app was built before wrist records.'
  : !a.wristSteps.draws ? `none with the hand moving faster than 0.3 m/s, of ${a.counts.drawnWrists} drawn wrists`
  : `uneven ${(a.wristSteps.uneven * 100).toFixed(0)}%  step error ${a.wristSteps.errorMm.toFixed(2)} mm  lag ${a.wristSteps.lagMm.toFixed(1)} mm  n ${a.wristSteps.draws}`}`;

/** The hand tracker's wrist jitter by speed: RMS residual of each tracker wrist from the quadratic through the 7 around it, mm (n). */
const jitterRow = a => `${'wrist jitter by speed'.padEnd(26)} ${
  !a.wristsRecorded ? 'not recorded: this host records no wrist. Use Update, then Rebuild in the panel, and run the check again.'
  : !a.counts.poseWrists ? 'no tracker wrist: hand tracking gave no pose to the page.'
  : `${a.poseJitter.bins.map(b => `${b.name} m/s ${b.rms === null ? '-' : b.rms.toFixed(2)} (${b.n})`).join(' | ')} mm`}`;

export function timelineReport(a, label) {
  return [
    `Hand timeline | ${label} | ${a.seconds.toFixed(1)} s`,
    `rates/s draw ${a.rates.draw.toFixed(1)} paint ${a.rates.paint.toFixed(1)} present ${a.rates.present.toFixed(1)} sync ${a.rates.sync.toFixed(1)} hands ${a.rates.raw.toFixed(1)} admit ${a.rates.admit.toFixed(1)}`,
    `counts ${Object.entries(a.counts).map(([k, v]) => `${k} ${v}`).join(' ')} | drops ${a.drops.reduce((x, y) => x + y, 0)} tail ${a.pageTailUnknown ? 'unknown' : 'ok'}`,
    row('look-ahead used (ms)', a.lookAhead),
    row('camera->page', a.cameraToPage),
    row('capture->page', a.captureToPage),
    row('camera->publish', a.cameraToPublish),
    row('inference', a.inference),
    row('sample->draw end', a.sampleToDraw),
    row('draw->paint fast', a.drawToPaintFast),
    row('draw->paint slow', a.drawToPaintSlow),
    row('paint->copy', a.paintToCopy),
    row('copy->gpu done seen', a.copyToComplete),
    row('copy->present', a.copyToPresent),
    row('present call', a.presentCall),
    row('present->sync', a.presentToSync),
    row('present gap', a.presentGap),
    row('sample->sync fast', a.sampleToSyncFast),
    row('sample->sync slow', a.sampleToSyncSlow),
    row('sync-target fast', a.missFast),
    row('sync-target slow', a.missSlow),
    row('eye poll->sync fast', a.eyeToSyncFast),
    row('eye poll->sync slow', a.eyeToSyncSlow),
    row('capture->sync fast', a.captureToSyncFast),
    row('capture->sync slow', a.captureToSyncSlow),
    `queued ahead ${a.queuedAhead.queued} of ${a.queuedAhead.presents} presents had an earlier picture still unshown${a.queuedAhead.share === null ? '' : ` (${a.queuedAhead.share.toFixed(0)}%)`}`,
    `refreshes ${a.refreshes.total}, of which ${a.refreshes.repeated} showed a picture again (${a.refreshes.pictures} pictures)`,
    jitterRow(a),
    wristRow(a),
  ].join('\n');
}

// The present check: the same hand timeline read with the host's present option off and on.

/** The trace without its first `skipMs`, which hold the page settling after the start (every event has its time in field 5). */
export function settledTimeline(trace, skipMs = SETTLE_S * 1000) {
  const from = trace.startQpcMs + skipMs;
  return { ...trace, startQpcMs: from, events: trace.events.filter(e => e[5] >= from) };
}

// The plan's bar for this log: the picture reaches the display within about one refresh of the call (present to sync of
// 17 ms or less) and sample to sync falls by a refresh or so. Tracking and page rates wander by a few fps between two runs.
const PRESENT_GAIN_MS = 15;
const PRESENT_TO_SYNC_MS = 17;
const RATE_LOSS_FPS = 3;
const REPEAT_RISE_POINTS = 5;

/** The readings of one variant, from its hand timeline and its status samples (null where the run gave none). */
export function presentReadings({ analysis, phase }) {
  const settled = phase.samples.filter(s => s.t >= SETTLE_S);
  const share = analysis.refreshes.total ? (100 * analysis.refreshes.repeated) / analysis.refreshes.total : null;
  return {
    presentCall: median(analysis.presentCall), presentToSync: median(analysis.presentToSync),
    drawToPaint: [median(analysis.drawToPaintFast), median(analysis.drawToPaintSlow)],
    sampleToSync: [median(analysis.sampleToSyncFast), median(analysis.sampleToSyncSlow)],
    pageFps: median(settled.map(s => s.pageFps)), trackingFps: median(settled.map(s => s.handsHz)),
    queuedShare: analysis.queuedAhead.share,
    refreshes: analysis.refreshes.total, repeated: analysis.refreshes.repeated, repeatedShare: share,
  };
}

/**
 * The results of the present check: both variants side by side, then the verdict. `optionSeen` is whether the host said in its
 * log that it presented at the next refresh. The verdict names the first thing that makes the comparison meaningless, else
 * whether the option shortened sample to sync (the picture's whole way from the hand's sample to the display) and brought present to sync under one refresh, without
 * costing page or tracking fps or more repeated pictures.
 */
export function presentResults({ off, on }) {
  const a = presentReadings(off), b = presentReadings(on);
  const range = ([fast, slow]) => `${fmt(fast)} to ${fmt(slow)}`;
  const lines = [
    `Medians over the settled part of each 60-second hand timeline (after ${SETTLE_S} s), Sync off:`,
    `${''.padEnd(34)}${'option off'.padStart(16)}${'option on'.padStart(16)}`,
    ...[
      ['present call (ms)', x => fmt(x.presentCall)],
      ['present to sync (ms)', x => fmt(x.presentToSync)],
      ['draw to paint (ms)', x => range(x.drawToPaint)],
      ['sample to sync (ms)', x => range(x.sampleToSync)],
      ['presents with a picture queued ahead', x => x.queuedShare === null ? '-' : `${fmt(x.queuedShare)} %`],
      ['page (fps)', x => fmt(x.pageFps)],
      ['tracking (fps)', x => fmt(x.trackingFps)],
      ['refreshes that repeated a picture', x => x.refreshes ? `${x.repeated} of ${x.refreshes}` : '-'],
    ].map(([label, read]) => `${label.padEnd(34)}${read(a).padStart(16)}${read(b).padStart(16)}`),
  ];
  const gain = a.sampleToSync[0] !== null && b.sampleToSync[0] !== null ? a.sampleToSync[0] - b.sampleToSync[0] : null;
  const verdict = (() => {
    if (!on.optionSeen) return 'Not tested: the host did not present at the next refresh with the option on (see the present line of its host.log). Update XR Build, then run this again.';
    if (off.optionSeen) return 'Not tested: the host presented at the next refresh with the option off.';
    if (gain === null || [a.presentCall, b.presentCall].includes(null)) return 'Not tested: a hand timeline gave no complete chain from sample to display. Keep a hand moving in front of the cameras for the whole recording.';
    const losses = [];
    if (a.pageFps !== null && b.pageFps !== null && a.pageFps - b.pageFps > RATE_LOSS_FPS) losses.push(`page fps fell ${fmt(a.pageFps - b.pageFps)}`);
    if (a.trackingFps !== null && b.trackingFps !== null && a.trackingFps - b.trackingFps > RATE_LOSS_FPS) losses.push(`tracking fps fell ${fmt(a.trackingFps - b.trackingFps)}`);
    if (a.repeatedShare !== null && b.repeatedShare !== null && b.repeatedShare - a.repeatedShare > REPEAT_RISE_POINTS) losses.push(`repeated refreshes rose ${fmt(b.repeatedShare - a.repeatedShare)} points`);
    if (losses.length) return `Worse: sample to sync changed by ${signed(-gain)} ms, but ${losses.join(' and ')}.`;
    if (gain >= PRESENT_GAIN_MS && b.presentToSync !== null && b.presentToSync <= PRESENT_TO_SYNC_MS) return `Better: sample to sync fell ${fmt(gain)} ms (the present call ${fmt(a.presentCall)} to ${fmt(b.presentCall)} ms), with page fps, tracking fps and repeated refreshes no worse.`;
    return `No gain: sample to sync changed by ${signed(-gain)} ms and present to sync is ${fmt(b.presentToSync)} ms with the option on; Better needs a fall of ${PRESENT_GAIN_MS} ms or more and present to sync of ${PRESENT_TO_SYNC_MS} ms or less.`;
  })();
  lines.push('', `Verdict: ${verdict}`);
  return lines;
}

// The shake check: five variants of the hand's path to the screen, each from its own hand timeline.

/** Smoothing, the rebuilt corrective skeleton filter (hand-correction-modules.ts). */
const SMOOTHING = { owner: 'core', id: 'experimental-refiner' };
/** Sync render with tracking at the values the plan measured (XR2-660). */
const SHAKE_SYNC = { frameGovernorMinFps: 45, frameGovernorTargetHz: 60, frameGovernorStepFps: 10 };
/** `layer`: null runs no correction layer; else Smoothing alone with these settings, the others at their defaults. */
export const SHAKE_VARIANTS = [
  { file: 'no-layer', column: 'no layer', title: 'No correction layer, Sync render off', sync: false, layer: null },
  { file: 'sync-on', column: 'Sync on', title: 'No correction layer, Sync render on (Render 45, Tracking 60, Rate step 10)', sync: true, layer: null },
  { file: 'smoothing-0', column: 'Smooth 0%', title: 'Smoothing, Prediction 0%, Sync render off', sync: false, layer: { prediction: 0 } },
  { file: 'smoothing-50', column: 'Smooth 50%', title: 'Smoothing, Prediction 50%, Sync render off', sync: false, layer: { prediction: 50 } },
  { file: 'smoothing-100', column: 'Smooth 100%', title: 'Smoothing, Prediction 100%, Sync render off', sync: false, layer: { prediction: 100 } },
];

/** The readings of one variant from its settled hand timeline and its status samples (null or empty where the run gave none). */
export function shakeReadings({ analysis: a, phase }) {
  const settled = phase.samples.filter(s => s.t >= SETTLE_S);
  return {
    poseBins: a.poseJitter.bins, drawnMoving: a.drawnJitter.moving, drawnStill: a.drawnJitter.still,
    steps: a.wristSteps, ageSample: a.poseAge.atSample, ageTarget: a.poseAge.atTarget,
    refreshes: a.refreshes, pageFps: median(settled.map(s => s.pageFps)), trackingFps: median(settled.map(s => s.handsHz)),
    pass: a.inference, loss: a.handLoss, recorded: a.wristsRecorded && a.counts.poseWrists > 0,
  };
}

/**
 * The results of the shake check: every variant in a column, then how each differs from the first. `variants` are
 * `{ column, title, analysis, phase }` in order. No verdict: the log informs the Sync render default and the layer's
 * default Prediction, which the person picks.
 */
export function shakeResults(variants) {
  const reads = variants.map(shakeReadings);
  const width = 14;
  const mm = (reading, digits = 2) => reading.rms === null ? '-' : `${reading.rms.toFixed(digits)} (${reading.n})`;
  const both = (values, f = fmt) => values.length ? `${f(median(values))} / ${f(pct(values, .95))}` : '-';
  const table = (label, read) => `${label.padEnd(44)}${reads.map(r => String(read(r)).padStart(width)).join('')}`;
  const lines = [
    `Medians over the settled part of each hand timeline (after ${SETTLE_S} s). Jitter is RMS in mm, with the number of wrists in brackets.`,
    `${''.padEnd(44)}${variants.map(v => v.column.padStart(width)).join('')}`, '',
  ];
  lines.push(
    'Tracker wrist jitter by speed (m/s):',
    ...reads[0].poseBins.map((b, i) => table(`  ${b.name}`, r => mm(r.poseBins[i]))),
    table('Drawn wrist jitter moving, over 0.3 m/s', r => mm(r.drawnMoving)),
    table('Drawn wrist jitter still, under 0.05', r => mm(r.drawnStill)),
    table('Wrist steps uneven (%)', r => r.steps.draws ? (r.steps.uneven * 100).toFixed(0) : '-'),
    table('Wrist step error (mm)', r => fmt(r.steps.errorMm)),
    table('Lag behind the tracker (mm)', r => fmt(r.steps.lagMm)),
    table('Pose age at sample p50 / p95 (ms)', r => both(r.ageSample)),
    table('Pose age at display target p50 / p95 (ms)', r => both(r.ageTarget)),
    table('Refreshes that repeated a picture', r => r.refreshes.total ? `${r.refreshes.repeated} of ${r.refreshes.total}` : '-'),
    table('Page (fps)', r => fmt(r.pageFps)),
    table('Tracking (fps)', r => fmt(r.trackingFps)),
    table('Tracker pass p50 / p95 (ms)', r => both(r.pass)),
    table('Hands lost: drops / lost', r => `${r.loss.drops} / ${r.loss.lost}`),
    '',
  );
  const base = reads[0], change = (a, b, digits = 2) => a === null || b === null ? 'not measured' : `${b - a >= 0 ? '+' : ''}${(b - a).toFixed(digits)}`;
  lines.push(`Against ${variants[0].column}:`);
  reads.slice(1).forEach((r, i) => lines.push(`  ${variants[i + 1].column}: drawn jitter moving ${change(base.drawnMoving.rms, r.drawnMoving.rms)} mm, lag ${change(base.steps.lagMm, r.steps.lagMm, 1)} mm, page ${change(base.pageFps, r.pageFps, 1)} fps, tracking ${change(base.trackingFps, r.trackingFps, 1)} fps, repeated refreshes ${r.refreshes.total ? `${r.refreshes.repeated} of ${r.refreshes.total}` : '-'}`));
  if (reads.some(r => !r.recorded)) lines.push('', 'A variant shows no wrist figure when its hand timeline holds no tracker wrist: use Update, then Rebuild in the panel, keep a hand moving in front of the cameras, and run the check again.');
  return lines;
}

/**
 * The headset Render variants, one run each. `render` is what the disposable app saves; `live` is a Foveation change made
 * while it runs. Foveation 0.5 and Render scale 100% are what an app with nothing saved runs with.
 */
export const RENDER_VARIANTS = [
  { name: 'Defaults (Anti-aliasing Auto, Render scale 100%, Foveation 0.5)', render: {} },
  { name: 'Anti-aliasing On', render: { antialias: 'on' } },
  { name: 'Anti-aliasing Off', render: { antialias: 'off' } },
  { name: 'Render scale 150%', render: { renderScale: 1.5 } },
  { name: 'Foveation 0, then 1 while running', render: { foveation: 0 }, live: { foveation: 1 } },
  { name: 'Foveation 1', render: { foveation: 1 } },
];

/** One line per variant of what the session really used, then what the readings say about jagged edges. */
export function renderResults(variants) {
  const read = r => !r ? 'the page sent no readback' : `context antialias ${r.contextAntialias ? 'on' : 'off'}, ${r.layer ?? 'no'} layer ${r.width}x${r.height}, foveation ${r.foveation ?? 'not readable'}${r.foveationSupported ? '' : ' (this browser cannot change it)'}, scale ${r.framebufferScale}`;
  const lines = ['Headset Render variants (what the session read back, not what was saved):'];
  for (const v of variants) {
    lines.push(`  ${v.name}: ${read(v.before)}`);
    if (v.live) lines.push(`    after Foveation ${v.live.foveation} while running: ${read(v.after)}`);
  }
  const auto = variants[0]?.before, off = variants.find(v => v.render.antialias === 'off')?.before;
  lines.push('');
  if (!auto) lines.push('Auto gave no readback, so nothing can be said about the jagged edges.');
  else if (auto.contextAntialias) lines.push(`Auto already creates the context with anti-aliasing${off && !off.contextAntialias ? ' and Off turns it off' : ''}: the jagged edges are not from the Auto choice. Compare the Foveation and Render scale lines above.`);
  else lines.push('Auto creates the context without anti-aliasing in this headset: that is a cause of jagged edges. On should fix it.');
  return lines;
}

/** The Modes the mode check starts, each by itself. */
export const MODE_VARIANTS = [{ mode: 'vr', name: 'VR' }, { mode: 'mr', name: 'MR' }];

/**
 * One line per Mode of what the run really used, then what the lane means. The panel reports a fallback only for MR, so an MR run
 * with no fallback was accepted as mixed reality and a VR run was always VR.
 */
export function modeResults(variants) {
  const lines = ['Headset Mode (what the run used, not what was saved):'];
  for (const v of variants) {
    const r = v.reading;
    if (!r) { lines.push(`  ${v.name}: no reading`); continue; }
    const used = !r.drawn ? 'no immersive frame was drawn' : v.mode === 'vr' ? 'VR' : r.fellBack ? 'VR (MR was not available, the blue notice shows)' : 'MR';
    lines.push(`  ${v.name} saved: ${used}, started through ${r.lane}${r.stillRunning ? '' : ', but the run had ended when it was read'}`);
  }
  const lanes = [...new Set(variants.map(v => v.reading?.lane).filter(Boolean))];
  lines.push('', lanes.length ? `Lane covered by this run: ${lanes.join(', ')}. Run the check again with XR Build Dev ${lanes[0] === 'XR Build Dev' ? 'removed (Remove under Headset in the panel)' : 'installed (Install under Headset in the panel)'} to cover the other lane.` : 'No lane was read.');
  return lines;
}

/** The Input ticks the inputs check starts, each by itself: what is saved (`null`: nothing, so both are ticked) and what to do. */
export const INPUT_VARIANTS = [
  { name: 'Hands only', inputs: ['hand'], hands: true, controllers: false, cue: 'raise your hands in front of you, then pick up a controller and press its trigger: only the hands should work.' },
  { name: 'Controllers only', inputs: ['controller'], hands: false, controllers: true, cue: 'pick up the controllers, then put them down and raise your hands: only the controllers should work.' },
  { name: 'Both', inputs: null, hands: true, controllers: true, cue: 'put the controllers down and touch a button with a hand, pick one up, then hold one controller and touch with the other hand.' },
];

/**
 * One line per Input choice: the distinct readings the page's session reported, in order, as hands drawn : active controllers :
 * controllers only tracked, and whether they match the ticks. Hand and controller at once is reported, never required: it depends
 * on Meta's browser, and a headset that only switches between them never shows a reading with both.
 */
export function inputsResults(variants) {
  const lines = ['Headset Hands and Controllers (what the session reported, not what was saved):'];
  for (const v of variants) {
    const seen = v.reading?.seen;
    if (!seen) { lines.push(`  ${v.name}: no reading`); continue; }
    if (!seen.length) { lines.push(`  ${v.name}: the page reported no inputs`); continue; }
    const most = key => Math.max(...seen.map(r => r[key]));
    const wrong = [!v.hands && most('hands') > 0 ? 'a hand was drawn although Hands is off' : '', !v.controllers && most('controllers') + most('tracked') > 0 ? 'a controller was read although Controllers is off' : ''].filter(Boolean);
    lines.push(`  ${v.name}: ${seen.map(r => `${r.hands}:${r.controllers}:${r.tracked}`).join('  ')}  (hands:controllers:tracked)  ${wrong.length ? `WRONG: ${wrong.join('; ')}` : 'matches the ticks'}${v.reading.stillRunning ? '' : ', but the run had ended when it was read'}`);
    if (v.hands && v.controllers) {
      const together = seen.some(r => r.hands > 0 && r.controllers > 0);
      lines.push(`    hand and controller at the same time: ${together ? 'seen' : 'not seen (this headset or browser may only switch between them, or you did not hold both)'}`);
      lines.push(`    a controller tracked but not active: ${seen.some(r => r.tracked > 0) ? 'seen' : 'not seen'}`);
    }
  }
  const lanes = [...new Set(variants.map(v => v.reading?.lane).filter(Boolean))];
  lines.push('', lanes.length ? `Lane: ${lanes.join(', ')}.` : 'No lane was read.');
  return lines;
}

// ---------------------------------------------------------------------------------------------------------------
// The checks. Each one starts the app, holds its phases and returns the lines of its Results section.
// docs/pc-checks.md says how to add one.

const MOVE = 'Sit in front of the display and keep one hand moving in front of the cameras, at medium to fast speed.';

// How long an unattended run waits for the cable to be unplugged, and a person at the window.
const UNPLUG_WAIT_S = 120, UNPLUG_ASKED_S = 30;
// How long the wake check lets the headset sleep before Play (and again with the app open) when nobody answers the window.
export const WAKE_WAIT_S = { asleep: 120, again: 240 };
const pressEnter = async text => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try { return await rl.question(text); } finally { rl.close(); }
};
const RUNNERS = {
  async wake(run, options, step) {
    const seconds = secondsOf('wake', options), results = [];
    const sleepFirst = async () => {
      if (interactive()) await pressEnter('Press Enter once the headset is off your head and its screen is dark> ');
      else { run.note(`Unattended run: waiting ${WAKE_WAIT_S.asleep} s for the headset to fall asleep.`); await sleep(WAKE_WAIT_S.asleep * 1000); }
    };
    // Only what the run log shows counts, and only in order: the sleeping reading, the put-on the headset acknowledged, an awake
    // reading, then the hand-back. A broadcast acknowledgement is not proof that the headset woke; the awake reading is.
    const describe = (name, drawn) => {
      const at = pattern => drawn.lines.findIndex(line => pattern.test(line));
      const read = at(/headset power \S*(?:asleep|dozing|sleep|standby)/);
      const worn = at(/put-on simulated/), awake = at(/headset awake/), back = at(/proximity sensor handed back/);
      const woke = read >= 0 && worn > read && awake > worn;
      const words = (drawn.lines.find(line => /headset power/.test(line)) ?? '').replace(/^.*headset power /, '').replace(/ \+\d+ms$/, '') || 'no reading logged';
      const parts = [`${name}: ${drawn.quest.name}, first power reading ${words}`];
      parts.push(read < 0 ? 'not read as asleep before Play, so waking was not exercised' : woke ? 'read as asleep, then the put-on was acknowledged, then an awake reading followed' : 'read as asleep, but the put-on and awake readings are missing or out of order');
      parts.push(`the app drew in ${drawn.lane}${drawn.enterPrompted ? '; the panel asked for Enter by hand, so Play alone did not enter XR' : '; no Enter prompt was seen while polling'}`);
      parts.push(back > awake && awake >= 0 ? 'the proximity sensor was handed back after the awake reading' : 'no hand-back after an awake reading was logged');
      return `${parts.join('; ')}.`;
    };
    // A person's answer and the panel's lease say different things, so they are kept apart and never replace each other.
    let survival = 'not measured: the run ended before the headset slept again';
    const ended = drawn => drawn.ended ? ` The cable run ended (${drawn.ended}) before the check finished.` : '';
    const failures = [];
    try {
      const cable = await run.runOnHeadset('cable', seconds, run.headsetSource, async () => {
        step(`the app is drawing. Take the headset off again and leave it about ${Math.round(WAKE_WAIT_S.again / 60)} minutes, until its screen is dark, with the app still open.`);
        await sleep(WAKE_WAIT_S.again * 1000);
        const { state } = await api(run.port, 'GET', '/api/run');
        const lease = state.phase === 'running' && state.headset?.frameReady === true;
        run.note(`After the headset slept again the panel shows the run ${state.phase}${lease ? ' and still drawing' : ' and not drawing'}.`);
        survival = `the second sleep is unconfirmed (the check only waited ${Math.round(WAKE_WAIT_S.again / 60)} min); the panel's run is ${state.phase}${lease ? ' and reports a drawn frame (its lease, not a wearer’s view)' : state.phase === 'running' ? ' without a drawn frame' : ''}`;
        if (interactive()) {
          const answer = (await pressEnter('Put the headset on. Does the app still draw (y or n)?> ')).trim();
          survival += `; the wearer ${/^y/i.test(answer) ? 'saw it still drawing' : /^n/i.test(answer) ? 'saw it not drawing' : 'gave no clear answer'}`;
        } else survival += '; no wearer answered';
      }, { reload: false, tolerateEnd: true, beforeStart: async () => {
        step('take the headset off and let it fall asleep. Do not touch it again: Play must wake it.');
        await sleepFirst();
      } });
      results.push(describe('Cable', cable) + ended(cable));
      if (cable.ended) survival = `not measured: the run ended (${cable.ended}) before the headset slept again`;
      results.push(`Survival after hand-back: ${survival}.`);
    } catch (error) {
      failures.push(`Cable failed: ${error.message}`);
      results.push(failures.at(-1), `Survival after hand-back: ${survival}.`);
    }
    results.push('The log keeps the panel lines of each run and the power, put-on, awake and hand-back lines.');
    if (failures.length) throw new Error(`${failures.join(' ')} Results so far: ${results.join(' ')}`);
    return { phases: [], results };
  },

  async headset(run, options, step) {
    const seconds = secondsOf('headset', options), results = [];
    const cable = await run.runOnHeadset('cable', seconds, run.headsetSource, () => step('checking immersive entry and a full reload over the cable.'));
    results.push(`Cable: ${cable.quest.name} confirmed startup, reload and Stop.`);
    step('starting Dev server on the Wi-Fi link while the USB cable is still connected.');
    const wifi = await run.runOnHeadset('wifi', seconds, run.headsetSource, async () => {
      step('unplug the USB cable from the Quest. Leave the headset on the same Wi-Fi as this PC.');
      if (interactive()) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        try { await rl.question('Press Enter once the cable is unplugged> '); } finally { rl.close(); }
      } else run.note(`Unattended run: waiting up to ${UNPLUG_WAIT_S} s for the cable to be unplugged.`);
      const waited = Date.now(), limit = (interactive() ? UNPLUG_ASKED_S : UNPLUG_WAIT_S) * 1000;
      for (;;) {
        const usb = await api(run.port, 'GET', '/api/headset/device?connection=cable');
        if (!usb.quest || usb.quest.transport !== 'usb') break;
        if (Date.now() - waited > limit) throw new Error('The Quest is still on the cable. Unplug it, then run this again.');
        await sleep(2000);
      }
      step('checking a full immersive reload over Wi-Fi with the cable unplugged.');
    });
    results.push(`Wi-Fi: ${wifi.quest.name} confirmed startup, reload without the cable and Stop.`);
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
    const switchable = s.frameGovernor !== undefined && typeof s.frameGovernorMinFps === 'number';
    const tuning = options.render !== null
      ? { frameGovernorMinFps: options.render, frameGovernorTargetHz: options.tracking, frameGovernorStepFps: options.step }
      : { frameGovernorMinFps: s.frameGovernorMinFps, frameGovernorTargetHz: s.frameGovernorTargetHz, frameGovernorStepFps: s.frameGovernorStepFps };
    step(`Sync render with tracking ON (Render ${tuning.frameGovernorMinFps ?? '-'}, Tracking ${tuning.frameGovernorTargetHz ?? '-'}, Rate step ${tuning.frameGovernorStepFps ?? '-'}) for 60 seconds. ${MOVE}`);
    if (switchable) { await run.setSync({ enabled: true }); if (options.render !== null) await run.setSync({ tuning }); }
    else run.note('This XR Build cannot switch Sync render with tracking during a run, so this step keeps the saved setting.');
    const on = await run.hold('Sync ON', 60);
    step('Sync render with tracking OFF for 40 seconds. Keep moving the hand.');
    let off = null;
    if (switchable) { await run.setSync({ enabled: false }); off = await run.hold('Sync OFF', 40); }
    else run.note('Skipped: Sync render with tracking cannot be switched in this run.');
    const phases = [on, off].filter(Boolean);
    const results = [`Status samples after ${SETTLE_S} s settling (median, lowest):`, ...phases.map(phaseSummary), ''];
    const file = options.logFile.replace(/\.txt$/, '-hand-timeline.json');
    const trace = await run.saveTimeline(file);
    results.push('Hand delay, from the 60-second hand timeline (during Sync ON):');
    results.push(...(trace ? [timelineReport(analyseTimeline(trace), run.label), `Timeline export: ${path.basename(file)}`] : [`No hand timeline export (${run.timeline.phase ?? 'none started'}). Update XR Build, then run this again.`]));
    return { phases, results, files: trace ? [file] : [] };
  },

  // Both variants start with Sync render with tracking off, which is where the option acts, and differ in the option alone.
  async present(run, options, step) {
    const variants = [];
    for (const [name, label, presentNextRefresh] of [['off', 'Option OFF', false], ['on', 'Option ON', true]]) {
      step(`starting ${run.label} with Sync render with tracking off and the present option ${name}. The first start after an update can take a few minutes.`);
      await run.start({ handTimeline: true, launch: { syncRender: false, presentNextRefresh } });
      if (run.first.frameGovernor !== false) run.note('The host reports Sync render with tracking on; the option does nothing then, so this run will say it was not tested.');
      step(`recording the hand timeline for 60 seconds with the option ${name}. ${MOVE}`);
      const phase = await run.hold(label, options.holdSeconds ?? 62);
      const file = options.logFile.replace(/\.txt$/, `-${name}-hand-timeline.json`);
      const trace = await run.saveTimeline(file);
      const logs = await run.close();
      const host = (logs.hostLines ?? []).filter(line => /\[host\] present(ation mode)? /.test(line));
      variants.push({ name, phase, file: trace ? file : null, trace, host, optionSeen: host.some(line => /\[host\] present at the next display refresh/.test(line)) });
      run.log.record('');
      run.log.record(`host.log of the run with the option ${name}, present lines: ${host.join(' | ') || 'none'}`);
    }
    const [off, on] = variants;
    const results = [];
    for (const v of variants) results.push(v.trace ? timelineReport(analyseTimeline(settledTimeline(v.trace)), `${run.label}, option ${v.name}, after ${SETTLE_S} s`) : `Option ${v.name}: no hand timeline export. Update XR Build, then run this again.`, '');
    if (off.trace && on.trace) results.push(...presentResults({
      off: { analysis: analyseTimeline(settledTimeline(off.trace)), phase: off.phase, optionSeen: off.optionSeen },
      on: { analysis: analyseTimeline(settledTimeline(on.trace)), phase: on.phase, optionSeen: on.optionSeen },
    }));
    else results.push('Verdict: Not tested: a hand timeline export is missing.');
    return { phases: [off.phase, on.phase], results, files: variants.map(v => v.file).filter(Boolean) };
  },

  // Each variant is a fresh start, so its 60-second hand timeline holds only that variant. The layers and Sync render's
  // values are set for the run alone; the 10 s the readings skip cover the layers settling.
  // Every variant starts the app again, so each one is read from a session that began with exactly its values.
  async render(run, options, step) {
    const seconds = secondsOf('render', options), variants = [];
    for (const variant of RENDER_VARIANTS) {
      step(`${variant.name}: starting ${run.label} on the Quest over the cable. Put on the headset and look at edges, then at the whole view.`);
      variants.push({ ...variant, ...await run.runHeadsetRender(variant.render, variant.live, seconds, step) });
    }
    return { phases: [], results: renderResults(variants) };
  },

  // Each Mode starts the app again, so a refused or unsupported MR in one never reaches the other.
  async mode(run, options, step) {
    const seconds = secondsOf('mode', options), variants = [];
    for (const variant of MODE_VARIANTS) {
      step(`${variant.name}: starting ${run.label} on the Quest over the cable. Put on the headset and look at whether the room or the app's own background is behind it.`);
      variants.push({ ...variant, reading: await run.runHeadsetMode(variant.mode, seconds, step) });
    }
    return { phases: [], results: modeResults(variants) };
  },

  // Each choice starts the app again, so the ticks of one never reach the next.
  async inputs(run, options, step) {
    const seconds = secondsOf('inputs', options), variants = [];
    for (const variant of INPUT_VARIANTS) {
      step(`${variant.name}: starting ${run.label} on the Quest over the cable. Put on the headset and ${variant.cue}`);
      variants.push({ ...variant, reading: await run.runHeadsetInputs(variant.inputs, seconds, step) });
    }
    return { phases: [], results: inputsResults(variants) };
  },

  async shake(run, options, step) {
    const readings = [];
    for (const variant of SHAKE_VARIANTS) {
      step(`starting ${run.label}: ${variant.title}. The first start after an update can take a few minutes.`);
      await run.start({ handTimeline: true, launch: { syncRender: variant.sync } });
      if (variant.sync) {
        await run.setSync({ tuning: SHAKE_SYNC });
        const s = (await run.state()).status ?? {};
        run.note(`Sync render with tracking for this run: ${s.frameGovernor ? 'On' : 'Off'}, Render ${s.frameGovernorMinFps ?? '-'}, Tracking ${s.frameGovernorTargetHz ?? '-'}, Rate step ${s.frameGovernorStepFps ?? '-'}.`);
      } else if (run.first.frameGovernor !== false) run.note('The host reports Sync render with tracking on for a run that should have it off; read this variant with that in mind.');
      await run.setHandLayers(variant.layer);
      run.note(variant.layer ? `Hand layers for this run: Smoothing alone, Prediction ${variant.layer.prediction}%, its other settings at their defaults.` : 'Hand layers for this run: none.');
      step(`recording the hand timeline for 60 seconds: ${variant.title}. ${MOVE}`);
      const phase = await run.hold(variant.column, options.holdSeconds ?? 62);
      const file = options.logFile.replace(/\.txt$/, `-${variant.file}-hand-timeline.json`);
      const trace = await run.saveTimeline(file);
      readings.push({ ...variant, phase, trace, file: trace ? file : null, analysis: trace ? analyseTimeline(settledTimeline(trace)) : null });
    }
    const done = readings.filter(v => v.trace);
    const results = [];
    if (done.length === readings.length) results.push(...shakeResults(readings));
    else results.push(`Not compared: ${readings.length - done.length} of ${readings.length} variants have no hand timeline export. Update XR Build, then run this again.`);
    for (const v of readings) results.push('', v.trace ? timelineReport(v.analysis, `${run.label}, ${v.title}, after ${SETTLE_S} s`) : `${v.title}: no hand timeline export.`);
    return { phases: readings.map(v => v.phase), results, files: readings.map(v => v.file).filter(Boolean) };
  },

  async record(run, options, step) {
    const folder = await recordStep(run, options, step);
    const { files, bytes } = folderSize(folder);
    return {
      phases: [],
      results: [
        `Recording: ${folder}`,
        `${files} files, ${(bytes / 1e9).toFixed(2)} GB (about 1 GB per camera for 20 s).`,
        'It holds camera images and stays on this PC: send only this log. The agent replays the recording here with bench:hands run --recording <that folder>.',
      ],
    };
  },

  // Every engine and turn wait setting replays the same recording in one bench:hands turn call, so the runs differ by
  // those settings alone. bench:hands starts its own host with Sync render with tracking on, not the panel's app.
  async turn(run, options, step) {
    step('checking that this PC has what the comparison needs');
    const needs = await benchPreflight(run, { requires: ['turn'] });
    const folder = await recordStep(run, options, step);
    const total = TURN_ENGINES.length * 2;
    step(`replaying the recording ${total} times: ${TURN_ENGINES.map(e => ENGINE_NAMES[e]).join(', then ')}, each with the turn wait off, then on. You can stop moving: each run shows the app on the display for about a minute, after the graphics card cools. Leave this window open.`);
    const tag = tagOf(options);
    const replay = await replayComparison(run, 'turn', { args: replayArgs('turn', folder, tag, needs, `--engines ${TURN_ENGINES.join(',')}`), total, tag });
    return { phases: [], results: turnResults({ recording: { folder, ...folderSize(folder) }, table: replay.table, runs: replay.runs, saved: replay.saved }), appendix: runReports(replay.runs) };
  },

  // One recording, every comparison. The turn and fresh frames replays and one sweep per engine run one after another,
  // each on its own, so a command this workspace lacks, or one that stops, leaves the others to finish.
  async tune(run, options, step) {
    step('checking that this PC has what the comparisons need');
    const needs = await benchPreflight(run, { requires: [], anyOf: ['turn', 'fresh', 'sweep'] });
    const folder = await recordStep(run, options, step);
    const tag = tagOf(options);
    const sweepMissing = !needs.commands.sweep ? 'bench:hands has no sweep command' : !needs.commands.latencyVariants ? 'bench:hands sweep has no --latency-variants option' : null;
    const engines = `--engines ${TURN_ENGINES.join(',')}`;
    const wanted = [
      { command: 'turn', name: 'turn wait', extra: engines, total: 4, missing: needs.commands.turn ? null : 'bench:hands has no turn command' },
      { command: 'fresh', name: 'fresh frames', extra: engines, total: 4, missing: needs.commands.fresh ? null : 'bench:hands has no fresh command' },
      ...TURN_ENGINES.map(engine => ({ command: 'sweep', engine, name: `the sweep variants on ${ENGINE_NAMES[engine]}`, extra: `--inference ${engine} --latency-variants`, total: SWEEP_RUNS, missing: sweepMissing })),
    ];
    const replays = wanted.filter(w => !w.missing).reduce((sum, w) => sum + w.total, 0);
    step(`replaying the recording ${replays} times: turn wait, fresh frames, then the second-hand search, depth sample and smoothing variants on TensorRT and CUDA. You can stop moving: each run shows the app on the display for about a minute, after the graphics card cools. Leave this window open for about ${CHECKS.find(c => c.id === 'tune').minutes} minutes.`);
    const done = [];
    for (const w of wanted) {
      if (w.missing) { run.note(`Not compared, ${w.name}: ${w.missing}. Use Update in the panel menu, then run this again to include it.`); done.push({ ...w, unavailable: `${w.missing}; use Update in the panel menu` }); continue; }
      run.log.say(`[${clock()}] Comparing ${w.name}.`);
      try { done.push({ ...w, ...await replayComparison(run, w.command, { args: replayArgs(w.command, folder, tag, needs, w.extra), total: w.total, tag, engine: w.engine }) }); }
      catch (error) { run.note(`Not compared, ${w.name}: ${error.message}`); done.push({ ...w, unavailable: error.message }); }
    }
    const of = command => done.find(d => d.command === command);
    const comparison = d => (d.unavailable ? { unavailable: d.unavailable } : { table: d.table });
    const sweeps = Object.fromEntries(done.filter(d => d.command === 'sweep').map(d => [ENGINE_NAMES[d.engine], d.unavailable ? { unavailable: d.unavailable } : { rows: sweepRows(d.table) }]));
    const finished = done.flatMap(d => (d.runs ?? []).map(r => ({ engine: r.engine ?? d.engine, notes: r.result?.notes ?? [] })));
    const verdicts = tuneVerdicts({ turn: comparison(of('turn')), fresh: comparison(of('fresh')), sweeps, runs: finished });
    const { files, bytes } = folderSize(folder);
    const results = [
      `Recording: ${folder} (${files} files, ${(bytes / 1e9).toFixed(2)} GB). It holds camera images and stays on this PC: send only this log.`,
      ...done.flatMap(comparisonSection),
      '',
      'Verdicts, one per setting, keep or change with the numbers behind it:',
      ...verdicts,
    ];
    return { phases: [], results, appendix: done.filter(d => d.command !== 'sweep').flatMap(d => runReports(d.runs ?? [])), closing: ['Verdicts, one per setting:', ...verdicts] };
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
      step(`Eye width ${EYE_WIDTH_NAMES[mode]} for ${EYE_WIDTH_S} seconds. ${MOVE} Watch thin edges, small text and your hand.`);
      await switchEyeWidth(run, mode);
      phases[mode] = await run.hold(EYE_WIDTH_NAMES[mode], EYE_WIDTH_S);
    }
    step('what you saw. The app stays at Panel while you look and answer.');
    const verdict = await askEyeWidthVerdict(run);
    return { phases: [phases.full, phases.panel], results: eyeWidthResults({ full: phases.full, panel: phases.panel, report, verdict }) };
  },

  // Each level runs in its own start of the app, switched for that run only: the hand timeline covers 60 s from the
  // start of a run, so one run per level gives each level its own hand delay.
  async scene(run, options, step) {
    const levels = sceneLevels(run.project, run.label);
    const results = [];
    for (const level of levels) {
      step(`Scene detail ${level.name} for ${SCENE_S} seconds: starting ${run.label}, which restarts for each level. The first start after an update can take a few minutes. ${MOVE}`);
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
      step(`Hands preset ${preset.name} for ${seconds} seconds: starting ${run.label} with it, which restarts for each preset. The first start after an update can take a few minutes. ${MOVE}`);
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
      step(`camera view ${view.on ? 'ON' : 'OFF'} for ${CAMERA_VIEW_S} seconds: starting ${run.label}${view.on ? ' again' : ', which restarts for the camera view on'}. The first start after an update can take a few minutes. ${MOVE}`);
      await run.start({ handTimeline: true });
      await switchCameraView(run, view.on);
      const phase = await run.hold(view.name, CAMERA_VIEW_S);
      const trace = await run.timelineTrace();
      await run.stopRun();
      views.push({ ...view, phase, cameras: trace ? cameraRates(trimTimeline(trace, CAMERA_WINDOW_S)) : null, cameraDrops: trace?.drops?.[CAMERA_RECORD - 1] ?? 0, hostLines: await readHostLog() });
    }
    return {
      phases: views.map(v => v.phase),
      results: cameraViewResults(views),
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
// The host logs each change of its camera image stream with the seconds since it started.
const CAMERA_IMAGES = /^\s*([\d.]+) \[host\] camera images (on|off)\b/;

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
  if (!interactive()) { run.note('Unattended run: the question is skipped.'); return null; }
  run.log.say('Look at thin edges, small text and your hand. Compared with Full, do they shimmer at Panel, or does depth look different?');
  run.log.say('Press Enter alone to switch between Panel and Full as often as you like. Then type what you saw and press Enter.');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let mode = 'panel';
  try {
    for (;;) {
      const answer = (await rl.question(`Now at ${EYE_WIDTH_NAMES[mode]}> `)).trim();
      if (answer) { run.log.record(`[${clock()}] Typed at ${EYE_WIDTH_NAMES[mode]}: ${answer}`); return answer; }
      const next = mode === 'panel' ? 'full' : 'panel';
      try { await run.setRendering({ eyeWidth: next }); mode = next; run.log.record(`[${clock()}] Switched to Eye width ${EYE_WIDTH_NAMES[mode]} to compare.`); }
      catch (error) { run.note(`Could not switch Eye width: ${error.message}`); }
    }
  } finally { rl.close(); }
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
  return runBench(workspace, `record --seconds ${seconds} --out "${folder}"`, log, {
    tick: (elapsed, say) => {
      const next = recordingCue(elapsed, seconds);
      if (next !== cue) { cue = next; say(`[${clock()}] ${cue}`); }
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
  if (timer) clearInterval(timer);
  if (pending.trim()) take(pending);
  log.clearProgress();
  return { code, lines };
}

/** Closes any app and records the cameras into a folder named after the log, for the record and turn checks. */
async function recordStep(run, options, step) {
  const seconds = secondsOf(options.check, options);
  // The recorder opens the cameras itself, so no app may hold them while it runs.
  step('closing any app XR Build is running, so the recorder can open the cameras');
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
  let current = null, n = 0;
  const bench = await runBench(run.workspace, args, run.log, {
    onLine: (line, say) => {
      const started = new RegExp(`^${command}: (\\S+)`).exec(line);
      const name = started && RUN_NAMES[command](started[1], engine, tag);
      if (!name) return;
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
  if (command === 'sweep') return { table, lines: bench.lines, runs: sweepRuns(bench.lines, engine) };
  const saved = bench.lines.map(line => /^saved (.+\.json)\s*$/.exec(line.trim())?.[1]).filter(Boolean).at(-1);
  const comparison = saved && readJson(saved);
  if (!comparison?.entries) throw new Error(`bench:hands ${command} finished without a readable comparison file${saved ? ` (${saved})` : ''}.`);
  const runs = comparison.entries.map(entry => {
    const file = path.join(path.dirname(saved), entry.resultFile);
    return { ...entry, engine: entry.inference, result: readJson(file), report: readText(file.replace(/\.json$/, '.md')) };
  });
  return { table, lines: bench.lines, saved, runs };
}

/** The result files of a sweep, found from the table file its `wrote <table>.md` line names; the sweep's json sits beside it. */
function sweepRuns(lines, engine) {
  const table = lines.map(line => /^wrote (.+\.md)\s*$/.exec(line.trim())?.[1]).filter(Boolean).at(-1);
  const sweep = table && readJson(table.replace(/\.md$/, '.json'));
  return (sweep?.entries ?? []).map(entry => ({ ...entry, engine, result: readJson(path.join(path.dirname(table), entry.resultFile)) }));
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
    `Recording: ${recording.folder} (${recording.files} files, ${(recording.bytes / 1e9).toFixed(2)} GB). It holds camera images and stays on this PC: send only this log.`,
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

const INTERRUPTS = ['SIGINT', 'SIGHUP', 'SIGBREAK'];
const STEP_COUNTS = { hands: 5, delay: 5, sync: 6, record: 5, eyewidth: 7, turn: 7, tune: 7, scene: 6, cameraview: 6, present: 7, headset: 7, handpresets: 5, shake: 13, render: 8, wake: 4, mode: 8, inputs: 8 };
const LINE = '-'.repeat(72);

/** Runs one check and writes its log. Resolves to the files to send back, or throws after logging why it stopped. */
export async function runCheck(options) {
  const check = CHECKS.find(c => c.id === options.check);
  const startedAt = new Date();
  options.logFile = logFileFor(check.id, options.out, startedAt);
  const log = new RunLog(options.logFile);
  const total = STEP_COUNTS[check.id];
  let n = 0;
  const step = text => log.say(`\n[${clock()}] Step ${++n} of ${total}: ${text}`);
  const ports = options.port ? [options.port] : [...new Set([Number(process.env.XRB_PANEL_PORT) || 0, ...PANEL_PORTS].filter(Boolean))];

  log.say(`XR Build PC check: ${check.title} (${check.id}), about ${check.minutes} minutes: ${check.about(options.seconds ?? check.seconds)}.`);
  // Where and when it ran is for the agent reading the log; the window keeps to what the person does.
  log.record(`Started ${startedAt.toString()}`);
  log.record(`Computer ${os.hostname()} | Windows ${os.release()} | Node.js ${process.version}`);
  log.say(`Log file: ${options.logFile}`);
  log.say('The check leaves your saved settings as it found them.');

  let run = null, outcome = null, failure = null, sample = null;
  // Ctrl+C or closing the window ends the check where it is, but a Run platform the check switched is put back first.
  // Windows ends the process about 10 s after its window closes, so the panel gets 5 s to answer, and the window, which
  // may be gone, is not written to before that.
  const deleteSample = async timeout => {
    if (!sample) return;
    await api(sample.port, 'POST', `/api/projects/${sample.id}/delete`, {}, timeout);
    sample = null;
  };
  const interrupted = signal => {
    log.record(`\n[${clock()}] The check was interrupted (${signal}).`);
    const cleanup = sample && run?.started ? run.stopRun() : Promise.resolve();
    cleanup.then(() => sample ? deleteSample(5000) : run?.restorePlatform(5000)).catch(error => log.record(error.message)).finally(() => process.exit(1));
  };
  for (const signal of INTERRUPTS) process.on(signal, interrupted);
  try {
    step('finding the XR Build control panel');
    const needApp = !['record', 'turn', 'tune'].includes(check.id);
    // Only an app with a Scene detail App setting can be compared, and Ascendis is the one that has it.
    let panel = await findPanel(ports, options.app ?? (check.id === 'scene' ? 'Ascendis' : null), log, { open: !options.port, needApp });
    if (needApp && !panel.project) panel = { ...panel, ...await askForApp(panel.projects) };
    log.say(`[${clock()}] Found the panel on port ${panel.port}; its workspace is ${panel.workspace ?? 'unknown'}.`);
    if (panel.project) log.say(`[${clock()}] The app: ${panel.label}${panel.why ? `, ${panel.why}. Add --app <name> to run another` : ''}.`);
    log.say(`[${clock()}] XR Build core: ${coreVersion(panel.core)}`);
    if (check.id === 'headset' || check.id === 'render' || check.id === 'wake' || check.id === 'mode' || check.id === 'inputs') {
      if (!panel.projectsRoot || !panel.project?.manifest?.scripts?.dev) throw new Error('Choose a Vite app with a Dev server script for the headset check.');
      const id = panel.project.id.split('/').map(encodeURIComponent).join('/');
      const folder = `pc-headset-${randomUUID().slice(0, 8)}`, name = `${panel.label} (headset check)`;
      const project = await api(panel.port, 'POST', `/api/projects/${id}/duplicate`, { folder, name });
      sample = { port: panel.port, id: project.id.split('/').map(encodeURIComponent).join('/') };
      const root = fs.realpathSync(panel.projectsRoot), source = fs.realpathSync(path.resolve(root, project.dir, 'index.html'));
      const relative = path.relative(root, source);
      if (relative.startsWith('..') || path.isAbsolute(relative) || path.basename(path.dirname(source)) !== folder || fs.statSync(source).nlink !== 1)
        throw new Error('The headset check’s disposable Vite index is not inside the new project.');
      run = new AppRun({ ...panel, project, label: name }, log);
      run.headsetSource = source;
    } else run = new AppRun(panel, log);
    outcome = await RUNNERS[check.id](run, options, step);
  } catch (error) {
    failure = error;
  }
  step(run?.started ? `closing ${run.label} and reading its logs. You can stop moving.` : 'reading the logs');
  const logs = run ? await run.close() : { panelLines: [], hostLines: null };
  const putBack = !['headset', 'render', 'wake', 'mode', 'inputs'].includes(check.id) && run ? await run.restorePlatform() : null;
  try { await deleteSample(); } catch (error) { failure ??= error; log.record(`Could not remove the disposable headset project: ${error.message}`); }
  for (const signal of INTERRUPTS) process.off(signal, interrupted);
  step('results');
  log.say(LINE);
  if (failure) log.say(`Stopped: ${failure.message}`);
  else log.say(outcome.results.join('\n'));
  // A check that ran the app more than once gives each run's pacing; this host.log holds only the last run's.
  const pacing = outcome?.pacing ?? (logs.hostLines ? pacingSummary(logs.hostLines) : null);
  if (pacing) log.say(pacing.join('\n'));
  log.say(LINE);
  for (const phase of outcome?.phases ?? []) { log.record(''); for (const line of sampleTable(phase)) log.record(line); }
  for (const line of outcome?.appendix ?? []) log.record(line);
  log.record('');
  log.record(`Panel lines of this run (${logs.panelLines.length}):`);
  for (const line of logs.panelLines) log.record(line);
  log.record('');
  if (logs.hostLines) {
    log.record(`host.log of this run (${logs.hostLines.length} lines):`);
    for (const line of logs.hostLines.slice(-3000)) log.record(line);
  } else log.record('host.log: not found');
  log.record('');
  const files = [options.logFile, ...(outcome?.files ?? [])];
  // A stop ends the window with its reason, in front of the person until they press Enter (see showFiles).
  if (failure) {
    log.say(`[${clock()}] The check stopped: ${failure.message}`);
    log.say('Send this file to the agent; it keeps everything up to the stop:');
  } else log.say(`[${clock()}] Finished. Send ${files.length > 1 ? 'these files' : 'this file'} to the agent:`);
  for (const file of files) log.say(`  ${file}`);
  if (putBack) log.say(putBack);
  // The last lines of the log, so a reader finds the answer without scrolling past the host log.
  for (const line of outcome?.closing ?? []) log.record(line);
  if (failure) throw Object.assign(failure, { logged: true, files });
  return files;
}

const interactive = () => process.env.XRB_PC_CHECKS_UNATTENDED !== '1' && process.stdin.isTTY;

/** Asks which app to run when XR Build runs none and ran none since it opened. */
async function askForApp(projects) {
  const names = projects.map(appName);
  if (!interactive() || !projects.length) throw new Error(`XR Build is running no app and ran none since it opened, so name one with --app <name>. Apps: ${names.join(', ') || 'none'}.`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('\nXR Build is running no app and ran none since it opened. Which app should the check run?');
    names.forEach((name, i) => console.log(`  ${i + 1}  ${name}`));
    for (;;) {
      const answer = (await rl.question('Type its number and press Enter: ')).trim();
      const project = projects[Number(answer) - 1];
      if (/^\d+$/.test(answer) && project) return { project, label: appName(project), why: 'chosen from the list' };
    }
  } finally { rl.close(); }
}

/** Shows the checks and reads one typed line; its words join any given after pc-checks.cmd. */
async function chooseFromMenu(argv) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('XR Build PC checks. Each check asks you to move a hand and writes its log beside this script. A check');
    console.log('that runs an app runs the one XR Build is running or ran last, unless you add --app <name>.\n');
    CHECKS.forEach((c, i) => console.log(`  ${numberOf(c, i)}  ${c.id.padEnd(ID_WIDTH)} ${c.title}: ${c.about(c.seconds)} (about ${c.minutes} min)`));
    console.log('');
    for (;;) {
      const answer = await rl.question('Type the number an agent gave you (and any options it gave) and press Enter: ');
      try {
        const options = parseCommand([...argv, ...answer.trim().split(/\s+/)]);
        if (options.check) return options;
        console.log('Type a check number, such as 1.');
      } catch (error) { console.log(error.message); }
    }
  } finally { rl.close(); }
}

/**
 * Opens Explorer with the log selected. After a stop it waits for Enter first: Explorer opens in front of the window, and
 * a window behind Explorer, waiting with the reason, looked as if it had closed.
 */
async function showFiles(files, { stopped = false } = {}) {
  if (process.env.XRB_PC_CHECKS_UNATTENDED === '1' || process.platform !== 'win32') return;
  if (stopped && interactive()) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try { await rl.question('\nPress Enter to open the folder with this file. '); } finally { rl.close(); }
  }
  spawn('explorer.exe', [`/select,"${files[0]}"`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
}

async function main(argv) {
  let options;
  try { options = parseCommand(argv); }
  catch (error) { console.error(`${error.message}\n\n${USAGE}`); return 2; }
  if (options.help) { console.log(USAGE); return 0; }
  if (options.list) { CHECKS.forEach((c, i) => console.log(`${numberOf(c, i)} ${c.id}: ${c.title}, ${c.about(c.seconds)}`)); return 0; }
  if (options.file) {
    const trace = JSON.parse(fs.readFileSync(options.file, 'utf8'));
    console.log(timelineReport(analyseTimeline(trace), trace.meta?.app ?? path.basename(options.file)));
    return 0;
  }
  if (!options.check) {
    if (!interactive()) { console.error(`Name a check.\n\n${USAGE}`); return 2; }
    options = await chooseFromMenu(argv);
  }
  try {
    const files = await runCheck(options);
    await showFiles(files);
    return 0;
  } catch (error) {
    if (!error.logged) { console.error(`Stopped: ${error.message}`); return 1; }
    await showFiles(error.files, { stopped: true });
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));
