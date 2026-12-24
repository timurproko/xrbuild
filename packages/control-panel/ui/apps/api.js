// Apps page script: api.
import { mountStatusBar } from '../status-bar.js';
import { SettingsWriter } from '../settings-writer.js';
import { toast, closeToast } from '../toast.js';
import { createRunSettings, discardRetiredRunChoices } from '../run-settings-state.js';
import { ApiError } from '../panel-api-error.js';
import { isPanelNetworkError, isPluginDiscoveryPending, PanelNetworkError } from '../panel-availability.js';
import { isRestartingResponse } from '../navigation.js';
import { showErrorDialog } from '../error-dialog.js';
import { runAsk } from '../ask-dialog-controller.js';
import { mountRunDock } from '../react/run-dock.tsx';
import { rebuildHost, restartPanel, updateBoth } from './header.js';
import { $, projectUrl, state } from './core.js';
import { allProjects, loadProjects } from './loading.js';
import { loadManagedPlugins } from './plugin-manager.js';
import { platformFlow, presentProject, projectRunning, representProject, selected } from './detail.js';
import { renderSettingsRollback, restoreAppSettingsFields } from './run-params.js';
import { renderDetail, renderDetailAfterPress, showFieldErrors } from './workflow.js';
import { renderRun } from './host-run.js';
import { pressPauseDock, pressRunDock } from './run-dock.js';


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
      if (views.has('/api/projects')) void loadProjects(true).catch(report);
      if (views.has('/api/plugins/manage')) void loadManagedPlugins(true).catch(report);
      return;
    }
  })();
}

/** Reads an app's Run settings once; a failure is kept, and an action that needs them says it. */
export const ensureRunSettings = (p) => {
  if (p?.manifest?.kind !== 'app') return;
  for (const store of [runSettings, buildSettings]) if (!store.view(p.id) && !store.problem(p.id)) void store.ensure(p.id).catch(() => {});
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
export async function withRunReceipt(id, send, store = runSettings) {
  await platformFlow.settled(id);
  // An edit on the other tab changes this platform's values too, and the change notice may still be on its way.
  try {
    // Both tabs edit the same saved record when they share a platform, so a save pending on either one comes first.
    for (const other of [runSettings, buildSettings]) if (other.view(id)) await other.receipt(id).catch(() => {});
    if (store === buildSettings) await store.reload(id, { forReceipt: true }).catch(() => {});
    return await send(await store.receipt(id));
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
  toast({ id, title: 'Not saved', message, tone: 'err', actions: [{ label: 'Retry', onClick: action(async () => {
    shownSaveErrors.delete(p.id); await settingsWriter.retry(p.id); await loadProjects();
  }) }] });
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
        if (res.headers.get('x-xrb-plugin-discovery') === 'checking') watchPluginDiscovery(path);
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
  if (e?.data?.details?.needsRebuild) {
    void ask({ title: 'Rebuild needed', message: rawMessage, ok: 'Rebuild', cancel: 'Close' })
      .then(yes => { if (yes) return rebuildHost(); }).catch(report);
    return;
  }
  if (blocked?.restart) {
    // Waiting cannot clear this cause; offer the one action that does.
    void ask({ title: 'Restart needed', message: rawMessage, ok: 'Restart', cancel: 'Close' })
      .then((yes) => { if (yes) return restartPanel(); }).catch(report);
    return;
  }
  if (e?.status === 409 && rawMessage === 'Hand requires a provider choice in Hands') {
    toast({ id: 'hands-provider-required', title: 'Provider required', message: rawMessage, tone: 'warn', actions: [{ label: 'Open Hands', href: '/hands/' }] });
    return;
  }
  const rawDetails = !blocked && e?.data?.details && !e.data.details.needsConfirm ? e.data.details : '';
  const data = typeof rawDetails === 'string' ? rawDetails : rawDetails ? JSON.stringify(rawDetails, null, 2) : '';
  const details = [rawMessage, data].filter((value, index, values) => value && values.indexOf(value) === index).join('\n\n');
  showErrorDialog({ title: 'Something went wrong', message: 'XR Build could not complete this action. Review or copy the details below.', details });
}


/**
 * The panel's own dialog (instead of the browser's alert/confirm/prompt). Resolves to true (or
 * the entered text with `input`) on OK, and null on Cancel / Escape.
 */
export function ask({ title, message = '', address = '', input = null, link = null, ok = 'OK', busyLabel = '', cancel = 'Cancel', danger = false, validate = null, closeOnly = false, focus = null }) {
  const dlg = $('#ask');
  const closeButton = $('#ask-close');
  const actions = $('#ask-actions');
  $('#ask-title').textContent = title;
  closeButton.hidden = !closeOnly;
  actions.hidden = closeOnly;
  const messageElement = $('#ask-message');
  messageElement.textContent = message;
  // An address goes on its own line at the end of the message, never broken in the middle and with no full stop after
  // it: it is a URL, and copying it must not take punctuation along.
  if (address) { const line = document.createElement('span'); line.className = 'ask-address'; line.textContent = address; messageElement.append('\n', line); }
  messageElement.hidden = !message;
  const termsLink = $('#ask-link');
  termsLink.hidden = !link;
  if (link) { termsLink.href = link; termsLink.textContent = 'Read the terms'; }
  const field = $('#ask-field');
  field.hidden = !input;
  const inputElement = $('#ask-input');
  const inputHint = $('#ask-input-hint');
  const inputError = $('#ask-input-error');
  inputHint.textContent = input?.hint ?? '';
  inputHint.hidden = !input?.hint || !!input?.error;
  const showInputError = (error) => {
    inputError.textContent = error ?? '';
    inputError.hidden = !error;
    inputHint.hidden = !input?.hint || !!error;
    if (error) inputElement.setAttribute('aria-invalid', 'true');
    else inputElement.removeAttribute('aria-invalid');
  };
  showInputError(input?.error);
  inputElement.oninput = input ? () => showInputError('') : null;
  if (input) {
    $('#ask-input-label').textContent = input.label;
    inputElement.value = input.value ?? '';
  }
  const okBtn = $('#ask-ok');
  okBtn.textContent = ok;
  okBtn.className = `action-button ${danger ? 'danger-solid' : 'primary'}`;
  // A destructive OK is never the form's default: Enter cannot submit it, only a click or Space/Enter on it.
  okBtn.type = danger ? 'button' : 'submit';
  $('#ask-cancel').textContent = cancel ?? '';
  $('#ask-cancel').hidden = !cancel;
  return runAsk($, { dlg, closeButton, inputElement, okBtn, showInputError, input, validate,
    onBusy: () => { if (busyLabel) { okBtn.textContent = busyLabel; okBtn.setAttribute('aria-busy', 'true'); } },
    onIdle: () => { okBtn.textContent = ok; okBtn.removeAttribute('aria-busy'); },
    onCancel: (event, busy) => { if (busy || (!cancel && !closeOnly)) event.preventDefault(); },
    onFocus: () => (input ? inputElement : closeOnly ? closeButton : focus === 'cancel' && cancel ? $('#ask-cancel') : okBtn).focus(),
  });
}


export const action = (fn) => (...args) => fn(...args).catch(report);

function projectIcon(src) {
  let img = projectIcons.get(src);
  if (img) return img;
  img = new Image(); img.alt = ''; img.draggable = false; img.decoding = 'async'; img.dataset.projectIcon = '';
  img.classList.add('icon-loading');
  img.addEventListener('load', () => img.classList.remove('icon-loading'));
  img.addEventListener('error', () => { img.classList.remove('icon-loading'); if (img.src !== ICON_FALLBACK) img.src = ICON_FALLBACK; });
  img.src = src;
  projectIcons.set(src, img);
  if (projectIcons.size > 400) projectIcons.delete(projectIcons.keys().next().value);
  return img;
}

/** Puts each card's kept icon in place of the freshly drawn one, and loads the icons of every app ahead. */
export function keepProjectIcons(nav) {
  for (const drawn of nav.querySelectorAll('.proj img[data-icon-src]')) {
    const kept = projectIcon(drawn.dataset.iconSrc);
    // One card per app: an element already in this list (a search showing it twice) gets a copy instead.
    drawn.replaceWith(kept.isConnected && nav.contains(kept) ? kept.cloneNode() : kept);
  }
  for (const p of [...state.projects, ...state.archived]) projectIcon(iconSrc(p));
}

export const iconSrc = (p) => `${projectUrl(p.id)}/icon?t=${p.icon?.mtimeMs ?? 0}${p.icon?.custom ? '' : `-${p.manifest?.iconColor ?? 'blue'}-${p.manifest?.iconShape ?? 'sphere'}`}`;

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
statusBar = mountStatusBar(document, { origin: location.origin, actions: { restart: () => restartPanel(), rebuild: () => rebuildHost(), rebuildAll: () => rebuildHost(true), update: () => updateBoth() },
  console: { jobs: state.jobs, events: false } });

activity = statusBar.console;

legacyDiscovery = new Promise(resolve => { releaseForLegacyDiscovery = resolve; });

provisionalViews = state.provisionalViews;


settingsWriter = new SettingsWriter({
  read: (id) => api('GET', projectUrl(id)),
  write: (id, manifest, current) => api('PUT', `${projectUrl(id)}/manifest`, { manifest, mtimeMs: current.manifestMtimeMs, revision: current.manifestRevision }),
  saved: (id, result) => {
    for (const list of [state.projects, state.archived]) {
      const index = list.findIndex((project) => project.id === id);
      if (index >= 0) list[index] = presentProject(result);
    }
  },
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

discardRetiredRunChoices();

const settingsChanged = (id) => {
  const key = JSON.stringify([runSettings.view(id), buildSettings.view(id), runSettings.problem(id)?.message ?? null, buildSettings.problem(id)?.message ?? null, runSettings.resetKept(id)]);
  if (shownRunSettings.get(id) === key) return;
  shownRunSettings.set(id, key);
  representProject(id);
  if (selected()?.id === id) { renderDetailAfterPress(false); renderRun(); }
  document.dispatchEvent(new CustomEvent('run-settings-shown', { detail: { id } }));
};
runSettings = createRunSettings({ request: (method, route, body) => api(method, route, body), route: (id) => projectUrl(id), changed: settingsChanged });
/** The saved values of the platform Build and Export package, which is not always the Run platform. */
buildSettings = createRunSettings({ request: (method, route, body) => api(method, route, body), route: (id) => projectUrl(id), changed: settingsChanged, surface: 'build' });

/** Every method of the shown settings, for a menu that outlives a tab switch: each call reaches the store of the tab then shown. */
// A change made right after a platform press waits for that press to be saved, so it addresses the platform just chosen.
const CHANGES = new Set(['edit', 'clear', 'apply', 'monitor', 'library', 'resetReplaced']);
settingsOfShownTab = new Proxy({}, { get: (_, name) => (id, ...rest) => CHANGES.has(name)
  ? platformFlow.settled(id).then(() => shownSettings(id)[name](id, ...rest))
  : shownSettings(id)[name](id, ...rest) });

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

updateRunDock = mountRunDock($('#run-dock'), { onRun: action(pressRunDock), onPause: action(pressPauseDock) });

updateRunDock({ running: false, hidden: false, disabled: true, title: 'Start', paused: false, pauseEnabled: false });


/**
 * App list icons: one image element per icon address, kept across list redraws (a tab switch, a search, a live update),
 * so an icon is fetched once and never blanks when the list is drawn again. Icons of the other tab load ahead. While
 * one loads, the card shows a soft round placeholder of the same size; one that fails shows the plain default sphere,
 * never the browser's broken-image box.
 */
// The plain default sphere, a static file of the panel (the design system keeps inline SVG out of app code).
ICON_FALLBACK = new URL('/app-icon-fallback.svg', location.href).href;

projectIcons = new Map();
}
