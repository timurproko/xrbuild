// Apps page script: loading.
import { ApiError } from '../../shared/panel-api-error.js';
import { isPanelUnavailable } from '../shell/navigation.js';
import { loadControllerMappings } from '../hands/controller-mapping.js';
import { $, projectUrl, state } from './core.js';
import { syncRunDock } from './run-dock.js';
import { activity, api, ask, buildSettings, provisionalViews, report, runSettings } from './api.js';
import { renderProjects } from './projects-list.js';
import { renderDetail } from './workflow.js';
import { renderPanelFreshness, renderRun } from './host-run.js';
import { hydrateRunOverrides, platformFlow, presentProject, publicationJobTarget, representProject, selected, setPublicationJobView } from './detail.js';
import { STATS_SETTLE_MS, refreshBuilds } from './debug.js';
import { servicesOf, withKnownServices } from '../../shared/models/known-services.ts';
import { serialReads } from '../../shared/models/serial-reads.ts';
import { rebuildReads, rebuildRunning } from '../../shared/models/plugin-rebuild.ts';
import { redrawSettingsCard } from './run-params.js';
import { observeLiveMode } from './detail/live-mode.ts';
import { observeLiveEnvironment } from './detail/live-environment.ts';



// ---- loading ------------------------------------------------------------------------------

/** The projects the list shows now: live ones, or the archive (archived ones work the same). */
const listed = () => (state.view === 'archive' ? state.archived : state.projects);

export const allProjects = () => [...state.projects, ...state.archived];

const emptyProjectInventory = () => !state.projects.length && !state.archived.length && !state.unregistered.length;

export const emptyUserProjectWorkspace = () => state.workspace?.kind === 'user' && emptyProjectInventory();


export function syncEmptyProjectUi() {
  const empty = emptyUserProjectWorkspace();
  $('#projects').hidden = false;
  $('#project-content').hidden = empty;
  document.body.classList.toggle('projects-empty', empty);
  if (empty) syncRunDock(null);
}


export async function loadWorkspace() {
  state.workspace = await api('GET', '/api/workspace');
}


/** The New project name rule: the folder is the lower-case name with dashes for spaces. */
const projectFolderOf = (name) => name.toLowerCase().replace(/\s+/g, '-');

const projectNameProblem = (error) => {
  if (!(error instanceof ApiError) || error.status !== 409) throw error;
  return /already exists/i.test(error.message) ? 'A project with this name already exists.' : error.message;
};


/** A copy of the app as a new workspace project in the same section, with its own name and package identity. */
export async function duplicateProject(id) {
  const source = allProjects().find((x) => x.id === id);
  if (!source?.manifest) return false;
  let project = null;
  const name = await ask({
    title: 'Duplicate project',
    message: `Create a copy of ${source.manifest.name} in the same section.`,
    input: { label: 'Project name', hint: 'Letters, digits, spaces, and dashes.', value: `${source.manifest.name} copy` },
    ok: 'Duplicate',
    busyLabel: 'Duplicating…',
    cancel: 'Cancel',
    validate: async (value) => {
      if (!value) return 'Enter a project name.';
      try {
        project = await api('POST', `${projectUrl(id)}/duplicate`, { folder: projectFolderOf(value), name: value });
        return '';
      } catch (error) {
        return projectNameProblem(error);
      }
    },
  });
  if (!name || !project) return false;
  showCreatedProject(project);
  return true;
}


/**
 * Shows a project the server just created at once: its answer already describes it, so the list, detail pane and run
 * header render from it instead of waiting for the full project reload, which refreshes everything in the background.
 * Selecting an id the list does not hold yet left the detail and run header blank until that reload finished.
 */
function showCreatedProject(project) {
  state.projects = [...state.projects.filter((p) => p.id !== project.id), project];
  const section = project.section && project.section.toLowerCase() !== 'unsorted' ? project.section : null;
  if (section) {
    const listedIn = state.layout.sections.find((s) => s.name.toLowerCase() === section.toLowerCase());
    if (listedIn && !listedIn.items.includes(project.id)) listedIn.items.push(project.id);
    else if (!listedIn) state.layout.sections.push({ name: section, items: [project.id] });
  }
  state.view = 'projects';
  state.search = null;
  state.selected = project.id;
  localStorage.setItem('panel.view', state.view);
  localStorage.setItem('panel.selected', project.id);
  renderProjects();
  renderDetail(true);
  renderRun();
  syncEmptyProjectUi();
  document.querySelector(`.proj[data-id="${CSS.escape(project.id)}"]`)?.scrollIntoView({ block: 'nearest' });
  loadWorkspace().then(() => loadProjects()).catch(report);
}


/** A new app from the core's template, in the workspace's projects/unsorted/. */
export async function newProject() {
  let project = null;
  const name = await ask({
    title: 'New project',
    message: 'Create a new app project in your workspace.',
    input: { label: 'Project name', hint: 'Letters, digits, spaces, and dashes.', value: '' },
    ok: 'Create',
    busyLabel: 'Creating…',
    cancel: 'Cancel',
    validate: async (value) => {
      if (!value) return 'Enter a project name.';
      try {
        project = await api('POST', '/api/projects/new', { folder: projectFolderOf(value), name: value });
        return '';
      } catch (error) {
        return projectNameProblem(error);
      }
    },
  });
  if (!name || !project) return false;
  showCreatedProject(project);
  return true;
}


let projectsLoadSequence = 0;

// One read at a time (shared/models/serial-reads.ts). A dropped read sees a newer sequence and shows nothing.
const projectReads = serialReads(loadProjectsOnce, (queued, added) => queued || added, () => { projectsLoadSequence++; });

/**
 * Loads the projects after a change this page made, or for an action that needs the current list (Publish reads the
 * release list right after refreshing it). Whoever awaits it sees a list read after it called; a read already under way
 * shows nothing, as it may have been answered before the change.
 */
export async function loadProjects(afterDiscovery = false) {
  await projectReads.afterChange(afterDiscovery);
}

/**
 * From the moment an Update changes the files until the panel restarts, the panel that answers still runs the code from
 * before the Update and reads the updated files with it: an app whose manifest uses something new would show as broken,
 * and its plugin list can miss platforms (Headset) while it prepares the restart. Meanwhile the page keeps what it last
 * read, and each read asked for waits (heldForUpdate). A restart that waits for a running app, or fails, leaves that panel
 * answering for longer: the reads go again then, as after an Update that failed, was cancelled or changed no code.
 * `updateFiles` is the Update job's part: 'running', or 'restart' once it is done and needs one. `updateRestart` is its
 * restart's (update-activation.js): 'waits' for a running app, 'restarting', or 'failed'.
 */
let updateFiles = null, updateRestart = null;
const heldReads = new Map();
const updateHolds = () => updateFiles === 'running' || updateFiles === 'restart' && updateRestart !== 'waits' && updateRestart !== 'failed';

/** Whether this page holds its reads for an Update's restart now. */
export const holdingForUpdate = () => updateHolds();

/** Whether `read` waits for the Update: it then runs once the reads go again, the last one asked for under `key`. */
export function heldForUpdate(key, read) {
  if (!updateHolds()) return false;
  heldReads.set(key, read);
  return true;
}

function releaseHeldReads() {
  if (updateHolds()) return;
  const reads = [...heldReads.values()];
  heldReads.clear();
  for (const read of reads) read();
}

/** The Update job's part of the hold: 'running', 'restart', or null once it ended without a restart. */
export function holdForUpdate(files) {
  if (files === 'running') updateRestart = null;
  updateFiles = files;
  releaseHeldReads();
}

/** The restart's part of the hold. */
export function updateRestartPhase(phase) {
  updateRestart = phase;
  releaseHeldReads();
}

/** The restart is over and the page carries on with the new panel: what was held is read from it. */
export function endUpdateHold() {
  updateFiles = updateRestart = null;
  releaseHeldReads();
}

/** Loads the projects again for an event or a timer; a read already under way still shows what it read. */
export async function reloadProjectsInBackground(afterDiscovery = false) {
  if (heldForUpdate('projects', () => reloadProjectsInBackground().catch(report))) return;
  await projectReads.inBackground(afterDiscovery);
}

let showedLive;
/** Resolves once the page has shown a project list the panel answered, not one it knew from before a restart. */
export const liveProjectsShown = new Promise(resolve => { showedLive = resolve; });

let lastAnswer = null;
/** The last project list the panel answered and the page showed: what an Update's new page draws before it reads (last-known.ts). */
export const knownProjectsAnswer = () => lastAnswer;

/** How long the first load waits for a panel that is still starting or restarting before it shows the failure. */
const PROJECTS_UNAVAILABLE_WAIT_MS = 30000;

/**
 * The projects, read once. Before the first answer a panel that does not answer yet (starting, restarting) is waited
 * for quietly, keeping the page in its loading state; any other failure, or a panel still silent after the wait, throws.
 */
async function firstProjectsAnswer(afterDiscovery) {
  const started = Date.now();
  for (;;) {
    try { return await api('GET', afterDiscovery ? '/api/projects?afterDiscovery=1' : '/api/projects'); }
    catch (error) {
      if (state.projectsLoaded && !state.lastKnown || !isPanelUnavailable(error) || Date.now() - started > PROJECTS_UNAVAILABLE_WAIT_MS) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

async function loadProjectsOnce(afterDiscovery) {
  const sequence = ++projectsLoadSequence, orderEpoch = platformFlow.orderEpoch();
  const previousSelection = selected()?.id ?? null;
  // A failed first load must still reveal the dashboard and its recovery messages.
  let r;
  // Read schemas and their renderer alongside projects, before the first settings render. Later loads use the cache.
  // A schema failure stays local to the controller section, never preventing the project list from opening.
  try { [r] = await Promise.all([firstProjectsAnswer(afterDiscovery), loadControllerMappings(api).catch(() => {})]); }
  catch (error) {
    // A failed first load reveals the dashboard with a Retry state in the sidebar, never an empty project list.
    if (!state.projectsLoaded && sequence === projectsLoadSequence) { state.projectsLoadError = String(error?.message ?? error); renderProjects(); }
    $('#dashboard').removeAttribute('data-loading');
    throw error;
  }
  if (sequence !== projectsLoadSequence) return;
  // A list read while the files changed under the panel (heldForUpdate) is not kept for the new page.
  if (!updateFiles) lastAnswer = r;
  await showProjects(r, { sequence, orderEpoch, previousSelection });
}

/**
 * Draws the apps an Update's new page knew from the page before it, at once: the selected app's Run and Build views come
 * seeded (last-known.ts), so nothing waits for the panel. The panel's own answer replaces them when it comes.
 */
export function showKnownProjects(r) {
  const sequence = ++projectsLoadSequence;
  return showProjects(r, { sequence, orderEpoch: platformFlow.orderEpoch(), previousSelection: selected()?.id ?? null, known: true });
}

async function showProjects(r, { sequence, orderEpoch, previousSelection, known = false }) {
  state.projectsLoaded = true; state.projectsLoadError = null;
  const incomingProjects = [...r.projects, ...(r.archived ?? [])];
  const restoredProjects = new Set();
  const activePublicationJobs = [...state.jobs.values()].filter((job) => job.kind === 'publication' && (job.state === 'queued' || job.state === 'running'))
    .sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running') || a.id - b.id);
  for (const job of activePublicationJobs) {
    if (!job.projectId || restoredProjects.has(job.projectId)) continue;
    const project = incomingProjects.find((candidate) => candidate.id === job.projectId);
    const { publication, target } = publicationJobTarget(job, project?.manifest?.publication);
    if (!project || !publication) continue;
    const publisher = publication.publisher;
    const status = project.publicationDestinations?.[publisher]?.status ?? project.publication?.status ?? null;
    setPublicationJobView(project.id, job.id, publication, status, target);
    restoredProjects.add(project.id);
  }
  const served = keepKnownServices([...r.projects, ...(r.archived ?? [])], { whole: true });
  state.projects = served.slice(0, r.projects.length).map((project) => presentProject(project));
  state.archived = served.slice(r.projects.length).map((project) => presentProject(project));
  state.projectProblems = r.problems ?? [];
  state.publicationStatusRevision = r.publicationStatusRevision ?? null;
  // This read can arrive after a drag or save; only its project organization belongs to the older revision.
  platformFlow.reorder({ type: 'projects-loaded', layout: r.layout ?? { sections: [] }, epoch: orderEpoch });
  state.unregistered = r.unregistered;
  if (emptyUserProjectWorkspace()) {
    state.view = 'projects';
    state.search = null;
    state.selected = null;
    localStorage.removeItem('panel.selected');
  } else if (!allProjects().some((p) => p.id === state.selected)) {
    const next = listed()[0] ?? state.projects[0] ?? state.archived[0] ?? null;
    state.selected = next?.id ?? null;
    if (next) {
      state.view = next.archived ? 'archive' : 'projects';
      localStorage.setItem('panel.view', state.view);
      localStorage.setItem('panel.selected', next.id);
    } else localStorage.removeItem('panel.selected');
  }
  // Normally the first render already has Run settings. A provisional inventory must not hide the workspace
  // while the portable Run view waits for fresh capabilities. Its existing change callback redraws on arrival.
  const shown = selected();
  if (shown?.manifest?.kind === 'app' && !known) {
    const runView = Promise.all([runSettings, buildSettings].map((store) => store.reload(shown.id).catch(() => {})));
    if (!provisionalViews.has('/api/projects')) await runView;
  }
  if (sequence !== projectsLoadSequence) return;
  renderProjects();
  renderDetail(previousSelection !== (selected()?.id ?? null));
  renderRun();
  syncEmptyProjectUi();
  $('#dashboard').removeAttribute('data-loading');
  if (!known) showedLive();
}


/** Switches the list between the projects and the archive. */
export function setView(view) {
  state.view = view;
  localStorage.setItem('panel.view', view);
  renderProjects();
  renderDetail(true);
}

export const loadPackages = async () => { state.packages = (await api('GET', '/api/packages')).packages; refreshBuilds(); };

export const loadPanelFreshness = async () => { state.panel = await api('GET', '/api/panel'); renderPanelFreshness(); };

export let monitorsRequest = null;
// Whether the read in flight is one the panel started by itself: Display keeps its list instead of showing Refreshing.
export let monitorsQuiet = false;

/**
 * The connected screens. `option` is what choosing one sends: `primary`, or the handle this panel gave the screen for now.
 * `quiet` is for the panel's own timers; a read someone asked for (or a first one) is never quiet.
 */
export const loadMonitors = ({ quiet = false } = {}) => {
  if (monitorsRequest) { if (!quiet) monitorsQuiet = false; return monitorsRequest; }
  monitorsQuiet = quiet && state.monitorsLoaded;
  monitorsRequest = api('GET', '/api/monitors').then(({ monitors }) => {
    state.monitors = (monitors ?? []).map((screen) => ({ ...screen, option: screen.primary ? 'primary' : screen.handle ?? `unidentified-${screen.index}` }));
  }).finally(() => {
    monitorsRequest = null;
    state.monitorsLoaded = true;
    state.monitorsAt = Date.now();
    // Startup can leave the detail card alone to preserve focus, but Start still needs the fresh inventory.
    syncRunDock(selected());
    redrawSettingsCard();
  });
  if (state.monitorsLoaded && !monitorsQuiet) redrawSettingsCard();
  return monitorsRequest;
};

/**
 * The list names the slots that meant each screen when it was read. A slot bound since then, by a screen chosen here or in
 * another page, is looked up by reading the list again, once per slot. Until that read answers, the screen is not called
 * gone (`state.monitorSlotsAsked`).
 */
const slotsLookedUp = new Set();
export function lookUpMonitorSlot(slot) {
  if (typeof slot !== 'string' || !slot.startsWith('slot:') || !state.monitorsLoaded || slotsLookedUp.has(slot) || state.monitors.some((screen) => screen.slots?.includes(slot))) return;
  slotsLookedUp.add(slot);
  (state.monitorSlotsAsked ??= new Set()).add(slot);
  // A read under way may have started before the slot was bound.
  const read = () => loadMonitors({ quiet: true });
  (monitorsRequest ? monitorsRequest.then(read, read) : read()).catch(() => {}).finally(() => {
    state.monitorSlotsAsked.delete(slot);
    syncRunDock(selected());
    redrawSettingsCard();
  });
}

// A screen's handle is valid for a few minutes only: a page left open keeps its list current while it is looked at.
const refreshMonitors = () => { if (!document.hidden && state.monitorsLoaded && Date.now() - state.monitorsAt > 5 * 60_000) loadMonitors({ quiet: true }).then(() => renderDetail()).catch(() => {}); };

/*
 * Last known plugin services. Platforms, packaging and publishers load with plugin services, which the panel serves without
 * (`servicesAbsent`) while it reloads them, as it does after an Update: the last answer that carried them shows every
 * platform tab at once instead of one by one. Every such answer is kept, also while a Rebuild is pending: a page opened by
 * the Update's restart would otherwise have only Desktop to show.
 */
const SERVICES_CACHE = 'panel.lastServices';

function readServicesCache() { try { return JSON.parse(localStorage.getItem(SERVICES_CACHE) ?? 'null') ?? { plugins: null }; } catch { return { plugins: null }; } }

function writeServicesCache(cache) { try { localStorage.setItem(SERVICES_CACHE, JSON.stringify(cache)); } catch {} }

/**
 * Each app's packaging and publication from the last answer that carried them (known-services.js), kept in this browser
 * too: a page opened while a rebuild is pending draws the card it drew before.
 */
const PROJECT_SERVICES_CACHE = 'panel.lastProjectServices';
let knownProjectServices = null;

function projectServicesCache() {
  if (!knownProjectServices) try { knownProjectServices = JSON.parse(localStorage.getItem(PROJECT_SERVICES_CACHE) ?? 'null'); } catch {}
  return knownProjectServices ??= {};
}

/**
 * What the panel served for these apps, each with its last known plugin service facts where it came without them; the
 * facts of the others are kept for next time. `whole` is the full list of apps: the facts of apps no longer in it go.
 */
export function keepKnownServices(served, { whole = false } = {}) {
  const kept = projectServicesCache();
  knownProjectServices = whole ? Object.fromEntries(served.flatMap(({ id }) => kept[id] ? [[id, kept[id]]] : [])) : kept;
  for (const project of served) { const own = servicesOf(project); if (own) knownProjectServices[project.id] = own; }
  try { localStorage.setItem(PROJECT_SERVICES_CACHE, JSON.stringify(knownProjectServices)); } catch {}
  return served.map((project) => withKnownServices(project, knownProjectServices[project.id]));
}

/** A pending component rebuild, as the header's Rebuild chip reports it (host status) or as a project's data reports it. */
export const componentsPending = p => !!(state.host?.componentsNeedRebuild || p?.componentsNeedRebuild);

/**
 * Why Build and Publish wait: the panel is reloading its plugin services, or an Update's new page shows what the page before
 * it knew and has not read the panel yet. The card stays drawn with the last known values meanwhile; only the actions that
 * need those services are disabled. A pending component rebuild is no wait: Build and
 * Publish prepare what they need in their own job.
 */
export const servicesWait = p => state.lastKnown ? 'refreshing' : backgroundWorkOnly() ? null : p?.pluginServicesAbsent ? 'refreshing' : null;

/**
 * Only the panel's own background rebuild is working: its service reload must not disable Build and Publish, because a
 * disabled button cannot be pressed to make the background job give way. A person's job keeps the wait.
 */
export const backgroundWorkOnly = () => {
  const running = [...state.jobs.values()].filter(job => ['queued', 'running'].includes(job.state));
  return running.length > 0 && running.every(job => job.background);
};

/**
 * Build and Publish jobs started while components were out of date. They prepare in their own job and show the step in
 * their own control; the progress dialog opens for them only when they fail.
 */
export const quietJobs = new Set();

/**
 * Plugins for platform choices: the live answer once loaded with its plugin services, otherwise the last known one. A read
 * the restarting panel refused leaves no live answer, so the last known one stands in until the next read: the lower
 * Settings card then shows the Run platform's sections from its first frame instead of the app's own target's.
 */
export function pluginsView() {
  if (state.pluginsLoaded && state.plugins && !state.plugins.servicesAbsent) return state.plugins;
  return readServicesCache().plugins ?? state.plugins;
}

const pluginReads = rebuildReads(() => rebuildRunning(state.jobs.values()));
/** The plugins shown may lack ones a Rebuild or Update is rebuilding: a chosen one missing reads Refreshing, not gone. */
export const pluginsRebuilding = () => pluginReads.refreshing();
/** The plugin list last read outside a rebuild, which stands in for the list shown while one runs. */
let settledPlugins = null;
export const settledPluginsView = () => pluginsRebuilding() && settledPlugins ? settledPlugins : pluginsView();

export let pluginRequests = 0;

/** `quiet` is for the panel's own timers: the screens list stays shown while the read runs. */
export const loadPlugins = async ({ quiet = false, required = false } = {}) => {
  if (!required && heldForUpdate('plugins', () => loadPlugins({ quiet: true }).catch(report))) return;
  if (!quiet) pluginRequests++;
  if (state.pluginsLoaded && !quiet) redrawSettingsCard();
  try {
    // Ordinary refreshes keep the last known plugins on refusal; Update resume needs a fresh read before declaring readiness.
    const shown = state.plugins, read = pluginReads.begin();
    let answered = true;
    if (required) state.plugins = await api('GET', '/api/plugins');
    else state.plugins = await api('GET', '/api/plugins').catch(() => { answered = false; return state.plugins ?? null; });
    if (answered) read();
    // So does an answer made while the panel reloads its plugin services, which lists none of their platforms.
    if (state.plugins?.servicesAbsent) {
      const known = (shown && !shown.servicesAbsent ? shown : readServicesCache().plugins) ?? state.plugins;
      state.plugins = { ...known, agentsEnabled: state.plugins.agentsEnabled ?? known.agentsEnabled };
    }
    state.pluginsLoaded = true;
    if (state.plugins && !state.plugins.servicesAbsent) writeServicesCache({ plugins: state.plugins });
    if (!pluginsRebuilding()) settledPlugins = pluginsView();
    for (const { id } of allProjects()) representProject(id);
    renderDetail();
  } finally {
    if (!quiet) pluginRequests--;
    redrawSettingsCard();
  }
};

export const loadHost = async ({ quiet = false, required = false } = {}) => {
  const wasPending = !!state.host?.componentsNeedRebuild;
  state.host = await api('GET', '/api/host');
  // After a rebuild, package tools are checked again (answers from while it was pending are stale).
  if (wasPending && !state.host.componentsNeedRebuild) state.packageSetup.clear();
  // The host's providers change only with a rebuild: refreshed here, after one.
  // A poll that finds a rebuild just finished is not quiet: Display shows Refreshing while the new providers load.
  await loadPlugins({ quiet: quiet && wasPending === !!state.host.componentsNeedRebuild, required });
  activity.logsChanged();
};

export async function loadRun() {
  const run = state.run, status = state.status;
  const r = await api('GET', '/api/run');
  // A pending snapshot must not undo a live run or status update. A native frame can update only state.status.
  if (state.run !== run || state.status !== status) return;
  state.run = r?.state ?? null;
  observeLiveMode(state.run);
  observeLiveEnvironment(state.run);
  state.status = state.run?.status ?? null;
  // Opened on an app that is already drawing: its rates are settled, show them at once.
  state.statsSince = state.status?.pageFps > 0 ? performance.now() - STATS_SETTLE_MS : null;
  renderRun();
  void hydrateRunOverrides();
}

export function init() {

setInterval(refreshMonitors, 60_000);

document.addEventListener('visibilitychange', refreshMonitors);
}
