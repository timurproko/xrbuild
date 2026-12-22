// Apps page script: debug.
import { gb, num } from '../panel-format.js';
import { showHeaderRates } from '../react/header-rates.tsx';
import { headerRateText } from '../header-rates.js';
import { showBuilds } from '../react/workflow-card.tsx';
import { shared } from './core.js';
import { action, activity, api, ask, report, runSettings } from './api.js';
import { selected } from './detail.js';
import { allProjects, loadPackages } from './loading.js';
import { renderRun } from './host-run.js';
import { refreshWorkflow, renderDetail } from './workflow.js';
import { $, state } from './core.js';
import { renderProgressDialog } from './header.js';


export async function loadDebug() {
  await activity.debug.load();
  renderRun();
  renderDetail();
}


/** The meters wait until the app has drawn frames for this long, so the first warm-up readings never flash up. */
export const STATS_SETTLE_MS = 1000;

const statsSettled = () => state.statsSince != null && performance.now() - state.statsSince >= STATS_SETTLE_MS;

let statsSettleTimer = 0;


export function renderStatsDock(running) {
  const dock = $('#stats-dock');
  // Always shown beside the run control; without a run its rates read – instead of disappearing.
  dock.hidden = !shared.runDockVisible;
  if (dock.hidden) return;
  // Until the run has really started (steady frames for STATS_SETTLE_MS) both rates read –; Hz also waits for hand
  // tracking to run. Failed hand states still show at once.
  const settled = !!running && statsSettled();
  if (running && !settled && state.statsSince != null && !statsSettleTimer)
    statsSettleTimer = setTimeout(() => { statsSettleTimer = 0; renderStatsDock(state.run && state.run.phase !== 'idle' ? state.status : null); }, STATS_SETTLE_MS);
  const live = running && settled ? running : null;
  const s = live ? { ...live, handsHz: live.handState === 'running' ? live.handsHz : null }
    : { pageFps: null, handsHz: null, handState: running?.handState ?? null, frameMs: null };
  const fpsCls = s.pageFps == null ? '' : s.pageFps >= 55 ? 'good' : s.pageFps >= 40 ? 'warn' : 'bad';
  const handsOff = s.handState === 'off';
  const handsBad = ['failed', 'device-missing', 'needs-setup'].includes(s.handState);
  const handsCls = handsOff ? '' : handsBad ? 'bad' : s.handState === 'running' && s.handsHz != null ? (s.handsHz >= 45 ? 'good' : 'warn') : '';
  const pageTip = `App render rate\n${s.frameMs != null ? `${num(s.frameMs, 1)} ms per frame` : 'No frames yet'}`;
  const handState = String(s.handState ?? '').replace(/-/g, ' ');
  showHeaderRates(dock, {
    page: { tone: fpsCls, value: headerRateText(s.pageFps, 1), tooltip: pageTip },
    hands: handsOff ? null : { tone: handsCls, value: headerRateText(s.handsHz, 0), tooltip: `Hand tracking\n${handState.charAt(0).toUpperCase()}${handState.slice(1)}` },
  });
}


/** A list row's one-line title from its parts, joined as every list row joins them. */
export const itemTitle = (...parts) => parts.filter(Boolean).join(' · ');


// Jobs show in the console (console.js), which shares state.jobs. After changing a job here, repaint both.
let progressFrame = 0;

// A log line changes no job state the workflow card draws, so only a state change (linesOnly false) redraws the card.
let cardStale = false;

export const renderJobsSoon = (linesOnly = false) => {
  activity.jobsChanged();
  if (!linesOnly) cardStale = true;
  if (!progressFrame) progressFrame = requestAnimationFrame(() => { progressFrame = 0; renderProgressDialog(); if (cardStale) { cardStale = false; refreshWorkflow(); } });
};

let packageDepartureTimer = 0;

const PACKAGE_IN_MS = 400, PACKAGE_OUT_MS = 320;

export function refreshBuilds() {
  const project = selected();
  const platform = project?.packaging?.available ? project.packaging.platform : '';
  const channel = project?.packaging?.available ? project.packaging.channel : '';
  const packageId = platform ? project.manifest?.plugins?.[platform]?.id : null;
  // This app's packages in the selected platform's channel, in either layout. A package whose identity cannot be read
  // could be any app's: it is listed by file name with its note, never hidden, so it can be seen and deleted.
  const visible = packageId && channel ? state.packages.filter((pkg) => pkg.channel === channel && (pkg.id === packageId || pkg.id === null)) : [];
  // Two versions may carry the same file name, each in its own version folder.
  const rowKey = (k) => `${k.folder ?? ''}/${k.file}`;
  // Every row is this app's package, so the app title would repeat: one plain line holds the file and its size.
  const listKey = `${channel}
${packageId}`, now = performance.now();
  const first = !shownPackages.has(listKey), shown = shownPackages.get(listKey) ?? new Map();
  // Packages present when the list first appears are not new: only later arrivals animate.
  for (const k of visible) if (!shown.has(rowKey(k))) shown.set(rowKey(k), first ? -Infinity : now);
  shownPackages.set(listKey, shown);
  const arriving = (k) => now - shown.get(rowKey(k)) < PACKAGE_IN_MS;
  const leaving = (k) => leavingPackages.get(`${listKey}
${rowKey(k)}`);
  // Rows shown last time that the list no longer holds slide out where they were, then go.
  const rows = [...visible];
  (renderedPackages.get(listKey) ?? []).forEach((k, index) => {
    if (visible.some((v) => rowKey(v) === rowKey(k))) return;
    const key = `${listKey}
${rowKey(k)}`;
    if (!leavingPackages.has(key)) leavingPackages.set(key, now);
    if (now - leavingPackages.get(key) < PACKAGE_OUT_MS) rows.splice(Math.min(index, rows.length), 0, k);
    else { leavingPackages.delete(key); shown.delete(rowKey(k)); }
  });
  renderedPackages.set(listKey, rows);
  const departing = rows.filter((k) => !visible.includes(k));
  clearTimeout(packageDepartureTimer);
  if (departing.length) packageDepartureTimer = setTimeout(refreshBuilds, Math.max(...departing.map((k) => PACKAGE_OUT_MS - (now - leaving(k)))) + 20);
  showBuilds({
    count: visible.length,
    rows: rows.map((k) => ({
      key: rowKey(k), file: k.file, folder: k.folder ?? '', tone: k.error ? 'err' : 'accent',
      className: leaving(k) !== undefined ? 'package-out' : arriving(k) ? 'package-new' : '',
      animationElapsed: leaving(k) !== undefined ? Math.round(Math.min(now - leaving(k), PACKAGE_OUT_MS)) : arriving(k) ? Math.round(now - shown.get(rowKey(k))) : null,
      // A file named without its version (Desktop and Station archives: Title.zip) shows the version it carries after the name.
      title: itemTitle(k.file, k.version && !k.file.includes(k.version) ? k.version : '', gb(k.sizeBytes)),
      detail: k.error ? `Its title and version could not be read (${k.error})${k.folder ? `; it is in the ${k.folder} folder` : ''}.` : '',
    })),
    onDelete: action(async ({ file, folder }) => {
      if (!(await ask({ title: 'Delete package?', message: `${file}${folder ? ` (version ${folder})` : ''} will be permanently deleted.`, ok: 'Delete', danger: true }))) return;
      const key = `${listKey}
${folder}/${file}`;
      leavingPackages.set(key, performance.now()); refreshBuilds();
      try {
        await Promise.all([api('DELETE', `/api/packages/${encodeURIComponent(channel)}/${folder ? `${encodeURIComponent(folder)}/` : ''}${encodeURIComponent(file)}`), new Promise((r) => setTimeout(r, PACKAGE_OUT_MS))]);
      } catch (error) { leavingPackages.delete(key); refreshBuilds(); throw error; }
      await loadPackages();
    }),
  });
}

export let shownPackages;
export let leavingPackages;
export let renderedPackages;

export function init() {


// ---- Debug ---------------------------------------------------------------------------------
// The console's Debug tab (console-debug.js) shows the running app's widgets on every page. Here it also offers the
// selected app's profile and switch while nothing runs, and starts and packages read the same profile choice.
activity.debug.configure({ settings: runSettings, selected: () => selected(), project: (id) => allProjects().find((p) => p.id === id) ?? null });



// The run log, the Hands history and job lines show in the console's Logs (console.js). This page tells it which input
// plugins the selected app uses, so their debug chips show before those plugins log anything.
activity.configure({ report, debugSources: () => {
  const inputs = selected()?.manifest?.inputs ?? [selected()?.manifest?.input];
  return (state.plugins?.providers ?? []).filter((p) => p.role === 'input' && !p.builtin && inputs.includes(p.name)).map((p) => p.name);
} });


/**
 * When each list (app and channel) first showed each package file, so only a build that just finished animates in.
 * A redraw during the animation resumes it where it was instead of restarting or cutting it. A deleted package leaves the
 * same way in reverse, and stays out of sight until the list no longer holds it; a package that goes some other way
 * (deleted in Explorer) slides out from where it was.
 */
shownPackages = state.shownPackages;
leavingPackages = state.leavingPackages;
renderedPackages = state.renderedPackages;
}
