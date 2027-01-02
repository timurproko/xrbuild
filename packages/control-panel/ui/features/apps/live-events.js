// Apps page script: live-events.
import { whenShown } from '../../shared/prerender.js';
import { listenForToasts, toast, closeToast } from '../../design-system/enhancers/toast.js';
import { pageLoading } from '../shell/page-loading.js';
import { activity, api, buildSettings, iconSrc, legacyDiscovery, report, runSettings, statusBar } from './api.js';
import { $, initialNavigationRequest, state } from './core.js';
import { renderRun } from './host-run.js';
import { activePublicationJob, finishPublicationJob, handPresetStatus, hydrateRunOverrides, lockSavedSettingsWhileRunning, platformFlow, publicationJobTarget, releaseRunSurfacePins, reportPublicationFailure, selected, setPublicationJobView } from './detail.js';
import { renderDetail } from './workflow.js';
import { allProjects, endUpdateHold, holdingForUpdate, heldForUpdate, holdForUpdate, liveProjectsShown, loadHost, loadMonitors, loadPackages, loadPanelFreshness, loadPlugins, loadProjects, loadRun, reloadProjectsInBackground, loadWorkspace, quietJobs, updateRestartPhase } from './loading.js';
import { dropLastKnown, keepLastKnown, showLastKnown, takeLastKnown } from './last-known.ts';
import { renderProjects } from './projects-list.js';
import { loadManagedPlugins, renderSettingsViews, showPage } from '../plugins/plugin-manager.ts';
import { finishPackageSetup, showProgressDialog, loadNavigation, openJobInActivity, rebuildHost, restartPanel, updateBoth } from './header.js';
import { press, redrawSettingsCard, settleRunValues } from './run-params.js';
import { observeLiveMode } from './detail/live-mode.ts';
import { observeLiveEnvironment } from './detail/live-environment.ts';
import { loadDebug, renderJobsSoon } from './debug.js';
import { requiredItemsJobChanged } from './required-items.ts';
import { clearStudioUpload, showStudioUpload, studio, studioMessage } from './icon-studio.js';


/** A host rebuild or update is queued or running. */
export function maintenanceRunning() {
  return [...state.jobs.values()].some(job => !job.background && (job.kind === 'host-rebuild' || job.kind === 'update') && (job.state === 'queued' || job.state === 'running'));
}


let panelEvents = null;
const pageId = crypto.randomUUID();
let announcedUpdate = null, acknowledgedUpdate = null;
/** Tells the panel this page heard the Update announcement and holds its reads, so the restart need not wait out its grace. */
function acknowledgeUpdateHold() {
  const jobId = announcedUpdate;
  if (jobId === null || acknowledgedUpdate === jobId || !holdingForUpdate()) return;
  acknowledgedUpdate = jobId;
  api('POST', '/api/update-activation/ack', { page: pageId, jobId }).catch(() => { acknowledgedUpdate = null; });
}

function connect() {
  panelEvents?.close();
  // The stream opens after the first reads: a publication status announced in between, and a job that changed or wrote
  // a line in between, reach this page on connect.
  const url = new URL('/api/events', location.origin);
  if (state.publicationStatusRevision) url.searchParams.set('publicationStatus', state.publicationStatusRevision);
  // A failed jobs read leaves no revision: the panel then sends every job.
  url.searchParams.set('jobs', activity.jobsRevision ?? '');
  url.searchParams.set('page', pageId);
  const es = panelEvents = new EventSource(url);
  document.xrbStopPanelEvents = () => es.close();
  addEventListener('pagehide', () => es.close(), { once: true });
  // The console listens first, so the jobs store and run log are current when this page's handlers run.
  activity.useEvents(es);
  listenForToasts(es);
  const on = (type, fn) => es.addEventListener(type, (e) => fn(JSON.parse(e.data)));
  on('hands-in-use', (data) => {
    if (!state.plugins || !Array.isArray(data?.handsInUse)) return;
    state.plugins = { ...state.plugins, handsInUse: data.handsInUse };
    renderDetail();
  });
  on('run', (r) => {
    // This page's own Play is in flight and shows Launching. The panel reports idle until its runner starts, but a runner that
    // already began the app is not idle, so an idle snapshot during that window is the time before the start, not the launch's end.
    if (r.phase === 'idle' && press.current && state.run?.phase === 'starting') return;
    // A new run starts from blank meters: nothing from the previous run, and no warm-up values (see statsSettled).
    if (r.phase === 'starting' && r.startedMs !== state.run?.startedMs) { state.status = null; state.statsSince = null; }
    // Starting or stopping changes which settings are editable and drops a stopped run's temporary values.
    const toggled = (state.run?.phase === 'idle') !== (r.phase === 'idle') || state.run?.startedMs !== r.startedMs;
    state.run = r;
    observeLiveMode(r);
    observeLiveEnvironment(r);
    if (!toggled && r.platform === 'headset') redrawSettingsCard();
    settleRunValues(r);
    void hydrateRunOverrides();
    if (r.phase === 'idle') { state.status = null; state.runtime = {}; state.statsSince = null; if (platformFlow.pinned()) void releaseRunSurfacePins().catch(report); }
    renderRun();
    renderDetail(toggled);
    // Whatever the render kept, the saved-settings lock follows the run state.
    if (toggled) redrawSettingsCard();
    lockSavedSettingsWhileRunning(selected());
  });
  on('rendering-baseline', ({ projectId, startedMs, baseline }) => {
    if (state.run?.phase === 'idle' || state.run?.projectId !== projectId || state.run.startedMs !== startedMs) return;
    const held = state.runtime?.[projectId];
    state.runtime = { ...state.runtime, [projectId]: { startedMs, values: { ...(held?.startedMs === startedMs ? held.values : {}), renderingBaseline: baseline } } };
    // Leave an in-progress settings draft alone; the next safe render reads the updated baseline from state.
    if (selected()?.id === projectId) renderDetail(false);
  });
  on('status', (s) => {
    // Host status is asynchronous; evidence from a retired run must not affect the new run.
    if (s?.runEpoch && state.run?.capture?.epoch !== s.runEpoch) return;
    const wasUp = state.status?.pageFps != null;
    const pacingChanged = s?.runEpoch && s.frameGovernor !== state.run?.status?.frameGovernor;
    state.status = s;
    if (s?.runEpoch) state.run = { ...state.run, status: s };
    // When the app began drawing steadily; a gap in frames starts the wait again.
    if (!(s?.pageFps > 0)) state.statsSince = null;
    else state.statsSince ??= performance.now();
    renderRun();
    // launching -> running: the list and the project header show the run state too.
    if (!wasUp && s?.pageFps != null) { renderProjects(); renderDetail(); }
    else if (pacingChanged) renderDetail();
  });
  es.addEventListener('job', () => { renderJobsSoon(); if (platformFlow.pinned() && !(state.run && state.run.phase !== 'idle')) void releaseRunSurfacePins().catch(report); });
  es.addEventListener('job-line', () => renderJobsSoon(true));
  on('job', requiredItemsJobChanged);
  on('packages-changed', () => loadPackages().catch(report));
  on('platform-slots-changed', saved => platformFlow.reorder({ type: 'order-incoming', saved }));
  on('projects-changed', () => {
    reloadProjectsInBackground().catch(report);
    loadPackages().catch(report);
    loadHost({ quiet: true }).catch(report);
    if (state.page === 'plugins' || state.page === 'settings') loadManagedPlugins().catch(report);
  });
  // A preset's provider decides where Hand input runs; the inventory carries that per-platform answer.
  // The app's Run settings, or a library every app's settings refer to, changed here or in another page.
  on('run-settings-changed', ({ projectId }) => {
    const options = { forReceipt: true };
    for (const store of [runSettings, buildSettings]) {
      if (!projectId) void store.reloadAll(options);
      else void store.refresh(projectId, options).catch(() => {});
    }
  });
  on('hands-changed', () => { handPresetStatus.clear(); void runSettings.reloadAll(); void buildSettings.reloadAll(); loadPlugins({ quiet: true }).catch(report); });
  // Its reads of the run settings, Debug presets and navigation wait for an Update as the apps and plugins do (heldForUpdate).
  on('plugins-changed', function pluginsChanged() {
    if (heldForUpdate('plugins-changed', pluginsChanged)) return;
    void loadDebug().catch(() => {});
    void runSettings.reloadAll(); void buildSettings.reloadAll();
    state.packageSetup.clear(); state.packageSetupChecks.clear(); state.publicationOverrides.clear(); state.releaseOverrides.clear(); state.releaseSelection.clear();
    loadNavigation().catch(report);
    loadPlugins({ quiet: true }).catch(report);
    if (state.page === 'plugins' || state.page === 'settings') loadManagedPlugins().catch(report);
  });
  on('project', () => reloadProjectsInBackground().catch(report));
  // A publisher's status arrives after the list (it may read remote state): reload the list, served from the cache.
  on('publication-status', () => reloadProjectsInBackground().catch(report));
  on('update-activation', (data) => {
    announcedUpdate = Number.isSafeInteger(data?.jobId) && !data.restartFailure ? data.jobId : null;
    acknowledgeUpdateHold();
  });
  es.onerror = () => { /* EventSource reconnects by itself */ };
}

/**
 * Plugin code the running panel cannot load without a restart is a notice with its recovery action, not an inline banner.
 * It is raised once per distinct message (re-renders do not reopen a dismissed one) and closes when the problem clears.
 * Every other plugin-services problem is the panel's to rebuild in the background and raises nothing.
 */
export function syncPluginServicesToast(services) {
  const problem = services?.problem;
  if (state.page === 'plugins' || !problem || services.recovery !== 'restart' || maintenanceRunning() || document.xrbPanelRestarting) { if (syncPluginServicesToast.shown) closeToast('plugin-services'); syncPluginServicesToast.shown = null; return; }
  if (problem === syncPluginServicesToast.shown) return;
  syncPluginServicesToast.shown = problem;
  toast({ id: 'plugin-services', title: 'Restart needed', message: problem, tone: 'err',
    action: { label: 'Restart', onClick: () => void restartPanel().catch(report) } });
}

export let navigationRequest;
export let initialPage;
export let jobsReady;
export let identityReady;
export let pageReady;
export let debugDataReady;
export let projectDataReady;
export let initialContentReady;

export async function init() {


// ---- live events --------------------------------------------------------------------------
// The console applies job and run log events (console.ts); this page reacts to them here.
activity.onRunLog((text) => {
  // An app error before the first frame shows a note in Debug that opens Logs (null: the retained log has loaded).
  if (text === null || /\[page\]\s+Uncaught\b/.test(text) && state.status?.pageFps == null) renderRun();
});

activity.onJob((j, prev) => {
  if ((j.kind === 'host-rebuild' || j.kind === 'update') && prev?.state !== j.state) redrawSettingsCard();
  // A running Update changes the files, and one that needs a restart leaves them changed under this panel: the reads hold until
  // the restart. One that failed, was cancelled or changed no code lets them go.
  if (j.kind === 'update' && prev?.state !== j.state) {
    if (j.state === 'running') holdForUpdate('running');
    else if (j.state === 'done' && j.result?.restartRequired) { holdForUpdate('restart'); acknowledgeUpdateHold(); }
    else if (['done', 'failed', 'cancelled'].includes(j.state)) holdForUpdate(null);
  }
  // A Build or Publish that prepared quietly opens its dialog only now, with the failure and Retry.
  if (quietJobs.has(j.id) && j.state === 'failed' && !j.cancelled && prev?.state !== 'failed' && !$('#job-progress').open) {
    showProgressDialog(j.kind === 'package' ? 'package' : 'publish', j);
  }
  // A Run that waits in the queue shows Queued on the Run button until it starts or is cancelled.
  if (['run', 'preview-run'].includes(j.kind) && j.projectId === selected()?.id && (j.state === 'queued' || prev?.state === 'queued') && prev?.state !== j.state) renderDetail();
  // Starting a rebuild or update hides the Restart needed notice; the end reloads and re-renders below.
  if (!j.background && (j.kind === 'host-rebuild' || j.kind === 'update') && (j.state === 'queued' || j.state === 'running') && prev?.state !== j.state) { renderDetail(); syncPluginServicesToast(state.pluginServices); }
  if (j.kind === 'publication' && (j.state === 'queued' || j.state === 'running')) {
    const p = allProjects().find((project) => project.id === j.projectId);
    const active = p ? activePublicationJob(p.id) : null;
    const { publication, target } = publicationJobTarget(active, p?.manifest?.publication);
    if (p && active?.id === j.id && publication && state.publicationJobViews.get(p.id)?.jobId !== j.id) {
      const publisher = publication.publisher;
      const status = p.publicationDestinations?.[publisher]?.status ?? p.publication?.status ?? null;
      setPublicationJobView(p.id, j.id, publication, status, target);
    }
    renderProjects();
    if (j.projectId === selected()?.id) renderDetail();
  }
  if (j.kind === 'publication' && prev?.state === 'running' && j.state === 'done') finishPublicationJob(j);
  if (j.kind === 'publication' && prev?.state === 'running' && j.state === 'failed') {
    reportPublicationFailure(j);
    if (state.publicationJobViews.get(j.projectId)?.jobId === j.id) state.publicationJobViews.delete(j.projectId);
    renderProjects();
  }
  // A publisher's Install or Sign in ended: its button leaves busy (the reloaded inventory follows on plugins-changed).
  if (['publisher-account', 'publisher-setup'].includes(j.kind) && ['done', 'failed', 'cancelled'].includes(j.state) && ['settings', 'plugins'].includes(state.page)) renderSettingsViews();
  if (j.kind === 'packager-setup') {
    if (j.projectId === selected()?.id && j.state === 'running') renderDetail();
    if (['done', 'failed'].includes(j.state)) {
      renderDetail();
      void finishPackageSetup(j).catch(report);
    }
  }
  if (['done', 'failed', 'cancelled'].includes(j.state) && (j.kind === 'host-rebuild' || j.kind === 'update')) loadHost().then(() => { renderDetail(); syncPluginServicesToast(state.pluginServices); }).catch(report);
});

addEventListener('pageshow', event => { if(event.persisted)connect(); });

// The Update's restart waits for a running app, fails or goes ahead (update-activation.js): the reads go or hold with it.
document.addEventListener('ds-update-restart', event => updateRestartPhase(event.detail?.phase ?? null));

/**
 * After a panel restart whose browser files are the ones this page already runs (panel-swap.js), the page is kept: it
 * opens its event stream again and reads what the new panel holds. Run, Hands and the other tool pages reload instead.
 */
document.xrbPanelResume = async ({ update = false } = {}) => {
  endUpdateHold();
  connect();
  await Promise.all([activity.refreshData(), statusBar.refresh(), loadWorkspace(), loadNavigation(), loadDebug().catch(() => {})]);
  await Promise.all([loadProjects(), loadRun()]);
  const monitors = loadMonitors();
  if (update) void monitors.catch(report);
  // After an Update the swap waits for plugins, not for /api/host, which feeds only the Rebuild needed state and is the slow read.
  if (update) void loadHost({ quiet: true }).catch(report);
  await Promise.all([loadPackages(), update ? loadPlugins({ quiet: true, required: true }) : loadHost({ quiet: true }), loadPanelFreshness(), update ? null : monitors]);
  if (state.page === 'plugins' || state.page === 'settings') await loadManagedPlugins();
};


// Plugins and Settings are standalone routes; legacy ?page= links are consumed once.
navigationRequest = initialNavigationRequest;

if(navigationRequest.page==='plugins'&&location.pathname!=='/plugins/'&&!navigationRequest.maintenance){location.replace('/plugins/');}

if(navigationRequest.page==='settings'&&location.pathname!=='/settings/'&&!navigationRequest.maintenance){const destination=new URL(navigationRequest.cleanUrl);destination.pathname='/settings/';location.replace(destination.href);}

if(navigationRequest.cleanUrl!==location.href)history.replaceState(null,'',navigationRequest.cleanUrl);

initialPage = ['plugins', 'settings'].includes(navigationRequest.page) ? navigationRequest.page : 'projects';

// The server already painted the destination frame. Hydrate independent surfaces concurrently;
// projects need workspace identity and job overlays, not packages, native scans or menu discovery.
activity.startJobsNow();
jobsReady = activity.jobsReady.catch(report);

identityReady = Promise.all([
  api('GET', '/api/ping').then(ping => { state.repo = ping.workspace ?? ''; }),
  loadWorkspace(), jobsReady,
]).catch(report);

pageReady = showPage(initialPage).catch(report);

// The files an Update's restart loaded are this page's: it draws what the page before it knew and shows at once, while its
// own reads wait for the new panel's plugin discovery.
document.xrbKeepLastKnown = keepLastKnown;
const lastKnown = pageLoading.updateRestart && initialPage === 'projects' ? takeLastKnown() : null;
const knownShown = lastKnown ? showLastKnown(lastKnown).then(shown => { if (shown) pageLoading.showKnown(); return shown; }) : null;
if (document.prerendering) void whenShown().then(() => dropLastKnown());

const navigationReady = loadNavigation().catch(report);

debugDataReady = loadDebug().catch(() => {});

addEventListener('focus', () => { void loadDebug().catch(() => {}); });

projectDataReady = identityReady.then(() => Promise.all([loadProjects(), loadRun()]));

// An Update's new page draws Output from the screens the page before knew, saying Refreshing until its own read answers. That
// read does not wait for the new panel's plugin discovery, so it goes at once rather than after the host read.
const monitorsReady = pageLoading.updateRestart ? identityReady.then(() => loadMonitors()) : null;
void monitorsReady?.catch(() => {});

// Keep the HTTP/1 connection pool available rather than starting every scan beside the initial project read.
const projectToolsReady = projectDataReady.then(() => Promise.all([loadPackages(), loadHost()])).catch(report);
const freshnessReady = projectDataReady.then(loadPanelFreshness).catch(report);
void Promise.all([projectToolsReady, freshnessReady]).then(async () => {
  await (monitorsReady ?? loadMonitors());
  if (!document.activeElement || document.activeElement === document.body) renderDetail();
  // Marks the end of the startup reads: browser tests read it to act on the settled page, or to show they acted before it.
  document.body.dataset.panelLoaded = '';
}).catch(report);

initialContentReady = initialPage === 'projects' ? Promise.all([pageReady, projectDataReady.catch(report), debugDataReady]) : pageReady;

// An Update's swap waits for plugins, tabs and platforms, not for /api/host: that read only feeds the Rebuild needed state and is the slowest.
const updateToolsReady = !pageLoading.updateRestart ? null : projectDataReady.then(() => Promise.all([loadPackages(), loadPlugins({ quiet: true, required: true })])).catch(report);
const updateContent = pageLoading.updateRestart
  ? Promise.all([navigationReady, initialPage === 'projects' ? updateToolsReady : null]) : undefined;
if (updateContent) {
  await initialContentReady;
} else {
  await Promise.race([initialContentReady, legacyDiscovery]);
  // A legacy discovery refusal must not hide an ordinary startup while its initial reads retry.
  void legacyDiscovery.then(() => {
    if (!document.body.hasAttribute('data-page-shell-pending')) return;
    pageLoading.dispose();
    document.body.classList.remove('workspace-pending');
    $('#dashboard').removeAttribute('data-loading');
  });
}
void pageLoading.finish(updateContent).then(() => document.body.classList.remove('workspace-pending'));
// Start, Build and Publish refresh once the panel answered the apps and the plugins that Update waits for.
if (knownShown) void Promise.all([knownShown, liveProjectsShown, updateContent]).then(() => { state.lastKnown = false; renderDetail(); });

document.body.removeAttribute('data-ds-scrollbar');

// A page loaded out of sight (shared/prerender.js) opens its stream once shown, then reads again what the stream would have told it.
if (document.prerendering) void whenShown().then(() => { connect(); void Promise.all([loadProjects(), loadRun(), loadHost({ quiet: true })]).catch(report); });
else connect();

// A View job link needs the retained job map, not merely the page frame. Keep
// the shell visible/connected while waiting, then consume the requested job once.
if(navigationRequest.job){await jobsReady;await openJobInActivity(navigationRequest.job);}


// A maintenance link is an explicit one-shot action; shared tool navigation normally handles it in place.
if(navigationRequest.maintenance){
  if(navigationRequest.maintenance==='rebuild'||navigationRequest.maintenance==='rebuild-all')void rebuildHost(navigationRequest.maintenance==='rebuild-all').catch(report);
  else if(navigationRequest.maintenance==='update')void updateBoth().catch(report);
  else void restartPanel().catch(report);
}

setInterval(() => { renderProjects(); loadHost({ quiet: true }).catch(() => {}); loadPanelFreshness().catch(() => {}); }, 30000);

addEventListener('focus', () => loadPanelFreshness().catch(() => {}));


$('#studio-pick').addEventListener('click', () => $('#studio-file').click());

// Delete: drops the chosen, unsaved PNG; the dialog is back to choosing one and shows the current icon.
$('#studio-clear').addEventListener('click', () => {
  clearStudioUpload();
  $('#studio-current').src = iconSrc(studio.project);
  studioMessage('info', 'Choose a PNG for this project\'s icon.', { pick: true });
});

$('#studio-file').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (file) showStudioUpload(file);
});
}
