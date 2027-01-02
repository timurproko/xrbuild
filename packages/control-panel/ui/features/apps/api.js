// Apps page script: api.
import { mountStatusBar } from '../console/status-bar.js';
import { SettingsWriter } from '../../services/settings-writer.js';
import { toast, closeToast } from '../../design-system/enhancers/toast.js';
import { createRunSettings, discardRetiredRunChoices } from '../../shared/models/run-settings-state.ts';
import { ApiError } from '../../shared/panel-api-error.js';
import { isPanelNetworkError, isPluginDiscoveryPending, isRestartUndelivered, PanelNetworkError } from '../../shared/models/panel-availability.ts';
import { isRestartingResponse } from '../shell/navigation.js';
import { showErrorDialog } from '../../design-system/enhancers/error-dialog.js';
import { askIn } from './ask-dialog-controller.js';
import { mountRunDock } from './run-dock.tsx';
import { rebuildHost, restartPanel, updateBoth } from './header.js';
import { $, projectUrl, state } from './core.js';
import { APP_ICON_FALLBACK, appIconSrc } from './app-icon.ts';
import { allProjects, loadProjects, lookUpMonitorSlot, reloadProjectsInBackground } from './loading.js';
import { loadManagedPlugins } from '../plugins/plugin-manager.ts';
import { adoptServedProject, platformFlow, projectRunning, representProject, selected } from './detail.js';
import { redrawSettingsCard, renderSettingsRollback, restoreAppSettingsFields } from './run-params.js';
import { pointerSavePending } from './run-params/pointer-saves.ts';
import { renderDetail, showFieldErrors } from './workflow.js';
import { renderRun } from './host-run.js';
import { pressHeaderRun, pressPauseDock } from './run-dock.js';
import { REQUIRED_ITEMS_REFUSAL } from '../../shared/models/required-items.ts';
import { refreshKnownRequiredItems, revealRequiredItem } from './required-items.ts';


let pollingDiscovery = false, releaseForLegacyDiscovery;

const pluginDelay = ms => new Promise(resolve => setTimeout(resolve, ms));

const nextPluginDelay = ms => Math.min(ms * 2, 5000);


// A fresh server flags provisional inventory responses. Poll a cheap status route rather than repeating filesystem scans.
function watchPluginDiscovery(path) {
  if (path) provisionalViews.add(path.split('?')[0]);
  if (pollingDiscovery) return;
  pollingDiscovery = true;
  void (async () => {
    for (let delay = 500; ; delay = nextPluginDelay(delay)) {
      await pluginDelay(delay);
      const status = await fetch('/api/plugins/discovery', { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        .then(res => res.ok ? res.json() : null).catch(() => null);
      if (status?.checking !== false) continue;
      const views = new Set(provisionalViews); provisionalViews.clear();
      pollingDiscovery = false;
      if (views.has('/api/projects')) void reloadProjectsInBackground(true).catch(report);
      if (views.has('/api/plugins/manage')) void loadManagedPlugins(true).catch(report);
      return;
    }
  })();
}

/** Reads an app's Run settings once; a failure is kept, and an action that needs them says it. */
export const ensureRunSettings = (p) => {
  if (p?.manifest?.kind !== 'app') return;
  for (const store of [runSettings, buildSettings]) if (!store.view(p.id) && !store.problem(p.id)) void store.ensure(p.id).catch(() => {});
  runSettings.prefetch(p.id);
};

/**
 * Run settings a former folder of this app's name left (the panel refuses them as `app-replaced`): the reason, which names the
 * document, and Reset Run settings, which removes only those documents. Locked while the app runs. Null when there is nothing to show.
 */
export function runSettingsRecovery(p) {
  const problem = runSettings.problem(p.id), kept = runSettings.resetKept(p.id);
  const replaced = problem?.data?.details?.reason === 'app-replaced';
  if (!replaced && !kept.length) return null;
  return {
    replaced: replaced ? { message: problem.message, running: projectRunning(p) } : null,
    kept: kept.map(({ document: file, reason }) => ({ document: file, reason })),
    refreshError: kept.length && problem && !replaced && !kept.some(entry => entry.reason === problem.message) ? problem.message : null,
  };
}


/**
 * Runs an action on exactly the settings shown. The panel refuses it when they changed since; then the new ones show. Build
 * and Export present the settings of Build's own platform (`buildSettings`); every other action, Run's.
 */
export async function withRunReceipt(id, send, store = runSettings, headsetSteps) {
  const platformAt = performance.now();
  await platformFlow.settled(id);
  headsetSteps?.push(Math.round(performance.now() - platformAt));
  // An edit on the other tab changes this platform's values too, and the change notice may still be on its way.
  try {
    // Both tabs edit the same saved record when they share a platform, so a save pending on either one comes first.
    const writesAt = performance.now();
    if (headsetSteps) {
      // Only local writes on Build can affect Run. Its passive read is not the receipt used for headset admission.
      await buildSettings.waitForWrites(id).catch(() => {});
      headsetSteps.push(Math.round(performance.now() - writesAt));
    } else {
      for (const other of [runSettings, buildSettings]) if (other.view(id)) await other.receipt(id).catch(() => {});
      if (store === buildSettings) await store.reload(id, { forReceipt: true }).catch(() => {});
    }
    const receiptAt = performance.now(), receipt = await store.receipt(id);
    headsetSteps?.push(Math.round(performance.now() - receiptAt));
    return await send(receipt);
  }
  catch (error) {
    if (error instanceof ApiError && error.data?.details?.stale === 'run-settings') void store.reload(id).catch(() => {});
    throw error;
  }
}

export const fieldBusy = (name) => (busyFields.has(name) ? ' aria-busy="true"' : '');

export function renderSettingsStatus() {
  const p = selected();
  if (!p) return;
  $('#detail [data-settings-status]')?.remove();
  const entry = settingsWriter.entry(p.id), id = `settings-save-${p.id}`;
  // Pending/successful writes have no UI at all; a failure is a toast with Retry, like every other recoverable error.
  if (!entry?.error) { if (shownSaveErrors.delete(p.id)) closeToast(id); return; }
  const message = String(entry.error.message).replace(/^Not saved[:.]?\s*/i, '');
  if (shownSaveErrors.get(p.id) === message) return;
  shownSaveErrors.set(p.id, message);
  toast({ id, title: 'Not saved', message, tone: 'err', action: { label: 'Retry', onClick: action(async () => {
    shownSaveErrors.delete(p.id); await settingsWriter.retry(p.id); await loadProjects();
  }) } });
}


export async function api(method, path, body) {
  // The panel is away: a write waits for it to return and is never queued or replayed (panel-away.js disables its control).
  if (method !== 'GET' && document.xrbPanelRestarting) throw new ApiError(503, { error: 'The panel is restarting' });
  const opts = { method, headers: {} };
  if (body instanceof Blob) {
    opts.body = body;
    opts.headers['content-type'] = body.type || 'application/octet-stream';
  } else if (body !== undefined) {
    opts.body = JSON.stringify(body);
    opts.headers['content-type'] = 'application/json';
  }
  let retryingDiscovery = false;
  try {
    for (let delay = 500; ; delay = nextPluginDelay(delay)) {
      const res = await fetch(path, opts);
      const data = await res.json().catch(error => { if (isPanelNetworkError(error)) throw error; return null; });
      if (res.ok) {
        if (res.headers.get('x-ds-plugin-discovery') === 'checking') watchPluginDiscovery(path);
        return data;
      }
      const error = new ApiError(res.status, data);
      if (method !== 'GET' || !isPluginDiscoveryPending(error)) throw error;
      // Older server processes can still return 503 until Restart. Never discard an existing view or replay a write.
      if (!retryingDiscovery) {
        retryingDiscovery = true;
        releaseForLegacyDiscovery();
      }
      await pluginDelay(delay);
    }
  } catch (error) {
    if (isPanelNetworkError(error)) throw new PanelNetworkError(method, path, error);
    throw error;
  }
}


/** Runs a POST that may ask for confirmation (409 + details.needsConfirm), asking each time. */
export async function confirmable(path, body = {}) {
  const confirm = [];
  for (;;) {
    try {
      return await api('POST', path, { ...body, confirm });
    } catch (e) {
      const need = e instanceof ApiError && e.status === 409 ? e.data?.details?.needsConfirm : null;
      if (!need || confirm.includes(need)) throw e;
      // A package of this version exists: Delete removes it and builds the same version in the same job; Cancel
      // changes nothing. Cancel has the focus, so Enter never deletes.
      if (need === 'replace-version') {
        if (!(await ask({ title: 'Version already packaged', message: e.message, ok: 'Delete', danger: true, focus: 'cancel' }))) return null;
        confirm.push(need);
        continue;
      }
      if (!(await ask({ title: need === 'host' ? 'Host is out of date' : 'Please confirm', message: e.message, ok: 'Continue' }))) return null;
      confirm.push(need);
    }
  }
}


export function report(e) {
  // The preparer that answers on the port while the panel restarts is part of the restart, not an error to show.
  if (isRestartingResponse(e) || /^The panel is still being prepared/i.test(String(e?.message ?? ''))) return;
  // A press XR Build's front still held when it restarted fully never reached a panel, and the page does not send it again.
  if (isRestartUndelivered(e)) {
    toast({ id: 'panel-restart-undelivered', title: 'XR Build restarted', message: 'This action was not started. Try it again once XR Build is back.', tone: 'warn' });
    return;
  }
  if (isPluginDiscoveryPending(e)) {
    if (e.data?.details?.code === 'plugin-discovery-pending') watchPluginDiscovery();
    toast({ id: 'plugin-discovery-action', title: 'Checking plugins…', message: 'This action was not started. Wait a moment, then try it again.', tone: 'warn' });
    return;
  }
  // Both the explicit Restart dialog and Update's non-modal notice use the same restart lifecycle.
  if (isPanelNetworkError(e)) {
    if (document.xrbPanelRestarting || document.xrbSessionClosed) return;
    console.error(e.request ?? 'Panel request', e);
    statusBar.connectionLost();
    return;
  }
  console.error(e);
  const rawMessage = String(e?.message ?? e ?? 'Unknown error');
  const blocked = e?.data?.details && typeof e.data.details.reason === 'string' ? e.data.details : null;
  if (blocked?.restart) {
    // Waiting cannot clear this cause; offer the one action that does.
    void ask({ title: 'Restart needed', message: rawMessage, ok: 'Restart', cancel: 'Close' })
      .then((yes) => { if (yes) return restartPanel(); }).catch(report);
    return;
  }
  if (blocked?.reason === REQUIRED_ITEMS_REFUSAL) {
    // A run that waits for the app's required items shows where they are got ready, and Play waits for them: no error.
    void refreshKnownRequiredItems();
    if (blocked.items?.[0]) revealRequiredItem(blocked.items[0]);
    return;
  }
  if (e?.status === 409 && rawMessage === 'Hand requires a provider choice in Hands') {
    toast({ id: 'hands-provider-required', title: 'Provider required', message: rawMessage, tone: 'warn', action: { label: 'Open Hands', href: '/hands/' } });
    return;
  }
  const rawDetails = !blocked && e?.data?.details && !e.data.details.needsConfirm ? e.data.details : '';
  const data = typeof rawDetails === 'string' ? rawDetails : rawDetails ? JSON.stringify(rawDetails, null, 2) : '';
  const details = [rawMessage, data].filter((value, index, values) => value && values.indexOf(value) === index).join('\n\n');
  showErrorDialog({ title: 'Something went wrong', message: 'XR Build could not complete this action. Review or copy the details below.', details });
}


/** The panel's own dialog (instead of the browser's alert/confirm/prompt): see askIn. */
export function ask(options) { return askIn($, options); }


export const action = (fn) => (...args) => fn(...args).catch(report);

function projectIcon(src) {
  let img = projectIcons.get(src);
  if (img) return img;
  img = new Image(); img.decoding = 'async';
  img.classList.add('icon-loading');
  img.addEventListener('load', () => img.classList.remove('icon-loading'));
  img.addEventListener('error', () => { img.classList.remove('icon-loading'); if (img.src !== ICON_FALLBACK) img.src = ICON_FALLBACK; });
  img.src = src;
  projectIcons.set(src, img);
  if (projectIcons.size > 400) projectIcons.delete(projectIcons.keys().next().value);
  return img;
}

const iconLoaded = img => img.complete && img.naturalWidth > 0;
// A row's image while its icon is on its way: transparent, so the soft placeholder shows through, and loaded at once, so
// the page's reveal never waits for it (page-loading.js). An image with no address draws the browser's empty-image outline.
const ICON_WAITING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export function keepProjectIcons(nav) {
  for (const drawn of nav.querySelectorAll('.proj img[data-icon-src]')) {
    const src = drawn.dataset.iconSrc;
    if (drawn.dataset.projectIcon === src) continue;
    drawn.dataset.projectIcon = src;
    const kept = projectIcon(src);
    // Keep React's image node in place. Warm the resource once, including for rows not in the current tab.
    const show = () => {
      if (drawn.dataset.projectIcon !== src) return;
      // The attribute, not kept.src, which the browser resolves to an absolute URL: the row keeps the same source
      // string every other view draws an app's icon from.
      drawn.setAttribute('src', kept.getAttribute('src'));
      drawn.classList.remove('icon-loading');
    };
    // A kept icon is complete as soon as the browser has it (its load event comes a task later): drawn in this frame.
    if (iconLoaded(kept)) { show(); continue; }
    drawn.setAttribute('src', ICON_WAITING);
    drawn.classList.add('icon-loading');
    kept.addEventListener('load', show, { once: true });
  }
  for (const p of [...state.projects, ...state.archived]) projectIcon(iconSrc(p));
  if (state.projectsLoaded) rememberShownIcons();
}

// The icon addresses the app list had last in this browser. A page asks for them as it starts, long before its list is
// read: the browser keeps each icon for its address (the panel's icon route), so they are loaded when the list is drawn
// and are in its first frame, after another section or when the browser opens the panel again.
const SHOWN_ICONS = 'panel.appIcons', SHOWN_ICONS_MAX = 200;

function rememberShownIcons() {
  const shown = JSON.stringify([...state.projects, ...state.archived].slice(0, SHOWN_ICONS_MAX).map(iconSrc));
  try { if (localStorage.getItem(SHOWN_ICONS) !== shown) localStorage.setItem(SHOWN_ICONS, shown); } catch { /* A full store keeps the earlier list. */ }
}

function loadShownIcons() {
  let shown = [];
  try { shown = JSON.parse(localStorage.getItem(SHOWN_ICONS) ?? '[]'); } catch { /* None kept. */ }
  if (!Array.isArray(shown)) return;
  for (const src of shown.slice(0, SHOWN_ICONS_MAX)) if (typeof src === 'string' && src.startsWith('/api/projects/')) projectIcon(src);
}

// Rows draw icons at 40 CSS px; 128 px stays sharp at three device pixels per CSS pixel. The budget keeps the handoff well
// inside sessionStorage's quota, which would otherwise refuse the whole handoff.
const KNOWN_ICON_PX = 128, KNOWN_ICONS_BUDGET = 1_500_000;

/** The app icons this page has loaded, small, for the page an Update restart loads to show before its panel serves them (last-known.ts). */
export function knownProjectIcons() {
  const known = {};
  let size = 0;
  for (const p of [...state.projects, ...state.archived]) {
    const src = iconSrc(p), img = projectIcons.get(src);
    if (!img?.complete || !img.naturalWidth || img.classList.contains('icon-loading') || img.src === ICON_FALLBACK) continue;
    const scale = Math.min(1, KNOWN_ICON_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/webp', 0.9);
    if ((size += data.length) > KNOWN_ICONS_BUDGET) break;
    known[src] = data;
  }
  return known;
}

/** Shows these icons for their addresses. An address names one version of an icon, so the copy stays right for this page. */
export function seedProjectIcons(known) {
  for (const [src, data] of Object.entries(known ?? {})) {
    // One this page asked for as it started still waits for the restarting panel unless the browser kept it.
    const kept = projectIcons.get(src);
    if (kept && iconLoaded(kept)) continue;
    const img = new Image(); img.decoding = 'async'; img.src = data;
    projectIcons.set(src, img);
  }
}

export const iconSrc = appIconSrc;

export let statusBar;
export let activity;
export let legacyDiscovery;
export let provisionalViews;
export let settingsWriter;
export let shownRunSettings;
export let runSettings;
export let buildSettings;
export let shownSettings;
export let settingsOfShownTab;
export let busyFields;
export let shownSaveErrors;
export let updateRunDock;
export let ICON_FALLBACK;
export let projectIcons;

export function init() {


// ---- API ----------------------------------------------------------------------------------

// Restart, Rebuild and Update along the bottom. This page pushes its live states and runs its own actions, so their
// jobs appear in Jobs here; the bar also refreshes itself from the status routes.
// The console (Jobs, Logs, Debug) comes with the bar. It shares this page's jobs store and listens to this page's event
// stream (connect), so the page and the console never disagree about a job.
statusBar = mountStatusBar(document, { origin: location.origin, actions: { restart: () => restartPanel(), rebuildAll: () => rebuildHost(true), update: () => updateBoth() },
  console: { jobs: state.jobs, events: false } });

activity = statusBar.console;

legacyDiscovery = new Promise(resolve => { releaseForLegacyDiscovery = resolve; });

provisionalViews = state.provisionalViews;


settingsWriter = new SettingsWriter({
  read: (id) => api('GET', projectUrl(id)),
  write: (id, manifest, current) => api('PUT', `${projectUrl(id)}/manifest`, { manifest, mtimeMs: current.manifestMtimeMs, revision: current.manifestRevision }),
  saved: adoptServedProject,
  rolledBack: (id, _manifest, error) => {
    const previous = selected()?.id === id ? selected().manifest : null;
    representProject(id);
    const appErrors = error.data?.fields?.filter(field => field.field === 'appSettingValues' || field.field.startsWith('appSettingValues.')) ?? [];
    if (selected()?.id === id) {
      // A generic refusal has no field list. The optimistic and rolled-back manifests identify the affected rows.
      restoreAppSettingsFields(previous, selected().manifest);
      if (appErrors.length) {
        showFieldErrors({ ...state.fieldErrors, ...Object.fromEntries(appErrors.filter(field => field.field.includes('.'))
          .map(field => [field.field.replace('appSettingValues.', 'appSettings.'), field.message])) });
      } else {
        renderSettingsRollback();
      }
    }
    document.dispatchEvent(new CustomEvent('run-settings-rolled-back', { detail: { id } }));
    toast({ id: `settings-input-rollback-${id}`, title: 'Not saved', message: appErrors[0]?.message ?? error.message, tone: 'err' });
  },
  changed: (id) => { if (selected()?.id === id) renderSettingsStatus(); },
});


/**
 * Each app's Run settings as the panel saves them: its Run platform, that platform's values and presets, and the receipt an
 * action presents (run-settings-state.js). Read for the selected app, and again whenever the panel says they changed.
 */
shownRunSettings = state.shownRunSettings;

discardRetiredRunChoices(globalThis.localStorage);

const settingsChanged = (id) => {
  if (selected()?.id === id) runSettings.prefetch(id);
  const run = runSettings.view(id, allProjects().find(p => p.id === id)?.runSettingsPlatform), build = buildSettings.view(id);
  const key = JSON.stringify([run, build, runSettings.problem(id)?.message ?? null, buildSettings.problem(id)?.message ?? null, runSettings.resetKept(id)]);
  if (shownRunSettings.get(id) === key) return;
  shownRunSettings.set(id, key);
  for (const view of [run, build]) lookUpMonitorSlot(view?.values?.general?.monitor);
  representProject(id);
  if (selected()?.id === id) {
    if (pointerSavePending(id)) redrawSettingsCard();
    else { renderDetail(false); renderRun(); }
  }
  document.dispatchEvent(new CustomEvent('run-settings-shown', { detail: { id } }));
};
runSettings = createRunSettings({ request: (method, route, body) => api(method, route, body), route: (id) => projectUrl(id), changed: settingsChanged, preloadPlatforms: true });
/** The saved values of the platform Build and Export package, which is not always the Run platform. */
buildSettings = createRunSettings({ request: (method, route, body) => api(method, route, body), route: (id) => projectUrl(id), changed: settingsChanged, surface: 'build' });

/** The mounted menu lives across workflow tabs and platform changes. Preview paint and mutation admission stay separate. */
const menuScope = (id) => {
  const p = allProjects().find(project => project.id === id), store = shownSettings(id), platform = p?.runSettingsPlatform ?? null;
  return { store, platform, key: `${store === buildSettings ? 'build' : 'run'}:${platform ?? ''}` };
};
const CHANGES = new Set(['clear', 'apply', 'library']);
settingsOfShownTab = new Proxy({}, { get: (_, name) => (id, ...args) => {
  const scope = menuScope(id);
  if (name === 'scope') return scope;
  if (name === 'view') return scope.platform ? scope.store.view(id, scope.platform) : null;
  if (!CHANGES.has(name)) return scope.store[name](id, ...args);
  // The chosen platform must first save its slot. A different app, tab or platform may have won meanwhile.
  return platformFlow.settled(id).then(() => {
    if (!scope.platform || menuScope(id).key !== scope.key || selected()?.id !== id) throw new Error('The Run platform changed; make the change again');
    return scope.store[name](id, ...args);
  });
} });

/** The settings the lower Settings card shows and edits: Build's own on the Build tab, Run's on every other tab. */
shownSettings = (id) => {
  const p = allProjects().find((project) => project.id === id);
  // An app whose manifest turned invalid has no platform surface (asking throws), yet its Run presets menu still asks for
  // its settings on each redraw.
  return p?.manifest && platformFlow.surface(p) === 'build' ? buildSettings : runSettings;
};

document.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-run-settings-reset]'), p = selected();
  if (!button || button.disabled || !p) return;
  button.disabled = true;
  runSettings.resetReplaced(p.id).catch(report).finally(() => { button.disabled = false; renderDetail(true); });
});


/** Version fields whose save is taking noticeable time: a redraw meanwhile keeps their spinner. */
busyFields = new Set();


/** The last failure shown per project, so repaints never re-raise the same toast. */
shownSaveErrors = state.shownSaveErrors;

updateRunDock = mountRunDock($('#run-dock'), { onRun: action(pressHeaderRun), onPause: action(pressPauseDock) });

updateRunDock({ running: false, hidden: false, disabled: true, title: 'Start', paused: false, pauseEnabled: false });


/**
 * App list icons: one image element per icon address, kept across list redraws (a tab switch, a search, a live update),
 * so an icon is fetched once and never blanks when the list is drawn again. Icons of the other tab load ahead. While
 * one loads, the card shows a soft round placeholder of the same size; one that fails shows the plain default sphere,
 * never the browser's broken-image box.
 */
// Absolute, as an image's src reads back.
ICON_FALLBACK = new URL(APP_ICON_FALLBACK, location.href).href;

projectIcons = new Map();
loadShownIcons();
}
