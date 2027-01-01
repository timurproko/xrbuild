// What the Apps page knew when an Update restarted the panel, handed to the page the restart loads. The new panel's first
// reads wait for its plugin discovery, which takes seconds after a restart; the new page draws the apps, the run and the
// selected app's settings, its Debug choices, the app icons and the Output and Input lists from these values at once, shows,
// and replaces them as the panel answers. Start, Build and Publish show Refreshing meanwhile (state.lastKnown), so do Output
// and Input until their own lists are read (state.knownLists), and Restarting stays up until the reads have loaded.
import { activity, buildSettings, knownProjectIcons, runSettings, seedProjectIcons } from './api.js';
import { state as panelState } from './core.js';
import { knownProjectsAnswer, showKnownProjects } from './loading.js';

// core.js assigns its state in init(), after this module loads: each call reads the binding then, never a copy taken here.
const panel = (): any => panelState;
const KEY = 'panel.lastKnownApps';
// As long as a restart handoff is honoured (page-loading.js): an older one belongs to another restart.
const MAX_AGE_MS = 120000;

/**
 * Kept in sessionStorage before the page leaves: a page loaded out of sight gets a copy of it when its load begins
 * (background-swap.js), and a page loaded the held way reads the tab's own.
 */
export function keepLastKnown(view: Window = window) {
  const projects = knownProjectsAnswer();
  if (!projects) return;
  // Without the values (a full quota, an icon the canvas refuses) the new page waits for its reads, as before.
  try {
    const state = panel(), selected = state.selected;
    const known = { at: Date.now(), repo: state.repo, workspace: state.workspace, projects, run: state.run, packages: state.packages, selected,
      views: selected ? { run: runSettings.view(selected) ?? null, build: buildSettings.view(selected) ?? null } : null,
      debug: activity?.debug?.known?.() ?? null, icons: knownProjectIcons(),
      // The screens Output lists and the plugins it and Input offer choices from; a plugin read held for the Update is the last one.
      lists: state.monitorsLoaded && state.pluginsLoaded && state.plugins && !state.plugins.servicesAbsent ? { monitors: state.monitors, plugins: state.plugins } : null };
    view.sessionStorage.setItem(KEY, JSON.stringify(known));
  } catch (error) { console.warn('The values this page knew were not kept for the page after the restart', error); }
}

/** Taken once: the values are for the one page the restart loads. */
export function takeLastKnown(view: Window = window): any {
  try {
    const known = JSON.parse(view.sessionStorage.getItem(KEY) ?? 'null');
    view.sessionStorage.removeItem(KEY);
    return known && Date.now() - known.at < MAX_AGE_MS && known.projects ? known : null;
  } catch { return null; }
}

/** Drops what a page loaded out of sight took from its copy but the tab still holds once that page shows. */
export function dropLastKnown(view: Window = window) {
  try { view.sessionStorage.removeItem(KEY); } catch { /* Nothing kept. */ }
}

/** Draws the page from the values the page before it knew. False when they cannot be drawn: the page then waits for its reads. */
export async function showLastKnown(known: any) {
  const state = panel();
  try {
    state.repo = known.repo ?? state.repo;
    state.workspace = known.workspace ?? state.workspace;
    state.packages = known.packages ?? state.packages;
    state.run = known.run ?? null;
    state.status = state.run?.status ?? null;
    if (known.selected && known.views) {
      if (known.views.run) runSettings.seed(known.selected, known.views.run);
      if (known.views.build) buildSettings.seed(known.selected, known.views.build);
    }
    if (known.debug) activity?.debug?.seed?.(known.debug);
    if (known.icons) seedProjectIcons(known.icons);
    if (known.lists && !state.monitorsLoaded && !state.pluginsLoaded) {
      state.monitors = known.lists.monitors; state.plugins = known.lists.plugins; state.knownLists = true;
    }
    state.lastKnown = true;
    await showKnownProjects(known.projects);
    return true;
  } catch (error) {
    console.warn('The values the page before the restart knew could not be drawn; waiting for the panel', error);
    state.lastKnown = false;
    return false;
  }
}
