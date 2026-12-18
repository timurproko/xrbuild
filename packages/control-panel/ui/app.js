// XR Build control panel UI: plain ES module, no build step. Talks to the panel server
// (same origin) over JSON and a Server-Sent Events stream.
import { pageLoading } from './page-loading.js';
import { applyTabOrder, moveTab } from './tab-reorder.js';
import { horizontalDropSlot, unchangedHorizontalDrop } from './horizontal-drop.js';
import { platformOrderSurface, platformSlotFor, platformSlotsAfterDrop, orderedPlatformChoices } from './platform-order.js';
import { PLATFORM_SLOT_MAPPING, platformCapabilities } from './platform-declarations.js';
import { createPlatformAdapters } from './platform-adapters.js';
import { matchingQuality, patchRenderIntent, renderIntent, renderValues } from './render-settings.js';
import { pageRunRegistry, runEditEffects, runFieldViews, runOptionSources, runParameterEdit, runPreferenceKeys, runPreferenceNames, runPreferenceRead, runSettingsFeatures, runView } from './run-page-model.js';
import { runEntryFor, settingsOrder, settingsTabSelection } from './run-model.js';
import { sizePairedPlatformSlots, watchPairedPlatformSlotWidths } from './platform-slot-width.js';
import { mountHeaderRates, headerRateText } from './header-rates.js';
import { listenForToasts, toast, closeToast } from './toast.js';
import { pendingSwitch } from './pending-switch.js';
import { SettingsWriter } from './settings-writer.js';
import { LiveComponentEdits } from './live-component-edits.js';
import { controllerMappingsChanged, controllerSettingsHtml, loadControllerMappings, mountControllerSettings, onControllerMappingsLoaded, setControllerMappingUsage } from './controller-mapping.js';
import { mountNameEditor } from './name-editor.js';
import { sidebarAdd, sidebarEmpty, sidebarItem, sidebarList, sidebarSection } from './sidebar-list.js';
import {followLog, installJobLogCopy, installLogFollowing, readJobLog} from './job-log.js';
import {showErrorDialog} from './error-dialog.js';
import { defaultProjectSlug, hasProjectPublishers, renderProjectHero } from './project-workflow.js';
import { openPackageSetupChecklist } from './package-setup.js';
import { packageEmbedded, withPackageEmbed, packagePublicationReady } from './package-embed.js';
import { mountRunPresets } from './run-presets.js';
import { createRunSettings, discardRetiredRunChoices, runFieldValues, runGroupValues } from './run-settings-state.js';
import { RUN_SLOTS, applicableValues, deliveryChoice, projectPortableValues, runPlatformOn, runPlatformSeed } from './portable-run-adapter.js';
import { runPlatformChoice, surfacePlatformChoice } from './platform-state.js';
import { emptySaveState, enqueueEdits, overlayManifest } from './settings-save-state.js';
import { handBuildReason } from './hand-package-support.js';
import { handPresetReadiness, handPresetBadge } from './hand-preset-status.js';
import { platformChoiceOf, platformChoices, selectPlatform, switchRunSettings } from './platform-choice.js';
import {requestedNavigation,menuKeyboard,renderNavigationMenu,renderRemoteUpdate,restartPanelInPlace,shouldReportNavigationError,isRestartingResponse,isPanelUnavailable} from './navigation.js';
import {mountStatusBar,rebuildNeeded,rebuildReason,restartReason} from './status-bar.js';
import { isPanelNetworkError, isPluginDiscoveryPending, PanelNetworkError } from './panel-availability.js';
import {setRunControlTarget} from './run-control-target.js';
import {setHeaderRunStatus as setRunStatus} from './run-status.js';
import {rebuildHostInPlace,updateInPlace,updateTooltip,followStartedJobInPlace,jobLineProgress,reserveJobProgress} from './rebuild-dialog.js';
import { activityText, displayJobLines, failureSummary, progressText, queuedJobText } from './job-lines.js';
import {mountAppRunHeader} from './app-run-header.js';
// Plugins and Settings show the running app's status and Stop; on Apps the app's own header run control does.
mountAppRunHeader(document.querySelector('header.top'));
import {busyAfter,switchWithSides,refreshDropdown,enhanceHelpText,setProgressTitle,setTabDot,iconSvg,installDropdowns,openColorPopover,installIcons,installNumberSteppers,installRanges,installTabs,installTooltips,openFloating,renderField,resumeAnimations,setFieldError,setPageIdentity,setRevealed,stabilizePanelHeight,transitionPanelHeight,mountSidebarSplitter,setRunButtonLabel,setPauseButton,runStatusTone,lifecycleStatusLabel} from './design-system.js';
import {logicalInputNames} from './provider-choice.js';
import {bumpPackageVersion, nextPublicationVersion, versionFieldProblem} from './package-version.js';
import { publicationResultHtml, publisherAccessExplains, publisherAccessHtml } from './publisher-account.js';
// Apps, Plugins and Settings share one resizable sidebar width (drag the gap beside it, as on Hands).
for (const id of ['dashboard', 'plugins-manager', 'global-settings']) mountSidebarSplitter(document.getElementById(id));
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const projectUrl = (id) => `/api/projects/${id.split('/').map(encodeURIComponent).join('/')}`;
const initialNavigationRequest = requestedNavigation(location.href);

const state = {
  projects: [],
  // The list is drawn only after the panel answered once; until then the sidebar stays empty, never "0 projects".
  projectsLoaded: false,
  projectsLoadError: null,
  projectProblems: [],
  unregistered: [],
  /** the workspace: { path, exists } */
  workspace: null,
  archived: [],
  layout: { sections: [] },
  view: localStorage.getItem('panel.view') === 'archive' ? 'archive' : 'projects',
  search: null,  // null: search closed; a string: the query (over projects and the archive)
  selected: localStorage.getItem('panel.selected'),
  run: null,
  status: null,
  /** performance.now() when the current run began drawing steadily (null: not yet); the header meters wait on it. */
  statsSince: null,
  /** The jobs store, shared with the console (console.js), which loads it and applies live job events. */
  jobs: new Map(),
  publicationOverrides: new Map(),
  publicationEffects: new Map(),
  savingPublication: new Map(),
  // Publish/Update clicked: the button spins until its question opens, as reading the release list takes a moment.
  preparingPublication: new Set(),
  publicationJobViews: new Map(),
  /** verified release results shown until the publisher's catalog converges (project \n publisher) */
  releaseOverrides: new Map(),
  /** a retained release chosen in Live version for inspection, not yet deployed (project \n publisher) */
  releaseSelection: new Map(),
  /** a release just deleted, hidden until the publisher's catalog drops it (project 
 publisher) */
  deletedReleases: new Map(),
  packageSetup: new Map(),
  packageSetupChecks: new Map(),
  packages: [],
  monitors: [],
  host: null,
  /** GET /api/panel: whether this panel's own code changed after it started */
  panel: null,
  managedPlugins: [],
  managedId: localStorage.getItem('panel.managedPlugin'),
  pluginSort: localStorage.getItem('panel.pluginSort') === 'name' ? 'name' : 'type',
  settingsReady: false,
  settingsFilter: new URLSearchParams(location.search).get('module') || 'all',
  page: ['plugins', 'settings'].includes(initialNavigationRequest.page) ? initialNavigationRequest.page : 'projects',
  dashboardScroll: 0,
  fieldErrors: {},
  queuedEmbed: null,
  /** The Embed choice being saved ({ projectId, platform }): its pill spins and takes no other press until it is saved. */
  embedSaving: null,
};

// ---- API ----------------------------------------------------------------------------------

/** Setting names as the panel labels them, for one-line save errors. */
const FIELD_LABELS = { display: 'Display', inputs: 'Input', input: 'Input', platform: 'Platform', handPreset: 'Hands preset', name: 'Name', description: 'Description', icon: 'Icon', iconColor: 'Icon colour', iconShape: 'Icon shape', target: 'Platform', fullscreen: 'Fullscreen' };
/** The first rejected setting as one short sentence: "Display must be a provider name (…)". */
function fieldErrorSentence(fields) {
  const first = Array.isArray(fields) ? fields.find(f => f && typeof f.field === 'string' && typeof f.message === 'string') : null;
  if (!first) return null;
  const label = FIELD_LABELS[first.field] ?? FIELD_LABELS[first.field.split('.')[0]] ?? first.field;
  return first.message.startsWith(`${first.field} `) ? `${label} ${first.message.slice(first.field.length + 1)}` : `${label}: ${first.message}`;
}
class ApiError extends Error {
  constructor(status, data) {
    super(fieldErrorSentence(data?.fields) ?? data?.error ?? `HTTP ${status}`);
    this.status = status;
    this.data = data;
  }
}

// Restart, Rebuild and Update along the bottom. This page pushes its live states and runs its own actions, so their
// jobs appear in Jobs here; the bar also refreshes itself from the status routes.
// The console (Jobs, Logs, Debug) comes with the bar. It shares this page's jobs store and listens to this page's event
// stream (connect), so the page and the console never disagree about a job.
const statusBar = mountStatusBar(document, { origin: location.origin, actions: { restart: () => restartPanel(), rebuild: () => rebuildHost(), rebuildAll: () => rebuildHost(true), update: () => updateBoth() },
  console: { jobs: state.jobs, events: false } });
const activity = statusBar.console;
const pluginDiscoveryNote = document.createElement('span');
pluginDiscoveryNote.className = 'muted';
pluginDiscoveryNote.dataset.pluginDiscovery = '';
pluginDiscoveryNote.setAttribute('role', 'status');
statusBar.bar.insertBefore(pluginDiscoveryNote, statusBar.bar.querySelector('.xrb-status-spacer'));
let pluginReadsWaiting = 0, pollingDiscovery = false, releaseForLegacyDiscovery;
const legacyDiscovery = new Promise(resolve => { releaseForLegacyDiscovery = resolve; });
const provisionalViews = new Set();
const pluginDelay = ms => new Promise(resolve => setTimeout(resolve, ms));
const nextPluginDelay = ms => Math.min(ms * 2, 5000);
const paintPluginDiscovery = () => {
  pluginDiscoveryNote.textContent = pluginReadsWaiting || pollingDiscovery ? 'Checking plugins…' : '';
};

// A fresh server flags provisional inventory responses. Poll a cheap status route rather than repeating filesystem scans.
function watchPluginDiscovery(path) {
  if (path) provisionalViews.add(path.split('?')[0]);
  if (pollingDiscovery) return;
  pollingDiscovery = true; paintPluginDiscovery();
  void (async () => {
    for (let delay = 500; ; delay = nextPluginDelay(delay)) {
      await pluginDelay(delay);
      const status = await fetch('/api/plugins/discovery', { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        .then(res => res.ok ? res.json() : null).catch(() => null);
      if (status?.checking !== false) continue;
      const views = new Set(provisionalViews); provisionalViews.clear();
      pollingDiscovery = false; paintPluginDiscovery();
      if (views.has('/api/projects')) void loadProjects(true).catch(report);
      if (views.has('/api/plugins/manage')) void loadManagedPlugins(true).catch(report);
      return;
    }
  })();
}

const settingsWriter = new SettingsWriter({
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
const shownRunSettings = new Map();
discardRetiredRunChoices();
const runSettings = createRunSettings({ request: (method, route, body) => api(method, route, body), route: (id) => projectUrl(id), changed: (id) => {
  const key = JSON.stringify([runSettings.view(id), runSettings.problem(id)?.message ?? null, runSettings.resetKept(id)]);
  if (shownRunSettings.get(id) === key) return;
  shownRunSettings.set(id, key);
  representProject(id);
  if (selected()?.id === id) { renderDetailAfterPress(false); renderRun(); }
  document.dispatchEvent(new CustomEvent('run-settings-shown', { detail: { id } }));
} });
/** Reads an app's Run settings once; a failure is kept, and an action that needs them says it. */
const ensureRunSettings = (p) => { if (p?.manifest?.kind === 'app' && !runSettings.view(p.id) && !runSettings.problem(p.id)) void runSettings.ensure(p.id).catch(() => {}); };
/**
 * Run settings a former folder of this app's name left (the panel refuses them as `app-replaced`): the reason, which names the
 * document, and Reset Run settings, which removes only those documents. Locked while the app runs.
 */
function runSettingsRecoveryHtml(p) {
  const problem = runSettings.problem(p.id), kept = runSettings.resetKept(p.id);
  const replaced = problem?.data?.details?.reason === 'app-replaced';
  const reset = replaced ? `<div class="run-settings-replaced xrb-stack" role="alert"><p class="field-error">${esc(problem.message)}</p><div><button type="button" class="small" data-run-settings-reset ${projectRunning(p) ? 'disabled data-tooltip="Stop the app to reset its Run settings"' : ''}>Reset Run settings</button></div></div>` : '';
  if (!kept.length) return reset;
  const refreshError = problem && !replaced && !kept.some(entry => entry.reason === problem.message)
    ? `<p class="field-error">${esc(problem.message)}</p>` : '';
  const files = kept.map(({ document: file, reason }) => `<li><code>${esc(file)}</code>: <span>${esc(reason)}</span></li>`).join('');
  return `${reset}<div class="xrb-stack" data-run-settings-kept role="status"><p>Reset kept these files. Review each one:</p><ul class="errors">${files}</ul>${refreshError}</div>`;
}
document.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-run-settings-reset]'), p = selected();
  if (!button || button.disabled || !p) return;
  button.disabled = true;
  runSettings.resetReplaced(p.id).catch(report).finally(() => { button.disabled = false; renderDetail(true); });
});

/** Runs an action on exactly the Run settings shown. The panel refuses it when they changed since; then the new ones show. */
async function withRunReceipt(id, send) {
  await platformFlow.settled(id);
  try { return await send(await runSettings.receipt(id)); }
  catch (error) {
    if (error instanceof ApiError && error.data?.details?.stale === 'run-settings') void runSettings.reload(id).catch(() => {});
    throw error;
  }
}

/** Version fields whose save is taking noticeable time: a redraw meanwhile keeps their spinner. */
const busyFields = new Set();
const fieldBusy = (name) => (busyFields.has(name) ? ' aria-busy="true"' : '');

/** The last failure shown per project, so repaints never re-raise the same toast. */
const shownSaveErrors = new Map();
function renderSettingsStatus() {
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

async function api(method, path, body) {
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
        retryingDiscovery = true; pluginReadsWaiting++; paintPluginDiscovery();
        releaseForLegacyDiscovery();
      }
      await pluginDelay(delay);
    }
  } catch (error) {
    if (isPanelNetworkError(error)) throw new PanelNetworkError(method, path, error);
    throw error;
  } finally {
    if (retryingDiscovery) { pluginReadsWaiting--; paintPluginDiscovery(); }
  }
}

/** Runs a POST that may ask for confirmation (409 + details.needsConfirm), asking each time. */
async function confirmable(path, body = {}) {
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

function report(e) {
  if (isRestartingResponse(e)) return;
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
function ask({ title, message = '', address = '', input = null, link = null, ok = 'OK', busyLabel = '', cancel = 'Cancel', danger = false, validate = null, closeOnly = false, focus = null }) {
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
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      dlg.removeEventListener('close', onClose);
      dlg.removeEventListener('cancel', onCancel);
      okBtn.onclick = null;
      inputElement.oninput = null;
      closeButton.onclick = null;
      $('#ask-cancel').onclick = null;
      if (dlg.open) dlg.close();
      callback(value);
    };
    const done = (value) => finish(resolve, value);
    const fail = (error) => finish(reject, error);
    // The previous dialog's close event is dispatched later; while this one is open it is not ours to act on.
    const onClose = () => { if (!dlg.open) done(null); };
    // While a confirmed action runs (validate), the dialog cannot be cancelled: the action is already under way.
    let busy = false;
    const onCancel = (event) => { if (busy || (!cancel && !closeOnly)) event.preventDefault(); };
    dlg.addEventListener('close', onClose);
    dlg.addEventListener('cancel', onCancel);
    okBtn.onclick = async (ev) => {
      ev.preventDefault();
      const value = input ? inputElement.value.trim() : true;
      if (!validate) return done(value);
      okBtn.disabled = true; $('#ask-cancel').disabled = true; busy = true;
      // A slow action shows its progress on the button at once, so the dialog never looks stuck.
      if (busyLabel) { okBtn.textContent = busyLabel; okBtn.setAttribute('aria-busy', 'true'); }
      try {
        const error = await validate(value);
        if (error) {
          showInputError(error);
          inputElement.focus();
          return;
        }
        done(value);
      } catch (error) {
        fail(error);
      } finally {
        okBtn.disabled = false; $('#ask-cancel').disabled = false; busy = false;
        okBtn.textContent = ok; okBtn.removeAttribute('aria-busy');
      }
    };
    $('#ask-cancel').onclick = (ev) => { ev.preventDefault(); if (!busy) done(null); };
    closeButton.onclick = (event) => { event.preventDefault(); done(null); };
    // Over another open dialog (the job's progress), this one covers it: nothing behind shows through.
    dlg.classList.toggle('is-stacked', [...document.querySelectorAll('dialog[open]')].some(other => other !== dlg));
    dlg.showModal();
    (input ? inputElement : closeOnly ? closeButton : focus === 'cancel' && cancel ? $('#ask-cancel') : okBtn).focus();
  });
}

const action = (fn) => (...args) => fn(...args).catch(report);

// ---- formatting ---------------------------------------------------------------------------

function ago(ms) {
  if (!ms) return 'never';
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ms).toLocaleString();
}
const gb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${(b / 1e6).toFixed(1)} MB`);
const num = (v, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? '–' : Number(v).toFixed(d));
/**
 * App list icons: one image element per icon address, kept across list redraws (a tab switch, a search, a live update),
 * so an icon is fetched once and never blanks when the list is drawn again. Icons of the other tab load ahead. While
 * one loads, the card shows a soft round placeholder of the same size; one that fails shows the plain default sphere,
 * never the browser's broken-image box.
 */
// The plain default sphere, a static file of the panel (the design system keeps inline SVG out of app code).
const ICON_FALLBACK = new URL('/app-icon-fallback.svg', location.href).href;
const projectIcons = new Map();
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
function keepProjectIcons(nav) {
  for (const drawn of nav.querySelectorAll('.proj img[data-icon-src]')) {
    const kept = projectIcon(drawn.dataset.iconSrc);
    // One card per app: an element already in this list (a search showing it twice) gets a copy instead.
    drawn.replaceWith(kept.isConnected && nav.contains(kept) ? kept.cloneNode() : kept);
  }
  for (const p of [...state.projects, ...state.archived]) projectIcon(iconSrc(p));
}
const iconSrc = (p) => `${projectUrl(p.id)}/icon?t=${p.icon?.mtimeMs ?? 0}${p.icon?.custom ? '' : `-${p.manifest?.iconColor ?? 'blue'}-${p.manifest?.iconShape ?? 'sphere'}`}`;

// ---- loading ------------------------------------------------------------------------------

/** The projects the list shows now: live ones, or the archive (archived ones work the same). */
const listed = () => (state.view === 'archive' ? state.archived : state.projects);
const allProjects = () => [...state.projects, ...state.archived];
const emptyProjectInventory = () => !state.projects.length && !state.archived.length && !state.unregistered.length;
const emptyUserProjectWorkspace = () => state.workspace?.kind === 'user' && emptyProjectInventory();

function syncEmptyProjectUi() {
  const empty = emptyUserProjectWorkspace();
  $('#projects').hidden = false;
  $('#project-content').hidden = empty;
  document.body.classList.toggle('projects-empty', empty);
  if (empty) syncRunDock(null);
}

async function loadWorkspace() {
  state.workspace = await api('GET', '/api/workspace');
}

/** The New project name rule: the folder is the lower-case name with dashes for spaces. */
const projectFolderOf = (name) => name.toLowerCase().replace(/\s+/g, '-');
const projectNameProblem = (error) => {
  if (!(error instanceof ApiError) || error.status !== 409) throw error;
  return /already exists/i.test(error.message) ? 'A project with this name already exists.' : error.message;
};

/** A copy of the app as a new workspace project in the same section, with its own name and package identity. */
async function duplicateProject(id) {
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
async function newProject() {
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
/**
 * Loads the projects; a load that a newer one overtakes waits for that newer one, so whoever awaits loadProjects() sees
 * what the server holds now, not the overtaken answer (Publish reads the release list right after refreshing it).
 */
let latestProjectsLoad = null;
async function loadProjects(afterDiscovery = false) {
  let load = loadProjectsOnce(afterDiscovery);
  latestProjectsLoad = load;
  await load;
  while (latestProjectsLoad !== load) { load = latestProjectsLoad; await load; }
}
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
      if (state.projectsLoaded || !isPanelUnavailable(error) || Date.now() - started > PROJECTS_UNAVAILABLE_WAIT_MS) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}
async function loadProjectsOnce(afterDiscovery) {
  const sequence = ++projectsLoadSequence, slotEpoch = platformFlow.orderEpoch();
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
  state.projects = r.projects.map((project) => presentProject(project));
  state.archived = (r.archived ?? []).map((project) => presentProject(project));
  state.projectProblems = r.problems ?? [];
  // An order saved or dropped since this load began keeps its slots and revision (platform-state.js).
  platformFlow.reorder({ type: 'projects-loaded', layout: r.layout ?? { sections: [] }, epoch: slotEpoch });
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
  if (shown?.manifest?.kind === 'app') {
    const runView = runSettings.reload(shown.id).catch(() => {});
    if (!provisionalViews.has('/api/projects')) await runView;
  }
  if (sequence !== projectsLoadSequence) return;
  renderProjects();
  renderDetail(previousSelection !== (selected()?.id ?? null));
  renderRun();
  // Projects carry whether components are pending: the status bar's Rebuild follows them.
  renderHost();
  syncEmptyProjectUi();
  $('#dashboard').removeAttribute('data-loading');
}

/** Switches the list between the projects and the archive. */
function setView(view) {
  state.view = view;
  localStorage.setItem('panel.view', view);
  renderProjects();
  renderDetail(true);
}
const loadPackages = async () => { state.packages = (await api('GET', '/api/packages')).packages; renderPackages(); };
const loadPanelFreshness = async () => { state.panel = await api('GET', '/api/panel'); renderPanelFreshness(); };
const loadRemoteUpdates = async () => {
  state.remoteUpdates = await api('GET', '/api/update/available');
  if (state.remoteUpdates?.devSnapshot) document.xrbUpdateUnavailable = true;
  renderUpdate();
};
/** The connected screens. `option` is what choosing one sends: `primary`, or the handle this panel gave the screen for now. */
const loadMonitors = async () => {
  try { state.monitors = ((await api('GET', '/api/monitors')).monitors ?? []).map((screen) => ({ ...screen, option: screen.primary ? 'primary' : screen.handle ?? `unidentified-${screen.index}` })); }
  finally { state.monitorsLoaded = true; state.monitorsAt = Date.now(); }
};
// A screen's handle is valid for a few minutes only: a page left open keeps its list current while it is looked at.
const refreshMonitors = () => { if (!document.hidden && state.monitorsLoaded && Date.now() - state.monitorsAt > 5 * 60_000) loadMonitors().then(() => renderDetail()).catch(() => {}); };
setInterval(refreshMonitors, 60_000);
document.addEventListener('visibilitychange', refreshMonitors);
/*
 * Last known plugin services. Platforms, packaging and publishers load with plugin services, which are absent until a
 * pending component rebuild finishes and while the panel starts: the last good answer shows every platform tab at once
 * instead of one by one.
 */
const SERVICES_CACHE = 'panel.lastServices';
function readServicesCache() { try { return JSON.parse(localStorage.getItem(SERVICES_CACHE) ?? 'null') ?? { plugins: null }; } catch { return { plugins: null }; } }
function writeServicesCache(cache) { try { localStorage.setItem(SERVICES_CACHE, JSON.stringify(cache)); } catch {} }
/** A pending component rebuild, as the header's Rebuild chip reports it (host status) or as a project's data reports it. */
const componentsPending = p => !!(state.host?.componentsNeedRebuild || p?.componentsNeedRebuild);
const servicesPending = () => state.projects.some(p => componentsPending(p));
/** Plugins for platform choices: the live answer once loaded and complete, otherwise the last known one. */
function pluginsView() {
  if (state.pluginsLoaded && !servicesPending()) return state.plugins;
  return readServicesCache().plugins ?? state.plugins;
}
const loadPlugins = async () => {
  // A refused read (the panel restarting) keeps the last known plugins instead of erasing them mid-render.
  state.plugins = await api('GET', '/api/plugins').catch(() => state.plugins ?? null);
  state.pluginsLoaded = true;
  if (state.plugins && !servicesPending()) writeServicesCache({ plugins: state.plugins });
  for (const { id } of allProjects()) representProject(id);
  renderDetail();
  renderHost();
  // Settings reads none of this inventory: redrawing it here would drop the focus or open dropdown of whoever is using it.
};
// Update status of the core and the workspace. It never fetches: "behind" is as of the last fetch, which only Update itself runs.
const loadUpdate = async () => {
  // While an update runs its own Git commands, the panel leaves the clones alone; the job's end refreshes the status.
  if ([...state.jobs.values()].some((job) => job.kind === 'update' && (job.state === 'running' || job.state === 'queued'))) return;
  state.update = await api('GET', '/api/update').catch(() => null);
  renderUpdate();
};
const loadHost = async () => {
  const wasPending = !!state.host?.componentsNeedRebuild;
  state.host = await api('GET', '/api/host');
  // After a rebuild, package tools are checked again (answers from while it was pending are stale).
  if (wasPending && !state.host.componentsNeedRebuild) state.packageSetup.clear();
  void loadUpdate();
  // The host's providers change only with a rebuild: refreshed here, after one.
  await loadPlugins();
  activity.logsChanged();
};
async function loadRun() {
  const r = await api('GET', '/api/run');
  state.run = r?.state ?? null;
  state.status = state.run?.status ?? null;
  // Opened on an app that is already drawing: its rates are settled, show them at once.
  state.statsSince = state.status?.pageFps > 0 ? performance.now() - STATS_SETTLE_MS : null;
  renderRun();
  void hydrateRunOverrides();
}

// ---- projects list ------------------------------------------------------------------------

/**
 * A project's publication tag: local queued/running work wins over effective remote state. The work is named quietly
 * (publishing, queued…), never in the style of a running app: the card's run badge means only that the app runs.
 */
const PUBLICATION_ACTIVITY = { publish: 'publishing', update: 'publishing', activate: 'activating', 'delete-release': 'deleting', unpublish: 'unpublishing' };
// The card's tags are written like the shared status chips (Ready, Fullscreen): a capital first letter, the rest as is.
const chipLabel = (text) => text.charAt(0).toUpperCase() + text.slice(1);
function publishedMark(p) {
  const publicationJob = activePublicationJob(p.id);
  if (publicationJob) {
    const activity = publicationJob.state === 'queued' ? 'queued' : PUBLICATION_ACTIVITY[publicationJob.operation] ?? 'publishing';
    return `<span class="state neutral pub-mark" data-activity="${activity}">${chipLabel(activity)}</span>`;
  }
  const selectedPublisher = p.manifest?.publication?.publisher;
  const statuses = new Map();
  if (selectedPublisher) statuses.set(selectedPublisher,
    p.publicationDestinations?.[selectedPublisher]?.status ?? p.publication?.status ?? p.publicationStandalone?.status ?? null);
  for (const [publisher, destination] of Object.entries(p.publicationDestinations ?? {})) {
    if (!statuses.has(publisher)) statuses.set(publisher, destination?.status ?? null);
  }
  const states = selectedPublisher || statuses.size
    ? [...statuses].map(([publisher, status]) => effectivePublicationStatus(p, publisher, status)?.state)
    : [p.publicationStandalone?.status?.state, p.publication?.status?.state];
  const live = states.includes('published');
  if (!live && !states.includes('failed')) return '';
  return live
    ? '<span class="state ok pub-mark">Live</span>'
    : '<span class="state busy pub-mark" data-tooltip="Published, not reachable: the site does not serve it">Live</span>';
}

let inventoryDragId = null;
const clearProjectDragMarks = (root = document) => root.querySelectorAll('.dragging, .drop-before, .drop-after, .drop-into, .xrb-drop-target').forEach((element) => element.classList.remove('dragging', 'drop-before', 'drop-after', 'drop-into', 'xrb-drop-target'));

function wireInventoryDrag(nav) {
  const draggedProject = () => allProjects().find((project) => project.id === inventoryDragId);
  nav.querySelectorAll('.proj[draggable="true"]').forEach((button) => {
    button.addEventListener('dragstart', (event) => {
      inventoryDragId = button.dataset.id;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', inventoryDragId);
      requestAnimationFrame(() => button.classList.add('dragging'));
    });
    button.addEventListener('dragend', () => {
      inventoryDragId = null;
      clearProjectDragMarks(nav);
    });
  });
  nav.querySelectorAll('.xrb-tab[data-view]').forEach((tab) => {
    const accepts = () => {
      const project = draggedProject();
      return project && !project.running && (tab.dataset.view === 'archive') !== project.archived;
    };
    tab.addEventListener('dragover', (event) => {
      if (!accepts()) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      tab.classList.add('xrb-drop-target');
    });
    tab.addEventListener('dragleave', (event) => { if (!tab.contains(event.relatedTarget)) tab.classList.remove('xrb-drop-target'); });
    tab.addEventListener('drop', action(async (event) => {
      event.preventDefault();
      const id = inventoryDragId || event.dataTransfer.getData('text/plain');
      const view = tab.dataset.view;
      clearProjectDragMarks(nav);
      inventoryDragId = null;
      const project = allProjects().find((item) => item.id === id);
      if (!project || project.running || (view === 'archive') === project.archived) return;
      await archiveProject(id, view);
    }));
  });
}

let projectFooterObserver;
function watchProjectFooter(nav, list, footer) {
  const button = footer.firstElementChild;
  const gauge = document.createElement('span');
  gauge.className = 'project-sidebar-cap';
  gauge.setAttribute('aria-hidden', 'true');
  nav.append(gauge);
  const rows = [...list.querySelectorAll('.proj, .xrb-sidebar-list-empty, .unregistered')];
  const headings = [...list.querySelectorAll('.xrb-sidebar-list-label')];
  const tallest = elements => elements.reduce((height, element) => Math.max(height, element.getBoundingClientRect().height), 0);
  const fit = () => {
    // The gauge measures the pinned height cap even when the sidebar is in normal page flow.
    const style = getComputedStyle(nav);
    const layout = list.getBoundingClientRect().top - nav.getBoundingClientRect().top
      + parseFloat(style.borderBottomWidth) + parseFloat(style.getPropertyValue('--card-inline'));
    const available = gauge.getBoundingClientRect().height - layout - button.getBoundingClientRect().height;
    const pin = available >= tallest(rows) + tallest(headings);
    if (pin === footer.isConnected) return;
    const focused = document.activeElement === button;
    nav.toggleAttribute('data-project-footer-inline', !pin);
    if (pin) { list.after(footer); footer.append(button); }
    else { list.append(button); footer.remove(); }
    if (focused) {
      if (document.activeElement !== button) button.focus({ preventScroll: true });
      if (!pin) button.scrollIntoView({ block: 'nearest' });
    }
  };
  fit();
  projectFooterObserver = new ResizeObserver(fit);
  for (const element of [nav, gauge, button, ...rows, ...headings]) projectFooterObserver.observe(element);
}

function renderProjects() {
  if (state.renaming) return;  // live updates must not throw away a name being typed
  projectFooterObserver?.disconnect();
  const nav = $('#projects');
  nav.removeAttribute('data-project-footer-inline');
  const archive = state.view === 'archive';
  const query = state.search?.trim().toLowerCase() ?? '';
  const searching = query !== '';
  const item = (p) => {
    const m = p.manifest;
    const kind = m?.kind ?? 'app';
    const meta = !m ? 'manifest has errors' : p.origin === 'bundled' ? 'embedded' : '';
    const pill = !m ? '<span class="state err">Error</span>' : projectRunning(p) || p.running ? runPill() : searching && p.archived ? '<span class="state busy">Archived</span>' : '';
    const published = m ? publishedMark(p) : '';
    return sidebarItem(`<span class="stripe"></span>
      <img data-icon-src="${esc(iconSrc(p))}" alt="" draggable="false">
      <div class="text"><div class="name">${esc(m?.name ?? p.id)}</div>${meta ? `<div class="meta">${meta}</div>` : ''}</div>${pill ? `<div class="pill">${pill}</div>` : ''}${published ? `<div class="published">${published}</div>` : ''}`, {
      details: true, class: `proj ${kind} ${p.id === state.selected ? 'selected' : ''}`,
      'data-id': p.id, 'aria-current': p.id === state.selected, draggable: searching ? null : true,
    });
  };
  if (!state.projectsLoaded) {
    // Nothing is known yet: no tabs or counts. A failed first load says so and offers Retry instead of an empty list.
    if (!state.projectsLoadError) { nav.replaceChildren(); return; }
    nav.innerHTML = sidebarList(sidebarEmpty(`Projects could not be loaded: ${state.projectsLoadError}`) + sidebarAdd('Retry', { id: 'projects-retry' }));
    nav.querySelector('#projects-retry').addEventListener('click', action(async () => { state.projectsLoadError = null; renderProjects(); await loadProjects(); }));
    return;
  }
  let body, add = '';
  if (emptyUserProjectWorkspace() && !state.layout.sections.length) {
    body = sidebarEmpty('No project yet.');
    add = sidebarAdd('+ New project', { id: 'empty-projects' });
  } else if (searching) {
    // Every word must appear in the name or the id; live projects first, then archived ones.
    const words = query.split(/\s+/);
    const hits = allProjects().filter((p) => {
      const text = `${p.manifest?.name ?? ''} ${p.id}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    body = hits.length ? hits.map(item).join('') : sidebarEmpty('Nothing matches.');
  } else if (archive) {
    body = state.archived.length ? state.archived.map(item).join('') : sidebarEmpty('Nothing is archived yet.');
  } else {
    // The developer's sections (xrb-panel.json), then "Unsorted" for projects in none of them.
    const editable = state.projects;
    const byId = new Map(editable.map((p) => [p.id, p]));
    const placed = new Set();
    const secs = state.layout.sections.map((s, index) => ({
      name: s.name, index,
      items: s.items.filter((id) => byId.has(id)).map((id) => { placed.add(id); return byId.get(id); }),
    }));
    const unsorted = editable.filter((p) => !placed.has(p.id));
    if (unsorted.length) secs.push({ name: 'Unsorted', index: -1, items: unsorted });
    // The layout already excludes orphan folders. Saved empty sections are drop targets.
    body = secs.map((s) => sidebarSection(s.items.length ? s.items.map(item).join('') : sidebarEmpty('Drag projects here.'), {
      heading: s.name, sectionAttrs: { class: 'sec', 'data-sec': s.index },
      headingAttrs: { class: 'sec-head', 'data-tooltip': 'Double-click to rename' }, labelAttrs: { class: 'sec-name', 'data-tooltip-anchor': '' },
    })).join('') + (state.unregistered.length ? sidebarSection(state.unregistered.map((id) =>
      `<div class="unregistered row">${esc(id)}<span class="spacer"></span><button class="small" data-create="${esc(id)}">Create manifest</button></div>`).join(''), { heading: 'Without manifest' }) : '');
    add = sidebarAdd('+ New project', { id: 'new-project' });
  }
  // Projects | Archive tabs in the column's heading row; the list scrolls under them.
  const tab = (view, label, count) => `<button type="button" role="tab" class="xrb-tab" data-view="${view}" aria-selected="${state.view === view}">${label} <span class="xrb-tab-count">${count}</span></button>`;
  // The search button swaps the tabs for a search field; Esc or × brings the tabs back.
  const searchIcon = iconSvg('search');
  const head = emptyUserProjectWorkspace()
    ? '<div class="nav-tabs xrb-tabs xrb-tabs-compact"><span class="xrb-tab">Active</span></div>'
    : state.search === null
    ? `<div class="nav-tabs xrb-tabs xrb-tabs-compact" role="tablist" data-xrb-tabs-id="project-inventory">${tab('projects', 'Active', state.projects.length)}${tab('archive', 'Archive', state.archived.length)}
        <button type="button" class="xrb-icon-button" id="search-open" title="Search projects" aria-label="Search">${searchIcon}</button></div>`
    : `<div class="nav-tabs xrb-tabs xrb-tabs-compact xrb-search-bar" data-xrb-tabs-id="project-inventory" data-xrb-tabs-search><span class="xrb-search-icon" aria-hidden="true">${searchIcon}</span><input type="search" class="xrb-search-input" placeholder="Search projects and archive" value="${esc(state.search)}" aria-label="Search projects and archive">
        <button type="button" class="xrb-icon-button xrb-search-close" id="search-close" title="Close search (Esc)" aria-label="Close">${iconSvg('close')}</button></div>`;
  const focused = document.activeElement?.classList.contains('xrb-search-input') ? document.activeElement : null;
  const caret = focused ? [focused.selectionStart, focused.selectionEnd] : null;
  const scroll = nav.querySelector('.nav-list')?.scrollTop ?? 0;
  const warnings = state.projectProblems.map(problem => sidebarEmpty(problem, { class: 'errors', role: 'alert' })).join('');
  nav.innerHTML = head + sidebarList(warnings + body) + (add ? `<div class="xrb-sidebar-list-footer">${add}</div>` : '');
  keepProjectIcons(nav);
  const list = nav.querySelector('.nav-list');
  if (add) watchProjectFooter(nav, list, nav.querySelector('.xrb-sidebar-list-footer'));
  list.scrollTop = scroll;
  nav.querySelectorAll('.nav-tabs .xrb-tab[data-view]').forEach((t) => t.addEventListener('click', () => { if (t.dataset.view !== state.view) setView(t.dataset.view); }));
  nav.querySelector('#search-open')?.addEventListener('click', openSearch);
  nav.querySelector('#search-close')?.addEventListener('click', closeSearch);
  const input = nav.querySelector('.xrb-search-input');
  if (input) {
    if (caret) { input.focus(); input.setSelectionRange(...caret); }  // live updates re-render while typing
    input.addEventListener('input', () => { state.search = input.value; renderProjects(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
      if (e.key === 'Enter') nav.querySelector('.nav-list .proj')?.click();  // open the first hit
    });
  }
  nav.querySelector('#empty-projects')?.addEventListener('click', action(newProject));
  nav.querySelectorAll('.proj').forEach((b) => b.addEventListener('click', () => {
    const changedProject = state.selected !== b.dataset.id;
    state.selected = b.dataset.id;
    const project = selected();
    if (changedProject && project?.packaging?.setupSupported) void refreshPackageSetup(project).catch(report);
    // A hit from the other list switches the view, so closing the search shows it in place.
    const view = state.archived.some((p) => p.id === b.dataset.id) ? 'archive' : 'projects';
    if (view !== state.view) { state.view = view; localStorage.setItem('panel.view', view); }
    state.fieldErrors = {};
    localStorage.setItem('panel.selected', state.selected);
    renderProjects();
    renderDetail(true);
    renderRun();
  }));
  nav.querySelectorAll('.proj').forEach((b) => b.addEventListener('contextmenu', (e) => {
    const p = allProjects().find((x) => x.id === b.dataset.id);
    if (!p) return;
    e.preventDefault();
    openMenu(e.clientX, e.clientY, p.id);
  }));
  nav.querySelector('#new-project')?.addEventListener('click', action(newProject));
  nav.querySelectorAll('[data-create]').forEach((b) => b.addEventListener('click', action(async () => {
    const p = await api('POST', '/api/projects/create', { id: b.dataset.create });
    state.selected = p.id;
    await loadProjects();
  })));
  if (!searching) wireInventoryDrag(nav);
  if (!archive && !searching) wireSections(nav);
}

// Opening and closing the search: the selected tab's underline stretches across the row into the
// search field's line (and shrinks back onto the tab), while the row's content fades in.
function openSearch() {
  state.search = '';
  renderProjects();
  $('#projects .xrb-search-input').focus();
}

function closeSearch() {
  state.search = null;
  renderProjects();
}

// ---- sections: create, rename, delete, drag projects between them --------------------------

function revealSection(index) {
  const section = $(`#projects .sec[data-sec="${index}"]`);
  if (!section) return;
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
  section.scrollIntoView({ block: 'nearest' });
}

/**
 * Saves the layout (optimistically: the list shows it at once). `change` is the new layout, or a function that makes
 * it from a copy of the current one. Saves run one at a time: a change made while an earlier one is still being saved
 * and reloaded shows at once and is saved after it, on the layout the server then holds. Sent early it carried the
 * earlier revision, so the server refused it and the project went back. A refusal (409) says why in a notice and the
 * list shows what the server kept.
 */
let layoutSaves = Promise.resolve(), layoutSavesPending = 0;
function saveLayout(change, revealIndex, refusedTitle = 'Not saved') {
  const queued = layoutSavesPending > 0;
  const show = (fresh) => {
    const layout = typeof change === 'function' ? change(cloneLayout()) : fresh ? { ...change, revision: state.layout.revision } : change;
    state.layout = layout;
    renderProjects();
    return layout;
  };
  const optimistic = show(false);
  if (revealIndex !== undefined) revealSection(revealIndex);
  layoutSavesPending++;
  const run = layoutSaves.then(async () => {
    // Replay the captured drop on the preceding reload, never submit whichever layout is on screen.
    try { await api('PUT', '/api/layout', queued ? show(true) : optimistic); }
    catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      console.error(error);
      toast({ id: 'layout-refused', title: refusedTitle, message: error.message, tone: 'err', timeoutMs: 15000 });
    }
    finally { await loadProjects(); }
  }).finally(() => { layoutSavesPending--; });
  layoutSaves = run.catch(() => {});
  return run;
}

const cloneLayout = () => ({ revision: state.layout.revision, sections: state.layout.sections.map((s) => ({ name: s.name, items: [...s.items] })), colors: { ...(state.layout.colors ?? {}) }, platformOrder: [...(state.layout.platformOrder ?? [])], platformOrders: structuredClone(state.layout.platformOrders ?? {}), ...(state.layout.platformSlots ? { platformSlots: [...state.layout.platformSlots] } : {}) });
const visibleSectionIndices = () => [...$('#projects').querySelectorAll('.sec')].map((sec) => Number(sec.dataset.sec)).filter((index) => index >= 0);
/** Project id as stored in the layout: archived projects keep their live id there. */
const layoutId = (id) => id.replace(/^archive\//, '');

/** Inline name editing in a section heading (or a new heading); resolves to the name or null. */
function editName(container, value) {
  return new Promise((resolve) => {
    state.renaming = true;  // live updates must not re-render the list meanwhile
    const finish = (name) => { state.renaming = false; resolve(name || null); };
    delete container.dataset.tooltip;  // renderProjects restores the hint with the label.
    const { input } = mountNameEditor(container, {
      value, label: 'Section name', reference: container.querySelector('.sec-name'), alignText: true, maxLength: 60,
      onCommit: finish, onCancel: () => finish(null),
    });
    input.placeholder = 'Section name';
    input.style.fontWeight = 'inherit';
  });
}

function wireSections(nav) {
  const taken = (name, except = -1) => state.layout.sections.some((s, i) => i !== except && s.name.toLowerCase() === name.toLowerCase());

  nav.querySelectorAll('.sec-head').forEach((h) => h.addEventListener('dblclick', action(async (e) => {
    if (state.renaming) return;
    const index = Number(h.closest('.sec').dataset.sec);
    if (index < 0) {
      // Naming "Unsorted" turns it into a real section holding the projects it shows now.
      const name = (await editName(h, ''))?.toLowerCase();  // section folders are lower case
      if (!name || taken(name)) { if (name) await ask({ title: 'Section exists', message: `There is already a section named "${name}".`, cancel: null }); return renderProjects(); }
      const placed = new Set(state.layout.sections.flatMap((s) => s.items));
      const l = cloneLayout();
      l.sections.push({ name, items: state.projects.map((p) => p.id).filter((id) => !placed.has(id)) });
      return saveLayout(l);
    }
    const name = (await editName(h, state.layout.sections[index].name))?.toLowerCase();
    if (!name || name === state.layout.sections[index].name || taken(name, index)) return renderProjects();
    const l = cloneLayout();
    // A rename, not a new section: the server renames the folder with everything in it.
    l.sections[index].from = l.sections[index].name;
    l.sections[index].name = name;
    await saveLayout(l);
  })));

  // Right-click a section heading: move it up or down, or rename it. Unsorted stays last.
  nav.querySelectorAll('.sec-head').forEach((h) => h.addEventListener('contextmenu', (e) => {
    if (state.renaming) return;
    const index = Number(h.closest('.sec').dataset.sec);
    e.preventDefault();
    closeMenu();
    const menu = $('#sec-menu');
    menu.dataset.sec = String(index);
    const visible = visibleSectionIndices(), position = visible.indexOf(index);
    menu.querySelector('[data-act="up"]').hidden = position <= 0;
    menu.querySelector('[data-act="down"]').hidden = position < 0 || position >= visible.length - 1;
    menu.querySelector('[data-act="delete"]').hidden = index < 0;  // Unsorted is not a section to delete
    placeMenu(menu, e.clientX, e.clientY);
  }));

  // Drag a live project onto a section (end of it) or onto another project (before/after it).
  const clearMarks = () => nav.querySelectorAll('.drop-before, .drop-after, .drop-into').forEach((x) => x.classList.remove('drop-before', 'drop-after', 'drop-into'));
  const target = (e) => {
    const sec = e.target.closest('.sec');
    if (!sec) return null;
    const over = e.target.closest('.proj');
    if (over && over.dataset.id !== inventoryDragId) {
      const r = over.getBoundingClientRect();
      return { sec, over, after: e.clientY > r.top + r.height / 2 };
    }
    return { sec, over: null, after: true, self: over?.dataset.id === inventoryDragId };
  };
  // A drop that would leave the project where it is: no marker, nothing saved.
  const unchanged = (t) => {
    const dragged = [...nav.querySelectorAll('.proj')].find((p) => p.dataset.id === inventoryDragId);
    if (!t || !dragged || dragged.closest('.sec') !== t.sec) return false;
    if (t.self || t.sec.dataset.sec === '-1') return true;  // Unsorted keeps no order of its own
    const prev = dragged.previousElementSibling, next = dragged.nextElementSibling;
    if (!t.over) return !next?.classList.contains('proj');  // already last in the section
    return t.after ? t.over === prev : t.over === next;
  };
  nav.querySelectorAll('.sec').forEach((sec) => {
    sec.addEventListener('dragover', (e) => {
      if (!inventoryDragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const t = target(e);
      clearMarks();
      if (unchanged(t)) return;
      if (t?.over) t.over.classList.add(t.after ? 'drop-after' : 'drop-before');
      else if (t) t.sec.classList.add('drop-into');
    });
    sec.addEventListener('dragleave', (e) => { if (!sec.contains(e.relatedTarget)) sec.classList.remove('drop-into'); });
    sec.addEventListener('drop', action(async (e) => {
      e.preventDefault();
      const t = target(e);
      const id = inventoryDragId;
      if (unchanged(t)) { clearMarks(); return; }
      clearMarks();
      if (!t || !id) return;
      const index = Number(t.sec.dataset.sec);
      // By name: the section's position can change while an earlier move is saved (an emptied section goes away).
      const into = index >= 0 ? state.layout.sections[index]?.name.toLowerCase() : null, beside = t.over?.dataset.id, after = t.after;
      await saveLayout((l) => {
        const section = into === null ? null : l.sections.find((s) => s.name.toLowerCase() === into);
        if (into !== null && !section) return l;
        for (const s of l.sections) s.items = s.items.filter((x) => x !== id);
        if (section) {
          const items = section.items;
          let at = items.length;
          if (beside) {
            const i = items.indexOf(beside);
            if (i >= 0) at = after ? i + 1 : i;
          }
          items.splice(at, 0, id);
        }  // dropped on Unsorted: in no section
        return l;
      }, undefined, 'Not moved');
    }));
  });
}

// ---- right-click menu and rename -----------------------------------------------------------

/** Shows a menu at the cursor, kept inside the window. */
function placeMenu(menu, x, y) {
  openFloating(menu, { x, y });
}

/**
 * The project thumbnail's menu: the default sphere's colour (while the project has no icon of its own), Upload
 * image… (a PNG), Render 3D… (the icon studio, when the build has a 3D icon) and Remove (back to the sphere).
 */
function openIconMenu(x, y, p) {
  closeMenu();
  const menu = $('#icon-menu');
  menu.dataset.project = p.id;
  const custom = !!p.icon?.custom;
  const currentColor = p.manifest?.iconColor ?? 'blue';
  menu.querySelector('.menu-colors').hidden = custom;
  menu.querySelectorAll('[data-icon-color]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.iconColor === currentColor)));
  menu.querySelector('[data-act="render-icon"]').hidden = !p.icon?.model;
  menu.querySelector('[data-act="remove-icon"]').hidden = !custom;
  placeMenu(menu, x, y);
}

$('#icon-menu').addEventListener('click', action(async (e) => {
  const menu = $('#icon-menu');
  const p = allProjects().find((x) => x.id === menu.dataset.project);
  const b = e.target.closest('button');
  if (!b || !p) return;
  if (b.dataset.act === 'upload-icon') {
    closeMenu();
    openStudioUpload(p);
    return;
  }
  if (b.dataset.act === 'render-icon') {
    closeMenu();
    openStudio(p);
    return;
  }
  if (b.dataset.act === 'remove-icon') {
    closeMenu();
    await api('DELETE', `${projectUrl(p.id)}/icon`);
    await loadProjects();
    return;
  }
  const color = b.dataset.iconColor;
  // The sphere is the only generated shape: a colour choice also clears a shape left by an older panel.
  if (!color || (color === (p.manifest.iconColor ?? 'blue') && !p.manifest.iconShape)) return;
  const m = structuredClone(p.manifest);
  if (color === 'blue') delete m.iconColor;  // blue is the default
  else m.iconColor = color;
  delete m.iconShape;
  await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest: savedManifest(p, m), mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
  await loadProjects();
  // Keep the palette open so the generated icon behind it acts as a live preview while cycling.
  menu.querySelectorAll('[data-icon-color]').forEach((item) => item.setAttribute('aria-pressed', String(item.dataset.iconColor === color)));
}));

function openMenu(x, y, projectId) {
  closeMenu();
  const menu = $('#ctx-menu');
  const p = allProjects().find((x) => x.id === projectId);
  menu.dataset.project = projectId;
  menu.querySelector('[data-act="rename"]').hidden = !p?.manifest;  // a broken manifest can only be deleted
  menu.querySelector('[data-act="favicon"]').hidden = !p?.manifest;
  menu.querySelector('[data-act="duplicate"]').hidden = !p?.manifest || !!p.archived;
  menu.querySelector('[data-act="rebuild-app"]').hidden = p?.manifest?.kind !== 'app' || !p.manifest.scripts?.build;
  menu.querySelector('[data-act="migrate-runtime"]').hidden = !p?.manifest || !p.legacyRuntime || p.origin === 'bundled' || !!p.running;
  const deletion = menu.querySelector('[data-act="delete"]');
  deletion.hidden = p?.origin === 'bundled' || !!p?.running;
  // Archive for live projects, Unarchive for archived ones
  const arch = menu.querySelector('[data-act="archive"]');
  arch.textContent = p?.archived ? 'Unarchive' : 'Archive';
  arch.hidden = !!p?.running;
  placeMenu(menu, x, y);
}
// A dropdown's option list closes itself: don't hide the list the same click opened.
// Presets menus (Run, Hands) and the status bar's More menu close themselves on an outside press, Escape and resize:
// a page-wide close would hide one on the very click that opened it.
const closeMenu = () => {
  document.querySelectorAll('.menu:not(.dropdown-list):not(.xrb-preset-menu):not(.xrb-preset-context):not(.xrb-status-more-menu)').forEach((m) => { m.hidden = true; });
  $('#panel-menu-button')?.setAttribute('aria-expanded', 'false');
  $('#project-tools')?.setAttribute('aria-expanded', 'false');
  $('#plugin-sort').setAttribute('aria-expanded', 'false');
  $('#ctx-menu [data-act="favicon"]')?.setAttribute('aria-expanded', 'false');
};

/** The shared Patch/Minor/Major menu serves the package version and the publication Next version alike. */
let versionMenuTarget = { input: null, commit: 'input' };
function openVersionMenu(input, commit, at) {
  if (!input || !bumpPackageVersion(input.value, 'patch')) return false;
  const menu = $('#version-menu');
  menu.querySelectorAll('[data-version-bump]').forEach((item) => {
    item.querySelector('.version-next').textContent = bumpPackageVersion(input.value, item.dataset.versionBump) ?? '';
  });
  closeMenu();
  versionMenuTarget = { input, commit };
  placeMenu(menu, at.x, at.y);
  return true;
}
/**
 * Build's Package version and Publish's Next version behave as one field: typed by hand or set by Patch, Minor or Major
 * (right-click), saved on Enter or on leaving it, with the shared rule (versionFieldProblem) and the same save status.
 */
function wireVersionField(input) {
  if (!input) return;
  wireVersionMenu(input, 'change');
  // Enter saves the version, as leaving the field does (the form has no submit button to do it).
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } });
}
/** The versions already published to the app's chosen publisher: Next version cannot be one of them, or below them. */
function publishedVersions(p) {
  const releases = releasesOf(p), catalog = releases ? effectiveReleases(p, p.manifest?.publication?.publisher ?? '', releases) : null;
  return (catalog?.releases ?? []).map((release) => release.version).filter(Boolean);
}
function versionInputProblem(p, input) {
  if (input.id === 'act-version') return versionFieldProblem(input.value, { kind: 'package' });
  if (input.name === 'publication.version') return versionFieldProblem(input.value, { kind: 'publication', published: publishedVersions(p) });
  return null;
}
/** A version input opens the shared menu on right-click without taking focus first (no outline or tooltip flash). */
function wireVersionMenu(input, commit) {
  if (!input) return;
  input.addEventListener('mousedown', (event) => { if (event.button === 2) event.preventDefault(); });
  input.addEventListener('contextmenu', (event) => {
    if (openVersionMenu(input, commit, { x: event.clientX, y: event.clientY })) event.preventDefault();
  });
}
$('#version-menu').addEventListener('click', (event) => {
  const kind = event.target.closest('[data-version-bump]')?.dataset.versionBump;
  const { input, commit } = versionMenuTarget;
  const version = input?.isConnected && bumpPackageVersion(input.value, kind);
  closeMenu();
  if (!version) return;
  input.value = version;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  if (commit === 'change') input.dispatchEvent(new Event('change', { bubbles: true }));
  input.focus();
});
$('#version-menu').addEventListener('keydown', (e) => menuKeyboard(e, $('#version-menu'), () => { closeMenu(); versionMenuTarget.input?.focus(); }));
$('#project-tools-menu').addEventListener('keydown', (e) => menuKeyboard(e, $('#project-tools-menu'), () => { closeMenu(); $('#project-tools')?.focus(); }));

$('#sec-menu').addEventListener('click', action(async (e) => {
  const act = e.target.closest('button')?.dataset.act;
  const index = Number($('#sec-menu').dataset.sec);
  closeMenu();
  if (act === 'new') {
    const name = (await ask({ title: 'New section', input: { label: 'Section name', value: '' }, ok: 'Create' }))?.toLowerCase();
    if (!name) return;
    const existing = state.layout.sections.findIndex((section) => section.name.toLowerCase() === name);
    if (existing >= 0) return revealSection(existing);
    const l = cloneLayout();
    l.sections.push({ name, items: [] });
    return saveLayout(l, l.sections.length - 1);
  }
  if (act === 'rename') {
    $(`#projects .sec[data-sec="${index}"] .sec-head`)?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    return;
  }
  if (act === 'delete') {
    if (index < 0) return;
    const l = cloneLayout();
    l.sections.splice(index, 1);  // its projects move to Unsorted, other files in its folder to the Recycle Bin
    await saveLayout(l);
    return;
  }
  const visible = visibleSectionIndices(), position = visible.indexOf(index);
  const to = visible[act === 'up' ? position - 1 : act === 'down' ? position + 1 : -1];
  if (position < 0 || to === undefined) return;
  const l = cloneLayout();
  [l.sections[index], l.sections[to]] = [l.sections[to], l.sections[index]];
  await saveLayout(l);
}));
// A colour swatch opens its own popover (a .menu) on this same click; closing menus here would hide it at once.
addEventListener('click', (e) => { if (!e.target.closest('.menu, #panel-menu-button, #project-tools, #plugin-sort, .dropdown, [data-component-color]')) closeMenu(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
addEventListener('scroll', (event) => { if (!event.target.closest?.('.dropdown-list')) closeMenu(); }, true);
addEventListener('blur', closeMenu);

$('#display-menu').addEventListener('click', action(async (e) => {
  if (e.target.closest('button')?.dataset.act !== 'refresh-displays') return;
  const menu = $('#display-menu');
  const p = allProjects().find((project) => project.id === menu.dataset.project);
  closeMenu();
  await loadMonitors();
  if (!p || selected()?.id !== p.id) return renderDetail(false);
  // A screen that is gone stays chosen, shown as not available, until the person chooses another one.
  renderDetail(false);
}));

/** Favicon: the icon menu as a submenu beside the row menu, which stays open behind it. */
function openFaviconSubmenu(item, id) {
  const p = allProjects().find((x) => x.id === id);
  if (!p?.manifest) return;
  const rect = item.getBoundingClientRect();
  openIconMenu(rect.right + 4, rect.top, p);
  $('#ctx-menu').hidden = false;
  item.setAttribute('aria-expanded', 'true');
}
$('#ctx-menu').addEventListener('click', (e) => {
  const act = e.target.closest('button')?.dataset.act;
  const id = $('#ctx-menu').dataset.project;
  if (act === 'favicon') return openFaviconSubmenu(e.target.closest('button'), id);
  closeMenu();
  if (act === 'rename') startRename(id);
  if (act === 'duplicate') duplicateProject(id).catch(report);
  if (act === 'rebuild-app') rebuildApp(id).catch(report);
  if (act === 'migrate-runtime') migrateRuntime(id).catch(report);
  if (act === 'delete') deleteProject(id).catch(report);
  if (act === 'archive') archiveProject(id).catch(report);
});

async function migrateRuntime(id) {
  if (!confirm('Migrate this app to a standalone runtime? Imports, Vite config and the project filename will change. The job records the diff. Commit or back up local changes first.')) return;
  const job = await api('POST', `${projectUrl(id)}/migrate-runtime`);
  state.jobs.set(job.id, { ...job, lines: [] });
  renderJobsSoon();
}

async function rebuildApp(id) {
  const job = await api('POST', `${projectUrl(id)}/rebuild-app`);
  state.jobs.set(job.id, { ...job, lines: state.jobs.get(job.id)?.lines ?? [] });
  renderJobsSoon();
  // Rebuild is background work; leave its output collapsed unless the user explicitly opens the job.
}

/**
 * Archive (live -> archive/) or Unarchive (archived -> back), no confirmation: either is undone
 * by the other. The list stays where it is; the project leaves it.
 */
async function archiveProject(id, targetView = null) {
  const p = allProjects().find((x) => x.id === id);
  const result = await api('POST', `${projectUrl(id)}/${p?.archived ? 'unarchive' : 'archive'}`);
  if (targetView && p) {
    state.view = targetView;
    state.search = null;
    state.selected = result.id;
    localStorage.setItem('panel.view', state.view);
    localStorage.setItem('panel.selected', state.selected);
  } else if (state.selected === id) state.selected = null;
  await loadProjects();
}

/**
 * Moves the project folder to the Recycle Bin, after a confirmation. The dialog stays open with its buttons
 * disabled until the folder is gone and the list is refreshed, so it closes as the project leaves the list.
 */
async function deleteProject(id) {
  await ask({
    title: 'Delete project',
    message: 'The project folder goes to the Recycle Bin. You can restore it from there.',
    ok: 'Delete',
    danger: true,
    validate: async () => {
      await api('POST', `${projectUrl(id)}/delete`);
      if (state.selected === id) state.selected = null;
      await loadProjects();
      return null;
    },
  });
}

/** Edits a project's name in place in the list, independently of its package title. */
function startRename(id) {
  const p = allProjects().find((x) => x.id === id);
  const nameEl = document.querySelector(`.proj[data-id="${CSS.escape(id)}"] .name`);
  if (!p?.manifest || !nameEl) return;
  state.renaming = true;
  const font = getComputedStyle(nameEl), height = nameEl.getBoundingClientRect().height;
  const finish = async (save, name) => {
    if (!save) {
      state.renaming = false;
      renderProjects();
      document.querySelector(`.proj[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      return;
    }
    try {
      if (save && name && name !== p.manifest.name) {
        const m = structuredClone(p.manifest);
        m.name = name;
        await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest: savedManifest(p, m), mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
      }
    } catch (e) {
      report(e);
    } finally {
      state.renaming = false;
      await loadProjects();
    }
  };
  const editor = mountNameEditor(nameEl, { value: p.manifest.name, label: 'Project name', font, alignText: true, onCommit: name => void finish(true, name), onCancel: () => void finish(false) });
  editor.input.classList.add('rename');
  nameEl.querySelector('.xrb-name-editor').style.marginBlock = `${(height - 28) / 2}px`;
}

// ---- project detail -----------------------------------------------------------------------

/** The package identity: the platform's section of `plugins` (null standalone). */
const identity = (m) => (m?.platform ? (m.plugins?.[m.platform] ?? null) : null);

/** Generate package IDs only when the packager declares a title-to-ID rule. */
function syncPackageId(m, previous, packaging) {
  const platform = packaging?.platform ?? m.platform;
  const rule = packaging?.fields?.find((f) => f.key === 'id' && f.deriveStyle);
  const id = m.plugins?.[platform];
  // An ID that follows the title (Station's, which the station manager knows the app by) changes with it also after a build.
  if (!rule || !id || (id.lastPackaged && !rule.followsTitle) || !id.title?.trim()) return;
  if (id.id && id.title === previous?.plugins?.[platform]?.title) return;
  if (rule.deriveStyle === 'filename')
    id.id = `${rule.prefix ?? ''}${id.title.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/[. ]+$/g, '')}`;
  if (rule.deriveStyle === 'package') {
    const name = id.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'app';
    id.id = `${rule.prefix ?? ''}${/^[a-z]/.test(name) ? name : `app_${name}`}`;
  }
}

const selected = () => allProjects().find((p) => p.id === state.selected) ?? null;

/** Use JSON labels: monitor and plugin names can contain colons or separators. */
const optionLabel = (o, owner) => {
  const labels = owner?.dataset.labels ? JSON.parse(owner.dataset.labels) : null;
  return labels?.[o] ?? (!o ? (owner?.dataset.default || 'Default') : owner?.dataset.raw ? o : o[0].toUpperCase() + o.slice(1));
};

function field(label, name, value, opts = {}) {
  const err = opts.disabled || opts.readonly ? null : state.fieldErrors[name];
  // Options: the panel's own dropdown (the browser's option list cannot be styled). A hidden
  // input carries the value, so the form and its autosave treat it like any field.
  const labels = { ...opts.labels, ...opts.optionLabels };
  const owner = { dataset: { default: opts.defaultLabel ?? '', raw: opts.raw ? '1' : '', labels: JSON.stringify(labels) } };
  const input = opts.options
    ? `<div class="dropdown"${fieldBusy(name)} data-options="${esc(opts.options.join('|'))}" ${opts.disabledOptions?.length ? `data-disabled="${esc(opts.disabledOptions.join('|'))}"` : ''} data-default="${esc(opts.defaultLabel ?? '')}" ${opts.placeholder ? `data-placeholder="${esc(opts.placeholder)}"` : ''} data-labels="${esc(JSON.stringify(labels))}" ${opts.marks ? `data-marks="${esc(JSON.stringify(opts.marks))}"` : ''} ${opts.optionDetails ? `data-details="${esc(JSON.stringify(opts.optionDetails))}"` : ''} ${opts.raw ? 'data-raw="1"' : ''} ${opts.multiple ? 'data-multi="1" data-live="1"' : ''} ${opts.title ? `title="${esc(opts.title)}"` : ''}>
        <input type="hidden" name="${name}" value="${esc(opts.multiple ? JSON.stringify(value) : value ?? '')}"${opts.inputAttributes ? ` ${opts.inputAttributes}` : ''} ${err ? 'aria-invalid="true"' : ''}>
        <button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" ${err ? 'aria-invalid="true"' : ''} ${opts.disabled ? 'disabled' : ''}>${!opts.multiple && opts.marks?.[value] ? `<span class="xrb-status-dot ${esc(opts.marks[value])}" aria-hidden="true"></span>` : ''}<span class="xrb-option-label">${esc(opts.multiple ? ((chosen) => { const off = chosen.filter((l) => /\(unavailable\)$/.test(l)); return chosen.length > 1 ? `${chosen.length} selected${off.length ? ` · ${off.join(', ')}` : ''}` : chosen[0] ?? 'None'; })(value.filter((v) => opts.options.includes(v)).map((v) => optionLabel(v, owner))) : optionLabel(value ?? '', owner))}</span>${!opts.multiple && opts.optionDetails?.[value] ? `<span class="xrb-option-detail">${esc(opts.optionDetails[value])}</span>` : ''}</button>
      </div>`
    : `<input name="${name}" ${opts.className ? `class="${esc(opts.className)}"` : ''} value="${esc(value ?? '')}" ${err ? 'aria-invalid="true"' : ''} ${opts.disabled ? 'disabled' : ''} ${opts.readonly ? 'readonly aria-disabled="true"' : ''} ${opts.autocomplete ? `autocomplete="${esc(opts.autocomplete)}"` : ''} title="${esc(opts.title ?? '')}" placeholder="${esc(opts.placeholder ?? '')}">`;
  // A list still loading keeps its real value in the hidden input but shows one neutral label and cannot open.
  const shown = opts.busyLabel && opts.options
    ? input.replace(/<button type="button" class="dropdown-btn"[\s\S]*?<\/button>/, `<button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-busy="true" disabled><span class="xrb-option-label">${esc(opts.busyLabel)}</span></button>`)
    : input;
  // `after` places a status beside the control (Hands' preset readiness, RUN's chips) without changing the field's width.
  // Such a field is a group, not a <label>: a label passes its hover and clicks on to its control, so hovering or clicking a
  // chip would light up or open the dropdown. The label text still names the dropdown (aria-labelledby).
  if (opts.after) {
    const id = `field-label-${String(name).replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    const named = shown.replace('<button type="button" class="dropdown-btn"', `<button type="button" class="dropdown-btn" aria-labelledby="${id}"`);
    return renderField(`<span id="${id}">${label}</span>`, `<span class="field-with-status">${named}${opts.after}</span>`, { hint: opts.hint, error: err, tag: 'div' });
  }
  return renderField(label, shown, { hint: opts.hint, error: err });
}

/**
 * A colour setting: a swatch (its hex in the tooltip and the popover) opening the shared colour popover, with a hidden input carrying `#rrggbb` so the form and
 * its autosave treat it like any field. Dragging previews on the swatch; closing the popover commits (one change).
 */
function colorField(label, name, value) {
  const err = state.fieldErrors[name];
  const input = `<span class="component-color-row"><input type="hidden" name="${name}" value="${esc(value ?? '')}" ${err ? 'aria-invalid="true"' : ''}><button type="button" class="xrb-swatch component-color" data-component-color="${esc(name)}" data-color-value="${esc(value ?? '')}" aria-label="Choose ${esc(String(label).toLowerCase())}" aria-haspopup="dialog" title="${esc(value ?? '')}"></button></span>`;
  return renderField(label, input, { error: err });
}
document.addEventListener('click', (event) => {
  const swatch = event.target.closest?.('[data-component-color]');
  if (!swatch) return;
  const input = swatch.closest('form')?.querySelector(`input[name="${CSS.escape(swatch.dataset.componentColor)}"]`);
  if (!input) return;
  const show = (color) => { swatch.style.backgroundColor = color; swatch.title = color; };
  // While the app runs, dragging recolours it live (play-mode style: temporary run settings, never saved, so Stop
  // restores the saved colour). Updates are throttled to one in flight; the last colour always lands.
  let pending = null, sending = false;
  const live = (color) => {
    const p = selected();
    if (!p || !projectRunning(p)) return;
    pending = color;
    if (sending) return;
    sending = true;
    void (async () => {
      while (pending) {
        const next = pending; pending = null;
        const [, id, name] = /^componentSettings\.(.+)\.([^.]+)$/.exec(input.name) ?? [];
        if (!id) break;
        const current = runOverrides(p)?.componentSettings ?? {};
        await applyRuntimeSettings(p, { componentSettings: { ...current, [id]: { ...current[id], [name]: next } } });
      }
      sending = false;
    })();
  };
  openColorPopover(swatch, {
    value: input.value || '#000000', onInput: (color) => { show(color); live(color); },
    onClose: (color) => { if (color === input.value) return; input.value = color; show(color); input.dispatchEvent(new Event('change', { bubbles: true })); },
  });
});

// Shared design-system dropdown behavior is state-model agnostic; this panel only supplies values.
installIcons(document);
installDropdowns(document);
// Every log in a copy block, in any dialog or page section, follows its output the same way.
installLogFollowing(document);
installNumberSteppers(document); installRanges(document);
installTooltips(document);
installTabs(document);
enhanceHelpText(document);

/**
 * Run and Run with dev server. While this project runs, the button that started it turns into
 * Stop (no extra button); while another project runs, both wait.
 */
const projectRunning = (p) => state.run?.projectId === p.id && state.run.phase !== 'idle';
/** Temporary settings of this project's current run (play-mode style), by kind, or null when it is not running. */
const runOverrides = (p) => {
  const held = state.runtime?.[p.id];
  return projectRunning(p) && held && held.startedMs === state.run?.startedMs ? held.values : null;
};
/** Live UI Kit edits of each project's current run, so overlapping requests settle per field (see live-component-edits.js). */
const liveEdits = new Map();
function liveEditsOf(p, kind = 'componentSettings') {
  const startedMs = state.run.startedMs, key = `${kind}:${p.id}`;
  let held = liveEdits.get(key);
  if (!held || held.startedMs !== startedMs) {
    const saved = runOverrides(p)?.[kind];
    held = { startedMs, edits: new LiveComponentEdits(kind === 'appSettings' ? { app: saved ?? {} } : saved ?? {}) };
    liveEdits.set(key, held);
  }
  return held;
}
/** Applies one kind of live-capable setting to the running app only; nothing is saved. */
async function applyRuntimeSettings(p, values) {
  const startedMs = state.run.startedMs, { edits } = liveEditsOf(p);
  const show = () => {
    if (state.run?.startedMs !== startedMs) return;
    const held = state.runtime?.[p.id]?.startedMs === startedMs ? state.runtime[p.id].values : {};
    state.runtime = { ...state.runtime, [p.id]: { startedMs, values: { ...held, componentSettings: edits.settings() } } };
  };
  // Shown at once: a render before the app answers (a status or run event) keeps the new value, never the old one.
  const ticket = edits.begin(values.componentSettings);
  show();
  try {
    const result = await api('PUT', `/api/projects/${encodeURIComponent(p.id)}/runtime-settings`, { run: startedMs, componentSettings: ticket.send });
    edits.accept(ticket, result?.componentSettings ?? {});
    show();
  } catch (error) {
    // Refused: only this edit's own fields go back, and only those no newer edit has changed since, once, with the reason.
    edits.refuse(ticket);
    show();
    toast({ id: `runtime-settings-${p.id}`, title: 'Not applied', message: error.message, tone: 'err' }); renderDetail(true);
  }
}
async function applyAppRunSetting(p, id, value, slider) {
  const held = liveEditsOf(p, 'appSettings'), { edits, startedMs } = held;
  const active = () => projectRunning(p) && state.run.startedMs === startedMs;
  const show = () => {
    if (!active()) return;
    const values = runOverrides(p) ?? {};
    state.runtime = { ...state.runtime, [p.id]: { startedMs, values: { ...values, appSettings: edits.settings().app ?? {} } } };
  };
  const ticket = edits.begin({ app: { [id]: value } });
  show();
  state.dirty = false;
  if (!slider) renderDetailAfterPress(true); // The slider already shows the edit; retain pointer capture and focus.
  // Send in gesture order so an older value cannot reach the server last.
  held.running = (held.running ?? Promise.resolve()).then(async () => {
    if (!active()) return;
    try {
      const result = await api('PUT', `${projectUrl(p.id)}/runtime-settings`, { run: startedMs, appSettings: ticket.send.app });
      edits.accept(ticket, { app: result.appSettings ?? {} });
      show();
    } catch (error) {
      edits.refuse(ticket);
      show();
      toast({ id: `runtime-app-settings-${p.id}`, title: 'Not applied', message: error.message, tone: 'err' });
      if (active() && selected()?.id === p.id) {
        // A projects refresh may already have replaced the row that sent this edit.
        if (slider) restoreNumberSlider($('#component-settings')?.elements.namedItem(`appSettings.${id}`));
        else renderSettingsRollback();
      }
    }
  });
  await held.running;
}

/** What a running app uses for a kind of live setting before any temporary change: the saved values. */
function savedRunValues(p, kind) {
  const m = p.manifest ?? {};
  if (kind === 'rendering') return renderIntent(m);
  return { ...(m.cursor !== undefined ? { cursor: m.cursor } : {}), ...(typeof m.cursorScale === 'number' ? { cursorScale: m.cursorScale } : {}) };
}
/**
 * A Render or cursor change while the app runs: temporary, like every live setting. It shows at once and goes to that
 * run only, named by its start time, so the server applies it to that run and never saves it (an edit still on the way
 * at Stop is refused, not saved). Only the changed field is sent and merged over what the run uses. A refusal puts back
 * the value from before it, once, with the reason, unless a newer change of the same kind was sent since.
 */
const runOverrideSeq = new Map(), runRenderWrites = new Map();
async function applyRunOverride(p, kind, changed) {
  const startedMs = state.run.startedMs, key = `${p.id}|${kind}`, seq = (runOverrideSeq.get(key) ?? 0) + 1;
  runOverrideSeq.set(key, seq);
  const previous = runOverrides(p)?.[kind];
  const show = (next) => {
    if (state.run?.startedMs !== startedMs) return;
    const held = state.runtime?.[p.id]?.startedMs === startedMs ? state.runtime[p.id].values : {};
    const values = { ...held };
    if (next === undefined) delete values[kind]; else values[kind] = next;
    state.runtime = { ...state.runtime, [p.id]: { startedMs, values } };
  };
  const base = previous ?? savedRunValues(p, kind);
  show(kind === 'rendering' ? patchRenderIntent(p.manifest, base, changed, runOverrides(p)?.renderingBaseline) : { ...base, ...changed });
  state.dirty = false;
  renderDetailAfterPress(true);
  try {
    const send = () => api('PUT', `/api/projects/${encodeURIComponent(p.id)}/runtime-settings`, { run: startedMs, [kind]: changed });
    const writeKey = `${key}|${startedMs}`;
    const request = kind === 'rendering' ? (runRenderWrites.get(writeKey) ?? Promise.resolve()).catch(() => {}).then(send) : send();
    if (kind === 'rendering') runRenderWrites.set(writeKey, request);
    const result = await request.finally(() => { if (runRenderWrites.get(writeKey) === request) runRenderWrites.delete(writeKey); });
    if (runOverrideSeq.get(key) === seq && result?.[kind]) { show(result[kind]); if (kind === 'rendering') renderDetailAfterPress(true); }
  } catch (error) {
    if (runOverrideSeq.get(key) !== seq) return;
    show(previous);
    toast({ id: `runtime-${kind}-${p.id}`, title: 'Not applied', message: error.message, tone: 'err' });
    if (selected()?.id === p.id && state.run?.startedMs === startedMs) renderSettingsRollback('cursorScale' in changed ? 'cursorScale' : undefined);
  }
}
/**
 * After a reload, or on opening a running app, the page learns that run's temporary choices from the server, so the
 * controls show what the run uses and a later edit merges over them instead of undoing them.
 */
const hydratingRuns = new Set();
async function hydrateRunOverrides() {
  const run = state.run, projectId = run?.projectId, startedMs = run?.startedMs;
  if (!projectId || run.phase === 'idle' || startedMs == null) return;
  const key = `${projectId}|${startedMs}`;
  if (state.runtime?.[projectId]?.startedMs === startedMs || hydratingRuns.has(key)) return;
  hydratingRuns.add(key);
  try {
    const values = await api('GET', `/api/projects/${encodeURIComponent(projectId)}/runtime-settings`);
    if (state.run?.startedMs !== startedMs || state.run?.projectId !== projectId) return;
    // An edit made here meanwhile is newer than what the server reported: it stays on top.
    const local = state.runtime?.[projectId]?.startedMs === startedMs ? state.runtime[projectId].values : {};
    state.runtime = { ...state.runtime, [projectId]: { startedMs, values: { ...(values ?? {}), ...local } } };
    // A redraw would replace a native slider and end any pointer gesture it has in flight.
    if (selected()?.id === projectId) renderDetailAfterPress();
  } catch { hydratingRuns.delete(key); }
}
/** While an app runs, settings that only take effect on the next start are locked; live-capable ones stay editable. */
// The app's cursor (Cursor, Dot, Scale) and Render settings stay editable too: during a run they change that run only.
// So do its Debug layouts: a run's widgets and overlay follow them until it stops.
const RENDER_FIELD = /^rendering\.(antialias|renderScale|quality|ambientOcclusion)$/;
const LIVE_SETTINGS = /^(?:componentSettings\.|debugLayouts$|cursor$|cursorDot$|cursorScale$|rendering\.(?:antialias|renderScale|quality|ambientOcclusion)$)/;
/**
 * Saved settings cannot change while the app runs. Locks them, including each dropdown's own button (a dropdown whose
 * value field is locked must not open: its choice would save without a value), and unlocks exactly what it locked
 * once the app stops, without waiting for a full re-render.
 */
function lockSavedSettingsWhileRunning(p) {
  const running = !!p && projectRunning(p);
  const lock = (element, tooltipOwner) => {
    if (element.dataset.runLocked !== undefined) return;
    element.dataset.runLocked = element.disabled ? 'was-disabled' : '';
    element.disabled = true; tooltipOwner?.setAttribute('data-tooltip', 'Stop the app to change this');
  };
  if (!running) {
    for (const element of document.querySelectorAll('[data-run-locked]')) {
      if (element.dataset.runLocked !== 'was-disabled') element.disabled = false;
      delete element.dataset.runLocked;
      element.closest('label, .field, .dropdown')?.removeAttribute('data-tooltip');
      if (element.title === 'Stop the app to change this') element.title = '';
    }
    return;
  }
  for (const input of document.querySelectorAll('#settings [name], #component-settings [name], #build-settings [name]')) {
    if (LIVE_SETTINGS.test(input.name) || input.name.startsWith('appSettings.')) continue;
    const owner = input.closest('label, .field, .dropdown');
    lock(input, owner);
    const dropdownButton = input.closest('.dropdown')?.querySelector('.dropdown-btn');
    if (dropdownButton) lock(dropdownButton, owner);
  }
  for (const button of document.querySelectorAll('#detail [data-choice]')) { lock(button, null); button.title = 'Stop the app to change this'; }
}

/** This app's Run waiting in the job queue, or null. */
const queuedRunJob = (p) => [...state.jobs.values()].find(job => ['run', 'preview-run'].includes(job.kind) && job.projectId === p.id && job.state === 'queued') ?? null;
/** The Run button while this app's Run waits in the queue: Queued, naming the job it waits for (Cancel is in its dialog and in Jobs). */
const queuedRunButton = (job) => `<button id="act-run" class="action-button primary" data-run-queued="${job.id}" disabled data-tooltip="${esc(queuedJobText(job))}">Queued</button>`;

/**
 * Starts an app on its saved Run settings, from every tab alike. Only how it is started (Dev server, hand timeline) is the
 * page's own.
 */
async function startProjectRun(p, handTimeline = false) {
  await platformFlow.settled(p.id);
  const { platform } = await runSettings.ensure(p.id);
  if (platform === 'headset') throw new Error('Running on a headset is not supported yet. Build a package instead.');
  // The Run tab's own platform and values, whichever tab this is started from.
  const run = presentProject(p.served ?? p, 'display'), flat = flatMode(run);
  const mode = p.canDev && (!p.entryExists || devMode(run)) ? 'dev' : 'built';
  if (platform === 'browser') {
    const token = crypto.randomUUID();
    return startManagedRun(p, mode, flat, async () => {
      const started = await withRunReceipt(p.id, (receipt) => api('POST', `${projectUrl(p.id)}/preview`, { receipt, mode, token }));
      sessionStorage.setItem(previewTokenKey(p), token);
      return started;
    });
  }
  return startManagedRun(p, mode, flat, () => withRunReceipt(p.id, (receipt) => api('POST', `${projectUrl(p.id)}/run`, {
    receipt, mode, ...(handTimeline === true ? { handTimeline: true } : {}),
    // From Build, the app shows the version Build shows for its own platform.
    ...(runPin(p.id)?.surface === 'build' ? { versionFrom: runPin(p.id).choice } : {}),
  })));
}

/** Whether a project is built for a WebXR headset (manifest `target`; unset = the host). */
const isHeadset = (m) => m?.target === 'webxr';
const isPackagedHeadset = (m) => isHeadset(m) && !!m.platform;
const headsetChoice = choice => choice?.startsWith('webxr:') && choice !== 'webxr:';
/**
 * A role selector: the providers the built host offers for the role (built-ins and plugins, from
 * `app-host --list-plugins`); the platform also lists the platforms a packager plugin packages for.
 * A name the project uses but the host lacks stays selectable (marked missing), so nothing is lost.
 */
// Collapsible sections (the Settings card and the Build tab's builds list): a header with an uppercase title and a
// chevron. Only the chevron toggles; the choice is remembered in this browser. The builds list folds away; Settings
// folds to its compact view, one section at a time under tabs on the header row.
const COLLAPSIBLE = { settings: { key: 'panel.appSettingsCollapsed', label: 'settings' }, builds: { key: 'panel.buildsCollapsed', label: 'builds' }, live: { key: 'panel.liveCollapsed', label: 'live' } };
const sectionCollapsed = (name) => { try { return localStorage.getItem(COLLAPSIBLE[name].key) === '1'; } catch { return false; } };
const settingsCollapsed = () => sectionCollapsed('settings');
/** A collapsible section's chevron button, for the content element `controls` names. */
const collapseButton = (name, controls) => {
  const collapsed = sectionCollapsed(name);
  return `<button type="button" class="xrb-icon-button card-collapse" data-collapse="${name}" aria-controls="${controls}" aria-expanded="${!collapsed}" aria-label="${collapsed ? 'Expand' : 'Collapse'} ${COLLAPSIBLE[name].label}" data-tooltip="${collapsed ? 'Expand' : 'Collapse'}"><span class="card-chevron" aria-hidden="true"></span></button>`;
};
document.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-collapse]');
  if (!button) return;
  const name = button.dataset.collapse;
  const next = !sectionCollapsed(name);
  try { localStorage.setItem(COLLAPSIBLE[name].key, next ? '1' : '0'); } catch { /* storage unavailable: this view only */ }
  animateDetailHeights(() => {
    const section = button.closest('[data-collapsible]');
    section.toggleAttribute('data-collapsed', next);
    if (section.dataset.collapseMode === 'tabs') applySettingsView(section);
    else document.getElementById(button.getAttribute('aria-controls')).hidden = next;
    button.setAttribute('aria-expanded', String(!next));
    button.setAttribute('aria-label', `${next ? 'Expand' : 'Collapse'} ${COLLAPSIBLE[name].label}`);
    button.dataset.tooltip = next ? 'Expand' : 'Collapse';
  });
});
// A dropdown's summary chips (the RUN values, the Hands readiness) stay on one line beside it, centred on it. When they do
// not all fit, as many as fit show whole, then a '…' chip whose tooltip (hover or keyboard focus) shows every label as the
// same chips, in order; if not even one fits, only '…'. Refitted whenever the line's width or a chip changes (zoom, resize, a hidden
// Settings tab shown again, a readiness label updated).
const MORE_CHIP = 'status-chips-more';
const moreChipHtml = () => `<span class="state neutral ${MORE_CHIP}" tabindex="0" aria-label="All values" hidden>…</span>`;
const chipFitting = new ResizeObserver((entries) => { for (const line of new Set(entries.map((entry) => entry.target.closest('.status-chips')))) if (line) fitChips(line); });
const chipChanges = new MutationObserver((records) => {
  for (const line of new Set(records.filter((record) => !record.target.classList?.contains(MORE_CHIP)).map((record) => (record.target.nodeType === 1 ? record.target : record.target.parentElement)?.closest('.status-chips')))) if (line) fitChips(line);
});
function fitChips(line) {
  if (!line.isConnected || !line.clientWidth) return;  // a hidden section measures nothing: fitted when it shows again
  const more = line.querySelector(`:scope > .${MORE_CHIP}`), chips = [...line.querySelectorAll(':scope > .state')].filter((chip) => chip !== more && !chip.hidden);
  for (const chip of chips) chip.classList.remove('is-overflow');
  if (!more) return;
  more.hidden = true;
  const fits = () => line.scrollWidth <= line.clientWidth + 0.5;
  if (fits()) { more.removeAttribute('data-tooltip'); more.removeAttribute('data-tooltip-chips'); return; }
  more.hidden = false;
  // The tooltip shows every label as the row's own chips (same class, so the same style), in order; the text is its description.
  const shown = chips.filter((chip) => chip.textContent.trim());
  more.dataset.tooltip = shown.map((chip) => chip.textContent.trim()).join('\n');
  more.dataset.tooltipChips = JSON.stringify(shown.map((chip) => ({ label: chip.textContent.trim(), className: chip.className })));
  for (let i = chips.length - 1; i >= 0 && !fits(); i--) chips[i].classList.add('is-overflow');
}
function watchStatusFields(root) {
  // The Settings card is rendered anew each time: its earlier lines are gone.
  chipFitting.disconnect(); chipChanges.disconnect();
  for (const line of root.querySelectorAll('.status-chips')) {
    chipFitting.observe(line);
    for (const chip of line.querySelectorAll(':scope > .state')) chipFitting.observe(chip);
    chipChanges.observe(line, { subtree: true, characterData: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    fitChips(line);
  }
}
const SETTINGS_TAB_KEY = 'panel.appSettingsTab';
/**
 * Settings' compact view: each section the card holds becomes a tab on the header row (built from the sections
 * present, labelled by their own headings), and only the selected section shows. Expanded, every section stacks.
 */
function mountSettingsTabs(card) {
  const heading = card.querySelector(':scope > .settings-owner-heading');
  heading.querySelector('.settings-section-tabs')?.remove();
  const list = document.createElement('div');
  list.className = 'xrb-tabs settings-section-tabs';
  list.setAttribute('role', 'tablist'); list.setAttribute('aria-label', 'Settings sections'); list.dataset.xrbTabsId = 'settings-sections';
  const sections = [...card.querySelectorAll('#component-settings > .component-settings-group')];
  for (const section of sections) {
    const key = section.dataset.settingsKey, label = section.querySelector(':scope > h2, :scope > .component-settings-heading > h2')?.textContent.trim() || key;
    const tab = document.createElement('button');
    tab.type = 'button'; tab.className = 'xrb-tab'; tab.id = `settings-tab-${key}`; tab.dataset.tab = key;
    tab.setAttribute('role', 'tab'); tab.textContent = label;
    section.id = `settings-section-${key}`; section.dataset.settingsSection = key;
    tab.setAttribute('aria-controls', section.id);
    // APP stays last, after a divider that is no tab: it is never dragged, nor a place to drop.
    if (key === 'app') { tab.dataset.xrbTabPinned = ''; list.append(Object.assign(document.createElement('span'), { className: 'settings-tabs-divider' })); list.lastChild.setAttribute('aria-hidden', 'true'); }
    list.append(tab);
  }
  heading.insertBefore(list, heading.querySelector('.run-presets-menu, [data-run-presets], [data-collapse]'));
  // The tabs take their saved order (tab-reorder.js: one order for every app, in this browser) before anything shows; an
  // order saved by an earlier version is read as today's sections.
  applyTabOrder(list, settingsSectionOrder());
  orderSettingsSections(card);
  applySettingsView(card);
  watchStatusFields(card);
  // The dots follow the sections' status badges as they change, without a re-render.
  new MutationObserver(() => syncSettingsTabDots(card)).observe(card.querySelector('#component-settings'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] });
}
/** The saved order of Settings' movable sections, read in today's terms (and saved so) whatever version saved it. */
function settingsSectionOrder() {
  const key = `xrb.tabOrder.${location.pathname}|Settings sections`;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { /* unreadable: the default order */ }
  const order = settingsOrder(saved);
  if (JSON.stringify(order) !== JSON.stringify(saved)) try { localStorage.setItem(key, JSON.stringify(order)); } catch { /* this view only */ }
  return order;
}
/**
 * One order for both views: the stacked sections follow the tabs' order, so dragging a tab moves its section too. The
 * first section has no top divider and every other one has it. A section the app does not show is not rendered, so it
 * drops out of both.
 */
function orderSettingsSections(card) {
  const list = card.querySelector('.settings-section-tabs');
  const sections = [...list.querySelectorAll('[role="tab"]')].map(tab => document.getElementById(tab.getAttribute('aria-controls'))).filter(Boolean);
  if (!sections.length) return;
  // Re-inserted as one run where the first section stood; anything else in the pane keeps its place.
  const pane = sections[0].parentElement, current = [...pane.children].filter(child => sections.includes(child));
  let at = current[0].previousSibling;
  for (const section of sections) { pane.insertBefore(section, at ? at.nextSibling : pane.firstChild); at = section; }
  sections.forEach((section, index) => section.classList.toggle('xrb-section-divider', index > 0));
}
document.addEventListener('xrb-tabs-reordered', (event) => {
  const card = event.target.closest?.('.component-settings-card');
  if (card && event.target.matches('.settings-section-tabs')) orderSettingsSections(card);
});
/** Shows Settings expanded (every section) or compact (the tabs, and the remembered tab's section alone). */
function applySettingsView(card) {
  const compact = card.hasAttribute('data-collapsed');
  const list = card.querySelector('.settings-section-tabs'), tabs = [...list.querySelectorAll('[role="tab"]')];
  let stored = null; try { stored = localStorage.getItem(SETTINGS_TAB_KEY); } catch { /* storage unavailable */ }
  // A feature that disappears must not leave a remembered hidden selection that returns on the next redraw. RUN's place is
  // GENERAL's now, and a library or controller tab is inside APP.
  const migrated = stored === 'run' ? 'general' : stored?.startsWith('library:') || ['left', 'right', 'controllers'].includes(stored) ? 'app' : undefined;
  const selection = settingsTabSelection(tabs.map(tab => tab.dataset.tab), migrated ?? stored);
  const current = tabs.find(tab => tab.dataset.tab === selection.active);
  const remember = selection.remember ?? (migrated && selection.active);
  if (remember) try { localStorage.setItem(SETTINGS_TAB_KEY, remember); } catch { /* storage unavailable */ }
  list.hidden = !compact;
  // Compact, the tabs take the title's place on the header row; the title still names the card for assistive tech.
  card.querySelector('#component-settings-title').classList.toggle('xrb-visually-hidden', compact);
  for (const tab of tabs) {
    const section = document.getElementById(tab.getAttribute('aria-controls')), active = tab === current;
    tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1;
    section.hidden = compact && !active;
    if (compact) { section.setAttribute('role', 'tabpanel'); section.setAttribute('aria-labelledby', tab.id); }
    else { section.removeAttribute('role'); section.removeAttribute('aria-labelledby'); }
  }
  syncSettingsTabDots(card);
}
/** A section that needs attention (its Hands preset needs prerequisites or failed) marks its tab with the tab dot. */
function syncSettingsTabDots(card = document.querySelector('.component-settings-card')) {
  for (const tab of card?.querySelectorAll('.settings-section-tabs [role="tab"]') ?? []) {
    const section = document.getElementById(tab.getAttribute('aria-controls'));
    const needs = [...section?.querySelectorAll('.state:not([hidden])') ?? []].some(badge => badge.classList.contains('err') || badge.textContent.trim() === 'Prerequisite');
    setTabDot(tab, needs ? 'warning' : null, 'Needs attention');
  }
}
const selectSettingsTab = (tab) => {
  try { localStorage.setItem(SETTINGS_TAB_KEY, tab.dataset.tab); } catch { /* storage unavailable: this view only */ }
  applySettingsView(tab.closest('.component-settings-card'));
};
document.addEventListener('click', (event) => {
  const tab = event.target.closest?.('.settings-section-tabs [role="tab"]');
  if (tab) selectSettingsTab(tab);
});
document.addEventListener('keydown', (event) => {
  const tab = event.target.closest?.('.settings-section-tabs [role="tab"]');
  if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')], index = tabs.indexOf(tab);
  event.preventDefault();
  // Alt+Left/Right moves a movable section among the others; APP keeps its place.
  if (event.altKey) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { const movable = tabs.filter(item => !item.hasAttribute('data-xrb-tab-pinned')); moveTab(tab, movable.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : -1)); tab.focus(); }
    return;
  }
  const next = tabs[event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
  selectSettingsTab(next); next.focus();
});
/**
 * Hands adjustments in a dialog: the Hands module's Transform and Display editor, on this app's preset (or, while the
 * app runs, on the running copy, so changes show at once). Edits autosave exactly as on the Hands page.
 */
/** Switch the app to a saved Hands preset, or with id 'default' (the base settings) to the Custom values: `custom`. */
/** Chooses a Headset app's controller schema through its hidden Settings input, using the normal save path. */
onControllerMappingsLoaded(() => { if (selected()?.manifest) renderDetail(true); });
// The apps using a schema: Headset and Browser apps (WebXR) whose effective choice names it; unset means Default.
setControllerMappingUsage((id) => allProjects().filter((p) => p.manifest?.kind === 'app' && isHeadset(p.manifest) && (p.manifest.controllerMapping ?? 'default') === id).length);
async function selectControllerSchema(p, id) {
  const input = document.querySelector(`[data-controller-settings="${CSS.escape(p.id)}"] [name="controllerMapping"]`);
  if (!input || input.value === id) return;
  input.value = id;
  const form = new FormData();
  form.set('controllerMapping', id);
  await saveSettings(p, form, 'controllerMapping');
}
/** The app's Hands preset. Only a preset of the Hands list can be chosen: Custom values are saved as a preset first. */
async function saveAppHandPreset(projectId, presetId, name = '') {
  return saveRunChoice(projectId, () => runSettings.edit(projectId, (view) => runGroupValues(view.values, 'hands', { presetId })), { name });
}
async function openHandsAdjust(presetId, presetName) {
  // The same rule as the Hands page: an edit here never changes a saved preset. The first one copies the app's preset
  // into Custom values, shown here; the app uses them once Save preset… in this dialog's presets menu made them a preset.
  const projectId = selected()?.id;
  if (!document.querySelector('link[data-hands-css]')) {
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = '/hands.css'; link.dataset.handsCss = ''; document.head.append(link);
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'xrb-dialog hands-adjust-dialog';
  dialog.setAttribute('aria-labelledby', 'hands-adjust-title');
  dialog.innerHTML = `<div class="xrb-dialog-header hands-adjust-header"><span class="hands-adjust-icon" aria-hidden="true">${managerIcon(state.managedPlugins?.find((p) => p.id === 'bundled:input-hands') ?? { glyph: '👋' })}</span><div class="hands-adjust-heading"><h3 id="hands-adjust-title">Hands</h3><p class="muted" data-hands-adjust-preset>${esc(presetId === 'default' ? 'Custom' : presetName)}</p></div><span class="xrb-dialog-presets hands-adjust-presets"></span><button type="button" class="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" data-app-icon="close"></button></div><div class="hands-adjust-body is-loading"><div id="hands-adjust-root"></div><span class="xrb-spinner xrb-spinner-accent hands-adjust-spinner" role="status" aria-label="Loading"></span></div>`;
  document.body.append(dialog);
  installIcons(dialog);
  // The body stays hidden until its tabs stand in their saved order with the first one selected: no flash of the
  // default tab first.
  const body = dialog.querySelector('.hands-adjust-body');
  body.style.visibility = 'hidden';
  dialog.tabIndex = -1; dialog.showModal(); dialog.focus();
  let editor = null, mesh = null, presetsMenu = null, following = false;
  const close = () => { editor?.dispose(); mesh?.dispose(); presetsMenu?.dispose(); dialog.remove(); };
  dialog.querySelector('.xrb-dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', close, { once: true });
  const [{ mountHandAdjustments }, { handsRuntimeRequests }, { mountHandLayers }, { applyTabOrder }] = await Promise.all([import('./hands-adjustments.js'), import('./hands-runtime-target.js'), import('./hands-layers.js'), import('./tab-reorder.js')]);
  const send = async (method, body, endpoint) => {
    // `x-xrb-preset-app`: an edit here lands in this app's own Custom values, never in a saved preset, another app's
    // values or the workspace's Custom values.
    const response = await fetch(endpoint, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json', 'x-xrb-preset-edit': 'custom', 'x-xrb-preset-app': encodeURIComponent(projectId) }, body: JSON.stringify(body) } : {}) });
    const data = await response.json(); if (!response.ok) { const error = new Error(data.error ?? 'Hands request failed'); error.status = response.status; throw error; }
    // The server moved this edit to the app's own Custom values: every tab of this dialog reloads them.
    if (method !== 'GET' && typeof data?.presetId === 'string' && data.presetId !== presetId && !projectRunning(selected())) { const custom = data.presetId; queueMicrotask(() => void followCustom(custom)); }
    return data;
  };
  const request = handsRuntimeRequests(send);
  // While its app runs, the running copy (the runtime target) is edited; otherwise the app's own preset.
  const load = id => id ? send('GET', null, `/api/hands?presetId=${encodeURIComponent(id)}`) : projectRunning(selected()) ? request('GET', null, '/api/hands') : send('GET', null, `/api/hands?presetId=${encodeURIComponent(presetId)}`);
  let queue = Promise.resolve();
  if (!dialog.isConnected) return;
  async function usePreset(id, name, { save = true } = {}) {
    // The dialog shows the chosen values at once; the app's choice saves alongside.
    const saving = save ? saveAppHandPreset(projectId, id) : null;
    presetId = id;
    dialog.querySelector('[data-hands-adjust-preset]').textContent = id === 'default' ? 'Custom' : name ?? presetName;
    const [adjust, layer, filters] = await Promise.all([load(id), meshLoad(id), correctionLoad(id)]);
    editor?.refresh(adjust, { discard: true }); mesh?.mesh.refresh?.(layer, { discard: true }); mesh?.correction.refresh?.(filters, { discard: true });
    presetsMenu?.refresh();
    await saving;
  }
  async function followCustom(custom) {
    if (following || !dialog.isConnected) return;
    following = true;
    try { await queue.catch(() => {}); await usePreset(custom, 'Custom', { save: false }); } catch (error) { report(error); } finally { following = false; }
  }
  editor = mountHandAdjustments(dialog.querySelector('#hands-adjust-root'), {
    load,
    serialize: operation => (queue = queue.then(operation, operation)),
    apply: body => send('POST', body, '/api/hands/apply'),
  });
  // Layers: the Hands module's Layers tab as a third tab (same picker, cards, settings; saved and delivered the same way).
  // The tab keeps its `mesh` key, so a saved tab order still applies.
  const root = dialog.querySelector('#hands-adjust-root'), tabs = root.previousElementSibling;
  const geometryTab = tabs?.querySelector('[data-tab="geometry"]');
  if (!geometryTab) { body.style.visibility = ''; done(); return; }  // the editor always renders its tab strip
  const prefix = geometryTab.id.replace(/-tab-geometry$/, '');
  const tab = document.createElement('button');
  Object.assign(tab, { type: 'button', className: 'xrb-tab', id: `${prefix}-tab-mesh`, textContent: 'Layers', tabIndex: -1 });
  tab.setAttribute('role', 'tab'); tab.dataset.tab = 'mesh'; tab.setAttribute('aria-controls', `${prefix}-panel-mesh`); tab.setAttribute('aria-selected', 'false');
  tabs.querySelector('[data-tab="appearance"]').after(tab);
  const panel = document.createElement('section');
  Object.assign(panel, { id: `${prefix}-panel-mesh`, className: 'xrb-sidebar-section', hidden: true });
  panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id);
  panel.innerHTML = '<div class="hands-adjust-mesh xrb-stack"></div>';
  root.append(panel);
  // Opens on the first tab as the strip is ordered (tabs can be reordered by drag), not on the one first in markup.
  applyTabOrder(tabs);
  tabs.querySelector(':scope > [role="tab"]')?.click();
  body.style.visibility = '';
  // The tabs show at once, first one active; the preset's values fill in as they load.
  // Everything the tabs show loads at once; the content stays behind one spinner until all of it is in, so the
  // fields never fill in piece by piece.
  const done = () => body.classList.remove('is-loading');
  const meshLoad = id => id ? send('GET', null, `/api/hands/postprocessing?presetId=${encodeURIComponent(id)}`) : projectRunning(selected()) ? request('GET', null, '/api/hands/postprocessing') : send('GET', null, `/api/hands/postprocessing?presetId=${encodeURIComponent(presetId)}`);
  const firstMeshRequest = meshLoad(), firstMesh = firstMeshRequest.catch(() => null);
  let meshFirstUsed = false;
  let appearance = {}, first = null;
  try { const data = first = await load(); appearance = { ...data.appearanceDefaults, ...data.profile?.appearance }; editor.refresh(data, { discard: true }); }
  catch (error) { toast({ title: 'Hands', message: error.message, tone: 'err' }); dialog.close(); return; }
  // Filters read and write like hand meshes: the app's preset, or the running copy while the app runs.
  const correctionLoad = id => id ? send('GET', null, `/api/hands/correction?presetId=${encodeURIComponent(id)}`) : projectRunning(selected()) ? request('GET', null, '/api/hands/correction') : send('GET', null, `/api/hands/correction?presetId=${encodeURIComponent(presetId)}`);
  const serialize = operation => (queue = queue.then(operation, operation));
  let displayLayer = () => {};
  mesh = mountHandLayers(panel.firstElementChild, {
    // The Layers tab carries an amber dot while a layer waits for its prerequisites, seen from every other tab too.
    onNeedsSetup: needs => setTabDot(tab, needs ? 'warning' : null, 'Needs setup'),
    mesh: {
      // Its first read is the request already in flight.
      load: id => (!id && !meshFirstUsed ? (meshFirstUsed = true, firstMeshRequest) : meshLoad(id)),
      save: body => send('PUT', body, '/api/hands/postprocessing'),
      retry: body => send('POST', body, '/api/hands/postprocessing/retry'),
      serialize,
      // A layer added or removed here shows in the Display tab's row at once.
      onLayer: layer => displayLayer(layer),
    },
    correction: {
      load: correctionLoad,
      save: body => send('PUT', body, '/api/hands/correction'),
      retry: body => send('POST', body, '/api/hands/correction/retry'),
      serialize,
    },
  });
  // The same presets menu as the Hands page, for this app's preset: choosing one switches the app to it; Save preset…
  // stores the values shown (Custom, or the preset in use) into a preset. Workspace presets are locked while the app runs.
  { const { mountPresetMenu } = await import('./preset-menu.js');
    const presetApi = (method = 'GET', suffix = '', body) => send(method, body, `/api/hands/presets${suffix}`);
    const listed = async () => { const data = await presetApi(); return { presets: data.presets.filter((item) => item.id !== 'default'), revision: data.revision, selected: presetId }; };
    const slot = dialog.querySelector('.hands-adjust-presets');
    presetsMenu = mountPresetMenu(slot, { classPrefix: 'hands', noun: 'Hands', confirmDelete: true, onError: report, load: listed,
      mutate: async (operation, args, state) => {
        const revision = state.revision, name = (id) => state.presets.find((item) => item.id === id)?.name;
        if (operation === 'select') { await usePreset(args.id, name(args.id)); return listed(); }
        if (operation === 'reorder') { const order = state.presets.map((item) => item.id); order.splice(args.index, 0, ...order.splice(order.indexOf(args.id), 1)); await presetApi('PUT', '/order', { order: ['default', ...order], revision }); return listed(); }
        if (operation === 'rename') { await presetApi('PATCH', `/${args.id}`, { name: args.name, revision }); if (args.id === presetId) dialog.querySelector('[data-hands-adjust-preset]').textContent = args.name; return listed(); }
        if (operation === 'delete') {
          // Deleting the app's preset keeps its values here as Custom; the app's choice stays and shows as not available.
          const deleted = await presetApi('DELETE', `/${args.id}`, { revision, app: projectId, ...(args.id === presetId ? { keepValues: true } : {}) });
          if (args.id === presetId) await usePreset(deleted.kept ?? 'default', 'Custom', { save: false });
          return listed();
        }
        if (operation === 'save' && args.id) { await presetApi('PUT', `/${args.id}/values`, { from: presetId, revision, app: projectId }); await usePreset(args.id, name(args.id)); return listed(); }
        const added = await presetApi('POST', '', { name: args.name, from: operation === 'duplicate' ? args.id : presetId, revision, app: projectId });
        if (operation === 'save') await usePreset(added.created ?? added.selected, args.name);
        return listed();
      },
      // Reset edits the values like any other edit, so it lands in Custom too.
      reset: async () => { await Promise.all([editor, mesh?.mesh].filter((item) => item?.presetReady).map((item) => item.applyPreset(item.presetDefaults()))); },
    });
    if (projectRunning(selected())) { const button = slot.querySelector('[data-presets-button]'); button.disabled = true; button.dataset.tooltip = 'Locked while the app runs'; }
  }
  // The corrective skeleton's colour is the Hands view's own preference, kept per browser as on the Hands page.
  { const correctiveSwatch = panel.querySelector('#hands-correction-color');
    if (correctiveSwatch) {
      let color = '#facc15';
      try { color = localStorage.getItem('xrb.hands.correctiveColor') || color; } catch { /* storage unavailable */ }
      correctiveSwatch.style.backgroundColor = color;
      correctiveSwatch.addEventListener('click', () => openColorPopover(correctiveSwatch, { value: color,
        onInput: next => { correctiveSwatch.style.backgroundColor = color = next; },
        onClose: next => { correctiveSwatch.style.backgroundColor = color = next; try { localStorage.setItem('xrb.hands.correctiveColor', next); } catch { /* storage unavailable */ } } }));
    } }
  // The layer card's colour and brightness are the preset's mesh appearance: edit them through the adjustments form.
  const linearHex = rgb => '#' + rgb.map(v => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, '0')).join('');
  let meshColor = linearHex(appearance.meshColorLinear ?? [.807, .473, .305]), meshLight = appearance.meshBrightness ?? 1;
  const swatch = panel.querySelector('#hands-mesh-color'), number = panel.querySelector('#hands-mesh-brightness'), range = panel.querySelector('#hands-mesh-brightness-range');
  const field = key => root.querySelector(`[data-field="appearance.${key}"]`);
  const commitMesh = commit => {
    const colorField = field('meshColorLinear'), lightField = field('meshBrightness'); if (!colorField || !lightField) return;
    colorField.value = meshColor; lightField.value = String(meshLight);
    for (const f of [colorField, lightField]) { f.dispatchEvent(new Event('input', { bubbles: true })); if (commit) f.dispatchEvent(new Event('change', { bubbles: true })); }
  };
  const show = () => { if (swatch) swatch.style.backgroundColor = meshColor; if (number) number.value = String(meshLight); if (range) range.value = String(meshLight); };
  const light = (value, commit) => { const next = Number.parseFloat(value); if (!Number.isFinite(next)) return; meshLight = Math.min(2, Math.max(0, next)); show(); commitMesh(commit); };
  range?.addEventListener('input', () => light(range.value, false)); range?.addEventListener('change', () => light(range.value, true));
  number?.addEventListener('input', () => light(number.value, false)); number?.addEventListener('change', () => light(number.value, true));
  swatch?.addEventListener('click', () => openColorPopover(swatch, { value: meshColor,
    onInput: color => { meshColor = color; show(); commitMesh(false); }, onClose: color => { meshColor = color; show(); commitMesh(true); } }));
  installNumberSteppers(panel); show();
  // Display tab: the same Display row as the Hands page (skeleton by provider name, mesh by layer name). While the app
  // runs it switches what the app draws; otherwise it is the Hands view preference shared with the Hands page.
  const appearancePanel = root.querySelector('[id$="-panel-appearance"]');
  if (appearancePanel) {
    const field = document.createElement('div'); field.className = 'xrb-field-label';
    field.innerHTML = '<div class="hands-display-toggles" role="group" aria-label="Display" data-hands-adjust-display></div>';  // the tab is named Display
    appearancePanel.prepend(field);
    const row = field.querySelector('[data-hands-adjust-display]');
    let hands = null, layer = null;
    const stored = () => { try { const v = JSON.parse(localStorage.getItem('xrb.hands.display') ?? 'null'); return Array.isArray(v) ? v : ['skeleton', 'mesh']; } catch { return ['skeleton', 'mesh']; } };
    const current = () => hands?.runtime && hands.drawing ? ['skeleton', 'mesh'].filter(k => hands.drawing[k]) : stored();
    const render = () => {
      const value = current(), providerKey = hands?.selected ? `${hands.selected.owner}/${hands.selected.id}` : '';
      const skeleton = hands?.providers?.find(p => `${p.owner}/${p.id}` === providerKey)?.label ?? 'Skeleton';
      const choices = [['skeleton', skeleton, true, skeleton], ...(layer ? [['mesh', layer.short, layer.ready, layer.label]] : [])];
      row.replaceChildren(...choices.map(([choice, label, ready, full]) => {
        const toggle = document.createElement('label'); toggle.className = 'toggle';
        if (!ready) toggle.dataset.tooltip = `Install ${full}'s prerequisites in the Layers tab first`;
        const box = document.createElement('input'); box.type = 'checkbox'; box.checked = ready && value.includes(choice); box.disabled = !ready;
        box.addEventListener('change', action(async () => {
          const next = current().filter(item => item !== choice); if (box.checked) next.push(choice);
          const drawing = { skeleton: next.includes('skeleton'), mesh: next.includes('mesh') };
          if (hands?.runtime) { const result = await send('POST', { presetId: hands.presetId, drawing }, '/api/hands/drawing'); hands = { ...hands, ...result, drawing: result.drawing ?? drawing }; }
          else { try { localStorage.setItem('xrb.hands.display', JSON.stringify(next)); } catch { /* storage unavailable */ } }
          render();
        }));
        toggle.append(box, ` ${label}`);
        return toggle;
      }));
      // The skeleton's options apply only while it is displayed.
      const group = root.querySelector('[data-skeleton-group]');
      if (group) { const on = value.includes('skeleton'); group.toggleAttribute('inert', !on); group.classList.toggle('is-disabled', !on); }
    };
    try {
      [hands, layer] = await Promise.all([first, firstMesh.then(snapshot => {
        const selected = snapshot?.choice?.enabled === false ? null : snapshot?.choice?.selected;
        const plugin = selected && snapshot.plugins?.find(p => p.owner === selected.owner && p.id === selected.id);
        return plugin ? { label: plugin.label, short: plugin.label.replace(/\s*hand\s+mesh$/i, '').trim() || plugin.label, ready: !(plugin.setup && (plugin.needsSetup || plugin.setupNeeded)) } : null;
      })]);
    } catch { /* the row still offers the skeleton */ }
    render();
    displayLayer = next => {
      const shown = next ? { label: next.label, short: next.label.replace(/\s*hand\s+mesh$/i, '').trim() || next.label, ready: next.ready } : null;
      if (JSON.stringify(shown) === JSON.stringify(layer)) return;
      layer = shown; render();
    };
  }
  done();
}
document.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-hands-adjust]');
  if (!button || button.disabled) return;
  const select = document.querySelector('[name="handPreset"]')?.closest('.dropdown');
  const labels = (() => { try { return JSON.parse(select?.dataset.labels ?? '{}'); } catch { return {}; } })();
  void openHandsAdjust(button.dataset.handsAdjust, labels[button.dataset.handsAdjust] ?? 'Preset');
});

const appInputs = m => logicalInputNames(m.inputs ?? ['mouse', 'keyboard', ...(m.input && m.input !== 'none' ? [m.input] : [])]);

const handPresetStatus = new Map();
function currentHandPresetBadge(id, projectId) {
  const value = handPresetStatus.get(id)?.value, run = state.run, live = value?.live;
  const matches = live && (run?.phase === 'running' || run?.phase === 'stopping') && run.projectId === projectId && run.handPresetId === id && run.capture?.epoch === live.runEpoch;
  return handPresetBadge(matches ? live.readiness : value?.readiness, run, projectId, id);
}
function readHandPresetStatus(snapshot) {
  const live = snapshot.liveMesh;
  return {
    readiness: handPresetReadiness(live ? { ...snapshot, running: false, delivery: null } : snapshot),
    live: live && { runEpoch: live.runEpoch, readiness: handPresetReadiness({ ...snapshot, ...live, problem: null }) },
    packageSupport: snapshot.packageSupport ?? null,
  };
}
const presetStatusHtml = (id, projectId) => {
  const status = currentHandPresetBadge(id, projectId);
  return `<span class="state ${status?.tone ?? 'neutral'}" data-hands-preset-status="${esc(id)}" data-hands-project="${esc(projectId)}" ${status?.label ? `data-tooltip="${esc(status.tip)}"` : 'hidden'}>${esc(status?.label ?? '')}</span>`;
};
function syncHandPresetBadges(id) {
  for (const badge of document.querySelectorAll('[data-hands-preset-status]')) {
    const presetId = badge.dataset.handsPresetStatus;
    if (id !== undefined && presetId !== id) continue;
    const status = currentHandPresetBadge(presetId, badge.dataset.handsProject);
    const text = status?.label ?? '';
    if (badge.textContent !== text) badge.textContent = text;
    if (badge.hidden !== !text) badge.hidden = !text;
    const classes = `state ${status?.tone ?? 'neutral'}${badge.classList.contains('is-overflow') ? ' is-overflow' : ''}`;
    if (badge.className !== classes) badge.className = classes;
    if (status?.tip && badge.dataset.tooltip !== status.tip) badge.dataset.tooltip = status.tip;
  }
}
/** Reads a preset's readiness at most every few seconds; renders reuse the last value so the badge never flickers. */
function refreshHandPresetStatus(id) {
  const entry = handPresetStatus.get(id);
  if (!id || entry?.pending || entry && Date.now() - entry.at < 1500) return;
  const request = { ...entry, pending: true };
  handPresetStatus.set(id, request);
  void api('GET', `/api/hands/postprocessing?presetId=${encodeURIComponent(id)}`).then(readHandPresetStatus, () => ({ ...entry?.value, packageSupport: null })).then(value => {
    if (handPresetStatus.get(id) !== request) return;
    handPresetStatus.set(id, { value, at: Date.now(), pending: false });
    syncHandPresetBadges(id);
    const p = selected();
    if (JSON.stringify(value.packageSupport) !== JSON.stringify(entry?.value?.packageSupport) && p?.manifest && projectSurface(p) === 'build' && appHandPresetId(p, p.manifest) === id) renderDetail(true);
  });
}

// Refresh preset and mesh diagnostics while visible. Native tracking updates separately from the live run stream.
setInterval(() => {
  if (document.hidden) return;
  for (const badge of document.querySelectorAll('[data-hands-preset-status]')) refreshHandPresetStatus(badge.dataset.handsPresetStatus);
  const p = selected();
  if (p?.manifest && projectSurface(p) === 'build' && appInputs(p.manifest).includes('hand') && !isHeadset(p.manifest)) refreshHandPresetStatus(appHandPresetId(p, p.manifest));
}, 2000);

/** The Hands preset whose facts Settings shows: the app's own while it exists, else the first named one, else Default. */
function appHandPresetId(p, m) {
  const presets = (p.handPresets ?? []).filter(preset => preset.id !== 'default');
  return presets.some(preset => preset.id === m.handPreset) ? m.handPreset : presets[0]?.id ?? 'default';
}
/** Whether Hand input runs on the app's platform: the server's shared per-platform answer for the app's preset. */
function appHandAvailability(p, m) {
  const platform = isHeadset(m) ? 'webxr' : 'native';
  const answer = state.plugins?.handAvailability?.[appHandPresetId(p, m)]?.[platform];
  return { platform, available: !!answer?.available, mismatch: !!answer?.mismatch, reason: answer?.reason ?? '' };
}

/**
 * Whether Hands is an input of the app's platform at all: not where the preset's hands do not run on it (Browser with a
 * native-only preset). A preset that only needs setting up (a provider to choose) keeps its section, where that is done.
 */
const handsRunOnPlatform = (p, m) => !state.pluginsLoaded || !appHandAvailability(p, m).mismatch;
/** Hands is offered only where it runs: elsewhere it is not listed at all, and a saved choice stays for the platform that runs it. */
const handsOffered = (p, m) => !state.pluginsLoaded || appHandAvailability(p, m).available;
/** The inputs the platform's Input field shows: a saved Hands choice the platform cannot run is not one of them. */
const offeredInputs = (p, m) => { const offered = handsOffered(p, m); return appInputs(m).filter(v => offered || v !== 'hand'); };
const platformSlotMapping = () => pluginsView()?.platformSlotMapping ?? PLATFORM_SLOT_MAPPING;
let platformWidthWatch = null;
function syncPlatformSlotWidths() {
  const p = selected(), group = document.querySelector('#settings .platform-options');
  if (!p?.manifest || !group) return;
  const labels = Object.assign({}, ...['display', 'build'].map(surface => platformChoices(p.manifest, pluginsView(), surface).labels));
  sizePairedPlatformSlots(group, platformSlotMapping(), Object.fromEntries(Object.entries(labels).map(([id, label]) => [id, String(label).replace(/ \(unavailable\)$/, '')])));
}
/** Change presentation order in place, keeping the same buttons, selection, handlers and focus. */
function syncPlatformOrderDOM() {
  const group = document.querySelector('#settings .platform-options'), p = selected();
  if (!group || !p?.manifest) return;
  const buttons = [...group.querySelectorAll('button[data-choice]')], focused = document.activeElement;
  const byChoice = new Map(buttons.map(button => [button.dataset.choice, button]));
  const defaults = [...new Set([...choicesForSurface(p, projectSurface(p)), ...byChoice.keys()])];
  const wanted = orderedPlatforms(defaults, projectSurface(p)).filter(choice => byChoice.has(choice));
  if (buttons.every((button, index) => button.dataset.choice === wanted[index])) return;
  for (const choice of wanted) group.append(byChoice.get(choice));
  if (group.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
}
/** Native platform drag visuals, shared horizontal geometry, and an immediate anywhere drop. */
function wirePlatformDrag(group) {
  let dragged = null, dragSurface = null;
  const buttons = () => [...group.querySelectorAll('button[data-choice]')];
  const clear = () => group.querySelectorAll('.drop-before,.drop-after').forEach(button => button.classList.remove('drop-before', 'drop-after'));
  const resolveGroup = () => {
    if (group.isConnected) return true;
    const p = selected();
    if (!p?.manifest || platformOrderSurface(projectSurface(p)) !== dragSurface) return false;
    const next = document.querySelector('#settings .platform-options');
    const replacement = [...(next?.querySelectorAll('button[data-choice]') ?? [])].find(button => button.dataset.choice === dragged?.dataset.choice);
    if (!replacement) return false;
    dragged.classList.remove('dragging'); clear(); group = next; dragged = replacement; dragged.classList.add('dragging');
    return true;
  };
  const end = () => {
    dragged?.classList.remove('dragging'); dragged = null; dragSurface = null; clear();
    document.removeEventListener('dragenter', enter, true); document.removeEventListener('dragover', over, true);
    document.removeEventListener('drop', drop, true); document.removeEventListener('dragend', end, true);
    document.removeEventListener('keydown', cancel, true); window.removeEventListener('blur', end);
  };
  const enter = event => { if (dragged) { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'; } };
  const over = event => {
    if (!dragged) return;
    if (!resolveGroup()) { end(); return; }
    enter(event); clear();
    const slot = horizontalDropSlot(buttons(), event.clientX);
    if (slot && !unchangedHorizontalDrop(buttons(), dragged, slot)) slot.tab.classList.add(`drop-${slot.where}`);
  };
  const drop = event => {
    if (!dragged) return;
    event.preventDefault(); event.stopPropagation();
    if (!resolveGroup()) { end(); return; }
    const from = dragged, surface = dragSurface, items = buttons(), slot = horizontalDropSlot(items, event.clientX);
    const changed = group.isConnected && slot && !unchangedHorizontalDrop(items, from, slot);
    const focused = document.activeElement;
    if (changed) group.insertBefore(from, slot.where === 'before' ? slot.tab : slot.tab.nextSibling);
    end(); // Clear immediately, even before the native dragend and before a pending save can resolve.
    if (!changed) return;
    if (group.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
    const order = buttons().map(button => button.dataset.choice);
    platformFlow.reorder({ type: 'order-drop', slots: platformSlotsAfterDrop(state.layout, order, surface, platformSlotMapping()) });
  };
  const cancel = event => { if (event.key === 'Escape') end(); };
  for (const button of buttons()) {
    button.addEventListener('dragstart', event => {
      dragSurface = platformOrderSurface(projectSurface(selected()));
      if (!platformSlotFor(button.dataset.choice, dragSurface, platformSlotMapping())) { event.preventDefault(); dragSurface = null; return; }
      dragged = button;
      event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', button.dataset.choice);
      requestAnimationFrame(() => { if (dragged === button) button.classList.add('dragging'); });
      document.addEventListener('dragenter', enter, true); document.addEventListener('dragover', over, true);
      document.addEventListener('drop', drop, true); document.addEventListener('dragend', end, true);
      document.addEventListener('keydown', cancel, true); window.addEventListener('blur', end);
    });
    button.addEventListener('dragend', end);
  }
}

/** Platform choices in the workspace's saved tab order (xrb-panel.json); new ones keep their place after them. */
function orderedPlatforms(options, surface) {
  return orderedPlatformChoices(options, state.layout, surface, platformSlotMapping());
}

function platformField(m, surface) {
  const { options: choices, labels, selected, warning } = platformChoices(m, pluginsView(), surface);
  // An unavailable chosen platform stays in place as a disabled tab (its reason is the tooltip), never a separate message.
  const unavailable = warning && !choices.includes(selected) ? selected : null;
  const options = orderedPlatforms(unavailable ? [...choices, selected] : choices, surface);
  const tabLabel = (value) => String(labels[value] ?? value).replace(/ \(unavailable\)$/, '');
  // Titled like the fields beside it (Display, Package title): the tabs are the surface's Platform choice.
  return `<div class="platform-switch xrb-field-label">
    <span class="platform-title">Platform</span>
    <input type="hidden" name="platform-choice" value="${esc(selected)}">
    <div class="platform-options xrb-segmented" role="group" aria-label="Platform">${options.map((value) => `<button type="button" data-choice="${esc(value)}" draggable="true"
      aria-pressed="${value === selected}" ${warning && value === selected ? `disabled data-tooltip="${esc(warning)}"` : ''}>${esc(tabLabel(value))}</button>`).join('')}</div>
  </div>`;
}

/** The identity fields the platform's packager declares (version excepted: it sits next to Build package). */
function identityFields(p, titleOnly = false) {
  const pk = p.packaging, m = p.manifest;
  if (!pk?.available) return '';
  const id = m.plugins?.[pk.platform] ?? {};
  return pk.fields.filter((f) => f.kind !== 'version' && (f.key === 'title') === titleOnly
    && !f.hidden).map((f) => {
    const fixed = f.fixed && id.lastPackaged;
    const label = f.key === 'title' ? 'Package title' : f.label;
    // The saved package title, as packaging uses it; the app name until one is set.
    return field(label, `plugins.${pk.platform}.${f.key}`, f.key === 'title' ? (id.title || m.name) : (id[f.key] ?? ''), {
      readonly: fixed, title: fixed ? `${label} is fixed after the first package` : (f.hint ?? ''),
    });
  }).join('');
}

/**
 * Package build, through the packager plugin of the project's platform. Without one (no plugin for the
 * platform, or a standalone app) the package action is omitted.
 */
function publisherDisplayName(item) {
  // An unconfigured destination has only a placeholder origin: name it and say what is missing instead.
  if (item.configured === false) return `${item.label ?? item.name} (not configured)`;
  try { return new URL(item.origin).hostname || item.label || item.name; }
  catch { return item.label ?? item.name; }
}

const PUBLICATION_EFFECT_MS = 180;
const publicationKey = (projectId, publisher) => `${projectId}\n${publisher}`;
function activePublicationJob(projectId) {
  return [...state.jobs.values()].filter((job) => job.kind === 'publication' && job.projectId === projectId
    && (job.state === 'queued' || job.state === 'running'))
    .sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running') || a.id - b.id)[0] ?? null;
}
function effectivePublicationStatus(p, publisher, status) {
  const key = publicationKey(p.id, publisher);
  const override = state.publicationOverrides.get(key);
  if (!override) return status;
  if (status?.state === override.status.state) {
    state.publicationOverrides.delete(key);
    return status;
  }
  if (Date.now() >= override.expiresMs) {
    state.publicationOverrides.delete(key);
    return status;
  }
  return override.status;
}
function publicationEffect(p, publisher) {
  const effect = state.publicationEffects.get(publicationKey(p.id, publisher));
  return effect && effect.untilMs > Date.now() ? effect : null;
}
/** Accessible names of running publication operations; explicit so Update and Make live never read as Publish. */
// Publish covers new versions (publish, update); making an existing version live again reads Activate.
const OPERATION_LABELS = { publish: 'Publishing…', update: 'Publishing…', activate: 'Activating…', 'delete-release': 'Deleting…', unpublish: 'Unpublishing…' };
const ACTION_LABELS = { publish: 'Publish', update: 'Publish', activate: 'Activate', 'delete-release': 'Delete', unpublish: 'Unpublish' };

/** Before a new version goes out, say what is built, where it goes and what it replaces. Legacy publishers skip this. */
async function confirmNewVersion(p, request) {
  const releases = releasesOf(p);
  if (!releases) return true;
  const publisher = p.manifest?.publication?.publisher ?? '';
  const status = effectivePublicationStatus(p, publisher, p.publicationDestinations?.[publisher]?.status ?? p.publication?.status);
  const destination = status?.deployedUrl ?? status?.selectedUrl ?? '';
  // The title carries the version; the sentence says what happens and where, the address on its own line.
  return !!(await ask({ title: `Publish ${request.version} version?`, message: `${p.manifest.name} will be built from your current source at`, address: destination, ok: 'Publish' }));
}
/**
 * Publish, Update and Retry: the typed Next version is saved first, the release list is read afresh, then the question.
 * So a person meets "the release list changed" only when something else really changed it in between.
 */
/**
 * The app as the publisher holds it now: its pending settings are saved, its status and release list are read afresh, and
 * the projects are reloaded. Every release decision (Publish, Activate, Delete) is asked about on this, never on what the
 * page showed before, so a list that changed meanwhile (another publish, an unpublish) is not refused as stale.
 */
async function freshProject(p) {
  while (settingsWriter.entry(p.id)?.running) await settingsWriter.entry(p.id).running;
  await api('POST', `${projectUrl(p.id)}/publication-refresh`, {}).catch(() => {});
  await loadProjects();
  return allProjects().find((project) => project.id === p.id) ?? p;
}
async function publishFromPage(p, operation) {
  if (state.preparingPublication.has(p.id)) return;
  const input = $('#build-settings [name="publication.version"]'), typed = input?.value.trim() ?? '';
  // The click answers at once: the button spins and stays disabled until the question opens or the attempt ends.
  state.preparingPublication.add(p.id);
  renderDetail(true);
  let current;
  try { current = await freshProject(p); }
  finally { state.preparingPublication.delete(p.id); renderDetail(true); }
  const request = releaseRequest(current, typed);
  const problem = request ? versionFieldProblem(request.version, { kind: 'publication', published: publishedVersions(current) }) : null;
  if (problem) {
    const field = $('#build-settings [name="publication.version"]');
    if (field && typed) field.value = typed;
    showFieldErrors({ 'publication.version': problem });
    return;
  }
  if (await confirmNewVersion(current, request)) await startPublicationJob(current, operation, request);
}
const releaseLabel = (release) => release?.version ?? 'Legacy (unversioned)';
const releasesOf = (p) => { const info = p.publicationStandalone ?? p.publication; return info?.releases?.supported ? info.releases : null; };

/**
 * Release history as shown: a verified job result marks the live release until the publisher's catalog
 * converges. Only the publisher's catalog can clear it; local intent never labels a release Live.
 */
function effectiveReleases(p, publisher, releases) {
  if (!releases?.supported) return null;
  const key = publicationKey(p.id, publisher);
  const override = state.releaseOverrides.get(key);
  const catalog = withoutDeletedRelease(key, releases.catalog);
  if (!override) return catalog;
  if (Date.now() >= override.expiresMs || (catalog && catalog.liveReleaseId === override.liveReleaseId)) {
    state.releaseOverrides.delete(key);
    return catalog;
  }
  const list = [...(catalog?.releases ?? [])];
  if (override.release && !list.some((r) => r.releaseId === override.release.releaseId)) list.push(override.release);
  return { revision: catalog?.revision ?? null, releases: list, requestedReleaseId: override.liveReleaseId, liveReleaseId: override.liveReleaseId, legacyLive: false };
}

/** A release deleted a moment ago is gone from the list at once, while the publisher's catalog still lists it. */
function withoutDeletedRelease(key, catalog) {
  const deleted = state.deletedReleases.get(key);
  if (!deleted) return catalog;
  if (Date.now() >= deleted.expiresMs || !catalog?.releases.some((release) => release.releaseId === deleted.releaseId)) {
    state.deletedReleases.delete(key);
    return catalog;
  }
  return { ...catalog, releases: catalog.releases.filter((release) => release.releaseId !== deleted.releaseId) };
}

/** The version and catalog revision a Publish/Update request is validated against. */
function releaseRequest(p, typed = $('#build-settings [name="publication.version"]')?.value ?? '') {
  const releases = releasesOf(p);
  if (!releases) return undefined;
  return { version: String(typed).trim() || releases.nextVersion, expectedRevision: releases.catalog?.revision ?? null };
}

/**
 * The view of a running publication job. The release an Activate or Delete works on stays with it (the job's events can
 * arrive before its start request answers), so the row and Live version keep showing that version.
 */
function setPublicationJobView(projectId, jobId, publication, status, target = publication?.publisher) {
  const earlier = state.publicationJobViews.get(projectId);
  const releaseId = earlier && (earlier.jobId === jobId || earlier.jobId === null) ? earlier.releaseId ?? null : null;
  state.publicationJobViews.set(projectId, { jobId, publication: structuredClone(publication), status, releaseId, target });
}
/**
 * What a running publication job shows: the form keeps the app's own publication, and the job works on its target
 * publisher, which for an unpublish from a Live row may be another one than the form selects.
 */
function publicationJobTarget(job, manifestPublication) {
  const publication = job?.publication ?? manifestPublication;
  if (job?.operation === 'unpublish' && manifestPublication && publication?.publisher !== manifestPublication.publisher)
    return { publication: manifestPublication, target: publication?.publisher };
  return { publication, target: publication?.publisher };
}

/**
 * A refused Activate, Delete or Unpublish says why, once, as an error toast for that attempt (Publish and Update end in
 * their job dialog). The next attempt on the app closes it, so an old failure never stays on the form.
 */
const PUBLICATION_FAILURE_TITLES = { activate: 'Not activated', 'delete-release': 'Not deleted', unpublish: 'Not unpublished' };
const reportedPublicationFailures = new Set();
function reportPublicationFailure(job) {
  const title = PUBLICATION_FAILURE_TITLES[job?.operation];
  if (!title || reportedPublicationFailures.has(job.id)) return;
  reportedPublicationFailures.add(job.id);
  toast({ id: `publication-failure-${job.projectId}`, title, message: failureSummary(job.error, 'See the job output in Logs.'), tone: 'err' });
}

async function startPublicationJob(p, operation, body) {
  closeToast(`publication-failure-${p.id}`);
  const publication = structuredClone(p.manifest.publication);
  // An unpublish names its publisher (a Live row's), which may not be the one the form selects; the form stays as it is.
  const target = operation === 'unpublish' && typeof body?.publisher === 'string' ? body.publisher : publication?.publisher;
  const view = { jobId: null, publication, status: p.publication?.status ?? null, releaseId: typeof body?.releaseId === 'string' ? body.releaseId : null, target };
  state.publicationJobViews.set(p.id, view);
  const route = operation === 'update' ? 'publish' : operation;
  try {
    if (operation === 'publish' || operation === 'update') {
      await platformFlow.settled(p.id);
      p = await freshProject(p);
      if (settingsWriter.entry(p.id)?.error) throw settingsWriter.entry(p.id).error;
    }
    const send = (extra = {}) => api('POST', `${projectUrl(p.id)}/${route}`, operation === 'unpublish' ? { confirm: true, publisher: target } : { ...body, ...extra });
    // Publish and Update use the Run settings shown; the other operations change what is live as it is.
    const job = await (operation === 'publish' || operation === 'update' ? withRunReceipt(p.id, (receipt) => send({ receipt })) : send());
    view.jobId = job.id;
    const shown = state.publicationJobViews.get(p.id);
    if (shown && shown !== view && shown.jobId === job.id) shown.releaseId ??= view.releaseId;
    // Publish and Update follow their job in the job dialog until it ends: never a silent return to the form.
    if (operation === 'publish' || operation === 'update') publishRetryOperation = operation;
    if ((operation === 'publish' || operation === 'update') && !$('#job-progress').open) showProgressDialog('publish', job);
    else if ($('#job-progress').open && progressKind === 'publish' && progressJobId === null) { progressJobId = job.id; renderProgressDialog(); }
    // SSE can finish a fast operation before its HTTP start response arrives.
    const streamed = state.jobs.get(job.id);
    const accepted = ['done', 'failed', 'cancelled'].includes(streamed?.state) || (streamed?.state === 'running' && job.state === 'queued') ? streamed : job;
    state.jobs.set(job.id, { ...accepted, lines: streamed?.lines ?? [] });
    if (accepted.state === 'done' && streamed?.state !== 'done') finishPublicationJob(accepted);
    if (accepted.state === 'failed' && streamed?.state !== 'failed') reportPublicationFailure(accepted);
    if (accepted.state === 'failed' && state.publicationJobViews.get(p.id) === view) state.publicationJobViews.delete(p.id);
    renderJobsSoon();
    renderProjects();
    renderDetail();
    return job;
  } catch (error) {
    if (state.publicationJobViews.get(p.id) === view) state.publicationJobViews.delete(p.id);
    const details = error instanceof ApiError ? error.data?.details : null;
    // Version problems belong under the Next version field; a moved catalog is shown, then history is refreshed.
    const versionError = details?.errors?.find((item) => item.field === 'publication.version');
    if (versionError) {
      // The field's own sentence (what to choose), not the refusal.
      showFieldErrors({ 'publication.version': versionError.message });
      return null;
    }
    if (details?.stale === 'release-catalog' || details?.alreadyLive) {
      await loadProjects();
      // Said as what happened and what to do, not as the server's refusal.
      await ask({ title: details.alreadyLive ? 'Already live' : 'Release list updated',
        message: details.alreadyLive ? `${error.message}. Choose another version to make it live.` : 'The release list changed while this page was open. Check the live and next version, then try again.', closeOnly: true });
      return null;
    }
    throw error;
  }
}

function finishPublicationJob(job) {
  const p = allProjects().find((project) => project.id === job.projectId);
  const jobView = state.publicationJobViews.get(job.projectId);
  const publication = jobView?.publication ?? p?.manifest?.publication;
  const publisher = jobView?.target ?? publicationJobTarget(job, p?.manifest?.publication).target ?? publication?.publisher;
  if (!p || !publisher || !OPERATION_LABELS[job.operation]) return;
  const key = publicationKey(p.id, publisher);
  if (job.operation === 'delete-release') {
    // Deleting a retained release changes history only: the deleted version leaves Live version at once (until the
    // catalog no longer lists it), the inspection ends, and the catalog is read again.
    const releaseId = jobView?.releaseId ?? state.releaseSelection.get(key);
    if (releaseId) state.deletedReleases.set(key, { releaseId, expiresMs: Date.now() + 5000 });
    state.releaseSelection.delete(key);
    renderProjects();
    if (selected()?.id === p.id) renderDetail(true);
    for (const delay of [350, 1000, 2000]) setTimeout(() => loadProjects().catch(report), delay);
    setTimeout(() => { if (state.publicationJobViews.get(p.id) === jobView) state.publicationJobViews.delete(p.id); loadProjects().catch(report); }, 2500);
    return;
  }
  // An activated version is live now: the inspection ends with it.
  if (job.operation === 'activate') state.releaseSelection.delete(key);
  const current = (publisher === p.manifest?.publication?.publisher ? p.publication?.status : null) ?? p.publicationDestinations?.[publisher]?.status ?? null;
  const url = current?.deployedUrl ?? current?.selectedUrl;
  const published = job.operation !== 'unpublish';
  const status = { ...current, state: published ? 'published' : 'unpublished', selectedUrl: url,
    deployedUrl: published ? url : undefined, error: undefined };
  const override = { status, expiresMs: Date.now() + 5000 };
  // Update and Make live change the live release, not the deployment: no reveal replay of the deployment UI.
  const creates = job.operation === 'publish' || job.operation === 'unpublish';
  const effect = creates ? { projectId: p.id, publisher, kind: published ? 'enter' : 'leave', url,
    startedMs: Date.now(), untilMs: Date.now() + PUBLICATION_EFFECT_MS } : null;
  state.publicationOverrides.set(key, override);
  if (effect) state.publicationEffects.set(key, effect);
  const result = job.result && typeof job.result === 'object' ? job.result : null;
  const releaseOverride = releasesOf(p) ? {
    liveReleaseId: published && typeof result?.releaseId === 'string' ? result.releaseId : null,
    release: published && typeof result?.releaseId === 'string' ? { releaseId: result.releaseId, version: result.version ?? null, digest: '', createdMs: Date.now() } : null,
    expiresMs: Date.now() + 5000,
  } : null;
  if (releaseOverride) state.releaseOverrides.set(key, releaseOverride);
  renderProjects();
  if (selected()?.id === p.id) renderDetail(true);
  setTimeout(() => {
    if (state.publicationEffects.get(key) === effect) state.publicationEffects.delete(key);
    if (selected()?.id === p.id) renderDetail(true);
  }, PUBLICATION_EFFECT_MS);
  for (const delay of [350, 1000, 2000]) setTimeout(() => loadProjects().catch(report), delay);
  setTimeout(() => {
    if (state.publicationOverrides.get(key) === override) state.publicationOverrides.delete(key);
    if (state.releaseOverrides.get(key) === releaseOverride) state.releaseOverrides.delete(key);
    if (state.publicationJobViews.get(p.id) === jobView) state.publicationJobViews.delete(p.id);
    loadProjects().catch(report);
  }, 5000);
}

/** Every destination of the app that is live (or deployed but unreachable), selected publisher first. */
function publishedDestinations(p) {
  const info = p.publicationStandalone ?? p.publication;
  const selected = p.manifest?.publication?.publisher ?? '';
  const names = [...new Set([selected, ...(info?.publishers ?? []).map((item) => item.name)])].filter(Boolean);
  return names.map((name) => {
    const raw = p.publicationDestinations?.[name]?.status ?? (name === selected ? p.publication?.status : null);
    const status = effectivePublicationStatus(p, name, raw);
    const url = status?.deployedUrl ?? status?.selectedUrl;
    if (!url || (status?.state !== 'published' && status?.state !== 'failed')) return null;
    const item = info?.publishers?.find((entry) => entry.name === name);
    return { name, label: item ? publisherDisplayName(item) : name, url, reachable: status.state === 'published', error: status.error };
  }).filter(Boolean);
}

/**
 * The Publish tab's Live section: every publisher where the app is published now, whatever publisher the form above
 * selects, in the Builds list's look. Each row names the publisher, the version live there and how long ago it was
 * published, links the address (new tab), and says whether it is served right now, with the reason when it is not.
 * Hidden when the app is published nowhere, as Builds is when there is no build.
 */
function liveSection(p) {
  const destinations = publishedDestinations(p);
  if (!destinations.length) return '';
  const selected = p.manifest?.publication?.publisher ?? '';
  const catalog = effectiveReleases(p, selected, releasesOf(p));
  const selectedLive = catalog?.liveReleaseId ? catalog.releases.find((release) => release.releaseId === catalog.liveReleaseId) ?? null : null;
  const collapsed = sectionCollapsed('live');
  // An unpublish started from a row: that row is busy (its button disabled, the spinner after it) until it resolves.
  const job = activePublicationJob(p.id), view = state.publicationJobViews.get(p.id);
  const unpublishing = job?.operation === 'unpublish' ? view?.target ?? publicationJobTarget(job, p.manifest?.publication).target ?? selected : null;
  const locked = !!job || state.savingPublication.has(p.id);
  const rows = destinations.map(({ name, label, url, reachable, error }) => {
    const destination = p.publicationDestinations?.[name];
    // The selected publisher's version follows its release list as the form shows it; another one's comes with its status.
    const version = name === selected && selectedLive ? selectedLive.version : destination?.liveVersion ?? null;
    const publishedMs = (destination?.status ?? (name === selected ? p.publication?.status : null))?.publishedMs;
    const reason = error ?? 'The published app is not reachable';
    return item({
      // The row's edge bar alone says whether it is served: green, or the warning tone with the reason as the row's
      // tooltip (and on its address, for the keyboard). One line, as a Builds row: the address itself (no scheme; the
      // full URL in its link and tooltip), then the version and age; a long address shortens, never the version or age.
      // The right side holds only the row's Unpublish button.
      tone: reachable ? 'ok' : 'warn',
      tooltip: reachable ? '' : `Not served right now. ${reason}`,
      title: `<a class="publication-live-link" href="${esc(url)}" target="_blank" rel="noopener" data-publisher="${esc(name)}" data-tooltip="${esc(reachable ? url : `${url}\nNot served right now. ${reason}`)}">${esc(url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, ''))}</a>${version || publishedMs ? `<span class="publication-live-tail">${itemTitle('', version ? esc(version) : '', publishedMs ? esc(ago(publishedMs)) : '').replace(/^/, ' · ')}</span>` : ''}`,
      value: `<button type="button" class="xrb-icon-button package-delete publication-live-unpublish" data-publisher="${esc(name)}" data-tooltip="Unpublish" aria-label="${esc(`Unpublish from ${label}`)}" ${unpublishing === name ? 'aria-busy="true" ' : ''}${locked ? 'disabled' : ''}>${iconSvg('trash')}</button>${unpublishing === name ? busyAfter('Unpublishing…') : ''}`,
    });
  }).join('');
  return `<section class="package-history publication-live-section" aria-labelledby="publication-live-title" data-collapsible ${collapsed ? 'data-collapsed' : ''}><div class="collapse-heading" data-collapse-heading><h2 id="publication-live-title">Live <span class="xrb-tab-count">${destinations.length}</span></h2>${collapseButton('live', 'publication-live-list')}</div><div id="publication-live-list" class="list" ${collapsed ? 'hidden' : ''}>${rows}</div></section>`;
}

/**
 * A retained version's own menu, from the Live version field or an entry of its open list: Open… (its archive in a
 * new tab) and Delete (after confirmation; not the live or the requested version, nor while a publication job runs).
 */
let releaseMenuTarget = null;
function openReleaseMenu(p, releaseId, at, focusBack = null, fromKeyboard = false) {
  const catalog = effectiveReleases(p, p.manifest?.publication?.publisher ?? '', releasesOf(p));
  const release = releaseId ? catalog?.releases.find((item) => item.releaseId === releaseId) : null;
  if (!release) return false;
  const menu = $('#release-menu'), open = menu.querySelector('[data-act="open-release"]'), remove = menu.querySelector('[data-act="delete-release"]');
  const live = releaseId === catalog.liveReleaseId, requested = releaseId === catalog.requestedReleaseId;
  // Open… is a link (the panel opens no window by script); a version without an archive address has none.
  open.href = release.url || '#';
  open.hidden = !release.url;
  remove.disabled = live || requested || !!activePublicationJob(p.id);
  if (live) remove.dataset.tooltip = 'This version is live; activate another one or unpublish first';
  else if (requested) remove.dataset.tooltip = 'This version is the requested deployment; activate another one or unpublish first';
  else delete remove.dataset.tooltip;
  closeMenu();
  releaseMenuTarget = { p, releaseId, focusBack };
  placeMenu(menu, at.x, at.y);
  if (fromKeyboard) menu.querySelector('[role="menuitem"]:not(:disabled)')?.focus();
  return true;
}
$('#release-menu').addEventListener('click', action(async (event) => {
  const act = event.target.closest('[data-act]:not(:disabled)')?.dataset.act, target = releaseMenuTarget;
  // Open… follows its own link to a new tab; the menu only closes.
  closeMenu();
  if (act === 'delete-release' && target) await deleteRelease(target.p, target.releaseId);
}));
// Escape returns to where the menu was opened; the Live version field is found again, as a redraw may have replaced it.
$('#release-menu').addEventListener('keydown', (e) => menuKeyboard(e, $('#release-menu'), () => {
  closeMenu();
  const back = releaseMenuTarget?.focusBack;
  (typeof back === 'function' ? back() : back?.isConnected ? back : null)?.focus();
}));
/** An entry of the open Live version list has its version's menu too: right-click, or the context-menu key or Shift+F10. */
function liveListEntry(target) {
  const option = target?.closest?.('.dropdown-list [role="option"]'), select = $('#build-settings [name="publication.live"]');
  if (!option || !select || select.closest('.dropdown')?.querySelector('.dropdown-btn')?.getAttribute('aria-expanded') !== 'true') return null;
  // The field is the shared input-backed dropdown: an entry's index is its place in the owner's data-options.
  return { option, releaseId: (select.closest('.dropdown')?.dataset.options ?? '').split('|')[Number(option.dataset.i)] ?? '' };
}
document.addEventListener('contextmenu', (event) => {
  const entry = liveListEntry(event.target), p = selected();
  if (entry && p) openReleaseMenu(p, entry.releaseId, { x: event.clientX, y: event.clientY }, entry.option);
});
document.addEventListener('keydown', (event) => {
  if (!(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
  const entry = liveListEntry(event.target), p = selected();
  if (!entry || !p) return;
  const box = entry.option.getBoundingClientRect();
  if (openReleaseMenu(p, entry.releaseId, { x: box.left, y: box.bottom }, entry.option, true)) { event.preventDefault(); event.stopPropagation(); }
}, true);
async function deleteRelease(p, releaseId) {
  const q = await freshProject(p);
  const publisher = q.manifest?.publication?.publisher ?? '';
  const catalog = effectiveReleases(q, publisher, releasesOf(q));
  const target = catalog?.releases.find((release) => release.releaseId === releaseId);
  if (!target || releaseId === catalog?.liveReleaseId || releaseId === catalog?.requestedReleaseId) { renderDetail(true); return; }
  const label = releaseLabel(target);
  const publisherLabel = (q.publicationStandalone ?? q.publication)?.publishers?.find((item) => item.name === publisher)?.label ?? publisher;
  const yes = await ask({ title: `Delete ${label}${target.version ? ' version' : ''}?`, message: `The saved ${label} build of ${q.manifest.name} is removed from ${publisherLabel} and can no longer be activated or opened. The live app is not changed.`, ok: 'Delete', danger: true });
  if (!yes) return;
  await startPublicationJob(q, 'delete-release', { releaseId, expectedRevision: catalog?.revision ?? null, confirm: true });
}

async function startSourceExport(p) {
  const pending = settingsWriter.entry(p.id);
  await pending?.running;
  if (pending?.error) throw pending.error;
  // Export packages what RUN shows, as Build does.
  const job = await withRunReceipt(p.id, (receipt) => api('POST', `${projectUrl(p.id)}/export-source`, { receipt }));
  showProgressDialog('source', job);
}

function projectFolderAction(p) {
  const surface = p.manifest ? projectSurface(p) : 'display';
  if (surface === 'publish') return null;
  return surface === 'build' && p.packaging?.available
    ? { id: 'out-path', label: 'Open package folder…', open: () => api('POST', '/api/packages/open-folder', { channel: p.packaging.channel }) }
    : { id: 'open-dir', label: 'Open project folder…', open: () => api('POST', `${projectUrl(p.id)}/open-folder`) };
}
function mountProjectTools(p, hadFocus = false) {
  const button = $('#project-tools'), menu = $('#project-tools-menu');
  button?.addEventListener('click', event => openProjectTools(event.currentTarget, p));
  if (button && !menu.hidden) { openFloating(menu, { anchor: button, align: 'end', focus: false }); button.setAttribute('aria-expanded', 'true'); }
  else if (button && hadFocus) button.focus({ preventScroll: true });
}
function openProjectTools(button, p) {
  const menu = $('#project-tools-menu');
  if (!menu.hidden) return closeMenu();
  closeMenu();
  const busy = !!state.run && state.run.phase !== 'idle' || [...state.jobs.values()].some(job => ['running', 'queued'].includes(job.state));
  menu.dataset.project = p.id;
  const folder = projectFolderAction(p);
  menu.innerHTML = (folder ? `<button type="button" role="menuitem" id="${folder.id}">${folder.label}</button>` : '')
    + (p.manifest ? `<button type="button" role="menuitem" id="export-source" ${busy || p.manifest.kind !== 'app' ? 'disabled' : ''}>Export ZIP…</button>` + (p.origin === 'bundled'
      ? '<button type="button" role="menuitem" id="open-manifest">Open JSON…</button>'
      : `<a role="menuitem" id="open-manifest" href="${esc(vscodeLink(`${p.dir}/${p.manifestFile ?? 'app.json'}`))}">Open JSON…</a>`) : '');
  if (folder) menu.querySelector(`#${folder.id}`).addEventListener('click', action(async event => {
    event.preventDefault(); closeMenu(); await openWithStatus(event.currentTarget, folder.open, { silent: true });
  }));
  $('#export-source')?.addEventListener('click', action(async () => { closeMenu(); await startSourceExport(p); }));
  $('#open-manifest')?.addEventListener('click', action(async () => {
    closeMenu();
    if (p.origin === 'bundled') await api('POST', `${projectUrl(p.id)}/open-manifest`);
  }));
  openFloating(menu, { anchor: button, align: 'end' });
  button.setAttribute('aria-expanded', 'true');
}

function publicationFields(p) {
  // Publication is a WebXR deployment workflow, independent of the package target selected above.
  if (p.manifest?.kind !== 'app') return { button: '', fields: '' };
  const pub = p.manifest.publication ?? {};
  const info = p.publicationStandalone ?? p.publication ?? { publishers: [], status: null };
  const publisherNames = info.publishers.map((item) => item.name);
  const publisherLabels = Object.fromEntries(info.publishers.map((item) => [item.name, publisherDisplayName(item)]));
  // Each destination's live state marks its option: green when published, amber when deployed but not reachable.
  const publisherMarks = Object.fromEntries(publisherNames.map((name) => {
    const destination = effectivePublicationStatus(p, name, p.publicationDestinations?.[name]?.status ?? null);
    // Amber too for a destination that cannot publish yet (signed out, prerequisite missing or incomplete).
    const unconfigured = info.publishers.find((item) => item.name === name)?.configured === false;
    return [name, unconfigured ? 'warn' : destination?.state === 'published' ? 'ok' : destination?.state === 'failed' ? 'warn' : null];
  }).filter(([, mark]) => mark));
  const selectedPublisher = pub.publisher || '';
  const status = effectivePublicationStatus(p, selectedPublisher, p.publicationDestinations?.[selectedPublisher]?.status ?? info.status);
  // 'failed' from a publisher's status: published (it has a record), but the site does not serve it. Still published:
  // the action is Unpublish, and the note says why it is not reachable.
  const published = status?.state === 'published' || status?.state === 'failed';
  const publicationJob = activePublicationJob(p.id);
  const remoteOperation = status?.state === 'pending' ? String(status.operation ?? '').toLowerCase() : '';
  const operation = publicationJob?.operation ?? (remoteOperation.includes('unpublish') ? 'unpublish' : remoteOperation.includes('activat') ? 'activate' : remoteOperation.includes('delet') ? 'delete-release' : status?.state === 'pending' ? 'publish' : null);
  const pending = !!publicationJob || status?.state === 'pending';
  const checking = !pending && status?.state === 'checking';
  // Release-capable publishers: Publish, then Update in place; legacy publishers Publish again. Unpublishing is the
  // Live list's row button, so the form has no Unpublish. Legacy publishers get no version controls or history.
  const releases = releasesOf(p);
  const versioned = !!releases && !!selectedPublisher && info.available;
  const catalog = versioned ? effectiveReleases(p, selectedPublisher, releases) : null;
  // The row keeps the buttons it had when the work started; the busy one keeps its label, and a spinner follows the row.
  const actionName = published && versioned ? 'update' : 'publish';
  const busyOperation = pending ? (operation ?? 'publish') : null;
  const savingDestination = state.savingPublication.has(p.id);
  const canPublish = !!selectedPublisher && info.available && (p.manifest.scripts?.build || p.entryExists);
  const retainedVersions = catalog?.releases.map((release) => release.version) ?? [];
  const nextVersion = versioned ? nextPublicationVersion(pub.versions?.[selectedPublisher], retainedVersions) : '';
  const versionValid = !versioned || !!bumpPackageVersion(nextVersion, 'patch');
  const locked = pending || checking || savingDestination;
  const actionEnabled = !savingDestination && !checking && (actionName === 'publish' || actionName === 'update' ? canPublish && versionValid : !!selectedPublisher && info.available);
  // The button keeps its name while the publisher is checked: disabled, with the spinner after it saying Checking…
  const actionLabel = ACTION_LABELS[actionName];
  const preparing = state.preparingPublication.has(p.id);
  const primaryBusy = preparing || checking || busyOperation === 'publish' || busyOperation === 'update';
  const busy = (on) => (on ? 'aria-busy="true" ' : '');
  const actionButton = `<button type="button" id="act-${actionName}" class="action-button" ${busy(primaryBusy)}${!pending && !preparing && actionEnabled ? '' : 'disabled'}>${actionLabel}</button>`;
  // An unpublish shows busy on its Live row, not here.
  const spinnerAfter = pending && busyOperation !== 'unpublish' ? busyAfter(OPERATION_LABELS[busyOperation] ?? 'Working…') : checking ? busyAfter('Checking…') : preparing ? busyAfter('Preparing…') : '';
  // A status problem is a state of the publisher, not a failed action: a calm note saying why and what to do. A failed
  // publish, activation or deletion is reported by its own job (its dialog), never here, so it never outlives that attempt.
  const statusTitle = status?.state === 'unavailable' ? 'Publisher unavailable' : status?.state === 'failed' ? 'Not served right now' : 'Publisher status';
  // Both blocks use the normal text colour: amber outline for what is missing, red outline for a failure.
  const failure = status?.error && !pending ? publicationResultHtml({ tone: 'error', title: statusTitle, message: status.error, attributes: 'data-publication-status' }) : '';
  const selectedItem = info.publishers.find((item) => item.name === selectedPublisher);
  const configure = selectedItem?.configured === false ? publicationResultHtml({ tone: 'warn', title: 'Publisher not configured', message: selectedItem.configurationProblem ?? info.reason ?? 'This publisher is not configured',
    configureHref: selectedItem.settingsModule ? `/settings/?module=${encodeURIComponent(selectedItem.settingsModule)}` : null }) : '';
  const result = configure || failure;
  const selectedSlug = published && typeof status?.deployedSlug === 'string'
    ? status.deployedSlug
    : typeof pub.slug === 'string' ? pub.slug : defaultProjectSlug(p.id);
  // Next version is a draft: editing it (or Patch/Minor/Major from its context menu) deploys nothing. Live version
  // comes only from verified status. Publish/Update sits in the hero below the title.
  const live = catalog?.liveReleaseId ? catalog.releases.find((release) => release.releaseId === catalog.liveReleaseId) : null;
  const liveLabel = !versioned ? ''
    : published && live ? releaseLabel(live)
    : published && (catalog?.legacyLive || !catalog) ? 'Legacy (unversioned)'
    : published ? 'Not verified yet'
    : 'Not live';
  // Live version lists every retained release, newest first, with the verified live one marked and selected;
  // choosing another one asks to make it live. Without history it is a read-only label (legacy, not live).
  const retained = [...(catalog?.releases ?? [])].sort((a, b) => b.createdMs - a.createdMs || releaseLabel(b).localeCompare(releaseLabel(a)));
  const releaseMarks = Object.fromEntries(retained.map((release) => [release.releaseId,
    release.releaseId === catalog?.liveReleaseId ? 'ok' : release.releaseId === catalog?.requestedReleaseId ? 'warn' : null]).filter(([, mark]) => mark));
  // A retained release chosen in Live version is inspected first: Activate deploys it. Its menu opens its archive or
  // deletes it from history; the live and the requested-but-unverified release cannot be deleted.
  // While Activate or Delete works, the version it works on stays chosen, so the row and Live version stay as they were.
  const jobRelease = pending && (busyOperation === 'activate' || busyOperation === 'delete-release') ? state.publicationJobViews.get(p.id)?.releaseId ?? null : null;
  const selection = jobRelease ?? state.releaseSelection.get(publicationKey(p.id, selectedPublisher));
  const inspected = selection && selection !== (catalog?.liveReleaseId ?? null) ? retained.find((release) => release.releaseId === selection) ?? null : null;
  // The action row is Publish with the live version chosen and Activate with an older one; Open… and Delete are that
  // version's own menu (right-click, or the context-menu key or Shift+F10), Unpublish is the Live list's row button.
  const inspectActions = inspected && (!pending || jobRelease) ? `<button type="button" id="act-make-live" class="action-button" ${busy(busyOperation === 'activate')}${locked || !info.available ? 'disabled' : ''}>Activate</button>` : '';
  const liveField = retained.length
    // While nothing is live, "Not live" stays a permanent first entry so an inspection can be ended again.
    ? field('Live version', 'publication.live', inspected?.releaseId ?? live?.releaseId ?? '', { options: [...(published ? [] : ['']), ...retained.map((release) => release.releaseId)],
      optionLabels: Object.fromEntries(retained.map((release) => [release.releaseId, releaseLabel(release)])),
      optionDetails: Object.fromEntries(retained.map((release) => [release.releaseId, ago(release.createdMs)])),
      marks: releaseMarks, raw: true, defaultLabel: liveLabel, disabled: locked || !info.available })
    : `<label>Live version<input value="${esc(liveLabel)}" readonly aria-disabled="true" tabindex="-1" class="publication-live"></label>`;
  const versionRow = versioned ? `<div class="publication-version">
        ${liveField}
        <div class="version-field"${fieldBusy('publication.version')}>${field('Next version', 'publication.version', nextVersion, { autocomplete: 'off', className: 'version', disabled: locked || !!inspected })}</div>
      </div>` : '';
  const historyError = releases?.error ? `<span class="xrb-help field-error">${esc(releases.error)}</span>` : '';
  return {
    // The action row holds Publish/Update, or Activate and Delete while a retained release is inspected.
    button: `${inspectActions || actionButton}${spinnerAfter}`,
    fields: `<section class="publication-fields" aria-label="Publish">
      <div class="publication-config">
        ${field('Publisher', 'publication.publisher', selectedPublisher, { options: publisherNames, optionLabels: publisherLabels, marks: publisherMarks, defaultLabel: publisherNames.length ? 'Choose a publisher' : 'No publishers installed', raw: true, disabled: pending || checking || !publisherNames.length })}
        ${field('App slug', 'publication.slug', selectedSlug, { autocomplete: 'off', disabled: pending || checking || !publisherNames.length, readonly: published })}
      </div>
      ${versionRow}
      ${result}
      ${historyError}
    </section>`,
  };
}

const setupKey = (p) => `${p.id}\n${p.packaging.platform}`;
async function refreshPackageSetup(p) {
  const key = setupKey(p);
  const request = {};
  state.packageSetupChecks.set(key, request);
  state.packageSetup.set(key, { state: 'checking' });
  let status;
  // While a rebuild or restart reloads plugin services the answer is "changing": keep checking instead of failing.
  for (let attempt = 0; ; attempt++) {
    try { status = await api('GET', `${projectUrl(p.id)}/package/setup-status`); break; }
    catch (e) {
      const transient = /plugin services are (changing|refreshing)/i.test(e.message) || e.status === 503;
      if (transient && attempt < 60 && state.packageSetupChecks.get(key) === request) { await new Promise(resolve => setTimeout(resolve, 1000)); continue; }
      // A pending component rebuild is not an error of the package tools: Build shows "Locked until rebuild" with the
      // Rebuild toast instead. Any other failed check keeps the last known answer rather than a red message.
      if (e?.data?.details?.needsRebuild) { state.host = { ...state.host, componentsNeedRebuild: true }; renderDetail(); renderHost(); }
      status = packageSetupSettledStatus.get(key) ?? { state: 'checking' };
      // Never leave Setup/Build waiting on a failed check: ask again shortly.
      setTimeout(() => { if (state.packageSetupChecks.get(key) === request) { state.packageSetup.delete(key); renderDetail(); } }, 2000);
      break;
    }
  }
  if (state.packageSetupChecks.get(key) !== request) return null;
  state.packageSetup.set(key, status);
  if (status?.state && status.state !== 'checking') {
    // Tools belong to the packager, not the project: one answer labels every app's button for that platform.
    packageSetupSettled.set(p.packaging.platform, status.state);
    // Remembered across reloads, so a ready packager shows Build (not Setup) while it is checked again.
    try { localStorage.setItem('panel.packageSetupSettled', JSON.stringify(Object.fromEntries(packageSetupSettled))); } catch {}
  }
  if (status?.steps?.length) packageSetupSettledStatus.set(key, status);
  if (selected()?.id === p.id && selected()?.packaging?.platform === p.packaging.platform) renderDetail();
  return status;
}
/** The last answered setup state per project/packager: a re-check keeps its Setup/Build label, only disabled. */
const packageSetupSettled = new Map((() => { try { return Object.entries(JSON.parse(localStorage.getItem('panel.packageSetupSettled') ?? '{}')).filter(([k]) => !k.includes(String.fromCharCode(10))); } catch { return []; } })());
/** The last full setup answer per project/packager, so the checklist can open before a re-check returns. */
const packageSetupSettledStatus = new Map();
function packageSetupStatus(p) {
  if (!p.packaging?.setupSupported) return { state: 'ready' };
  if (platformFlow.saving(p.id)) return { state: 'checking' };
  const key = setupKey(p);
  if (!state.packageSetup.has(key)) void refreshPackageSetup(p).catch(report);
  return state.packageSetup.get(key);
}
/**
 * The copy blocks' status pill for an icon button whose work happens outside the page: "Opening" appears at once, left
 * of the icon, and fades shortly after the shell was asked; "Could not open" in the error tone.
 */
const actionPillTimers = new WeakMap();
/** Pills still showing, by button id, so a redraw that replaces the button keeps its pill until it was due to fade. */
const actionPills = new Map();
let actionPillObserver = null;
function restoreActionPills() {
  const now = performance.now();
  for (const [id, pill] of actionPills) {
    if (pill.until && now >= pill.until) { actionPills.delete(id); continue; }
    const button = document.getElementById(id);
    if (button?.parentElement && !button.parentElement.querySelector(':scope > .xrb-action-pill.is-shown')) showActionStatus(button, pill.text, pill.ok, pill.until ? Math.max(1, pill.until - now) : 0);
  }
  if (!actionPills.size) { actionPillObserver?.disconnect(); actionPillObserver = null; }
}
function showActionStatus(button, text, ok = true, hideAfterMs = 0) {
  const host = button.parentElement;
  if (!host) return;
  host.classList.add('xrb-action-pill-host');
  let pill = host.querySelector(':scope > .xrb-action-pill');
  if (!pill) {
    pill = document.createElement('span');
    pill.className = 'state neutral xrb-action-pill';
    pill.setAttribute('role', 'status'); pill.setAttribute('aria-live', 'polite');
    host.append(pill);
  }
  const box = button.getBoundingClientRect(), hostBox = host.getBoundingClientRect();
  pill.style.left = `${box.left - hostBox.left - 6}px`; pill.style.top = `${box.top - hostBox.top + box.height / 2}px`;
  pill.textContent = text;
  pill.classList.toggle('neutral', ok); pill.classList.toggle('err', !ok);
  pill.classList.add('is-shown');
  clearTimeout(actionPillTimers.get(host));
  const entry = { text, ok, until: hideAfterMs ? performance.now() + hideAfterMs : 0 };
  if (button.id) {
    actionPills.set(button.id, entry);
    if (!actionPillObserver) (actionPillObserver = new MutationObserver(restoreActionPills)).observe(document.body, { childList: true, subtree: true });
  }
  if (hideAfterMs) actionPillTimers.set(host, setTimeout(() => {
    pill.classList.remove('is-shown');
    if (actionPills.get(button.id) === entry) actionPills.delete(button.id);
  }, hideAfterMs));
}
/** How long "Opening" stays after the press: the new window takes focus, so the label outlasts it before fading. */
const OPENING_HOLD_MS = 3000;
/** Asks the panel to open a folder or file in the shell, confirming the press with "Opening". */
async function openWithStatus(button, request, { silent = false } = {}) {
  if (silent) return request();
  const pressed = performance.now();
  showActionStatus(button, 'Opening');
  try { await request(); showActionStatus(button, 'Opening', true, Math.max(1, OPENING_HOLD_MS - (performance.now() - pressed))); }
  catch (error) { showActionStatus(button, 'Could not open', false, 2500); throw error; }
}
/** Puts Build's enabled state back in step with the app (its own build ended, a check answered), without a redraw. */
function syncBuildButton() {
  const p = selected(), button = document.querySelector('#act-package');
  if (!p || !button) return;
  const disabled = /\sdisabled[\s>]/.test(packageAction(p).button);
  if (button.disabled !== disabled) button.disabled = disabled;
}
/** This app's package build is queued or running (Build stays disabled until it ends). */
const PUBLICATION_NEEDED = 'Publish the app first, or check Embedded to include it in the package.';
const packageBuildActive = (projectId) => [...state.jobs.values()].some((j) => j.kind === 'package' && j.projectId === projectId && (j.state === 'queued' || j.state === 'running'));
function packageAction(p) {
  const pk = p.packaging;
  // A pending component rebuild locks Build; the notice above the content offers the rebuild itself.
  if (componentsPending(p)) return { button: '<button type="button" id="act-package" class="action-button" disabled>Build</button>', details: '' };
  if (!pk?.available) return { button: '', details: '' };
  const usesHands = appInputs(p.manifest).includes('hand') && !isHeadset(p.manifest);
  const preset = appHandPresetId(p, p.manifest);
  if (usesHands) refreshHandPresetStatus(preset);
  const handReason = handBuildReason({ usesHands, support: handPresetStatus.get(preset)?.value?.packageSupport });
  if (handReason) return {
    button: `<span data-build-hand-guard data-tooltip="${esc(handReason)}" role="group" tabindex="0" aria-label="${esc(`Build unavailable: ${handReason}`)}"><button type="button" id="act-package" class="action-button" disabled aria-label="${esc(`Build: ${handReason}`)}">Build</button></span>`, details: '',
  };
  // Not an error: the disabled Build says on hover what makes it available (a disabled button gets no hover itself).
  // A published-only platform (Headset) has no Embed choice: it always needs the app's live publication.
  const publicationNeeded = pk.publishedOnly ? `Publish this app before building for ${state.plugins?.packagerLabels?.[pk.packager] ?? pk.packager}.` : PUBLICATION_NEEDED;
  if ((pk.publishedOnly || !packageEmbedded(p.manifest, pk.platform)) && !packagePublicationReady(p)) return {
    button: `<span data-package-publication data-tooltip="${esc(publicationNeeded)}" role="group" tabindex="0" aria-label="${esc(`Build unavailable: ${publicationNeeded}`)}"><button type="button" id="act-package" class="action-button" disabled aria-label="${esc(`Build: ${publicationNeeded}`)}">Build</button></span>`,
    // Published-only: the same line in the existing help style, with the way to publish (it starts nothing).
    details: pk.publishedOnly ? `<span class="xrb-help" data-package-publication-text>${esc(publicationNeeded)}</span> <button type="button" class="ghost" data-go-publish>Go to Publish</button>` : '',
  };
  const setup = packageSetupStatus(p);
  const setupNeeded = setup.state === 'setup-required' || setup.state === 'unavailable';
  const busy = [...state.jobs.values()].some((j) => j.kind === 'packager-setup' && j.state === 'running');
  // A packager last known ready stays pressable while it is checked again (after a platform switch or plugin change):
  // the press opens the build dialog at once and the build waits for that check. Only this app's own build disables it.
  const checking = setup.state === 'checking', settled = packageSetupSettled.get(p.packaging.platform);
  const recheckingReady = checking && settled === 'ready';
  // So does Setup for a packager last known to need setup, when its checklist is remembered: the press opens the
  // checklist at once from those steps, and the checklist updates when the check lands.
  const recheckingSetup = checking && settled === 'setup-required' && !!packageSetupSettledStatus.get(setupKey(p))?.steps?.length;
  const label = state.plugins?.packagerLabels?.[p.packaging.packager] ?? p.packaging.packager;
  // A check with nothing pressable yet: the button keeps its own name, disabled, with why on hover and the shared
  // spinner after it. Setup unless this platform was last known ready (then Build). No hint line: it would only repeat it.
  if (checking && !recheckingReady && !recheckingSetup) {
    const tipText = `Checking the ${label} tools. Setup or Build is ready when the check is done.`;
    const name = settled === 'ready' ? 'Build' : 'Setup';
    return {
      button: `<span class="xrb-busy-group" data-package-setup-checking data-tooltip="${esc(tipText)}" role="group" tabindex="0" aria-label="${esc(tipText)}"><button type="button" id="act-package-setup" class="action-button" aria-busy="true" disabled>${name}</button>${busyAfter('Checking…')}</span>`,
      details: '',
    };
  }
  const building = packageBuildActive(p.id);
  const disabled = busy || building || (!setupNeeded && !recheckingSetup && !!pk.errors.length);
  const errors = pk.errors.map((e) => `<span class="field-error">${esc(e.message)}</span>`).join('');
  // A setup step the user can take is advice on the Setup button, not an error; only an unavailable packager shows red.
  const reason = setup.reason && setup.state !== 'setup-required' ? `<span class="field-error">${esc(setup.reason)}</span>` : '';
  const tip = setup.reason && setup.state === 'setup-required' ? `data-tooltip="${esc(setup.reason)}"` : '';
  return {
    // Busy: Setup while its tools install, Build while this app builds; the label stays and a spinner follows.
    button: (() => {
      const isSetup = !recheckingReady && (setupNeeded || recheckingSetup);
      const working = isSetup ? busy : building;
      return `<button type="button" id="act-${setupNeeded || recheckingSetup ? 'package-setup' : 'package'}" class="action-button" ${tip} ${working ? 'aria-busy="true" ' : ''}${disabled ? 'disabled' : ''}>${isSetup ? 'Setup' : 'Build'}</button>${working ? busyAfter(isSetup ? 'Setting up…' : 'Building…') : ''}`;
    })(),
    details: `${reason}${errors}`,
  };
}

const preferenceId = (p) => p?.preferenceKey ?? p?.id;
const surfaceKey = () => 'panel.surface';
/**
 * Run and Build share one selected platform per project, by slot of the shared slot table (platform-declarations.js):
 * each surface shows the slot's own platform. The panel keeps the slot with the app; only choosing a platform saves one.
 * Selection, saves, Run pins and the slot order are decided by platform-state.js; platform-adapters.js performs their
 * effects through this page's IO.
 */
const projectById = (id) => allProjects().find((project) => project.id === id) ?? null;
/** What the selection decisions know of a project: its platform, each surface's offered platforms and tab facts. */
function platformFacts(p) {
  const m = p.manifest, display = choicesForSurface(p, 'display');
  return { id: p.id, kind: m?.kind, current: platformChoiceOf(m), options: { display, build: choicesForSurface(p, 'build') },
    publishShown: publishTabShown(p), componentsPending: !!componentsPending(p),
    // Launch only: a packaged WebXR platform does not run here, and Publish never takes one (it shows the app as it runs).
    packagedHeadset: isPackagedHeadset(m), headsetChoices: display.filter(headsetChoice) };
}
const platformFailure = (error) => error instanceof ApiError
  ? { status: error.status, needsConfirm: !!error.slot || !!error.data?.details?.needsConfirm, ...(error.status === 400 && error.data?.fields ? { fields: error.data.fields } : {}) } : {};
/**
 * The app as Settings shows it, from what the panel served: on the platform the tab's slot selects, with that platform's saved
 * Run values over the app's own and the edits still being saved on top. `served` stays what the panel saved, and every whole
 * write starts from it. `surface` is the tab (else the one open).
 */
function presentProject(served, surface = null) {
  if (!served.manifest) return { ...served, served };
  let project = { ...served, served, runChoices: {}, runShown: false, manifest: settingsWriter.overlay(served.id, served.manifest) };
  const own = project.manifest, view = runSettings.view(served.id), choice = shownPlatformChoice(project, view, surface ?? platformFlow.surface(project));
  if (choice && choice !== platformChoiceOf(own)) {
    const { next, target, packaging } = platformChoiceManifest(project, own, choice);
    project = { ...project, manifest: next, packaging, publication: target === 'webxr' && !next.platform ? project.publicationStandalone ?? project.publication : project.publication };
  }
  const shown = platformChoiceOf(project.manifest);
  if (view && runPlatformSeed(shown) === view.platform) {
    const values = applicableValues(view.platform, shown, view.values, appInputs(project.manifest).includes('hand'));
    const { manifest, flat, fullscreen } = projectPortableValues(view.platform, project.manifest, values, { displayNames: (state.plugins?.providers ?? []).filter((provider) => provider.role === 'display').map((provider) => provider.name) });
    project = { ...project, manifest, runChoices: { flat, fullscreen }, runShown: true };
  }
  const pending = state.savingPublication.get(project.id) ?? state.publicationJobViews.get(project.id);
  if (!pending) return project;
  const status = pending.status ?? project.publicationDestinations?.[pending.publication.publisher]?.status ?? project.publication?.status ?? null;
  return { ...project, manifest: { ...project.manifest, publication: structuredClone(pending.publication) }, publication: { ...project.publication, status } };
}
/** The platform a tab shows: the slot's there; null keeps the app's own (no slot known, Build locked, a platform outside the slots). */
function shownPlatformChoice(p, view, surface) {
  // Which platforms a tab offers is the plugins' answer; until it is here, each app keeps its own.
  if (!state.plugins) return null;
  const facts = platformFacts(p), slot = platformFlow.slot(p.id), mapping = platformSlotMapping(), pending = platformFlow.pendingChoice(p.id);
  // A platform outside the shared slots has no other tab to show on; every other press shows by its slot, on each tab.
  if (pending && !runPlatformOn(pending, 'run', mapping) && !runPlatformOn(pending, 'build', mapping)) return pending;
  if (!slot || surface === 'build' && facts.componentsPending) return null;
  if (surface === 'publish') {
    const choice = mapping[slot]?.publish;
    return facts.options.display.includes(choice) && !headsetChoice(choice) ? choice : runPlatformChoice(facts, slot, surface, mapping);
  }
  if (surface === 'build' && view && slot === RUN_SLOTS[view.platform] && deliveryChoice(p.manifest, view.platform) === facts.current) return null;
  const own = mapping[slot]?.[surface === 'display' ? 'run' : surface];
  if (own && !facts.options[surface]?.includes(own)) {
    // A platform of its own (a plugin's, outside the shared slots) shows as itself where its slot's platform is not offered.
    if (view && facts.options[surface]?.includes(facts.current) && runPlatformSeed(facts.current) === view.platform) return null;
    // Run never shows another platform than the one it starts: one no plugin offers now stays selected and says so.
    if (surface === 'display') return own;
  }
  return surfacePlatformChoice(facts, slot, surface, mapping);
}
/** Shows every copy of an app the page holds afresh, from what the panel served for it. */
function representProject(id) {
  for (const list of [state.projects, state.archived]) for (const project of list) if (project.id === id && project.served) Object.assign(project, presentProject(project.served));
}
/** The app as the Run tab shows it, on its active Run platform: what lower Settings shows and edits on every tab. */
const runProject = (p) => !p?.served || projectSurface(p) === 'display' ? p : presentProject(p.served, 'display');
/** The app's saved manifest with the changes made to the shown one: what Run shows of other settings is never written into it. */
const savedManifest = (p, next) => !p.served ? next
  : overlayManifest(enqueueEdits(emptySaveState(p.manifest), p.manifest, next), settingsWriter.overlay(p.id, p.served.manifest));
/** The Run platform a Build press replaced, to put back if its manifest is then refused. */
const replacedRunPlatforms = new Map();
/** Saves the app's Run platform. Another page's newer choice is never overwritten: it shows instead. */
async function saveRunPlatform(projectId, surface, choice) {
  const platform = runPlatformOn(choice, surface === 'display' ? 'run' : surface, platformSlotMapping()), saved = (await runSettings.ensure(projectId)).platform;
  if (platform === saved || !platform && surface === 'build') return;
  try {
    if (!platform) throw new Error('Choose this platform on Build: Run starts apps on Desktop or Browser.');
    await runSettings.platform(projectId, platform);
  }
  catch (error) {
    toast({ id: `platform-save-${projectId}`, title: 'Not saved', message: error.message, tone: 'err' });
    throw Object.assign(error, { slot: true });
  }
  if (!replacedRunPlatforms.has(projectId)) replacedRunPlatforms.set(projectId, saved);
}
/** The second half of a Build press, the app's build target. Refused for good, the Run platform goes back too. */
async function saveBuildPlatform(projectId, write, { retried = false } = {}) {
  try { await write(); replacedRunPlatforms.delete(projectId); }
  catch (error) {
    const rebases = !retried && error instanceof ApiError && error.status === 409 && !error.data?.details?.needsConfirm;
    const previous = replacedRunPlatforms.get(projectId);
    if (previous && !rebases) await runSettings.platform(projectId, previous).catch(() => {});
    throw error;
  }
}
/** One platform write: after any field write of the app, onto the saved manifest; the projects reload before it settles. */
async function writePlatformChoice(projectId, surface, choice) {
  // Embed cannot start while this platform save is pending. Conversely, an earlier Embed
  // write must finish before this whole-manifest write reads its base and starts.
  while (settingsWriter.entry(projectId)?.running) await settingsWriter.entry(projectId).running;
  if (settingsWriter.entry(projectId)?.error) throw settingsWriter.entry(projectId).error;
  replacedRunPlatforms.delete(projectId);
  await saveRunPlatform(projectId, surface, choice);
  // Run's platform is the app's Run setting alone; Build's is also what the app is made for.
  if (surface === 'build') await saveBuildPlatform(projectId, async () => {
    const current = await api('GET', projectUrl(projectId));
    if (platformChoiceOf(current.manifest) === choice) return;
    const { next } = platformChoiceManifest(projectById(projectId) ?? current, current.manifest, choice);
    await api('PUT', `${projectUrl(projectId)}/manifest`, { manifest: next, mtimeMs: current.manifestMtimeMs, revision: current.manifestRevision });
  });
  state.fieldErrors = {};
  await loadProjects();
}
/** A write refused as stale (409): the choice is written again onto the latest manifest. */
async function rebasePlatformWrite(projectId, surface, choice) {
  await saveRunPlatform(projectId, surface, choice);
  if (surface === 'build') await saveBuildPlatform(projectId, () => rebasePlatformChoice(projectById(projectId) ?? { id: projectId }, choice), { retried: true });
  state.fieldErrors = {};
  state.dirty = false;
  await loadProjects();
}
const renderPlatformChange = (id, animate) => { representProject(id); if (selected()?.id !== id) return; if (animate) animateDetailHeights(() => renderDetail(true)); else renderDetail(true); };
const platformFlow = createPlatformAdapters({
  storage: { get: (key) => localStorage.getItem(key), set: (key, value) => localStorage.setItem(key, value) },
  slot: (id) => RUN_SLOTS[runSettings.view(id)?.platform] ?? null,
  mapping: () => platformSlotMapping(), project: projectById, facts: platformFacts,
  run: () => state.run, jobs: () => [...state.jobs.values()],
  render: renderPlatformChange,
  preview: (p) => { state.dirty = false; representProject(p.id); if (selected()?.id === p.id) animateDetailHeights(() => renderDetail(true)); },
  present: (p) => representProject(p.id),
  snapshot: (p) => ({ project: p }),
  restore: ({ project }) => renderPlatformChange(project.id, false),
  writeChoice: writePlatformChoice, rebaseChoice: rebasePlatformWrite, failure: platformFailure,
  reloadProjects: async () => { state.dirty = false; await loadProjects(); },
  fieldErrors: (fields) => { state.fieldErrors = Object.fromEntries(fields.map((field) => [field.field, field.message])); showFieldErrors(); },
  refreshPackageSetup: (id) => { if (selected()?.id === id && selected()?.packaging?.setupSupported) void refreshPackageSetup(selected()).catch(report); },
  layout: () => state.layout, setLayout: (layout) => { state.layout = layout; },
  syncOrder: () => syncPlatformOrderDOM(),
  organizationRevision: (revision) => { for (const p of allProjects()) if (p.organizationRevision) p.organizationRevision = revision; },
  toast: (t) => toast(t),
  writeOrder: ({ slots, revision }) => api('PATCH', '/api/layout/platform-slots', { revision, platformSlots: slots }),
  readOrder: () => api('GET', '/api/layout/platform-slots'),
});
/** The platform the shared slot selects on this surface, or null when no slot is chosen yet. */
const slotChoice = (p, surface) => platformFlow.slotChoice(p, surface);
/**
 * Choose a platform on a surface: the shared slot follows at once (both surfaces show it). When its save settles without
 * that platform saved (failed or refused) and nothing was chosen since, the slot goes back too, so both surfaces do.
 */
const choosePlatform = (p, surface, choice) => platformFlow.press(p, surface, choice);
const choicesForSurface = (p, surface) => platformChoices(p.manifest, pluginsView(), surface).options;
/** Publish stays a tab while a component rebuild is pending: its publishers load only after the rebuild, so the tab shows locked instead of vanishing. */
const publishTabShown = p => hasProjectPublishers(p) || !!componentsPending(p);
/**
 * A run started from Build or Publish keeps that tab: the app runs on the Run tab's platform (saved, as a run needs),
 * while the tab the person is on stays selected for the length of the run. Choosing a tab ends the pin; when the run
 * ends, Build gets its own platform back.
 */
const runPin = (id) => platformFlow.runPin(id);
const releaseRunSurfacePins = () => platformFlow.releasePins();
/** The surface shown: a Run pin's, else the stored tab where it still fits the app's platform, else the platform's own. */
const projectSurface = (p) => platformFlow.surface(p);
async function selectProjectSurface(p, surface) {
  await platformFlow.switchSurface(p, surface);
  // Publish: persist an unambiguous default publisher only on this explicit action, never on startup/re-render.
  if (surface === 'publish' && projectSurface(p) === 'publish' && !platformFlow.saving(p.id) && !p.manifest.publication?.publisher && p.publication?.publishers.length === 1) {
    const publisher = $('#build-settings [name="publication.publisher"]');
    if (publisher) {
      publisher.value = p.publication.publishers[0].name;
      publisher.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
}
/** Dev server is how this browser starts an app; it is the one Run choice that is not the app's. */
const devPreferenceKeys = (p) => runPreferenceKeys('dev', { preferenceId: preferenceId(p), projectId: p.id, platformChoice: platformChoiceOf(p.manifest) });
/** The Dev server choice saved in this browser (an older key is read once and kept under the app's), or undefined. */
function devPreference(p) {
  const keys = devPreferenceKeys(p), resolved = runPreferenceRead(keys, keys.map(key => localStorage.getItem(key)));
  if (resolved.copy) localStorage.setItem(resolved.copy.key, resolved.copy.value);
  return resolved.value;
}
/** A Run preference as the app's Run declaration reads it: the saved choice, else its declared default. */
const runPreference = (name, p) => {
  const view = projectRunView(p), param = view?.entry.declaration.parameters.find((candidate) => candidate.binding?.preference === name);
  return param ? view.snapshot.stored[param.id] === true : false;
};
const devMode = (p) => runPreference('dev', p);
const flatMode = (p) => runPreference('flat', p);

// ---- Run parameters: one renderer for every platform's declaration (run-page-model.js decides, this draws) ----

/** The panel's Run registry, built from the declarations and owner identities the server serves. */
let pageRunRegistryCache = { key: null, registry: null };
function panelRunRegistry() {
  const plugins = pluginsView(), key = JSON.stringify([plugins?.platformRuns ?? null, plugins?.platformRunOwners ?? null]);
  if (pageRunRegistryCache.key !== key) pageRunRegistryCache = { key, registry: pageRunRegistry(plugins) };
  return pageRunRegistryCache.registry;
}
const displayProviderOff = (m) => (state.plugins?.disabled ?? []).some((plugin) => plugin.role === 'display' && plugin.name === m?.display);
/** What the Run declarations' conditions read, observed once for every platform. */
function runFacts(p, m = p.manifest) {
  const run = state.run, running = projectRunning(p), started = running && run.phase === 'running';
  return {
    running, busy: !!run && run.phase !== 'idle', runReady: started,
    viewSwitchable: started && !!run.channelUrl && (!run.switchView || !!run.switchable),
    handsAvailable: handsOffered(p, m), handsRun: handsRunOnPlatform(p, m), displayUnavailable: displayProviderOff(m),
    devAvailable: !!p.canDev, debugAvailable: !!activity.debug.available, buildsForHeadset: buildsForHeadset({ ...p, manifest: m }),
    testProject: m?.kind !== 'app',
    // The tab the settings are drawn on, named as the slot table names it (Run's internal surface is 'display').
    surface: { display: 'run', build: 'build', publish: 'publish' }[projectSurface(p)] ?? 'run',
  };
}
/** The choices a Run declaration binds outside the manifest: the app's saved ones, and this browser's Dev server. */
const runPreferences = (p, declaration) => Object.fromEntries(runPreferenceNames(declaration).map((name) => [name, name === 'dev' ? devPreference(p) : p.runChoices?.[name]]));
/** The app's saved screen as the Display field names it: a connected one by its option, else the label it was chosen with. */
function pickedMonitor(p) {
  const view = p.runShown ? runSettings.view(p.id) : null, slot = view?.values.general?.monitor;
  if (view?.pendingMonitor) return { option: view.pendingMonitor };
  if (!slot || slot === 'primary') return { option: 'primary' };
  const screen = state.monitors.find((candidate) => candidate.slots?.includes(slot));
  return screen ? { option: screen.option } : { option: slot, label: view.monitor?.label ?? 'Selected monitor' };
}
/** The app's Run declaration, the facts it judges and its values (stored, as run, effective), or null. */
function projectRunView(p, m = p?.manifest) {
  if (!p || !m) return null;
  const registry = panelRunRegistry(), facts = runFacts(p, m);
  const entry = runEntryFor(registry, m);
  if (!entry) return null;
  const preferences = runPreferences(p, entry.declaration);
  // An unbuilt app starts from source. Keep that override separate from the saved Dev switch.
  const preferenceOverrides = 'dev' in preferences && !p.entryExists ? { dev: true } : undefined;
  const screens = { monitors: state.monitorsLoaded ? state.monitors : undefined, monitor: pickedMonitor(p), providers: state.pluginsLoaded ? state.plugins?.providers ?? [] : undefined };
  return runView(registry, { manifest: m, preferences, preferenceOverrides, runDefaults: p.runDefaults ?? null, facts, screens });
}
/** Launch backend: what the running app reports, by the parameter that shows it (its view, and how it was started). */
const runningValues = () => ({ flat: pendingRunValue('flat') ?? !!state.run?.flat, dev: state.run?.mode === 'dev' });
/**
 * A live run value the user just chose, shown until the running app reports it (or refuses it, or a few seconds pass):
 * renders in between, from a status or run event that still carries the old value, never flick the control back.
 */
const PENDING_RUN_MS = 5000;
const pendingRunValues = new Map();
function pendingRunValue(name) {
  const held = pendingRunValues.get(name);
  if (!held) return undefined;
  if (held.startedMs !== state.run?.startedMs || held.projectId !== state.run?.projectId || Date.now() - held.at > PENDING_RUN_MS) { pendingRunValues.delete(name); return undefined; }
  return held.value;
}
function holdRunValue(name, value) {
  pendingRunValues.set(name, { value, at: Date.now(), startedMs: state.run?.startedMs, projectId: state.run?.projectId });
  // Past the hold, the control shows what the app reports, once.
  setTimeout(() => { if (pendingRunValues.get(name)?.value === value && pendingRunValue(name) === undefined) renderDetail(); }, PENDING_RUN_MS + 50);
}
/** The run reported its values: a held one it now matches is settled. */
function settleRunValues(run) { if (pendingRunValues.get('flat')?.value === !!run?.flat) pendingRunValues.delete('flat'); }
const runDropdown = (f) => field(esc(f.label), f.dom.name, f.value, { options: f.options.map((option) => option.value),
  optionLabels: { ...Object.fromEntries(f.options.map((option) => [option.value, option.label])), ...(f.valueLabel !== undefined ? { [f.value]: f.valueLabel } : {}) }, raw: true, multiple: f.control === 'multi-select',
  // A screen that cannot be told from another one is shown, but cannot be chosen.
  disabledOptions: f.options.map((option) => option.value).filter((value) => value.startsWith('desktop:unidentified-')),
  disabled: f.disabled, title: f.tooltip ?? undefined, busyLabel: f.refreshing ? 'Refreshing' : null, inputAttributes: `data-run-param="${esc(f.id)}"` });
const domAttributes = (dom) => Object.entries(dom.attributes).map(([name, value]) => ` ${name}="${esc(value)}"`).join('');
/** A labelled switch on the line under the dropdowns; a forced one shows checked and disabled with its reason. */
function runSwitch(f) {
  const target = `${f.dom.id ? ` id="${esc(f.dom.id)}"` : ''}${domAttributes(f.dom)}${f.forced ? '' : ` data-run-param="${esc(f.id)}"`}`;
  const sides = f.sides ? ` aria-description="${esc(`${f.onLabel} when on, ${f.offLabel} when off`)}"` : '';
  // An inverted switch is on while its value is off (Perspective: on unless the app runs flat), so its label names
  // what on means and assistive technology reads that state.
  const on = f.inverted ? !f.value : !!f.value;
  const input = `<input type="checkbox" role="switch"${target}${f.inverted ? ' data-run-inverted' : ''} aria-labelledby="${esc(f.dom.labelId)}"${sides} data-no-tooltip ${on ? 'checked' : ''} ${f.disabled ? 'disabled' : ''}>`;
  // A switch declaring side labels names both positions beside it, from the design system's switch.
  const control = f.sides ? switchWithSides(input, { off: f.offLabel, on: f.onLabel, reversed: f.sides === 'on-left' }) : `<span class="xrb-switch">${input}</span>`;
  const tip = f.tooltip ? ` data-tooltip="${esc(f.tooltip)}"` : '';
  return renderField(`<span id="${esc(f.dom.labelId)}"${tip}>${esc(f.label)}</span>`, `<span class="settings-debug-switch run-option-switch"${tip}>${control}</span>`, { tag: 'div' });
}
/** A switch placed on the Platform row (Dev server): a compact pill beside the platform choice, never in the Run dialog. Its
 * class keeps the stylesheet the prerequisite installer pins by exact bytes (src/prerequisite-resources.ts). */
const runRowToggle = (f) => `<label class="toggle xrb-toggle-pill xrb-toggle-pill-compact dev-server-toggle"${f.tooltip ? ` data-tooltip="${esc(f.tooltip)}"` : ''}>
        <input type="checkbox" id="${esc(f.dom.id)}" data-run-param="${esc(f.id)}" ${f.value ? 'checked' : ''} ${f.disabled ? 'disabled' : ''}> ${esc(f.label)}</label>`;
/**
 * The app's Run fields from its declaration: dropdowns two to a row, then the switches on a line below them; `row` is
 * what sits on the Platform row. The Run dialog (`dialog`) leaves the Platform row out.
 */
function runParameterFields(p, view = projectRunView(p), { dialog = false } = {}) {
  if (!view) return [];
  const disabled = (state.plugins?.disabled ?? []).filter((plugin) => plugin.role === 'display').map((plugin) => plugin.name);
  const sources = runOptionSources(view, { monitor: pickedMonitor(p), monitors: state.monitors, providers: state.plugins?.providers ?? [], disabled, loaded: state.pluginsLoaded && state.monitorsLoaded });
  return runFieldViews(view, { sources, live: runningValues(), dialog, factsPending: !state.pluginsLoaded });
}
/**
 * Why Start cannot run the app now: a selected display or screen that is not available, once the displays and screens are
 * known (the panel refuses that Run too). Nothing is chosen in its place; choosing another one in General unblocks it.
 */
function runBlocker(p) {
  if (!p?.manifest || !state.pluginsLoaded || !state.monitorsLoaded) return null;
  const rp = runProject(p), view = projectRunView(rp);
  const param = view?.entry.declaration.parameters.find((candidate) => ['display-monitor', 'monitor'].includes(candidate.binding?.projection) && view.unavailable?.[candidate.id]);
  if (!param) return null;
  const label = runParameterFields(rp, view).find((f) => f.id === param.id)?.valueLabel ?? `${view.unavailable[param.id][0]} (not available)`;
  return `${label}: choose another one in Settings > General to run`;
}
function runParameterHtml(p, { dialog = false } = {}) {
  const view = projectRunView(p);
  if (!view) return { row: '', fields: '' };
  const fields = runParameterFields(p, view, { dialog });
  const dropdowns = fields.filter((f) => f.group === 'dropdowns').map(runDropdown).join('');
  const switches = fields.filter((f) => f.group === 'switches').map(runSwitch).join('');
  return { row: fields.filter((f) => f.group === 'platform-row').map(runRowToggle).join(''), fields: dropdowns + (switches ? `<div class="xrb-field-switches">${switches}</div>` : '') };
}
/** Launch backend: the running app follows its view switch (the browser preview page, or the host's view channel). */
function followRunningView(p, preference, input) {
  if (preference.name !== 'flat') return;
  if (isHeadset(p.manifest)) { signalPreviewProjection(p, preference.value); return; }
  // Held (editRunParameter) until the host reports it; a refused switch is put back once, with the error.
  api('POST', '/api/run/view', { flat: preference.value }).catch((error) => {
    pendingRunValues.delete('flat');
    input.checked = input.hasAttribute('data-run-inverted') ? !!preference.value : !preference.value;
    renderDetail();
    report(error);
  });
}
/**
 * One change of an app's saved Run settings: shown at once, saved in order with the ones before it. A refused one goes back to
 * what is saved, with the reason. `name` is the field whose dropdown shows the save. Resolves to whether it was saved.
 */
async function saveRunChoice(id, write, { name = '', after = () => {} } = {}) {
  const p = projectById(id);
  if (!p?.manifest) throw new Error('The app is no longer listed');
  if (projectRunning(p)) throw new Error('Stop the app to change its Run values');
  if (!runSettings.view(id)) await runSettings.ensure(id);
  const shownRun = () => runProject(projectById(id));
  if (!shownRun()?.runShown) {
    // The platform just chosen is still being saved: the change belongs to it, so it waits for that.
    const shown = platformChoiceOf(runProject(p).manifest);
    await platformFlow.settled(id);
    if (platformChoiceOf(shownRun()?.manifest ?? {}) !== shown) throw new Error('The platform was not changed. Make the change again.');
  }
  if (!shownRun()?.runShown) throw new Error('These settings belong to another platform than the app runs on. Choose the platform on Run first.');
  state.dirty = false;
  const saving = write();
  renderDetailAfterPress(true); after();
  const owner = () => name ? document.querySelector(`#detail .dropdown:has(input[name="${CSS.escape(name)}"])`) : null;
  const busy = name ? setTimeout(() => { busyFields.add(name); owner()?.setAttribute('aria-busy', 'true'); }, 150) : null;
  const ended = () => { clearTimeout(busy); busyFields.delete(name); owner()?.removeAttribute('aria-busy'); };
  try { await saving; ended(); }
  catch (error) {
    ended();
    if (error.data?.details?.reason === 'monitor-handle') await loadMonitors().catch(() => {});
    if (selected()?.id === id) renderSettingsRollback(name);
    document.dispatchEvent(new CustomEvent('run-settings-rolled-back', { detail: { id } }));
    toast({ id: `settings-input-rollback-${id}`, title: 'Not saved', message: error.message, tone: 'err' });
    return false;
  }
  after();
  return true;
}
/**
 * One Run field edit, on Run or in the Run dialog (`after` redraws the dialog): read through the app's declaration
 * (run-page-model.js), then saved as the app's Run choice. While the app runs, its view switch changes that run only.
 */
async function editRunParameter(project, input, { dialog = false, after = () => {} } = {}) {
  const p = runProject(projectById(project.id) ?? project), view = projectRunView(p);
  if (!view) return;
  const edit = runParameterEdit(view, input.dataset.runParam, input.type === 'checkbox' ? { checked: input.hasAttribute('data-run-inverted') ? !input.checked : input.checked } : { value: input.value }, { manifest: p.manifest, runDefaults: p.runDefaults ?? null });
  if (!edit) return;
  const effects = runEditEffects(edit, { dialog, liveChannel: projectRunning(p) });
  if (edit.preference?.name === 'dev') {
    if (!effects.live) localStorage.setItem(devPreferenceKeys(p)[0], edit.preference.value ? '1' : '0');
    if (effects.render) renderDetail(true);
    after();
    return;
  }
  if (effects.live) {
    // A change while the app runs reaches that run only, so the switch shows its saved value again when the run ends. A
    // value the running host will report back is held first, so this very render already shows it.
    if (edit.preference.name === 'flat' && !isHeadset(p.manifest)) holdRunValue('flat', !!edit.preference.value);
    if (effects.render) renderDetail(true);
    followRunningView(p, edit.preference, input);
    after();
    return;
  }
  if (projectRunning(p)) return;
  if (!sharedRun(p)) {
    // The platform's own declared field: a value of the app's manifest, shown at once and saved like its other settings.
    const saving = settingsWriter.enqueue(p.id, p.served?.manifest ?? p.manifest, savedManifest(p, edit.manifest), { rollbackOnError: true });
    representProject(p.id); state.dirty = false;
    renderDetailAfterPress(true); after();
    await saving; await loadProjects();
    after();
    return;
  }
  const { id, optionSource } = edit.param, screen = optionSource && input.value.startsWith('desktop:') ? input.value.slice('desktop:'.length) : null;
  await saveRunChoice(p.id, () => screen ? runSettings.monitor(p.id, screen) : runSettings.edit(p.id, (saved) => runFieldValues(saved, id, edit.value)),
    { name: input.type === 'checkbox' ? '' : input.name, after });
}

/**
 * Whether the fields Run shows are the saved Run settings of Desktop, Browser or Headset. A platform a plugin declares with
 * its own fields keeps those in the app's manifest, and has no Run presets.
 */
function sharedRun(p) {
  const entry = runEntryFor(panelRunRegistry(), p.manifest);
  return !!entry && (entry.runPlatform.startsWith('core:') || !!runPlatformOn(platformChoiceOf(p.manifest), 'build'));
}

// Run presets: each platform's named values, kept by the panel. Applying one copies its values to the app; only Save preset
// writes one. Run, Build and Publish use the values the app shows.
let runPresetMenu = null, runPresetSlot = null, runPresetFor = null;
/** The one Run presets icon sits in lower Settings' header, before its chevron, on every workflow tab; one menu per app. */
function syncRunPresets(el, p) {
  const slot = el.querySelector(':scope > .component-settings-card [data-run-presets]');
  if (!slot || !sharedRun(p)) { runPresetMenu?.close(); return; }
  runPresetSlot ??= Object.assign(document.createElement('span'), { className: 'run-presets run-presets-menu' });
  if (runPresetFor !== p.id) {
    runPresetMenu?.dispose(); runPresetFor = p.id;
    runPresetMenu = mountRunPresets(runPresetSlot, runPresetOptions(p.id));
  } else runPresetMenu.refresh();
  slot.replaceWith(runPresetSlot);
}
/** What every Run presets menu of one app reads and writes; `after` runs once a change landed. */
const runPresetOptions = (projectId, after = () => {}) => ({ projectId, settings: runSettings, onError: report, after,
  locked: () => { const p = projectById(projectId); return !!p && projectRunning(p); },
  // The Run platform the page shows, which names the menu until the first read answers.
  platform: () => { const p = projectById(projectId); return (p && runEntryFor(panelRunRegistry(), runProject(p).manifest)?.ownerKey) ?? null; } });
// The runtime's cursor styles with their names (GET /api/cursor-styles), read once.
let cursorChoices = null, cursorChoicesLoad = null;
const loadCursorChoices = () => cursorChoicesLoad ??= api('GET', '/api/cursor-styles')
  .then((choices) => { cursorChoices = choices; if (selected()) renderDetail(true); })
  .catch(() => { cursorChoicesLoad = null; });
// The runtime's own cursor drawing (the scene arrow, the ring), loaded once for the preview.
let cursorDrawing = null, cursorDrawingLoad = null;
const loadCursorDrawing = () => cursorDrawingLoad ??= import('/sdk/interaction/core/cursor-drawing.js')
  .then((module) => { cursorDrawing = module; if (selected()) renderDetail(true); })
  .catch(() => { /* no preview; the choice still works */ });
/** Auto as the run will resolve it: the scene arrow in 3D on a panel display, the system pointer otherwise. */
const autoCursorFor = (p) => {
  // Cursor is a backend setting: observe the host/Browser declaration, not a plugin's own parameter record.
  const run = projectRunView(p, { ...p.manifest, platform: undefined })?.snapshot.effective;
  return run && !run.flat && run.display.display !== 'desktop' ? 'arrow' : 'system';
};
/**
 * The cursor itself, whole, as the runtime draws it: the scene arrow, the drawn system pointer (System, and Auto where it
 * resolves to the system pointer), or the ring. A data URL and its width-to-height ratio, made once per style; null before
 * the drawing code has loaded. Its size follows the scale (cursorPreviewShare).
 */
const cursorPreviewImages = new Map();
function cursorPreviewImage(style) {
  if (!cursorDrawing) { void loadCursorDrawing(); return null; }
  const key = style === 'ring' || style === 'ring-dot' ? `${style}:${getComputedStyle(document.documentElement).getPropertyValue('--fg').trim()}` : style;
  if (cursorPreviewImages.has(key)) return cursorPreviewImages.get(key);
  const art = document.createElement('canvas'), ctx = art.getContext('2d');
  if (!ctx) return null;
  art.width = art.height = cursorDrawing.ARROW_TEXTURE_SIZE;
  let crop = [0, 0, art.width, art.height];
  if (style === 'ring' || style === 'ring-dot') {
    cursorDrawing.drawRing(ctx, art.width, style === 'ring-dot', getComputedStyle(document.documentElement).getPropertyValue('--fg').trim() || '#ffffff');
  } else {
    const arrow = style === 'arrow', points = arrow ? cursorDrawing.ARROW_POINTS : cursorDrawing.POINTER_POINTS;
    (arrow ? cursorDrawing.drawArrow : cursorDrawing.drawPointer)(ctx);
    // The drawing's own pixels with room for its outline and shadow.
    const [[minX, minY], [maxX, maxY]] = points.reduce(([lo, hi], [x, y]) => [[Math.min(lo[0], x), Math.min(lo[1], y)], [Math.max(hi[0], x), Math.max(hi[1], y)]], [[Infinity, Infinity], [-Infinity, -Infinity]]);
    const pad = arrow ? 38 : 30;
    crop = [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad];
  }
  const out = document.createElement('canvas'), fit = 120 / crop[3];
  out.width = Math.round(crop[2] * fit); out.height = 120;
  out.getContext('2d')?.drawImage(art, ...crop, 0, 0, out.width, out.height);
  const image = { src: out.toDataURL('image/png'), ratio: crop[2] / crop[3] };
  cursorPreviewImages.set(key, image);
  return image;
}
/**
 * The preview's size in its slot (a square one dropdown high, at the first column's end): the default, 1, is a pointer's
 * size (60% of the slot) and the largest scale fills the slot, the steps between evenly, so the drawn size is clamped to the
 * slot. It grows and shrinks about the slot's centre; the slot and the dropdown never move or change size.
 */
const cursorPreviewShare = (scale, range) => 0.6 + 0.4 * (Math.min(range.max, Math.max(range.min, scale)) - range.min) / (range.max - range.min);
const cursorPreviewCss = (share, ratio) => `height: calc(var(--xrb-select-h) * ${(share * Math.min(1, 1 / ratio)).toFixed(4)}); aspect-ratio: ${ratio.toFixed(4)}`;
/** Draws the preview at a scale, in place, while the slider moves. */
function showCursorPreviewScale(scale) {
  const img = document.querySelector('.cursor-preview img'), ratio = Number(img?.dataset.ratio);
  if (img && Number.isFinite(scale) && ratio > 0) img.style.cssText = cursorPreviewCss(cursorPreviewShare(scale, cursorScaleRange()), ratio);
}
const cursorScaleRange = () => cursorChoices?.scale ?? { min: 1, max: 5, step: 0.1, default: 1 };
/**
 * Settings' MOUSE section: the app's own cursor style (the Cursor field), shown while Mouse is among the RUN section's inputs. Cursor lists
 * the runtime's styles with one Ring entry. Right after it, the cursor the run shows; then Ring's Dot switch (ring /
 * ring-dot underneath), and any later option after that. Unset, it shows the runtime default.
 */
const cursorDotKey = (p) => `panel.cursorDot.${p.id}`;
/** Ring's last Dot choice for this app, so Ring -> System -> Ring keeps it. */
const rememberedCursorDot = (p) => { try { return localStorage.getItem(cursorDotKey(p)) === '1'; } catch { return false; } };
const rememberCursorDot = (p, on) => { try { localStorage.setItem(cursorDotKey(p), on ? '1' : '0'); } catch { /* this view only */ } };
/**
 * Whether the Build tab packages this app for a WebXR platform: a platform whose packager declares the WebXR target
 * (the panel lists those as headsetPlatforms; today Headset). Such a package runs in a headset browser with no mouse
 * cursor, so Settings has no MOUSE there. Browser (WebXR without a platform), Desktop, Station, Run and Publish keep it.
 */
function buildsForHeadset(p) {
  const m = p.manifest;
  return m?.target === 'webxr' && !!m.platform && (pluginsView()?.headsetPlatforms ?? []).includes(m.platform) && projectSurface(p) === 'build';
}
/** The app's manifest as it is on another platform choice, with that choice's own Display and Input. */
function settingsManifestFor(m, choice) {
  if (choice === platformChoiceOf(m)) return m;
  try { return switchRunSettings(m, selectPlatform(m, choice), choice); } catch { return m; }
}
/** The MOUSE section; shown only where the platform's Run declaration shows the `mouse` feature (renderDetail). */
function cursorSettingsField(p) {
  // While the app runs, its temporary cursor shows; the saved one is back when the run ends.
  const live = runOverrides(p)?.cursor;
  const m = live ? { ...p.manifest, cursor: live.cursor, cursorScale: live.cursorScale } : p.manifest;
  if (m?.kind !== 'app') return '';
  if (!cursorChoices) void loadCursorChoices();
  const styles = (cursorChoices?.styles ?? []).filter((style) => style.value !== 'ring-dot');
  const label = (value) => cursorChoices?.styles.find((style) => style.value === value)?.label ?? value;
  const stored = m.cursor ?? cursorChoices?.default ?? '', style = stored === 'ring-dot' ? 'ring' : stored;
  const choice = field('Cursor', 'cursor', style, { options: styles.map((entry) => entry.value),
    optionLabels: Object.fromEntries(styles.map((entry) => [entry.value, entry.label])), raw: true, busyLabel: cursorChoices ? null : 'Loading' });
  // The preview: no tile, label or caption (Auto shows the cursor it resolves to, like any option); an empty label line keeps
  // it on the dropdown's row, centred on it. The dropdown fills the first column up to the preview, whose fixed slot ends on the column's right edge.
  // A scale stored below the minimum (from before it was 1) shows, and is used, as the minimum.
  const range = cursorScaleRange(), scale = typeof m.cursorScale === 'number' ? Math.min(range.max, Math.max(range.min, m.cursorScale)) : range.default;
  const shown = stored === 'auto' ? autoCursorFor(p) : stored, image = cursorChoices ? cursorPreviewImage(shown) : null;
  const preview = `<div class="xrb-field-label cursor-preview-field" aria-hidden="true"><span class="cursor-preview-spacer">&nbsp;</span><span class="cursor-preview" data-cursor-preview="${esc(shown)}" title="${esc(label(shown))}"><span class="cursor-preview-mark">${image ? `<img src="${image.src}" data-ratio="${image.ratio.toFixed(4)}" alt="">` : ''}</span></span></div>`;
  // Ring's Dot switch (the Debug Overlay's switch control): an option of that cursor only, on the next row.
  const dotOn = stored === 'ring-dot' || stored !== 'ring' && rememberedCursorDot(p);
  const dot = style === 'ring' ? renderField('<span id="settings-cursor-dot-label">Dot</span>', `<span class="settings-debug-switch"><span class="xrb-switch"><input type="checkbox" role="switch" name="cursorDot" id="settings-cursor-dot" aria-labelledby="settings-cursor-dot-label" data-no-tooltip ${dotOn ? 'checked' : ''}></span></span>`, { tag: 'div' }) : '';
  const scaleField = numberSliderField('Scale', 'cursorScale', range, scale);
  // Row 1: Cursor and its preview fill the first column, Scale (the panel's number field and slider) the second. Row 2, only
  // when the chosen cursor has options of its own (Ring's Dot), starts under Cursor; later such options follow on it.
  // Cursor, Dot and Scale stay live while the app runs: a change is saved and reaches the running app at once.
  return `<div class="xrb-stack component-settings-group cursor-settings-group"><h2>Mouse</h2><div class="settings-grid"><div class="cursor-first">${choice}${preview}</div>${scaleField}${dot ? `<div class="cursor-options">${dot}</div>` : ''}</div></div>`;
}
/** Rendering choices; the runtime's ANTIALIAS_MODES and RENDER_SCALE (rendering-settings.ts) are the source, pinned by a test. */
const ANTIALIAS_CHOICES = [['auto', 'Auto'], ['off', 'Off'], ['msaa-2', 'MSAA 2x'], ['msaa-4', 'MSAA 4x'], ['msaa-8', 'MSAA 8x'], ['fxaa', 'FXAA'], ['smaa', 'SMAA']];
const RENDER_SCALE_CHOICES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const QUALITY_CHOICES = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const AO_CHOICES = [['off', 'Off'], ['half', 'Half'], ['full', 'Full']];
const FOLLOW_RENDERING = '~follow';
const scaleLabel = (value) => `${Number((value * 100).toFixed(4))}%`;
/** Saved Render choices; while running the same controls apply to that run only. */
function renderingSettingsField(p, { divider = false } = {}) {
  const m = p.manifest;
  if (m?.kind !== 'app' || isHeadset(m)) return '';
  const locked = !!p.readOnly, title = locked ? 'Duplicate this app to change its rendering' : undefined;
  const live = runOverrides(p);
  const intent = live?.rendering ?? renderIntent(m);
  // What was chosen here, over the app's own: only that can be cleared again.
  const chosen = live?.rendering ?? (p.runShown ? runSettings.view(p.id)?.values.render : null) ?? {};
  const values = renderValues(m, intent, live?.renderingBaseline);
  const { antialias, renderScale, ambientOcclusion } = values;
  const match = matchingQuality(values);
  // A tuple can match without a complete preset being applied. Give that display-only state its own key so
  // picking the matching preset still changes the value and applies its profile as well as the three fields.
  const complete = intent.preset === match && Object.keys(intent).length === 1;
  const selectedQuality = match && !complete ? `~match:${match}` : match;
  const matchLabel = QUALITY_CHOICES.find(([id]) => id === match)?.[1];
  const choose = (label, key, value, choices, tooltip, defaultLabel = 'Not reported', disabledOptions = []) => {
    const follow = key !== 'quality' && Object.hasOwn(chosen, key);
    const options = follow ? [...choices, [FOLLOW_RENDERING, 'Clear override']] : choices;
    return field(label, `rendering.${key}`, value, {
      options: options.map(([id]) => id), optionLabels: {
        ...Object.fromEntries(options), ...(key === 'quality' && matchLabel ? { [selectedQuality]: matchLabel } : {}),
      }, defaultLabel, placeholder: key === 'quality' && matchLabel ? matchLabel : defaultLabel,
      disabledOptions, raw: true, disabled: locked, title: title ?? tooltip,
    });
  };
  const quality = choose('Quality', 'quality', selectedQuality, QUALITY_CHOICES,
    matchLabel && !complete ? `Values match ${matchLabel}. Select it to apply the complete preset.` : 'Apply a complete rendering preset.', 'Custom');
  const occlusion = choose('Ambient Occlusion', 'ambientOcclusion', ambientOcclusion, AO_CHOICES, 'Adds contact shading to opaque scenery. Half uses fewer pixels in each eye.');
  const aa = choose('Anti-aliasing', 'antialias', antialias, ANTIALIAS_CHOICES, 'Auto uses browser multisampling in 2D, none side by side. MSAA multisamples each eye; FXAA and SMAA filter it.');
  const specialScale = renderScale != null && !RENDER_SCALE_CHOICES.includes(renderScale);
  const scales = (specialScale ? [...RENDER_SCALE_CHOICES, renderScale].sort((a, b) => a - b) : RENDER_SCALE_CHOICES).map(value => [String(value), scaleLabel(value)]);
  const resolution = choose('Render scale', 'renderScale', renderScale == null ? '' : String(renderScale), scales,
    'Pixels drawn per view pixel of each eye: above 100% supersamples (sharper, slower), below saves GPU.', 'Not reported', specialScale ? [String(renderScale)] : []);
  const reset = `<div><button type="button" class="ghost" data-reset-rendering ${locked || !Object.keys(chosen).length ? 'disabled' : ''}>Reset rendering</button></div>`;
  return `<div class="xrb-stack component-settings-group rendering-settings-group${divider ? ' xrb-section-divider' : ''}"><h2>Render</h2><div class="settings-grid">${quality}${occlusion}${aa}${resolution}</div>${reset}</div>`;
}
const appSettingRun = p => projectRunning(p) ? state.run.startedMs : null;
// Mouse Scale and App ranges: the number is the form field; the slider only mirrors and commits it.
function numberSliderField(label, name, range, value, { disabled = false, title = '', error = '' } = {}) {
  const scale = name === 'cursorScale', unit = range.unit ?? '', shown = esc(`${value}${unit}`);
  const attrs = `min="${range.min}" max="${range.max}" step="${range.step}" value="${value}"${disabled ? ` disabled title="${esc(title)}"` : ''}`;
  const numberLabel = scale ? 'id="settings-cursor-scale" aria-labelledby="settings-cursor-scale-label"' : `aria-label="${label} value"`;
  const sliderLabel = scale ? 'data-cursor-scale-range aria-label="Scale slider"' : `data-xrb-range-fill data-app-setting-range="${esc(unit)}" aria-label="${label}"${unit ? ` aria-valuetext="${shown}"` : ''}`;
  return renderField(scale ? '<span id="settings-cursor-scale-label">Scale</span>' : label, `<span class="${scale ? 'cursor-scale-row' : 'app-setting-range-row'}">
    <input type="number" name="${name}" ${numberLabel} ${attrs} required${error ? ' aria-invalid="true"' : ''}>
    <input type="range" class="xrb-range" ${sliderLabel} ${attrs}>
    ${scale ? '' : `<span data-app-setting-value aria-hidden="true">${shown}</span>`}</span>`, { tag: 'div', error });
}
function wireNumberSlider(slider) {
  const number = slider.parentElement.querySelector('input[type="number"]');
  slider.addEventListener('input', () => { number.value = slider.value; syncNumberSlider(number); });
  slider.addEventListener('change', () => number.dispatchEvent(new Event('change', { bubbles: true })));
  number.addEventListener('input', () => { if (number.validity.valid) syncNumberSlider(number); });
  number.addEventListener('blur', () => {
    // Reverting the text before blur fires no change. Finish the form edit against the latest project.
    if (state.dirty) discardNumberEdit(number);
  });
  syncNumberSlider(number);
}
function clearAppSettingError(input) {
  if (!state.fieldErrors[input.name]) return;
  delete state.fieldErrors[input.name];
  setFieldError(input);
  // Initial errors from renderField sit outside the compound control.
  input.closest('.xrb-field-label')?.querySelector(':scope > .field-error')?.remove();
}
function currentNumberValue(number) {
  const p = runProject(selected());
  if (!p?.manifest) return;
  const live = runOverrides(p);
  if (number.name === 'cursorScale') return live?.cursor?.cursorScale ?? p.manifest.cursorScale ?? cursorScaleRange().default;
  const id = number.name.slice('appSettings.'.length);
  return live?.appSettings?.[id] ?? p.manifest.appSettingValues?.[id] ?? p.manifest.appSettings?.find(s => s.id === id)?.default;
}
function restoreNumberSlider(number) {
  if (!number?.matches('input[type="number"]') || !number.closest('.cursor-scale-row, .app-setting-range-row')) return;
  const value = currentNumberValue(number);
  if (value === undefined) return;
  if (!state.dirty || document.activeElement !== number) number.value = String(value);
  number.defaultValue = String(value);
  syncNumberSlider(number, value);
}
function discardNumberEdit(number) {
  state.dirty = false;
  if (!state.detailRefreshPending) return restoreNumberSlider(number);
  // A press on a different stepper can cause this blur. Give it the new value before the click runs,
  // but leave its button in place until the press (or the browser's Tab navigation) has finished.
  number.form.querySelectorAll(':is(.cursor-scale-row, .app-setting-range-row) input[type="number"]').forEach(restoreNumberSlider);
  setTimeout(() => { if (number.isConnected && state.detailRefreshPending) renderDetailAfterPress(); });
}
function settingsFocusTarget() {
  const active = document.activeElement;
  if (!active?.closest('.component-settings-card')) return;
  if (active.id) return `#${CSS.escape(active.id)}`;
  const step = active.dataset.numberStep;
  const number = active.closest('.xrb-number-control, .cursor-scale-row, .app-setting-range-row')?.querySelector('input[type="number"]');
  const field = number ?? active.closest('.dropdown')?.querySelector('input[name]') ?? active;
  if (!field.name) return;
  const named = `[name="${CSS.escape(field.name)}"]`;
  if (step) return `#component-settings .xrb-number-control:has(${named}) [data-number-step="${step}"]`;
  if (active.type === 'range') return `#component-settings :is(.cursor-scale-row, .app-setting-range-row):has(${named}) input[type="range"]`;
  if (active.matches('.dropdown-btn')) return `#component-settings .dropdown:has(${named}) .dropdown-btn`;
  return `#component-settings ${named}`;
}
function renderSettingsRollback(name) {
  // Focus may already be on an unrelated control. Restore the failed field before the ordinary form refresh.
  if (name) restoreNumberSlider($(`#component-settings input[type="number"][name="${CSS.escape(name)}"]`));
  renderDetail();
  for (const dropdown of document.querySelectorAll('#settings .dropdown, #component-settings .dropdown')) refreshDropdown(dropdown);
}
function syncNumberSlider(number, value = number.value) {
  const slider = number.closest('.cursor-scale-row, .app-setting-range-row')?.querySelector('input[type="range"]');
  if (!slider) return;
  slider.value = value;
  if (slider.hasAttribute('data-cursor-scale-range')) return showCursorPreviewScale(slider.valueAsNumber);
  const unit = slider.dataset.appSettingRange, text = `${slider.value}${unit}`;
  slider.parentElement.querySelector('[data-app-setting-value]').textContent = text;
  if (unit) slider.setAttribute('aria-valuetext', text);
}
// Restore reverted controls in place, not the whole form. An input may already contain a newer, uncommitted draft.
function restoreAppSettingsFields(previous, saved) {
  for (const setting of saved?.appSettings ?? []) {
    const name = setting.id;
    const optimistic = previous?.appSettingValues?.[name] ?? setting.default;
    const restored = saved.appSettingValues?.[name] ?? setting.default;
    if (optimistic === restored) continue;
    const input = $('#component-settings')?.querySelector(`[name="appSettings.${CSS.escape(name)}"]`);
    if (!input || input.disabled) continue;
    if (setting.type === 'toggle') {
      if (input.checked === optimistic) input.checked = restored;
    } else if (input.closest('.app-setting-range-row')) {
      restoreNumberSlider(input);
    } else if (input.value === String(optimistic)) {
      input.defaultValue = input.value = String(restored);
      const dropdown = input.closest('.dropdown');
      if (dropdown) refreshDropdown(dropdown);
    }
  }
}
function hasAppSettingSlider(setting) {
  const { control, min, max, step } = setting;
  if (control !== 'slider' || !Number.isFinite(min) || !Number.isFinite(max) || max <= min || !Number.isFinite(step) || step <= 0) return false;
  // Use the range input's native decimal step rules rather than comparing binary floats (e.g. 0.1 + 0.2).
  const probe = document.createElement('input');
  probe.type = 'range';
  probe.min = String(min);
  probe.max = String(max);
  probe.step = String(step);
  probe.value = probe.min;
  probe.stepUp();
  return probe.valueAsNumber > min;
}
function appSettingsField(p) {
  const settings = p.manifest?.appSettings;
  if (!settings?.length) return '';
  const values = { ...p.manifest.appSettingValues, ...runOverrides(p)?.appSettings };
  const disabled = !!p.readOnly, title = disabled ? 'Duplicate this app to change its app settings' : '';
  const controls = settings.map(setting => {
    const name = `appSettings.${setting.id}`, label = esc(setting.label), value = values[setting.id] ?? setting.default;
    if (setting.type === 'enum') return field(label, name, value, { raw: true, disabled, title,
      options: setting.choices.map(choice => choice.id), optionLabels: Object.fromEntries(setting.choices.map(choice => [choice.id, choice.label])) });
    const lock = disabled ? 'disabled' : '';
    if (setting.type === 'toggle') return renderField(label, `<span class="xrb-switch" title="${esc(title)}"><input type="checkbox" role="switch" name="${name}" aria-label="${label}" ${value ? 'checked' : ''} ${lock}></span>`);
    if (setting.type === 'text') {
      const error = !disabled && state.fieldErrors[name];
      return renderField(label, `<input type="text" data-app-setting-text name="${name}" aria-label="${label}" title="${esc(title)}" value="${esc(value)}"${setting.maxLength ? ` maxlength="${setting.maxLength}"` : ''}${setting.format === 'url' ? ' inputmode="url"' : ''}${error ? ' aria-invalid="true"' : ''} ${lock}>`, { error });
    }
    const bounds = `min="${setting.min}" max="${setting.max}" step="${setting.step}"`;
    if (hasAppSettingSlider(setting)) {
      return numberSliderField(label, name, setting, value, { disabled, title, error: !disabled && state.fieldErrors[name] });
    }
    return renderField(label, `<input type="number" name="${name}" aria-label="${label}" title="${esc(title)}" ${bounds} value="${value}" required ${lock}>`);
  });
  return `<section class="xrb-stack settings-subgroup app-own-settings"><div class="settings-grid">${controls.join('')}</div></section>`;
}

/** A Settings section: its stable key names its tab, its saved place and its panel. */
const settingsSection = (key, title, body, extra = '') => body ? `<div class="xrb-stack component-settings-group" data-settings-key="${key}"${extra}>${title}${body}</div>` : '';
/**
 * Lower Settings' sections for the app as the Run tab shows it (`rp`): GENERAL, MOUSE, HANDS, DEBUG and RENDER where the
 * active Run platform applies them, then APP, always last. `p` is the app on the tab shown, whose run lock applies.
 */
function lowerSettingsHtml(p, rp) {
  const m = rp.manifest;
  const general = runParameterHtml(rp).fields;
  const features = runSettingsFeatures(projectRunView(rp), { capabilities: platformCapabilities(m, state.plugins) });
  const presets = (rp.handPresets ?? []).filter(preset => preset.id !== 'default');
  // An unset choice follows the list's first preset; a chosen one that was deleted stays chosen and says so.
  // `default` and `custom`, which an app may still hold from before, are no preset of the list: they read as unset.
  const chosenPreset = ['default', 'custom'].includes(m.handPreset) ? undefined : m.handPreset;
  const missingPreset = !!chosenPreset && !presets.some(preset => preset.id === chosenPreset);
  const appPreset = chosenPreset ?? presets[0]?.id ?? '', presetId = missingPreset ? '' : appPreset;
  // Hands settings belong to apps that take hand input where the platform runs the preset's hands; its readiness shows beside it.
  const usesHands = features.includes('hands');
  if (usesHands && presetId) refreshHandPresetStatus(presetId);
  // The gear opens this preset's Hands adjustments (Transform, Display) in a dialog, also while the app runs.
  const handsHeading = `<div class="component-settings-heading"><h2>Hands</h2><button type="button" class="xrb-icon-button" data-hands-adjust="${esc(presetId)}" aria-label="Adjust Hands" data-tooltip="Adjust Hands" ${presetId ? '' : 'disabled'}>${iconSvg('settings')}</button></div>`;
  const hands = usesHands ? `<div class="settings-grid">${field('Preset', 'handPreset', appPreset, { options: presets.map(preset => preset.id), optionLabels: { ...Object.fromEntries(presets.map(preset => [preset.id, preset.name])), ...(missingPreset ? { [appPreset]: 'Deleted preset (not available)' } : {}) }, raw: true, defaultLabel: 'No presets', disabled: projectRunning(p) || !presets.length, after: presetId ? `<span class="status-chips">${presetStatusHtml(presetId, rp.id)}${moreChipHtml()}${handsInUseHtml()}</span>` : '' })}</div>` : '';
  // The in-app Debug overlay: where the platform declares it (platform-declarations.js) and the Debug module is installed.
  const debug = features.includes('debug') ? debugSettingsHtml(rp) : '';
  const mouse = features.includes('mouse') ? cursorSettingsField(rp) : '';
  const sections = [
    settingsSection('general', '<h2>General</h2>', general ? `<div class="settings-grid xrb-field-grid inline runtime-settings">${general}</div>` : ''),
    mouse.replace('class="xrb-stack component-settings-group cursor-settings-group"', 'class="xrb-stack component-settings-group cursor-settings-group" data-settings-key="mouse"'),
    usesHands ? settingsSection('hands', handsHeading, hands) : '',
    settingsSection('debug', '<h2>Debug</h2>', debug),
    renderingSettingsField(rp).replace('class="xrb-stack component-settings-group rendering-settings-group"', 'class="xrb-stack component-settings-group rendering-settings-group" data-settings-key="render"'),
    appSectionHtml(p, rp, features),
  ].filter(Boolean);
  return sections.map((section, index) => index ? section.replace('component-settings-group', 'component-settings-group xrb-section-divider') : section).join('');
}
/** DEBUG: the Overlay switch and the Close button, saved for the app's next runs. */
function debugSettingsHtml(p) {
  const m = p.manifest, layouts = activity.debug.layouts(), chosen = activity.debug.selection(p), on = activity.debug.overlayOn(p);
  // Layouts: any of the Debug library's, in its order; a deleted one is silently gone. The overlay needs at least one.
  const picker = field('Layouts', 'debugLayouts', chosen, { options: layouts.map((layout) => layout.id), optionLabels: Object.fromEntries(layouts.map((layout) => [layout.id, layout.name])),
    raw: true, multiple: true, defaultLabel: layouts.length ? 'None' : 'No layouts', disabled: !layouts.length });
  const empty = !chosen.length, tip = empty ? ' data-tooltip="Choose a layout to show the overlay"' : '';
  const overlay = renderField('<span id="settings-debug-overlay-label">Overlay</span>', `<span class="settings-debug-switch"${tip}><span class="xrb-switch"><input type="checkbox" role="switch" id="settings-debug-overlay" aria-labelledby="settings-debug-overlay-label" data-no-tooltip ${on ? 'checked' : ''} ${empty ? 'disabled' : ''}></span></span>`, { tag: 'div' });
  return `<div class="settings-grid">${picker}${overlay}${closeButtonField(m)}</div>`;
}
/**
 * APP, pinned last and always present: the app's own settings, then the settings of each library it exposes (UI Kit's Theme),
 * then its controller mapping where the platform has controllers. Each keeps its own storage and live behaviour; none is a
 * Run value. An app with none of them says so.
 */
function appSectionHtml(p, rp, features) {
  const m = rp.manifest;
  const own = appSettingsField(rp);
  const live = runOverrides(rp)?.componentSettings;
  const libraries = (rp.componentGroups ?? []).map(group => {
    const value = name => live?.[group.id]?.[name] ?? m.componentSettings?.[group.id]?.[name] ?? group.values[name];
    const values = Object.fromEntries(Object.keys(group.parameters).map(name => [name, value(name)]));
    // A parameter with `when` shows only while its sibling parameters have those values (Accent colour for Accent).
    const shown = Object.entries(group.parameters).filter(([, parameter]) => Object.entries(parameter.when ?? {}).every(([sibling, wanted]) => values[sibling] === wanted));
    // A library named like the section (App) says it is the library, so the two groups read apart.
    const title = group.label.trim().toLowerCase() === 'app' ? `${group.label} (library)` : group.label;
    return `<section class="xrb-stack settings-subgroup" data-settings-library="${esc(group.id)}"><h3 class="xrb-section-label">${esc(title)}</h3><div class="settings-grid">${shown.map(([name, parameter]) => parameter.type === 'color'
      ? colorField(esc(parameter.label), `componentSettings.${group.id}.${name}`, values[name])
      : field(esc(parameter.label), `componentSettings.${group.id}.${name}`, values[name], { options: parameter.options.map(option => option.value), optionLabels: Object.fromEntries(parameter.options.map(option => [option.value, option.label])), raw: true })).join('')}</div></section>`;
  });
  // Controllers: a Headset app's controller mapping schema, drawn on each controller side its platform declares.
  const hands = ['left', 'right'].filter((hand) => features.includes(`controller-${hand}`));
  const controllers = hands.length ? `<section class="xrb-stack settings-subgroup controller-settings" data-controller-group><div class="settings-subgroup-heading"><h3 class="xrb-section-label" id="controller-settings-title">Controllers</h3><span class="controller-presets" data-controller-presets></span></div>${controllerSettingsHtml(rp, { running: projectRunning(p), hands })}</section>` : '';
  const parts = [own, ...libraries, controllers].filter(Boolean);
  const body = parts.length ? parts.map((part, index) => index ? part.replace('settings-subgroup', 'settings-subgroup xrb-section-divider') : part).join('') : '<p class="xrb-help settings-empty">No app settings.</p>';
  return `<div class="xrb-stack component-settings-group app-settings-group" data-settings-key="app"><h2>App</h2>${body}</div>`;
}

const previewPath = (p) => `/preview/${p.id.split('/').map(encodeURIComponent).join('/')}/`;
const previewTokenKey = (p) => `panel.previewToken.${p.id}`;
const previewProjectionChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('app-preview-projection');
const legacyPreviewProjectionChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('xrb-preview-projection');
function signalPreviewProjection(p, flat) {
  const route = previewPath(p), projection = flat ? 'orthographic' : 'perspective';
  previewProjectionChannel?.postMessage({ route, projection });
  legacyPreviewProjectionChannel?.postMessage({ route, projection });
  const token = sessionStorage.getItem(previewTokenKey(p));
  if (token) void api('POST', '/api/preview/projection', { route, token, projection }).catch(report);
}

async function startManagedRun(p, mode, flat, request) {
  const progress = reserveJobProgress();
  while (settingsWriter.entry(p.id)?.running) await settingsWriter.entry(p.id).running;
  if (settingsWriter.entry(p.id)?.error) { renderSettingsStatus(); return; }
  const previousRun = state.run;
  state.run = { projectId: p.id, mode, flat, phase: 'starting', startedMs: Date.now() };
  renderDetail(true);
  renderRun();
  try {
    const started = await request();
    if (started?.kind === 'run' || started?.kind === 'preview-run') {
      const done = await followStartedJobInPlace(location.origin, started, {
        progress,
        onRetry: () => startManagedRun(p, mode, flat, request),
        onJob(job) { state.jobs.set(job.id, job); renderJobsSoon(); },
      });
      if (done?.state !== 'done') {
        state.run = previousRun; renderRun(); renderDetail(); return;
      }
    }
    await loadRun();
    renderDetail();
  } catch (error) {
    state.run = previousRun;
    renderRun();
    renderDetail();
    if (progress.hasOtherProgress && !isRestartingResponse(error) && !isPanelNetworkError(error)) {
      toast({ id: 'run-start-failed', title: 'Run could not start', message: error?.message ?? String(error), tone: 'warn' });
      return;
    }
    throw error;
  }
}

async function stopManagedRun() {
  const previousRun = state.run;
  if (!previousRun || previousRun.phase === 'idle' || previousRun.phase === 'stopping') return;
  state.run = { ...previousRun, phase: 'stopping' };
  renderDetail(true);
  renderRun();
  try {
    await api('POST', '/api/run/stop');
    if (previousRun.projectId) sessionStorage.removeItem(`panel.previewToken.${previousRun.projectId}`);
    await loadRun();
    renderDetail();
  } catch (error) {
    state.run = previousRun;
    renderRun();
    renderDetail();
    throw error;
  }
}

/**
 * vscode:// link to a workspace file. The browser hands it to VS Code itself, which then comes to the
 * front (a window opened by the background panel server would stay behind the browser).
 */
function vscodeLink(workspaceRelative) {
  const root = (state.repo ?? '').replace(/\\/g, '/');
  return `vscode://file/${root}/${workspaceRelative}`.replace(/ /g, '%20');
}

function renderDetail(force = false) {
  const p = selected();
  // Keep settings the developer is editing, but never leave a stale Start action for an invalid manifest.
  if (state.dirty && !force) {
    state.detailRefreshPending = true;
    if (!p?.manifest) syncRunDock(p);
    return;
  }
  // Nor cut a card height animation short (a platform save's own refresh arrives mid-animation): render after it.
  const animating = (state.detailAnimationUntil ?? 0) - performance.now();
  if (!force && animating > 0) {
    if (!p?.manifest) syncRunDock(p);
    clearTimeout(state.detailRenderTimer);
    state.detailRenderTimer = setTimeout(() => renderDetail(), animating);
    return;
  }
  const focusTarget = state.detailRefreshPending && !force && settingsFocusTarget();
  state.detailRefreshPending = false;
  state.dirty = false;
  ensureRunSettings(p);
  const el = $('#detail');
  const toolsMenu = $('#project-tools-menu');
  const toolsHadFocus = document.activeElement === $('#project-tools');
  if (!toolsMenu.hidden && (!p || toolsMenu.dataset.project !== p.id)) closeMenu();
  if (!p && state.view === 'archive') {
    el.innerHTML = '';
    syncRunDock(null);
    return;
  }
  if (!p) {
    el.innerHTML = '';
    syncRunDock(null);
    return;
  }
  const m = p.manifest;
  const busy = !!state.run && state.run.phase !== 'idle';
  const surface = m ? projectSurface(p) : 'display';
  const displaySurface = surface === 'display';
  const publishSurface = surface === 'publish';
  // A run started from Build uses the Run tab's platform; Build's own platform stays selected on its tab meanwhile.
  const buildPin = surface === 'build' && runPin(p.id)?.surface === 'build' ? runPin(p.id) : null;
  // Its package fields too: the title and version of Build's own platform, never the Run platform's.
  const pinnedPackaging = buildPin ? p.packagingChoices?.[buildPin.choice] : null;
  const bp = pinnedPackaging ? { ...p, packaging: pinnedPackaging } : p;
  const packageControl = m && surface === 'build' ? packageAction(bp) : { button: '', details: '' };
  const publicationControl = m && publishSurface ? publicationFields(p) : { button: '', fields: '' };
  // Develop's Run/Stop lives only in the header (#run-dock), which mirrors the selected app on every tab.
  const heroButton = displaySurface ? '' : publishSurface ? publicationControl.button : packageControl.button;
  const displayChoices = m ? choicesForSurface(p, 'display') : [];
  const buildChoices = m ? choicesForSurface(p, 'build') : [];
  const workflowTabs = m ? `<div class="project-workflow-tabs xrb-tabs" role="tablist" aria-label="Project workflow" data-xrb-tabs-id="project-workflow-${p.id}">
      <button type="button" class="xrb-tab" role="tab" data-surface="display" data-view="display" aria-selected="${displaySurface}" ${displaySurface ? 'data-active' : ''} ${displayChoices.length ? '' : 'disabled'}>Run</button>
      ${m.kind === 'app' && publishTabShown(p) ? `<button type="button" class="xrb-tab" role="tab" data-surface="publish" data-view="publish" aria-selected="${publishSurface}" ${publishSurface ? 'data-active' : ''}>Publish</button>` : ''}
      <button type="button" class="xrb-tab" role="tab" data-surface="build" data-view="build" aria-selected="${surface === 'build'}" ${surface === 'build' ? 'data-active' : ''} ${buildChoices.length || componentsPending(p) ? '' : 'disabled'}>Build</button>
      <span class="spacer"></span><div class="hero-actions">__PROJECT_ACTIONS__</div>
    </div>` : '';
  const manifestButton = `<button type="button" class="xrb-icon-button" id="project-tools" aria-label="Project tools" aria-haspopup="menu" aria-expanded="false" data-tooltip="Project tools">${iconSvg('more-vertical')}</button>`;
  const projectActions = manifestButton;
  if (m) {
    localStorage.setItem(surfaceKey(), surface);
  }
  // The app's icon, name and Run live in the header (#run-dock); the card starts at its workflow tabs,
  // which also carry the Folder/JSON actions. A manifest with errors has no tabs, so its actions stand alone.
  const tags = `${p.archived ? '<span class="state busy" title="Kept in the archive folder; right-click it in the list to unarchive">archived</span>' : ''}${m && p.icon?.custom && p.icon.changedSincePackage ? '<span class="state busy" title="Changed since the last package build: the next package uses it">icon changed</span>' : ''}`;
  const notices = `${tags ? `<div class="hero-tag">${tags}</div>` : ''}${p.errors.length ? `<ul class="errors">${p.errors.map((e) => `<li>${esc(e.field ? `${e.field}: ` : '')}${esc(e.message)}</li>`).join('')}</ul>` : ''}`;
  const top = `${workflowTabs.replace('__PROJECT_ACTIONS__', projectActions)}${m ? '' : `<div class="project-hero-bare"><span class="spacer"></span><div class="hero-actions">${projectActions}</div></div>`}${notices ? `<div class="project-notices">${notices}</div>` : ''}`;
  // The surface's primary action (Run/Stop, Publish/Update, Build) sits left-aligned below all content.
  const actionRow = heroButton ? `<div class="project-actions">${heroButton}</div>` : '';
  if (!m) {
    el.innerHTML = `<div class="card hero project-hero">${top}</div>` + '<p class="empty">Fix the manifest file, then it reloads here.</p>';
    mountProjectTools(p, toolsHadFocus);
    syncRunDock(p);
    return;
  }
  const pkg = bp.packaging?.available ? (m.plugins?.[bp.packaging.platform] ?? {}) : identity(m);
  // Lower Settings shows the active Run platform's sections on Run, Publish and Build alike, whatever platform the card above
  // builds or publishes: `rp` is the app as the Run tab shows it. Only Dev server stays on the Platform row, on Run.
  const rp = runProject(p), rm = rp.manifest;
  const runParameters = runParameterHtml(rp);
  const lower = m.kind === 'app' ? lowerSettingsHtml(p, rp) : null;
  // Run toggles exist only on Develop; an empty toolbar slot would wrap into a blank row on narrow windows.
  const displayOptions = displaySurface ? runParameters.row
    : surface === 'build' && p.packaging?.available && !p.packaging.publishedOnly ? `<label class="toggle xrb-toggle-pill xrb-toggle-pill-compact" ${embedSaving(p) ? 'aria-busy="true"' : ''} data-tooltip="Include the built app for offline use. Uncheck to open its published address."><input type="checkbox" id="act-embed" ${shownPackageEmbed(p, m) ? 'checked' : ''}> Embedded</label>` : '';
  const collapsed = settingsCollapsed();
  const settingsCard = lower ? `<section class="card component-settings-card" aria-labelledby="component-settings-title" data-collapsible data-collapse-mode="tabs" data-settings-owner="${esc(rp.id)}" ${collapsed ? 'data-collapsed' : ''}><div class="settings-owner-heading xrb-card-heading" data-collapse-heading><h2 id="component-settings-title">Settings</h2><span class="run-presets" data-run-presets></span>${collapseButton('settings', 'component-settings')}</div><form id="component-settings" class="xrb-stack" data-dropdown-scope="${esc(`${rp.id}:${platformChoiceOf(rm)}`)}">${runSettingsRecoveryHtml(p)}${lower}</form></section>` : '';
  const settings = publishSurface ? '' : `<form id="settings" data-dropdown-scope="${esc(`${p.id}:${platformChoiceOf(m)}`)}">
      <div class="row settings-toolbar">${m.kind === 'app' ? platformField(buildPin ? settingsManifestFor(m, buildPin.choice) : m, surface) : ''}${displayOptions ? `<div class="settings-tools"><span class="display-options">${displayOptions}</span></div>` : ''}</div>
      <span class="field-error">${esc(state.fieldErrors[''] ?? '')}</span>
    </form>`;
  const appPublicationHint = !!bp.manifest?.appSettings?.length;
  const headsetPublicationHint = bp.packaging?.publishedOnly && isPackagedHeadset(bp.manifest);
  const opensPublishedPage = bp.packaging?.publishedOnly || (bp.packaging?.available && !shownPackageEmbed(bp, bp.manifest));
  const republishHint = headsetPublicationHint
    ? `<span class="xrb-help" data-headset-publication-hint ${appPublicationHint ? 'data-app-publication-hint' : ''}>${appPublicationHint ? 'Input settings, controller mappings and App settings' : 'Input settings and controller mappings'} take effect after re-publishing; rebuilding the launcher alone does not apply them.</span>`
    : appPublicationHint && opensPublishedPage ? '<span class="xrb-help" data-app-publication-hint>App settings take effect after re-publishing; rebuilding this package alone does not apply them.</span>' : '';
  const packageFields = surface === 'build' && bp.packaging?.available ? `<div class="package-inline">
    ${identityFields(bp, true)}
    <div class="version-field"${fieldBusy(`plugins.${bp.packaging.platform}.version`)}><label>Package version
      <input class="version" id="act-version" name="plugins.${esc(bp.packaging.platform)}.version" value="${esc(pkg?.version ?? '0.1.0')}" aria-label="Package version" autocomplete="off">
    </label></div>
  </div><div class="package-extra-fields">${identityFields(bp)}</div>${packageControl.details ?? ''}${republishHint}` : '';
  const publication = publicationControl.fields ?? '';
  // The builds list folds under its BUILDS header, as Settings does; the header shows how many builds it holds.
  const buildsCollapsed = sectionCollapsed('builds');
  const packageHistory = packageFields ? `<section class="package-history" aria-labelledby="packages-title" data-collapsible ${buildsCollapsed ? 'data-collapsed' : ''}><div class="collapse-heading" data-collapse-heading><h2 id="packages-title">Builds <span class="xrb-tab-count" id="packages-count"></span></h2>${collapseButton('builds', 'packages')}</div><div id="packages" class="list" ${buildsCollapsed ? 'hidden' : ''}></div></section>` : '';
  const buildSettings = !displaySurface && (packageFields || publication) ? `<form id="build-settings" class="xrb-stack ${packageFields ? 'has-package' : ''}">
        ${packageFields}
        ${publication}
        <span class="field-error"></span>
      </form>` : '';
  // Builds list under the Build button, so a new or deleted build never moves the button; on Publish, the Live list.
  const builds = !buildSettings ? '' : publishSurface ? liveSection(p) : packageHistory;
  // While an app runs, Publish and Build cannot be used: their content stays visible but disabled.
  const lockedByRun = busy && (publishSurface || surface === 'build');
  // Until a pending component rebuild loads publishers and packagers, Publish and Build show their content locked under one notice.
  const lockedByRebuild = !lockedByRun && !!componentsPending(p) && (publishSurface || surface === 'build');
  // A rebuild or update in progress already answers the notice: it stays hidden until that job ends.
  if (lockedByRebuild && maintenanceRunning()) { if (state.rebuildToastShown) closeToast('components-rebuild'); state.rebuildToastShown = false; }
  else if (lockedByRebuild && !state.rebuildToastShown) {
    state.rebuildToastShown = true;
    toast({ id: 'components-rebuild', tone: 'rebuild', title: 'Rebuild needed', message: 'Publish and Build unlock after the rebuild.', actions: [{ label: 'Rebuild', onClick: () => rebuildHost().catch(report) }] });
  } else if (!componentsPending(p) && state.rebuildToastShown) { state.rebuildToastShown = false; closeToast('components-rebuild'); }
  const lock = lockedByRun ? 'inert data-locked-by-run title="Stop the running app to publish or build"' : '';
  // Until the rebuild loads publishers and packagers there is nothing to show: one empty state, like Debug's.
  const surfaceBody = lockedByRebuild ? '<p class="empty-note" data-locked-by-rebuild>Locked until rebuild.</p>'
    : lock ? `<fieldset class="xrb-locked-group" disabled>${settings}${buildSettings}${actionRow}${builds}</fieldset>` : `${settings}${buildSettings}${actionRow}${builds}`;
  renderProjectHero(el, `<section class="card hero project-hero">${top}<div class="project-surface-content" ${lock}>${surfaceBody}</div></section>`, p.id);
  el.querySelector(':scope > .component-settings-card')?.remove();
  if (settingsCard) { el.insertAdjacentHTML('beforeend', settingsCard); mountSettingsTabs(el.querySelector(':scope > .component-settings-card')); }
  void mountControllerSettings(el.querySelector('[data-controller-settings]'), rp, { api, report, running: projectRunning(p), selectSchema: (id) => selectControllerSchema(rp, id) });
  syncRunPresets(el, rp);
  stabilizePanelHeight(el, { stableKey: `${p.id}:${surface}:${platformChoiceOf(m)}` });
  resumeAnimations(el);
  for (const block of el.querySelectorAll('[data-publication-effect]')) {
    setRevealed(block, block.dataset.publicationEffect === 'enter', { elapsed: Number(block.dataset.publicationElapsed) || 0 });
  }

  // Live: a running app's overlay follows at once (/api/debug/overlay); otherwise the next run takes it.
  $('#settings-debug-overlay')?.addEventListener('change', (event) => activity.debug.setOverlay(rp, event.target.checked));
  el.querySelectorAll('[data-cursor-scale-range], [data-app-setting-range]').forEach(wireNumberSlider);
  // The number steppers are installed by a mutation observer after the form is inserted.
  if (focusTarget) queueMicrotask(() => { if (document.activeElement === document.body) el.querySelector(focusTarget)?.focus({ preventScroll: true }); });
  mountProjectTools(p, toolsHadFocus);
  // The app icon's actions live under Favicon in the project row's context menu.
  const displayInput = $('#component-settings [name="display"]');
  displayInput?.closest('.dropdown')?.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    closeMenu();
    Object.assign($('#display-menu').dataset, { project: p.id, param: displayInput.dataset.runParam, field: displayInput.name });
    placeMenu($('#display-menu'), e.clientX, e.clientY);
  });
  wireVersionField($('#act-version'));
  // The publication line's action opens this app's Publish tab, as its tab does.
  $('[data-go-publish]')?.addEventListener('click', () => document.querySelector('#detail [data-surface="publish"]')?.click());
  renderPackages();
  $('#act-package')?.addEventListener('click', action(async (event) => {
    // The press always answers at once: Build disables and the progress dialog opens; what the build has to wait for
    // (a platform save, a typed title, the packager check) happens behind it.
    event.currentTarget.disabled = true;
    const version = $('#act-version')?.value.trim();
    showProgressDialog('package', null);
    try {
      await platformFlow.settled(p.id);
      // A title typed just before Build saves on its blur: the package is built with it, not the one saved before.
      while (settingsWriter.entry(p.id)?.running) await settingsWriter.entry(p.id).running;
      if (settingsWriter.entry(p.id)?.error) throw settingsWriter.entry(p.id).error;
      const current = allProjects().find((project) => project.id === p.id) ?? p;
      for (let waited = 0; packageSetupStatus(current).state === 'checking' && waited < 30000; waited += 200) await new Promise((resolve) => setTimeout(resolve, 200));
      const setup = packageSetupStatus(current);
      if (setup.state === 'setup-required' || setup.state === 'unavailable') { $('#job-progress').close(); renderDetail(); return; }
      // Build packages what RUN shows; a confirmation repeats the request over the same settings.
      const job = await withRunReceipt(p.id, (receipt) => confirmable(`${projectUrl(p.id)}/package`, { version, receipt }));
      if (!job) { $('#job-progress').close(); return; }
      state.jobs.set(job.id, { ...state.jobs.get(job.id), ...job, lines: job.lines?.length ? job.lines : state.jobs.get(job.id)?.lines ?? [] });
      if ($('#job-progress').open && progressJobId === null) { progressJobId = job.id; renderProgressDialog(); }
    } catch (error) {
      if (error instanceof ApiError && error.data?.details?.needsSetup) { $('#job-progress').close(); await refreshPackageSetup(p); return; }
      // Shown in the open dialog (with Retry), not as a second popup.
      if ($('#job-progress').open && progressJobId === null) { progressError = error.message; renderProgressDialog(); return; }
      throw error;
    } finally { syncBuildButton(); }
  }));
  $('#act-package-setup')?.addEventListener('click', action(async () => {
    // The checklist opens at once from the last known status and re-checks inside; only a first check waits.
    // A re-check in progress has no steps yet: the remembered checklist opens instead.
    const current = state.packageSetup.get(setupKey(p));
    const known = current?.steps?.length ? current : packageSetupSettledStatus.get(setupKey(p)) ?? current;
    if (known?.steps?.length) {
      const label = state.plugins?.packagerLabels?.[p.packaging.packager] ?? p.packaging.packager;
      const build = await openPackageSetupChecklist({ label, status: known, refreshOnOpen: true, refresh: () => refreshPackageSetup(p), install: (step, accepted) => installPackageStep(p, step, accepted) });
      if (build && selected()?.id === p.id) $('#act-package')?.click();
      return;
    }
    const status = await refreshPackageSetup(p);
    if (!status || selected()?.id !== p.id || selected()?.packaging?.platform !== p.packaging.platform) return;
    if (status.state === 'ready') return;
    if (status.state !== 'setup-required') throw new Error(status.reason ?? 'Package tools are unavailable');
    // Without external terms there is nothing to install: the tools are the user's own, so explain the step and
    // open the packager's plugin settings instead of starting a job that can only fail.
    // A packager that lists its prerequisites gets the checklist dialog, like Desktop setup.
    if (status.steps?.length) {
      const label = state.plugins?.packagerLabels?.[p.packaging.packager] ?? p.packaging.packager;
      const build = await openPackageSetupChecklist({ label, status, refresh: () => refreshPackageSetup(p), install: (step, accepted) => installPackageStep(p, step, accepted) });
      if (build && selected()?.id === p.id) $('#act-package')?.click();
      return;
    }
    if (!status.termsUrl) {
      const open = await ask({ title: 'Setup needed', message: status.reason ?? 'Configure the package tools in the plugin settings.', ok: 'Open plugin settings', cancel: 'Close' });
      if (open) await openPackagerSettings(p.packaging.packager);
      return;
    }
    const acceptTerms = !!status.termsUrl;
    if (acceptTerms && !(await ask({ title: 'Install package tools?', message: 'Read and accept the external terms before installing package tools.', link: status.termsUrl, ok: 'Accept and install' }))) return;
    if (selected()?.id !== p.id || selected()?.packaging?.platform !== p.packaging.platform) return;
    const job = await api('POST', `${projectUrl(p.id)}/package-setup`, { acceptTerms });
    showProgressDialog('setup', job);
    if (['done', 'failed'].includes(job.state) || finishedSetups.has(job.id)) void finishPackageSetup(state.jobs.get(job.id) ?? job);
  }));
  $('#act-publish')?.addEventListener('click', action(() => publishFromPage(p, 'publish')));
  $('#act-update')?.addEventListener('click', action(() => publishFromPage(p, 'update')));
  // Unpublishing is a Live row's delete button, for that row's publisher, whatever the form selects.
  for (const button of document.querySelectorAll('#publication-live-list .publication-live-unpublish')) button.addEventListener('click', action(async () => {
    const retained = releasesOf(p) ? ' Retained releases stay available to activate again; they are not erased.' : '';
    const yes = await ask({ title: 'Unpublish WebXR app?', message: `The public route will stop working, including installed packages that open it.${retained}`, ok: 'Unpublish', danger: true });
    if (yes) await startPublicationJob(p, 'unpublish', { publisher: button.dataset.publisher });
  }));
  wireVersionField($('#build-settings [name="publication.version"]'));
  // Choosing a retained release in Live version only inspects it: Activate deploys it and Delete removes it, each after
  // confirmation. Choosing the live release again ends the inspection.
  const releaseKey = publicationKey(p.id, p.manifest?.publication?.publisher ?? '');
  $('#build-settings [name="publication.live"]')?.addEventListener('change', (event) => {
    const catalog = effectiveReleases(p, p.manifest?.publication?.publisher ?? '', releasesOf(p));
    if (event.target.value && event.target.value !== (catalog?.liveReleaseId ?? null)) state.releaseSelection.set(releaseKey, event.target.value);
    else state.releaseSelection.delete(releaseKey);
    renderDetail(true);
  });
  $('#act-make-live')?.addEventListener('click', action(async () => {
    const releaseId = state.releaseSelection.get(releaseKey);
    const q = await freshProject(p);
    const publisher = q.manifest?.publication?.publisher ?? '';
    const catalog = effectiveReleases(q, publisher, releasesOf(q));
    const target = catalog?.releases.find((release) => release.releaseId === releaseId);
    if (!target || releaseId === catalog?.liveReleaseId) { renderDetail(true); return; }
    const live = catalog?.liveReleaseId ? catalog.releases.find((release) => release.releaseId === catalog.liveReleaseId) : null;
    const status = effectivePublicationStatus(q, publisher, q.publicationDestinations?.[publisher]?.status ?? q.publication?.status);
    const destination = status?.deployedUrl ?? status?.selectedUrl ?? '';
    const label = releaseLabel(target);
    const current = live ? `replaces ${releaseLabel(live)}, which is live now` : status?.state === 'published' || status?.state === 'failed' ? 'replaces the unversioned app that is live now' : 'goes live';
    const yes = await ask({ title: `Activate ${label}${target.version ? ' version' : ''}?`, message: `The saved ${label} build is used as it was published before; nothing is rebuilt from your current source. ${q.manifest.name} ${current} at`, address: destination, ok: 'Activate' });
    if (!yes) return;
    await startPublicationJob(q, 'activate', { releaseId, expectedRevision: catalog?.revision ?? null, confirm: true });
  }));
  // A version's menu: right-click the chosen version, or the context-menu key or Shift+F10 on the field; an entry of
  // the open list has the same menu (see openReleaseMenu).
  const liveSelect = $('#build-settings [name="publication.live"]'), liveButton = liveSelect?.closest('.dropdown')?.querySelector('.dropdown-btn');
  if (liveButton) {
    liveButton.addEventListener('mousedown', (event) => { if (event.button === 2) event.preventDefault(); });
    const liveField = () => $('#build-settings [name="publication.live"]')?.closest('.dropdown')?.querySelector('.dropdown-btn');
    liveButton.addEventListener('contextmenu', (event) => { if (openReleaseMenu(p, liveSelect.value, { x: event.clientX, y: event.clientY }, liveField)) event.preventDefault(); });
    liveButton.addEventListener('keydown', (event) => {
      if (!(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
      const box = liveButton.getBoundingClientRect();
      if (openReleaseMenu(p, liveSelect.value, { x: box.left, y: box.bottom }, liveField, true)) { event.preventDefault(); event.stopPropagation(); }
    });
  }
  $('#act-run')?.addEventListener('click', action(() => startProjectRun(p)));

  $('#act-embed')?.addEventListener('change', action(async (event) => {
    const platform = p.packaging.platform, checked = event.target.checked;
    // One press, one save: a press while the last one saves is undone, so a quick second press never flips it back.
    if (state.embedSaving) { event.target.checked = !checked; return; }
    const busy = state.embedSaving = { projectId: p.id, platform, key: 'embed' };
    try { await saveEmbed(p, platform, checked); }
    finally { if (state.embedSaving === busy) state.embedSaving = null; if (selected()?.id === p.id) renderDetail(true); }
  }));
  $('#act-stop')?.addEventListener('click', action(stopManagedRun));
  for (const tab of el.querySelectorAll('[data-surface]')) tab.addEventListener('click', action(async () => {
    if (tab.disabled || tab.dataset.surface === surface) return;
    await selectProjectSurface(p, tab.dataset.surface);
  }));
  const platformGroup = $('#settings .platform-options');
  platformGroup?.addEventListener('click', action(async (event) => {
    const button = event.target.closest('button[data-choice]');
    if (!button || button.disabled) return;
    const input = $('#settings [name="platform-choice"]');
    if (input.value === button.dataset.choice) return;
    await choosePlatform(p, surface, button.dataset.choice);
  }));
  if (platformGroup) {
    wirePlatformDrag(platformGroup); syncPlatformSlotWidths();
    if (!platformWidthWatch) { platformWidthWatch = watchPairedPlatformSlotWidths(syncPlatformSlotWidths); addEventListener('pagehide', () => platformWidthWatch?.(), { once: true }); }
  }
  syncRunDock(p);
  lockSavedSettingsWhileRunning(p);
  // Swatch colours come from data, not inline markup styles.
  for (const swatch of document.querySelectorAll('[data-component-color][data-color-value]')) swatch.style.backgroundColor = swatch.dataset.colorValue;
  renderSettingsStatus();
  // The optional Publish form saves independently: Display/Input edits must not overwrite package or publication fields.
  // A title saves on Enter or blur, never while half typed.
  el.querySelector('[data-reset-rendering]')?.addEventListener('click', action(() => saveRenderEdit(rp, { preset: null })));
  const surfaceProject = p;
  for (const form of [$('#settings'), $('#component-settings'), $('#build-settings')].filter(Boolean)) {
    // Lower Settings edits the app as the Run tab shows it; the cards above edit the tab's own.
    const p = form.id === 'component-settings' ? rp : surfaceProject;
    // A drag started on a running app must not become an idle save if the run ends before change.
    const rangeRun = new WeakMap();
    const rangeProject = () => {
      const current = selected();
      return current?.id === p.id && current.manifest ? current : null;
    };
    const beginRange = event => {
      if (event.target.matches('[data-app-setting-range]') && !event.target.disabled) rangeRun.set(event.target, appSettingRun(p));
    };
    form.addEventListener('pointerdown', beginRange);
    form.addEventListener('input', action(async ({ target: input }) => {
      if (input.name) state.dirty = true;
      if (input.matches('[data-app-setting-text]')) clearAppSettingError(input);
      if (!input.matches('[data-app-setting-range]') || input.disabled) return;
      const project = rangeProject();
      if (!project || project.readOnly) return;
      const number = input.parentElement.querySelector('input[type="number"]');
      clearAppSettingError(number);
      const run = appSettingRun(project);
      if (!rangeRun.has(input)) rangeRun.set(input, run);
      if (run !== null && rangeRun.get(input) === run) await saveSettings(project, new FormData(form), number.name);
    }));
    form.addEventListener('keydown', event => {
      beginRange(event);
      if (event.key !== 'Enter' || event.isComposing || !event.target.matches('[data-app-setting-text], :is(.cursor-scale-row, .app-setting-range-row) input[type="number"]')) return;
      event.preventDefault();
      event.target.blur(); // Native change-on-blur is the single commit path, including after Enter.
    });
    form.addEventListener('submit', (ev) => { ev.preventDefault(); ev.target.querySelector(':focus')?.blur(); });
    form.addEventListener('change', action(async (event) => {
      // Run's switches (Fullscreen, 2D, Dev server, a platform's own) carry no form name: they save through the declaration.
      if (event.target.type === 'checkbox' && event.target.dataset.runParam) { await editRunParameter(p, event.target); return; }
      if (!event.target.name) return;
      // A locked field never saves (its value would be missing from the form): put the shown choice back instead.
      if (event.target.disabled) { renderDetail(false); return; }
      if (event.target.name?.endsWith('.title') && !event.target.value.trim())
        return showFieldErrors({ [event.target.name]: 'package title is required' });
      // A version set by hand (Build's Package version, Publish's Next version) is saved, so no redraw puts the stored
      // one back; one the shared rule refuses is not saved, and the sentence shows under the field.
      const versionProblem = versionInputProblem(p, event.target);
      if (versionProblem) return showFieldErrors({ [event.target.name]: versionProblem });
      if (event.target.dataset.runParam) { await editRunParameter(p, event.target); return; }
      // Debug layouts are the app's Run values, saved by the Debug module's adapter (which also keeps a run's change to that run).
      if (event.target.name === 'debugLayouts') { await activity.debug.setLayouts(p, JSON.parse(event.target.value || '[]')); return; }
      const input = event.target;
      const slider = input.closest('.cursor-scale-row, .app-setting-range-row')?.querySelector('input[type="range"]');
      if (slider) {
        const project = rangeProject(), run = rangeRun.get(slider);
        rangeRun.delete(slider);
        if (!project) return;
        if (run !== undefined && run !== appSettingRun(project)) { state.dirty = false; renderDetailAfterPress(true); return; }
        if (run != null) return; // Live input already applied.
        // Scale normally snaps to its bounds, but an invalid edit must never overwrite a newer choice.
        const scale = input.name === 'cursorScale';
        if (!input.validity.valid && (!scale || !input.value || Number(input.defaultValue) !== currentNumberValue(input))) {
          discardNumberEdit(input); return;
        }
        clearAppSettingError(input);
        input.defaultValue = input.value;
        syncNumberSlider(input);
        await saveSettings(runProject(project), new FormData(form), input.name);
        return;
      }
      await saveSettings(p, new FormData(form), input.name);
    }));
  }
}

/**
 * Switching platform tab keeps each tab's Display and Input: the current tab's settings are saved under
 * `platformSettings`, and the new tab's come back (a tab never used starts from the current settings).
 */
function platformChoiceManifest(p, previous, choice) {
  const next = switchRunSettings(previous, selectPlatform(structuredClone(previous), choice), choice);
  const target = next.target === 'webxr' ? 'webxr' : 'host';
  const packaging = p.packagingChoices?.[`${target}:${next.platform ?? ''}`] ?? {
    available: false, platform: next.platform ?? '', channel: next.platform ?? target,
    packager: null, fields: [], errors: [], reason: 'no packager for this Platform choice',
  };
  syncPackageId(next, previous, packaging);
  for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
  return { next, target, packaging };
}

/**
 * Runs a re-render of the project view and eases each card from its old height to its new one, so fields that a
 * platform switch adds or removes (Display, Input, Publish) open and collapse instead of jumping.
 */
function animateDetailHeights(render) {
  // Keep the card in normal layout while it extends or shrinks; surrounding cards follow its height.
  const duration = transitionPanelHeight($('#project-content'), render, { selector: ':scope' });
  if (duration) state.detailAnimationUntil = performance.now() + duration;
}

async function rebasePlatformChoice(p, choice) {
  let conflict = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await api('GET', projectUrl(p.id));
    const { next } = platformChoiceManifest(p, latest.manifest, choice);
    try {
      return await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest: next, mtimeMs: latest.manifestMtimeMs, revision: latest.manifestRevision });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409 || error.data?.details?.needsConfirm) throw error;
      conflict = error;
    }
  }
  throw conflict;
}

/** Embed as shown: a choice made during a platform save wins until it is written after that save. */
/** Save the Embed choice for a platform, after any platform save of the same app, onto its saved manifest. */
async function saveEmbed(p, platform, checked) {
  let project = p;
  if (platformFlow.saving(p.id)) {
    // A platform save writes the whole manifest. Keep the choice shown, and write it onto the saved result.
    const queued = state.queuedEmbed = { projectId: p.id, platform, checked };
    await platformFlow.settled(p.id);
    if (state.queuedEmbed !== queued) return;
    project = allProjects().find((candidate) => candidate.id === p.id);
    if (!project?.manifest || packageEmbedded(project.manifest, platform) === checked) {
      state.queuedEmbed = null;
      if (selected()?.id === p.id) renderDetail(true);
      return;
    }
  }
  const previous = project.manifest;
  const next = withPackageEmbed(previous, platform, checked);
  const saving = settingsWriter.enqueue(project.id, previous, next);
  // Every copy of the project the page holds shows the choice, so no redraw while it saves shows the earlier one.
  for (const list of [state.projects, state.archived]) for (const copy of list) if (copy.id === project.id) copy.manifest = settingsWriter.overlay(project.id, copy.manifest);
  project.manifest = settingsWriter.overlay(project.id, previous);
  state.queuedEmbed = null;
  state.dirty = false;
  renderDetail(true);
  await saving;
  await loadProjects();
}

const embedSaving = (p, key = 'embed') => state.embedSaving?.projectId === p.id && state.embedSaving.platform === p.packaging?.platform && state.embedSaving.key === key;

/** Save one package choice for the platform after any platform save of the same app, onto every copy the page holds. */
async function savePackageChoice(p, change) {
  await platformFlow.settled(p.id);
  const project = allProjects().find((candidate) => candidate.id === p.id) ?? p;
  const previous = project.manifest, next = change(previous);
  const saving = settingsWriter.enqueue(project.id, previous, next);
  for (const list of [state.projects, state.archived]) for (const copy of list) if (copy.id === project.id) copy.manifest = settingsWriter.overlay(project.id, copy.manifest);
  state.dirty = false;
  renderDetail(true);
  await saving;
  await loadProjects();
}
const shownPackageEmbed = (p, manifest) => state.queuedEmbed?.projectId === p.id && state.queuedEmbed.platform === p.packaging.platform
  ? state.queuedEmbed.checked : packageEmbedded(manifest, p.packaging.platform);

async function rebasePublicationSettings(p, desired, confirm = []) {
  let conflict = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await api('GET', projectUrl(p.id));
    const current = latest.manifest.publication;
    if (current?.publisher === desired.publisher && current.slug === desired.slug && JSON.stringify(current.versions ?? {}) === JSON.stringify(desired.versions ?? {})) return latest;
    const routes = { ...current?.routes, ...desired.routes };
    if (current?.publisher && typeof current.slug === 'string') routes[current.publisher] = current.slug;
    routes[desired.publisher] = desired.slug;
    const manifest = {
      ...latest.manifest,
      publication: { ...desired, id: current?.id ?? desired.id, routes },
    };
    try {
      return await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest, mtimeMs: latest.manifestMtimeMs, revision: latest.manifestRevision, ...(confirm.length ? { confirm } : {}) });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409 || error.data?.details?.needsConfirm) throw error;
      conflict = error;
    }
  }
  throw conflict;
}

// A field that saves on blur blurs on the press of the next control, such as Build. Redrawing the panel then would
// replace that control between press and release, and the browser would drop its click: the redraw waits for the
// release, and runs after the click it ends.
let pointerPressed = false;
for (const type of ['pointerdown', 'pointerup', 'pointercancel']) document.addEventListener(type, () => { pointerPressed = type === 'pointerdown'; }, true);
function renderDetailAfterPress(force) {
  if (!pointerPressed) { renderDetail(force); return; }
  const release = () => { document.removeEventListener('pointerup', release, true); document.removeEventListener('pointercancel', release, true); setTimeout(() => renderDetail(force)); };
  document.addEventListener('pointerup', release, true); document.addEventListener('pointercancel', release, true);
}

/**
 * Debug > Close button: the optional X in the app's top-right corner that closes it (a fullscreen desktop run or a station
 * build ends its process, so the station agent starts it again). Off by default; saved with the app (its packages ship it).
 */
const closeButtonField = (m) => renderField('<span id="settings-close-button-label">Close button</span>', `<span class="settings-debug-switch" data-tooltip="An X in the top-right corner closes the app (fullscreen desktop runs and station builds)"><span class="xrb-switch"><input type="checkbox" role="switch" name="closeButton" id="settings-close-button" aria-labelledby="settings-close-button-label" data-no-tooltip ${m?.closeButton === true ? 'checked' : ''}></span></span>`, { tag: 'div' });
async function saveRenderEdit(p, patch) {
  if (p.readOnly) { renderDetail(true); return; }
  if (projectRunning(p)) return applyRunOverride(p, 'rendering', patch);
  // A complete profile replaces every Render choice; with nothing chosen the app's own apply again.
  await saveRunChoice(p.id, () => runSettings.edit(p.id, ({ values }) => {
    if (!Object.hasOwn(patch, 'preset')) return runGroupValues(values, 'render', patch);
    const { render: _, ...rest } = values;
    return patch.preset ? { ...rest, render: { preset: patch.preset } } : rest;
  }));
}
async function saveSettings(p, form, changedName) {
  const get = (k) => String(form.get(k) ?? '').trim();
  const previousManifest = p.manifest;
  const previousPublication = p.publication;
  // Each form saves only its own fields. The other card, project name, scripts and versions stay intact.
  let m = structuredClone(p.manifest);
  if (changedName === 'handPreset') {
    if (projectRunning(p) || !get('handPreset')) return;
    await saveAppHandPreset(p.id, get('handPreset'), 'handPreset'); return;
  }
  if (changedName === 'closeButton') {
    // Debug > Close button: unset until first switched; then true or an explicit false, so turning it off also overrides an
    // app whose own code defaults it on. A bundled app keeps it as a personal choice.
    const on = form.get('closeButton') === 'on';
    if (p.readOnly) {
      const current = await api('GET', `${projectUrl(p.id)}/run-settings`);
      await api('PUT', `${projectUrl(p.id)}/run-settings`, { revision: current.revision, overrides: { ...current.overrides, closeButton: on } });
      await loadProjects(); return;
    }
    m.closeButton = on;
  }
  if (changedName === 'controllerMapping') {
    // A Headset app's controller mapping schema; a bundled app keeps it as a personal choice. Locked while it runs.
    const id = get('controllerMapping');
    if (projectRunning(p) || !id || id === '__missing__') { renderDetail(true); return; }
    if (p.readOnly) {
      const current = await api('GET', `${projectUrl(p.id)}/run-settings`);
      await api('PUT', `${projectUrl(p.id)}/run-settings`, { revision: current.revision, overrides: { ...current.overrides, controllerMapping: id } });
      await loadProjects(); return;
    }
    m.controllerMapping = id;
  }
  if (changedName === 'cursor' || changedName === 'cursorDot' || changedName === 'cursorScale') {
    // The app's cursor style and scale, for its runs and packages. They stay live during a run, and then change that run only.
    // Ring with Dot on is the runtime's ring-dot; Dot's choice is remembered for when Ring comes back.
    const style = get('cursor'), dot = changedName === 'cursorDot' ? form.get('cursorDot') === 'on' : style === 'ring' && (form.has('cursorDot') ? form.get('cursorDot') === 'on' : rememberedCursorDot(p));
    if (changedName === 'cursorDot' || style === 'ring') rememberCursorDot(p, dot);
    const cursor = style === 'ring' && dot ? 'ring-dot' : style, range = cursorScaleRange();
    const typed = Number.parseFloat(get('cursorScale'));
    const scale = Number.isFinite(typed) ? Number((Math.round(Math.min(range.max, Math.max(range.min, typed)) / range.step) * range.step).toFixed(1)) : p.manifest?.cursorScale;
    const choice = { cursor, ...(typeof scale === 'number' ? { cursorScale: scale } : {}) };
    // During a run only the changed field goes to that run (temporary), so it never undoes another live choice.
    if (projectRunning(p)) { await applyRunOverride(p, 'cursor', changedName === 'cursorScale' ? { cursorScale: scale } : { cursor }); return; }
    await saveRunChoice(p.id, () => runSettings.edit(p.id, (view) => runGroupValues(view.values, 'mouse', choice)), { name: changedName }); return;
  }
  if (RENDER_FIELD.test(changedName ?? '')) {
    const key = changedName.split('.')[1], raw = get(changedName);
    if (!raw) return;
    return saveRenderEdit(p, key === 'quality' ? { preset: raw } : { [key]: raw === FOLLOW_RENDERING ? null : key === 'renderScale' ? Number(raw) : raw });
  }
  if (changedName?.startsWith('appSettings.')) {
    const setting = m.appSettings?.find(setting => changedName === `appSettings.${setting.id}`);
    if (p.readOnly || !setting) { renderDetailAfterPress(true); return; }
    const text = setting.type === 'text' ? String(form.get(changedName) ?? '') : get(changedName);
    const value = setting.type === 'toggle' ? form.has(changedName) : setting.type === 'number' ? (text ? Number(text) : NaN) : text;
    const prior = runOverrides(p)?.appSettings?.[setting.id] ?? m.appSettingValues?.[setting.id] ?? setting.default;
    const slider = hasAppSettingSlider(setting);
    if ((setting.type === 'text' || slider) && value === prior) { state.dirty = false; return; }
    if (typeof value === 'number' && !Number.isFinite(value)) return showFieldErrors({ [changedName]: 'Enter a finite number' });
    if (projectRunning(p)) return applyAppRunSetting(p, setting.id, value, slider);
    const saved = { ...m.appSettingValues };
    if (value === setting.default) delete saved[setting.id]; else saved[setting.id] = value;
    const saving = settingsWriter.enqueue(p.id, previousManifest, { ...m, appSettingValues: saved }, { rollbackOnError: true });
    for (const candidate of allProjects()) if (candidate.id === p.id) candidate.manifest = settingsWriter.overlay(p.id, candidate.manifest);
    state.dirty = false;
    if (!slider) renderDetailAfterPress(true);
    await saving;
    return;
  }
  if (changedName?.startsWith('componentSettings.')) {
    const group = p.componentGroups?.find(group => Object.keys(group.parameters).some(name => changedName === `componentSettings.${group.id}.${name}`));
    if (!group) return;
    const name = Object.keys(group.parameters).find(name => changedName === `componentSettings.${group.id}.${name}`);
    if (projectRunning(p)) {
      // Play-mode style: while the app runs, a change reaches that run only and is never saved.
      const current = runOverrides(p)?.componentSettings ?? {};
      return applyRuntimeSettings(p, { componentSettings: { ...current, [group.id]: { ...current[group.id], [name]: get(changedName) } } });
    }
    m.componentSettings = { ...m.componentSettings, [group.id]: { ...m.componentSettings?.[group.id], [name]: get(changedName) } };
  }
  if (changedName === 'platform-choice') m = selectPlatform(m, get('platform-choice'));
  // Live version is a deployment decision handled by its own confirmed flow, never a manifest save.
  if (changedName === 'publication.live') return;
  if (changedName === 'publication.version') {
    // The draft next version is remembered per publisher; it deploys nothing and never touches package versions.
    const previous = m.publication;
    const publisher = previous?.publisher || get('publication.publisher');
    const version = get('publication.version');
    if (!previous || !publisher) return;
    const problem = versionFieldProblem(version, { kind: 'publication', published: publishedVersions(p) });
    if (problem) return showFieldErrors({ 'publication.version': problem });
    m.publication = { ...previous, versions: { ...previous.versions, [publisher]: version } };
  } else if (changedName?.startsWith('publication.')) {
    const previous = m.publication;
    const publisher = get('publication.publisher');
    const routes = { ...previous?.routes };
    if (previous?.publisher && typeof previous.slug === 'string') routes[previous.publisher] = previous.slug;
    const enteredSlug = get('publication.slug').toLowerCase();
    const slug = changedName === 'publication.publisher' && Object.hasOwn(routes, publisher)
      ? routes[publisher]
      : enteredSlug;
    routes[publisher] = slug;
    m.publication = {
      enabled: true,
      publisher,
      id: previous?.id ?? crypto.randomUUID(),
      slug,
      routes,
      ...(previous?.versions ? { versions: { ...previous.versions } } : {}),
    };
  }
  for (const [k, v] of form.entries()) {
    const at = /^plugins\.([^.]+)\.(.+)$/.exec(k);
    if (!at || k !== changedName) continue;
    const value = k === 'plugins.desktop.monitor' ? Math.max(0, Number(v) || 0) : String(v).trim();
    m.plugins = { ...m.plugins, [at[1]]: { ...m.plugins?.[at[1]], [at[2]]: value } };
  }
  if (changedName?.startsWith('publication.') || changedName === 'platform-choice') syncPackageId(m, p.manifest, p.packaging);
  for (const k of Object.keys(m)) if (m[k] === undefined) delete m[k];
  if (!changedName?.startsWith('publication.') && changedName !== 'platform-choice') {
    const liveInput = !!document.querySelector(`.dropdown[data-live="1"] [name="${CSS.escape(changedName ?? '')}"]`);
    const saving = settingsWriter.enqueue(p.id, previousManifest, m, { rollbackOnError: liveInput });
    p.manifest = settingsWriter.overlay(p.id, previousManifest);
    // The page may hold a newer copy of this project than the one this form was drawn from: it shows the value just
    // set too, or the next redraw would put the earlier one back until the save lands.
    for (const list of [state.projects, state.archived]) for (const project of list) if (project.id === p.id && project !== p) project.manifest = settingsWriter.overlay(p.id, project.manifest);
    state.dirty = false;
    // Show the choice at once (Hands settings appear with Hands); the saved manifest refreshes it after the write.
    renderDetailAfterPress(true);
    // The spinner represents this write only, not subsequent project-catalogue refreshes.
    const owner = () => document.querySelector(`#detail :is(.dropdown, .version-field):has(input[name="${CSS.escape(changedName ?? '')}"])`);
    const busy = setTimeout(() => { busyFields.add(changedName); owner()?.setAttribute('aria-busy', 'true'); }, 150);
    try { await saving; } finally { clearTimeout(busy); busyFields.delete(changedName); owner()?.removeAttribute('aria-busy'); }
    await loadProjects();
    renderSettingsStatus();
    return;
  }
  const editingPublication = changedName?.startsWith('publication.');
  // Taken before the page shows the edit: what is written is what changed since then.
  const written = savedManifest({ ...p, manifest: previousManifest }, m);
  const switchingPublisher = changedName === 'publication.publisher' && m.publication?.publisher !== previousManifest.publication?.publisher;
  const destination = switchingPublisher ? p.publicationDestinations?.[m.publication.publisher] : null;
  const publicationSave = editingPublication ? {
    publication: structuredClone(m.publication),
    status: switchingPublisher ? destination?.status ?? null : previousPublication?.status ?? null,
  } : null;
  const clearPublicationSave = () => {
    if (publicationSave && state.savingPublication.get(p.id) === publicationSave) state.savingPublication.delete(p.id);
  };
  if (publicationSave) {
    state.publicationJobViews.delete(p.id);
    state.savingPublication.set(p.id, publicationSave);
    p.manifest = m;
    p.publication = { ...previousPublication, status: publicationSave.status };
  }
  if (switchingPublisher) {
    for (const name of Object.keys(state.fieldErrors)) if (name.startsWith('publication.')) delete state.fieldErrors[name];
  }
  if (publicationSave) renderDetail(true);
  // Next version saves as Package version does: a save that takes noticeable time spins on the field, which keeps the value.
  const versionOwner = () => document.querySelector(`#detail .version-field:has(input[name="${CSS.escape(changedName ?? '')}"])`);
  const versionBusy = setTimeout(() => { busyFields.add(changedName); versionOwner()?.setAttribute('aria-busy', 'true'); }, 150);
  try {
    await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest: written, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
    state.fieldErrors = {};
    state.dirty = false;
    clearPublicationSave();
    await loadProjects();
  } catch (e) {
    let error = e;
    if (publicationSave && state.savingPublication.get(p.id) !== publicationSave) return;
    if (editingPublication && error instanceof ApiError && error.status === 409 && !error.data?.details?.needsConfirm) {
      try {
        await rebasePublicationSettings(p, m.publication);
        state.fieldErrors = {};
        state.dirty = false;
        clearPublicationSave();
        await loadProjects();
        return;
      } catch (retryError) {
        error = retryError;
      }
    }
    if (error instanceof ApiError && error.status === 400 && error.data?.fields) {
      clearPublicationSave();
      // Keep what was typed: patch the error messages into the form instead of re-rendering.
      state.fieldErrors = Object.fromEntries(error.data.fields.map((f) => [f.field, f.message]));
      showFieldErrors();
      return;
    }
    if (error instanceof ApiError && error.status === 409 && error.data?.details?.needsConfirm === 'publication-route') {
      const yes = await ask({ title: 'Move published route?', message: `${error.message} The old route is not kept automatically.`, ok: 'Move', danger: true });
      if (yes) {
        try {
          if (editingPublication) await rebasePublicationSettings(p, m.publication, ['publication-route']);
          else await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest: written, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision, confirm: ['publication-route'] });
          state.dirty = false;
        } finally {
          clearPublicationSave();
        }
        await loadProjects();
      } else {
        clearPublicationSave();
        if (editingPublication && selected() === p) {
          p.manifest = previousManifest;
          p.publication = previousPublication;
          renderDetail(true);
        }
      }
      return;
    }
    if (error instanceof ApiError && error.status === 409) {
      if (editingPublication) {
        state.dirty = false;
        clearPublicationSave();
        await loadProjects();
        return;
      }
      // A conflicting edit elsewhere: a toast whose one action loads the saved state, never an inline row.
      toast({ id: `settings-save-${p.id}`, title: 'Not saved', message: error.message, tone: 'err', actions: [{ label: 'Reload', onClick: action(async () => {
        state.dirty = false; await loadProjects(); renderDetail(true);
      }) }] });
      return;
    }
    clearPublicationSave();
    if (editingPublication && selected() === p) {
      p.manifest = previousManifest;
      p.publication = previousPublication;
      renderDetail(true);
    }
    throw error;
  } finally {
    clearTimeout(versionBusy);
    busyFields.delete(changedName);
    versionOwner()?.removeAttribute('aria-busy');
  }
}

function showFieldErrors(errors) {
  if (errors) state.fieldErrors = errors;
  // The Publish surface has no #settings form: only the forms that exist carry field errors.
  const forms = [$('#settings'), $('#component-settings'), $('#build-settings')].filter(Boolean);
  for (const form of forms) for (const input of form.querySelectorAll('[name]')) setFieldError(input);
  for (const [name, message] of Object.entries(state.fieldErrors)) {
    const input = forms.map((form) => form.querySelector(`[name="${CSS.escape(name)}"]`)).find(Boolean);
    if (!input || input.disabled || input.readOnly) continue;
    setFieldError(input, message);
  }
  const general = Object.entries(state.fieldErrors).filter(([n]) => !forms.some((form) => form.querySelector(`[name="${CSS.escape(n)}"]`))).map(([, m]) => m);
  const generalTarget = forms.map((form) => form.querySelector(':scope > .field-error')).find(Boolean);
  if (generalTarget) generalTarget.textContent = general.join('; ');
}

// ---- host, run, jobs, packages ------------------------------------------------------------

/** The status bar's Rebuild: in its colour while the host, plugins or components need rebuilding, with the reason. */
function renderHost() {
  const h = state.host;
  if (!h) return;
  const staleNeighbours = h.exists && h.staleHostPlugins?.length ? 'Old plugins next to the host' : '';
  // A pending component rebuild learnt from a project or a refused check shows here too, so closing its toast keeps Rebuild at hand.
  const host = servicesPending() && !h.componentsNeedRebuild ? { ...h, componentsNeedRebuild: true } : h;
  statusBar.set('rebuild', { needed: rebuildNeeded(host), reason: rebuildReason(host) || staleNeighbours });
}

/** Local eligibility stays separate from the cached passive remote indication. */
function renderUpdate() {
  renderRemoteUpdate($('#panel-menu'), state.remoteUpdates);
}

/** Panel server code changed after this process started: the chip and the Restart dot say a restart loads it. */
function renderPanelFreshness() {
  statusBar.set('restart', { needed: !!state.panel?.outdated, reason: restartReason(state.panel) });
}

function tile(k, v, cls = '') {
  return `<div class="tile ${cls}"><div class="v">${v}</div><div class="k">${k}</div></div>`;
}

/** The running app's bulb in the list: the same caption and colour as the header's run status (starting, running, stopping). */
function runPhase() {
  const r = state.run;
  if (!r || r.phase === 'idle') return '';
  const tone = runStatusTone(lifecycleStatusLabel(r.phase, { startedMs: r.startedMs, pageFps: state.status?.pageFps, paused: r.paused }));
  return tone === 'live' ? 'running' : tone === 'paused' ? 'paused' : tone === 'stopping' ? 'stopping' : 'launching';
}
function runPill() {
  const phase = runPhase();
  return phase ? `<span class="run-dot ${phase}" title="${phase}" aria-label="${phase}"></span>` : '';
}
/** Updates the list bulb in place with the header status, so it never lags and its blink is not restarted by redraws. */
function syncRunDot() {
  const phase = runPhase(), dot = document.querySelector('#projects .run-dot:not(.plugin-issue)');
  if (!phase || !dot) { if (!!phase !== !!dot) renderProjects(); return; }
  if (!dot.classList.contains(phase)) { dot.className = `run-dot ${phase}`; dot.title = phase; dot.setAttribute('aria-label', phase); }
}

function renderRun() {
  const r = state.run;
  const s = state.status;
  // The Run presets icon is unavailable while its app runs, and available again once it stops.
  runPresetMenu?.refresh();
  const running = r && r.phase !== 'idle';
  const project = selected();
  const pageError = running && !s?.pageFps && activity.runLines().findLast((line) => /\[page\]\s+Uncaught\b/.test(line));
  const warn = $('#run-warning');
  warn.hidden = !r?.warning;
  warn.innerHTML = r?.warning ? esc(r.warning) + (r.foreign ?? []).map((f) => ` <button class="small" data-foreign="${f.pid}">Stop pid ${f.pid}</button>`).join('') : '';
  warn.querySelectorAll('[data-foreign]').forEach((b) => b.addEventListener('click', action(() => api('POST', '/api/run/stop-foreign', { pid: Number(b.dataset.foreign) }))));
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
  if (runState) setRunStatus(runState, lifecycleStatusLabel(r?.phase, { startedMs: r?.startedMs, pageFps: s?.pageFps, paused: r?.paused }));
  renderStatsDock(running ? s : null);
  syncRunDot();
  syncHandPresetBadges();
}
// The app error note opens the console's Logs on its errors.
$('#run-note').addEventListener('click', () => { if ($('#run-note').classList.contains('app-error')) activity.show('log', { levels: ['err'] }); });

// ---- Debug ---------------------------------------------------------------------------------
// The console's Debug tab (console-debug.js) shows the running app's widgets on every page. Here it also offers the
// selected app's profile and switch while nothing runs, and starts and packages read the same profile choice.
activity.debug.configure({ settings: runSettings, selected: () => selected(), project: (id) => allProjects().find((p) => p.id === id) ?? null, startTimeline: (p) => startProjectRun(p, true), blocker: (p) => runBlocker(p) });
async function loadDebug() {
  await activity.debug.load();
  renderRun();
  renderDetail();
}

// Header metrics and the mirrored Run/Stop control share one visibility decision, both when
// rebinding the current action and when it crosses above the sticky bar.
let runDockVisible = false;

/** The meters wait until the app has drawn frames for this long, so the first warm-up readings never flash up. */
const STATS_SETTLE_MS = 1000;
const statsSettled = () => state.statsSince != null && performance.now() - state.statsSince >= STATS_SETTLE_MS;
let statsSettleTimer = 0;

function renderStatsDock(running) {
  const dock = $('#stats-dock');
  // Always shown beside the run control; without a run its rates read – instead of disappearing.
  dock.hidden = !runDockVisible;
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
  // Values update in place; rebuilding the dock several times a second made its hover tooltip flash.
  const { page, hands } = mountHeaderRates(dock, { hands: !handsOff });
  page.className = `stat ${fpsCls}`; page.querySelector('b').textContent = headerRateText(s.pageFps, 1);
  const pageTip = `App render rate\n${s.frameMs != null ? `${num(s.frameMs, 1)} ms per frame` : 'No frames yet'}`;
  if (page.dataset.tooltip !== pageTip) page.dataset.tooltip = pageTip;
  if (hands) {
    hands.className = `stat ${handsCls}`; hands.querySelector('b').textContent = headerRateText(s.handsHz, 0);
    const state = String(s.handState ?? '').replace(/-/g, ' ');
    const tip = `Hand tracking\n${state.charAt(0).toUpperCase()}${state.slice(1)}`; if (hands.dataset.tooltip !== tip) hands.dataset.tooltip = tip;
  }
}


// The run log, the Hands history and job lines show in the console's Logs (console.js). This page tells it which input
// plugins the selected app uses, so their debug chips show before those plugins log anything.
activity.configure({ report, debugSources: () => {
  const inputs = selected()?.manifest?.inputs ?? [selected()?.manifest?.input];
  return (state.plugins?.providers ?? []).filter((p) => p.role === 'input' && !p.builtin && inputs.includes(p.name)).map((p) => p.name);
} });

/**
 * The one list item every list in the sidebar uses (jobs, built packages): a coloured stripe,
 * a title with a small detail line under it, a value with a note on the right, and optional
 * content below (HTML strings, already escaped by the caller).
 */
/** A list row's one-line title from its parts (already escaped), joined as every list row joins them. */
const itemTitle = (...parts) => parts.filter(Boolean).join(' · ');
function item({ tone = 'accent', className = '', animationElapsed = null, title, detail = '', value = '', note = '', body = '', tooltip = '' }) {
  return `<div class="item tone-${tone}${className ? ` ${className}` : ''}"${animationElapsed === null ? '' : ` data-xrb-animation-elapsed="${animationElapsed}"`}${tooltip ? ` data-tooltip="${esc(tooltip)}"` : ''}>
      <span class="stripe"></span>
      <div class="main"><div class="title">${title}</div>${detail ? `<div class="detail">${detail}</div>` : ''}</div>
      <div class="aside">${value ? `<div class="value">${value}</div>` : ''}${note ? `<div class="detail">${note}</div>` : ''}</div>
      ${body ? `<div class="body">${body}</div>` : ''}
    </div>`;
}

// Jobs show in the console (console.js), which shares state.jobs. After changing a job here, repaint both.
let progressFrame = 0;
const renderJobsSoon = () => { activity.jobsChanged(); if (!progressFrame) progressFrame = requestAnimationFrame(() => { progressFrame = 0; renderProgressDialog(); syncBuildButton(); }); };

/**
 * When each list (app and channel) first showed each package file, so only a build that just finished animates in.
 * A redraw during the animation resumes it where it was instead of restarting or cutting it. A deleted package leaves the
 * same way in reverse, and stays out of sight until the list no longer holds it; a package that goes some other way
 * (deleted in Explorer) slides out from where it was.
 */
const shownPackages = new Map(), leavingPackages = new Map(), renderedPackages = new Map();
let packageDepartureTimer = 0;
const PACKAGE_IN_MS = 400, PACKAGE_OUT_MS = 320;
function renderPackages() {
  const packages = $('#packages');
  if (!packages) return;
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
  if (departing.length) packageDepartureTimer = setTimeout(renderPackages, Math.max(...departing.map((k) => PACKAGE_OUT_MS - (now - leaving(k)))) + 20);
  packages.closest('.package-history').hidden = rows.length === 0;
  $('#packages-count').textContent = String(visible.length);
  packages.innerHTML = rows.map((k) => item({
    tone: k.error ? 'err' : 'accent',
    className: leaving(k) !== undefined ? 'package-out' : arriving(k) ? 'package-new' : '',
    animationElapsed: leaving(k) !== undefined ? Math.round(Math.min(now - leaving(k), PACKAGE_OUT_MS)) : arriving(k) ? Math.round(now - shown.get(rowKey(k))) : null,
    // A file named without its version (Desktop and Station archives: Title.zip) shows the version it carries after the name.
    title: itemTitle(esc(k.file), k.version && !k.file.includes(k.version) ? esc(k.version) : '', gb(k.sizeBytes)),
    detail: k.error ? esc(`Its title and version could not be read (${k.error})${k.folder ? `; it is in the ${k.folder} folder` : ''}.`) : '',
    value: `<button type="button" class="xrb-icon-button package-delete" data-file="${esc(k.file)}" data-folder="${esc(k.folder ?? '')}" title="Delete package" aria-label="Delete package">${iconSvg('trash')}</button>`,
  })).join('');
  resumeAnimations(packages);
  for (const button of packages.querySelectorAll('.package-delete')) button.addEventListener('click', action(async () => {
    const file = button.dataset.file, folder = button.dataset.folder;
    if (!(await ask({ title: 'Delete package?', message: `${file}${folder ? ` (version ${folder})` : ''} will be permanently deleted.`, ok: 'Delete', danger: true }))) return;
    const key = `${listKey}
${folder}/${file}`;
    leavingPackages.set(key, performance.now()); renderPackages();
    try {
      await Promise.all([api('DELETE', `/api/packages/${encodeURIComponent(channel)}/${folder ? `${encodeURIComponent(folder)}/` : ''}${encodeURIComponent(file)}`), new Promise((r) => setTimeout(r, PACKAGE_OUT_MS))]);
    } catch (error) { leavingPackages.delete(key); renderPackages(); throw error; }
    await loadPackages();
  }));
}

// ---- icon studio --------------------------------------------------------------------------

const studio = { project: null, frameOrigin: location.origin, helloTimer: 0, nextId: 1, pending: new Map(), paused: false };

/** Pause / play the app preview; the app holds its animation frames while paused. */
function studioPause(paused) {
  studio.paused = paused;
  const btn = $('#studio-pause');
  btn.setAttribute('aria-pressed', String(paused));
  // No input reaches the app while paused: drags would pile up in its controls and jump on resume.
  $('#studio-live').classList.toggle('paused', paused);
  btn.querySelector('.studio-pause-label').textContent = paused ? 'Play' : 'Pause';
}

/** The studio's overlay: a spinner while loading, a plain message otherwise, none once the app answers. */
function studioMessage(kind, text = '', { pick = false, play = false } = {}) {
  const el = $('#studio-msg');
  const message = el.querySelector('.text');
  el.hidden = !kind;
  el.dataset.kind = kind ?? '';
  message.textContent = text;
  message.hidden = !text;
  $('#studio-play').hidden = !play;
  $('#studio-pick').hidden = !pick;
}

/** Saves a PNG as the project's icon (Take, or a picked file) and refreshes the thumbnail. */
async function saveStudioIcon(p, png) {
  const updated = await api('PUT', `${projectUrl(p.id)}/icon`, new Blob([png], { type: 'image/png' }));
  $('#studio-current').src = iconSrc(updated);
  studio.project = updated;
  await loadProjects();
}

/** The studio's preview of a project's 3D icon (the build's icon.js) alone, without the app. */
const studioPreviewUrl = (p) => `/icon-preview.html?model=${encodeURIComponent(p.icon.model)}`;

/** Take, Reset and the controls hint: shown for a 3D icon, enabled once its preview answers. */
function studioControls(shown, enabled = false) {
  for (const id of ['#studio-take', '#studio-reset']) {
    $(id).hidden = !shown;
    $(id).disabled = !enabled;
  }
  $('#studio-hint').hidden = !shown;
  $('#studio-hint').textContent = 'Drag to turn · middle-drag to pan · right-drag or scroll to zoom';
}

const NO_3D_ICON = 'This app has no 3D icon. Choose a PNG instead.';

function loadStudioPreview(url) {
  const preview = new URL(url, location.href);
  preview.searchParams.set('app-icon', '512');
  preview.searchParams.set('interactive', '');
  preview.searchParams.set('paused', '');
  studio.frameOrigin = preview.origin;
  studioMessage('loading', 'Loading the icon…');
  $('#studio-frame').src = preview.href;
  clearTimeout(studio.helloTimer);
  studio.helloTimer = setTimeout(() => {
    studioMessage('info', 'The 3D icon did not load. Choose a PNG instead.', { pick: true });
  }, 10000);
}

async function waitForJob(id) {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    const job = (await api('GET', '/api/jobs')).jobs.find((item) => item.id === id);
    if (job?.state === 'done') return;
    if (job?.state === 'failed') throw new Error(job.error || 'The preview build failed.');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('The preview build timed out.');
}

async function prepareStudioPreview(p) {
  const dlg = $('#studio');
  studioMessage('loading', 'Preparing preview…');
  try {
    const job = await api('POST', `${projectUrl(p.id)}/build-web`);
    await waitForJob(job.id);
    if (!dlg.open || studio.project?.id !== p.id) return;
    await loadProjects();
    const updated = allProjects().find((item) => item.id === p.id);
    if (!updated?.entryExists) throw new Error('The build finished without a preview page.');
    studio.project = updated;
    if (!updated.icon?.model) return studioMessage('info', NO_3D_ICON, { pick: true });
    studioControls(true);
    loadStudioPreview(studioPreviewUrl(updated));
  } catch (error) {
    if (!dlg.open || studio.project?.id !== p.id) return;
    studioMessage('info', error.message, { pick: true, play: true });
  }
}

/** Sets the dialog up for one mode: 'render' (a 3D icon's live preview, Take) or 'upload' (a chosen PNG, Save). */
function studioMode(p, mode) {
  studio.project = p;
  studio.mode = mode;
  $('#studio-title').textContent = mode === 'upload' ? 'Upload image' : 'Render 3D icon';
  $('#studio-preview-label').textContent = mode === 'upload' ? 'Image preview' : 'Render preview';
  $('#studio-current').src = iconSrc(p);
  studioControls(false);
  $('#studio-pause').hidden = true;
  studioPause(false);
  $('#studio-frame').hidden = mode === 'upload';
  clearStudioUpload();
}

/** Forgets a chosen, unsaved PNG. */
function clearStudioUpload() {
  if (studio.uploadUrl) URL.revokeObjectURL(studio.uploadUrl);
  studio.upload = null;
  studio.uploadUrl = null;
  studio.crop = null;
  $('#studio-image').hidden = true;
  $('#studio-clear').hidden = true;
  if (studio.mode === 'upload') studioControls(false);
}

// ---- upload crop: the chosen image framed in the 512 x 512 square (drag to move, right-drag or scroll to zoom)

const CROP = 512;

/** The image fitted whole into the square, centred. */
function fitCrop(img) {
  const scale = Math.min(CROP / img.naturalWidth, CROP / img.naturalHeight);
  return { img, fit: scale, scale, x: (CROP - img.naturalWidth * scale) / 2, y: (CROP - img.naturalHeight * scale) / 2 };
}

function drawCrop() {
  const c = studio.crop;
  const ctx = $('#studio-image').getContext('2d');
  ctx.clearRect(0, 0, CROP, CROP);
  if (!c) return;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c.img, c.x, c.y, c.img.naturalWidth * c.scale, c.img.naturalHeight * c.scale);
}

/** Zooms by `factor` around a point of the square (canvas pixels), between a quarter of the fit and 16x. */
function zoomCrop(factor, px = CROP / 2, py = CROP / 2) {
  const c = studio.crop;
  if (!c) return;
  const scale = Math.min(Math.max(c.scale * factor, c.fit / 4), c.fit * 16);
  c.x = px - (px - c.x) * (scale / c.scale);
  c.y = py - (py - c.y) * (scale / c.scale);
  c.scale = scale;
  drawCrop();
}

{
  const canvas = $('#studio-image');
  let last = null;
  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (CROP / r.width), y: (e.clientY - r.top) * (CROP / r.height) };
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!studio.crop || (e.button !== 0 && e.button !== 2)) return;
    last = { ...at(e), zoom: e.button === 2, start: at(e) };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!last) return;
    const p = at(e);
    if (last.zoom) zoomCrop(Math.exp(-(p.y - last.y) / CROP * 2), last.start.x, last.start.y);
    else {
      studio.crop.x += p.x - last.x;
      studio.crop.y += p.y - last.y;
      drawCrop();
    }
    last = { ...p, zoom: last.zoom, start: last.start };
  });
  const end = () => { last = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => {
    if (!studio.crop) return;
    e.preventDefault();
    const p = at(e);
    zoomCrop(Math.exp(-e.deltaY / 500), p.x, p.y);
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

/** Upload image…: the dialog asks for a PNG, shows it as the preview and the thumbnail, and saves it on Save. */
function openStudioUpload(p) {
  studioMode(p, 'upload');
  $('#studio').showModal();
  document.activeElement?.blur();
  studioMessage('info', 'Choose a PNG for this project\'s icon.', { pick: true });
}

/** A chosen PNG: previewed in the dialog until Save. */
function showStudioUpload(file) {
  if (file.type && file.type !== 'image/png') {
    studioMessage('info', 'The icon must be a PNG.', { pick: true });
    return;
  }
  if (studio.mode !== 'upload') studioMode(studio.project, 'upload');
  clearStudioUpload();
  studio.upload = file;
  studio.uploadUrl = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    if (studio.upload !== file) return;
    studio.crop = fitCrop(img);
    studioMessage(null);
    $('#studio-image').hidden = false;
    drawCrop();
    $('#studio-clear').hidden = false;
    studioControls(true, true);
    $('#studio-hint').textContent = 'Drag to move · right-drag or scroll to zoom';
  };
  img.onerror = () => studioMessage('info', 'The file could not be read as a PNG.', { pick: true });
  img.src = studio.uploadUrl;
}

function openStudio(p) {
  const dlg = $('#studio');
  studioMode(p, 'render');
  dlg.showModal();
  document.activeElement?.blur();  // no focus ring on the close button right away

  // A built 3D icon previews at once, its controls disabled until it answers. Without one there is nothing to
  // frame: a PNG is the icon. An unbuilt app may still have one, so it can be built here (Play here).
  if (p.icon?.model) {
    studioControls(true);
    return loadStudioPreview(studioPreviewUrl(p));
  }
  if (!p.entryExists && p.manifest?.scripts?.build) studioMessage('info', '', { pick: true, play: true });
  else studioMessage('info', NO_3D_ICON, { pick: true });
}

$('#studio-play').addEventListener('click', action(() => prepareStudioPreview(studio.project)));

$('#studio-reset').addEventListener('click', () => {
  if (studio.mode === 'upload') {
    // The whole image fitted again.
    if (studio.crop) studio.crop = fitCrop(studio.crop.img);
    drawCrop();
    return;
  }
  $('#studio-frame').contentWindow?.postMessage({ type: 'app-icon:reset' }, studio.frameOrigin);
});

$('#studio-pause').addEventListener('click', () => {
  studioPause(!studio.paused);
  $('#studio-frame').contentWindow?.postMessage({ type: 'app-icon:pause', paused: studio.paused }, studio.frameOrigin);
});

$('#studio').addEventListener('close', () => {
  clearTimeout(studio.helloTimer);
  clearStudioUpload();
  $('#studio-frame').src = 'about:blank';
  studio.pending.clear();
  studio.frameOrigin = location.origin;
});

window.addEventListener('message', (e) => {
  const frame = $('#studio-frame');
  if (e.source !== frame.contentWindow || e.origin !== studio.frameOrigin) return;
  const m = e.data;
  if (m?.type === 'app-icon:hello') {
    clearTimeout(studio.helloTimer);
    studioMessage(null);
    studioControls(true, true);
    $('#studio-pause').hidden = !m.canPause;
    if (m.canPause) {
      studioPause(true);
      // Also pause older SDK versions that do not recognise the preview's paused URL flag.
      frame.contentWindow?.postMessage({ type: 'app-icon:pause', paused: true }, studio.frameOrigin);
    }
  } else if (m?.type === 'app-icon:png' || m?.type === 'app-icon:error') {
    const done = studio.pending.get(m.id);
    studio.pending.delete(m.id);
    done?.(m);
  }
});

/** A PNG of the preview's current frame. */
async function studioCapture() {
  const id = studio.nextId++;
  const reply = await new Promise((resolve, reject) => {
    studio.pending.set(id, resolve);
    $('#studio-frame').contentWindow.postMessage({ type: 'app-icon:capture', id }, studio.frameOrigin);
    setTimeout(() => reject(new Error('the app did not answer the capture')), 5000);
  });
  if (reply.type === 'app-icon:error') throw new Error(reply.message);
  return reply.png;
}

$('#studio-take').addEventListener('click', action(async () => {
  const p = studio.project;
  const btn = $('#studio-take');
  btn.disabled = true;
  try {
    // Upload: the framed square (512 x 512, transparent outside the image); Render 3D: the preview's frame.
    const png = studio.mode === 'upload'
      ? await new Promise((resolve) => $('#studio-image').toBlob(resolve, 'image/png'))
      : await studioCapture();
    if (!png) throw new Error('the framed image could not be saved as PNG');
    await saveStudioIcon(p, png);
  } finally {
    btn.disabled = false;
  }
}));

// ---- plugin manager -----------------------------------------------------------------------

const pluginGlyph = '<span class="plugin-symbol" aria-hidden="true"><span class="plugin-symbol-emoji plugin-symbol-tinted">🧩</span></span>';
const managerIcon = (p) => p.icon ? `<img src="${esc(p.icon)}" alt="">` : p.glyph ? `<span class="plugin-symbol" aria-hidden="true"><span class="plugin-symbol-emoji plugin-symbol-tinted">${esc(p.glyph)}</span></span>` : pluginGlyph;
const titleCasePluginName = (value) => String(value).replace(/^publisher-/, '').split(/[-_\s]+/).filter(Boolean).map((word) => word.toLowerCase() === 'webxr' ? 'WebXR' : word[0].toUpperCase() + word.slice(1)).join(' ');
const managerName = (p) => p.title || titleCasePluginName(p.packager && p.name === p.id ? p.id.replace(/^platform-/, '') : p.name);
const managerType = (p) => p.type || [...new Set([...p.providers.map((v) => v.role), ...(p.packager ? ['platform'] : [])])].join(', ') || 'plugin';
const pluginOriginLabels = { bundled: 'embedded', workspace: 'custom' };

async function importPluginSample(plugin, sample) {
  let imported = null;
  const name = await ask({
    title: 'Import sample project',
    message: `Create an editable copy of ${sample.name} in the PLUGINS project section.`,
    input: { label: 'Project name', hint: 'Letters, digits, spaces, and dashes.', value: sample.name },
    ok: 'Import',
    cancel: 'Cancel',
    validate: async (value) => {
      if (!value) return 'Enter a project name.';
      const folder = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63).replace(/-+$/g, '');
      if (!folder) return 'Use at least one letter or digit.';
      try {
        imported = await api('POST', `/api/plugins/manage/${encodeURIComponent(plugin.id)}/samples/${encodeURIComponent(sample.id)}/import`, {
          folder, name: value.trim(),
        });
        return '';
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) throw error;
        return /already exists/i.test(error.message) ? 'A project with this name already exists.' : error.message;
      }
    },
  });
  if (!name || !imported) return;
  state.view = 'projects';
  state.search = null;
  state.selected = imported.id;
  localStorage.setItem('panel.view', state.view);
  localStorage.setItem('panel.selected', imported.id);
  await loadProjects();
  await showPage('projects');
}

/**
 * Installs one checklist step (its license already accepted in the checklist) as a setup job in the progress dialog.
 * Resolves with fresh status once the job ended and its progress dialog was closed.
 */
async function installPackageStep(p, step, accepted = false) {
  if (step.termsUrl && !accepted) return null;  // the checklist's license box gates Install
  // The progress dialog opens at once; the server's admission checks take a moment before the job exists.
  showProgressDialog('setup', null);
  let job;
  try { job = await api('POST', `${projectUrl(p.id)}/package-setup`, { acceptTerms: !!step.termsUrl && accepted, step: step.id }); }
  catch (error) {
    progressError = error.message; renderProgressDialog();
    while ($('#job-progress').open) await new Promise(resolve => setTimeout(resolve, 300));
    return refreshPackageSetup(p);
  }
  state.jobs.set(job.id, { ...state.jobs.get(job.id), ...job, lines: job.lines?.length ? job.lines : state.jobs.get(job.id)?.lines ?? [] });
  // Closed while starting: the job still runs and the checklist returns when it ends (its progress stays in Jobs).
  if ($('#job-progress').open && progressKind === 'setup' && progressJobId === null) { progressJobId = job.id; renderProgressDialog(); }
  const settled = () => ['done', 'failed', 'cancelled'].includes(state.jobs.get(job.id)?.state);
  while (!settled() || $('#job-progress').open) await new Promise(resolve => setTimeout(resolve, 300));
  return refreshPackageSetup(p);
}
/** Plugins page with the plugin that provides this packager selected. */
async function openPackagerSettings(packager) {
  await loadManagedPlugins();
  const plugin = state.managedPlugins.find(item => item.packager && (item.name === packager || item.id.endsWith(`platform-${packager}`)));
  if (plugin) { state.managedId = plugin.id; localStorage.setItem('panel.managedPlugin', plugin.id); }
  await showPage('plugins');
}
async function loadManagedPlugins(afterDiscovery = false) {
  const inventory = await api('GET', afterDiscovery ? '/api/plugins/manage?afterDiscovery=1' : '/api/plugins/manage');
  // A new inventory may follow a sign-in or a saved destination: plugin-supplied options are asked again.
  configChoiceCache.clear();
  state.managedPlugins = inventory.plugins;
  state.pluginServices = inventory.services ?? null;
  if (!state.managedPlugins.some((p) => p.id === state.managedId)) state.managedId = state.managedPlugins[0]?.id ?? null;
  if (state.managedId) localStorage.setItem('panel.managedPlugin', state.managedId);
  else localStorage.removeItem('panel.managedPlugin');
  if (state.page === 'plugins') renderManagedPlugins();
  else if (state.page === 'settings') renderGlobalSettings();
}

/** The badge-worthy issue of a plugin, if any: invalid metadata outranks a missing native build. */
function pluginIssue(p) {
  const buildProblem = !p.built && /native build/i.test(p.problem ?? '');
  if (p.problem && !buildProblem) return { tone: 'err', label: p.selected === false ? 'source not selected' : 'invalid' };
  if (!p.built) return { tone: 'rebuild', label: 'not compiled' };
  return null;
}

/** Plugins grouped by where they come from, like the Apps list: Core (shipped with XR Build), then Custom. */
function pluginSections(plugins) {
  const groups = [{ name: 'Core', items: plugins.filter(p => p.origin === 'bundled') }, { name: 'Custom', items: plugins.filter(p => p.origin !== 'bundled') }];
  return groups.filter(group => group.items.length);
}

const pluginSortButton = $('#plugin-sort'), pluginSortMenu = $('#plugin-sort-menu');
pluginSortButton.addEventListener('click', () => {
  if (!pluginSortMenu.hidden) return closeMenu();
  closeMenu();
  for (const option of pluginSortMenu.querySelectorAll('[data-sort]')) {
    option.setAttribute('aria-checked', String(option.dataset.sort === state.pluginSort));
  }
  pluginSortButton.setAttribute('aria-expanded', 'true');
  openFloating(pluginSortMenu, { anchor: pluginSortButton, align: 'end', focus: false });
  pluginSortMenu.querySelector('[aria-checked="true"]').focus();
});
const dismissPluginSort = () => { closeMenu(); pluginSortButton.focus(); };
pluginSortMenu.addEventListener('keydown', event => {
  if (event.key === 'Tab') dismissPluginSort();
  else menuKeyboard(event, pluginSortMenu, dismissPluginSort);
});
pluginSortMenu.addEventListener('click', event => {
  const sort = event.target.closest('[data-sort]')?.dataset.sort;
  if (!sort) return;
  dismissPluginSort();
  if (state.pluginSort === sort) return;
  state.pluginSort = sort;
  localStorage.setItem('panel.pluginSort', sort);
  renderPluginList(); // Keep the selected plugin and any unsaved fields in its detail pane intact.
});

function renderPluginList() {
  const nav = $('#plugin-nav'), list = nav.querySelector('.nav-list');
  const scroll = list?.scrollTop ?? 0;
  const compare = (a, b) => (state.pluginSort === 'type' && managerType(a).localeCompare(managerType(b)))
    || managerName(a).localeCompare(managerName(b));
  const row = (p) => {
    const issue = pluginIssue(p);
    const pill = issue ? `<span class="pill"><span class="run-dot plugin-issue ${issue.tone}" data-tooltip="${esc(issue.label)}" aria-label="${esc(issue.label)}"></span></span>` : '';
    return sidebarItem(`<span class="stripe"></span>${managerIcon(p)}<span class="text"><span class="name">${esc(managerName(p))}</span><span class="meta">${esc(managerType(p))}</span></span>${pill}`, {
      details: true, class: `proj ${p.id === state.managedId ? 'selected' : ''} ${p.enabled ? '' : 'plugin-disabled'}`,
      'data-plugin': p.id, 'aria-current': p.id === state.managedId, 'aria-label': p.enabled ? null : `${managerName(p)}, disabled`,
    });
  };
  list?.remove();
  nav.insertAdjacentHTML('beforeend', sidebarList(!state.managedPlugins.length ? sidebarEmpty('No plugins installed yet.') : pluginSections(state.managedPlugins).map(({ name, items }) =>
    sidebarSection(items.sort(compare).map(row).join(''), { heading: name })).join('')));
  nav.querySelector('.nav-list').scrollTop = scroll;
  nav.querySelectorAll('[data-plugin]').forEach((b) => b.addEventListener('click', () => {
    state.managedId = b.dataset.plugin;
    localStorage.setItem('panel.managedPlugin', state.managedId);
    renderManagedPlugins();
  }));
}

function renderManagedPlugins() {
  renderPluginList();
  $('#plugin-details').hidden = !state.managedPlugins.length;
  const p = state.managedPlugins.find((item) => item.id === state.managedId);
  const el = $('#plugin-detail');
  if (!p) { el.innerHTML = ''; return; }
  const samples = p.samples ?? [];
  const servicesProblem = state.pluginServices?.problem;
  const description = p.description || (p.packager ? `Builds packages for ${managerName(p)} apps.` : 'No description provided.');
  const version = p.version || p.providers.find((v) => v.version)?.version;
  // A native build failure is why the plugin needs building, not invalid metadata.
  const buildProblem = !p.built && /native build/i.test(p.problem ?? '') ? p.problem : null;
  const sentenceCase = text => String(text).replace(/^./, c => c.toUpperCase()).replace(/[.]*$/, '.');
  const hasSettings = hasPluginSettings(p);
  syncPluginServicesToast(servicesProblem);
  el.innerHTML = `<div class="card hero plugin-hero-card">
    <div class="hero-top plugin-hero-top"><div class="plugin-hero-icon">${managerIcon(p)}</div>
      <div class="plugin-identity"><h3>${esc(managerName(p))}</h3></div>
      <div class="plugin-hero-links">
        <button type="button" class="xrb-icon-button plugin-hero-folder" id="open-plugin-folder" data-tooltip="Open plugin folder" aria-label="Open plugin folder">${iconSvg('folder')}</button></div>
      <div class="plugin-hero-actions">
        <label class="xrb-switch plugin-toggle-action" title="Disabled plugins remain installed, but cannot run or package apps. Stop running apps and jobs before changing this setting.">
          <input type="checkbox" class="plugin-enable" role="switch" aria-label="Enable ${esc(managerName(p))}" ${p.enabled ? 'checked' : ''} ${p.selected === false ? 'disabled' : ''}><span>${p.enabled ? 'Enabled' : 'Disabled'}</span>
        </label>
        <div class="plugin-roles">
          ${p.built ? '' : `<span class="state rebuild" ${buildProblem ? `data-tooltip="${esc(sentenceCase(buildProblem))}"` : ''}>not compiled</span>`}
          ${p.problem && !buildProblem ? `<span class="state err" data-tooltip="${esc(sentenceCase(p.problem))}">${p.selected === false ? 'source not selected' : 'invalid'}</span>` : ''}
          ${version ? `<span class="state ok">${esc(version)}</span>` : ''}</div>
      </div>
    </div>
  </div>
  ${(p.availableOrigins?.length > 1 || p.selected === false) ? `<form class="card" id="plugin-source-form">
    ${field('Plugin source', 'origin', p.selectedOrigin ?? (p.selected ? p.origin : ''), { options: p.availableOrigins ?? [], optionLabels: pluginOriginLabels, defaultLabel: 'Choose a source', raw: true })}
    <p class="xrb-help">Selects the whole plugin: services, settings, tools and native providers. Stop running apps and jobs first. Changed tool sources still require a panel restart.</p>
    <button type="submit" class="action-button">Use selected source</button>
  </form>` : ''}
  <div class="card"><p class="plugin-description">${esc(description)}</p>
    ${(p.warnings ?? []).map(warning => `<p class="xrb-help" role="status"><span class="state warn">Warning</span> ${esc(warning)}</p>`).join('')}</div>
  ${hasSettings && !p.problem ? pluginSettingsCard(p).replace(/^(\s*<div class="card[^>]*>)/, `$1<div class="settings-owner-heading xrb-card-heading" data-settings-heading="${esc(p.id)}"><h2>Settings</h2>${configDirtyLabel(p)}${settingsSavingSpinner(p.id)}</div>`) : ''}
  ${samples.length ? `<div class="card"><h2>Sample projects</h2><div class="plugin-sample-list">${samples.map((sample) =>
    `<div class="plugin-sample"><div><h3>${esc(sample.name)}</h3>${sample.description ? `<p class="xrb-help">${esc(sample.description)}</p>` : ''}</div>
      <button type="button" class="action-button" data-import-sample="${esc(sample.id)}">Import</button></div>`).join('')}</div></div>` : ''}`;
  el.querySelectorAll('[data-plugin-settings]').forEach((form) => form.addEventListener('change', action((event) => {
    if (event.target.form !== form) return;
    return whilePluginSaving(form.dataset.pluginSettings, () => savePluginSettings(form));
  })));
  el.querySelectorAll('[data-plugin-config]').forEach(bindPluginConfig);
  if (!el.dataset.configDrafts) { el.dataset.configDrafts = '1'; el.addEventListener('input', rememberConfigDraft); el.addEventListener('change', rememberConfigDraft); }
  el.querySelector('#plugin-source-form')?.addEventListener('submit', action(async event => {
    event.preventDefault();
    const form = event.currentTarget, origin = new FormData(form).get('origin');
    form.querySelector('button[type="submit"]').disabled = true;
    try {
      await api('PUT', `/api/plugins/manage/${encodeURIComponent(p.id)}/origin`, { origin, revision: p.sourceRevision });
      state.managedId = `${origin}:${p.logicalId}`;
      state.packageSetup.clear(); state.packageSetupChecks.clear(); state.publicationOverrides.clear(); state.releaseOverrides.clear(); state.releaseSelection.clear();
      await Promise.all([loadManagedPlugins(), loadPlugins(), loadNavigation(), loadProjects()]);
    } finally { if (form.isConnected) form.querySelector('button[type="submit"]').disabled = false; }
  }));
  el.querySelector('#open-plugin-folder').addEventListener('click', action((e) => openWithStatus(e.currentTarget, () => api('POST', `/api/plugins/manage/${encodeURIComponent(p.id)}/open-folder`))));
  el.querySelectorAll('[data-import-sample]').forEach((button) => button.addEventListener('click', action(() => {
    const sample = samples.find((item) => item.id === button.dataset.importSample);
    return sample ? importPluginSample(p, sample) : Promise.resolve();
  })));
  // Same switch behaviour as every plugin toggle: it moves and locks on click, the label follows the request, and the
  // reloaded page shows the confirmed state; a failure puts it back and reports why.
  const enable = el.querySelector('.plugin-enable');
  pendingSwitch(enable, { label: enable.parentElement.querySelector('span'), labels: ['Disabled', 'Enabled'],
    onError: error => toast({ title: managerName(p), message: error.message, tone: 'err' }),
    commit: next => whilePluginSaving(p.id, async () => {
      await api('PUT', `/api/plugins/manage/${encodeURIComponent(p.id)}`, { enabled: next });
      await loadHost();
      await loadProjects();
      await loadManagedPlugins();
    }) });
}

import { installShortcutCapture } from './shortcut.js';
installShortcutCapture(document);

const APPS_GLYPH = '🎛️';
const settingsGlyph = (symbol, detailed = false) => `<span class="plugin-symbol" aria-hidden="true"><span class="plugin-symbol-emoji plugin-symbol-tinted${detailed ? ' xrb-glyph-detail' : ''}">${symbol}</span></span>`;
const pluginSettingsTimers = new Map();

/** What hand plugins use (e.g. the tracking library version), after the preset's status. */
function handsInUseHtml() {
  // The same chip as the preset's Ready and Running: neutral with the selected value, green with what a run actually uses.
  return (state.plugins?.handsInUse ?? []).filter(item => item?.text).map(item => `<span class="state ${item.running ? 'ok' : 'neutral'}" data-hands-in-use data-tooltip="${item.running ? 'In use by the running app' : 'Selected; used when the app runs'}">${esc(item.text)}</span>`).join('');
}

function pluginSettingControl(setting, value, disabled) {
  const hint = setting.hint ? `<span class="xrb-help">${esc(setting.hint)}</span>` : '';
  if (setting.type === 'boolean') return `<div class="xrb-stack settings-boolean-field"><label class="toggle"><input type="checkbox" name="${esc(setting.key)}" ${value ? 'checked' : ''} ${disabled ? 'disabled' : ''}> ${esc(setting.label)}</label>${hint}</div>`;
  if (setting.type === 'select') {
    const options = setting.options.map((option) => option.value), labels = Object.fromEntries(setting.options.map((option) => [option.value, option.label]));
    // What the last run actually used, right after the dropdown (the plugin reports it, e.g. the loaded library version).
    const after = setting.inUseText ? `<span class="muted settings-in-use" data-setting-in-use>${esc(setting.inUseText)}</span>` : undefined;
    return field(esc(setting.label), setting.key, value, { options, labels, disabled, hint: setting.hint, after });
  }
  const control = `<input ${setting.type === 'shortcut' ? 'data-shortcut inputmode="none" autocomplete="off" placeholder="Press shortcut keys"' : ''} type="${setting.type === 'number' ? 'number' : 'text'}" name="${esc(setting.key)}" value="${esc(value ?? '')}" ${setting.min !== undefined ? `min="${esc(setting.min)}"` : ''} ${setting.max !== undefined ? `max="${esc(setting.max)}"` : ''} ${setting.step !== undefined ? `step="${esc(setting.step)}"` : ''} ${disabled ? 'disabled' : ''}>`;
  return renderField(esc(setting.label), control, { hint: setting.hint });
}

function pluginSettingsForm(plugin, scope, fields, values, divided = false) {
  if (!fields.length) return '';
  let section = null, hasContent = false;
  const controls = fields.map((field) => {
    const heading = field.section && field.section !== section ? `<h2 class="settings-section ${hasContent ? 'xrb-section-divider' : ''}">${esc(field.section)}</h2>` : '';
    if (field.section) section = field.section;
    const control = scope === 'settings' && configGroupFields(plugin, field.key).length
      ? destinationRow(plugin, field, values[field.key] === true, hasContent)
      : pluginSettingControl(field, values[field.key], !plugin.enabled);
    hasContent = true;
    return `${heading}${control}`;
  }).join('');
  return `<form class="settings-card-fields ${divided ? 'xrb-section-divider' : ''}" data-plugin-settings="${esc(plugin.id)}" data-settings-scope="${scope}">${controls}</form>`;
}

function pluginSettingsCard(plugin) {
  const runtime = plugin.settings ?? [], panel = plugin.panelSettings ?? [];
  return `<div class="card settings-plugin-card ${plugin.enabled ? '' : 'settings-card-disabled'}" data-settings-owner="${esc(plugin.id)}">
    ${plugin.settingsDescription ? `<p class="xrb-supporting-text">${esc(plugin.settingsDescription)}</p>` : ''}
    ${pluginSettingsForm(plugin, 'settings', runtime, plugin.values ?? {})}
    ${pluginSettingsForm(plugin, 'panelSettings', panel, plugin.panelValues ?? {}, runtime.length > 0)}
    ${generalConfigBlock(plugin)}
    ${configForms(plugin)}
  </div>`;
}

/** Unsaved typed configuration values per plugin; they survive switch changes and redraws until saved. */
const pluginConfigDrafts = new Map();
function configIsDirty(plugin) {
  const draft = pluginConfigDrafts.get(plugin.id) ?? {};
  return (plugin.config ?? []).some(setting => Object.hasOwn(draft, setting.key) && draft[setting.key] !== (plugin.configValues?.[setting.key] ?? setting.default));
}
function configDirtyLabel(plugin) { return `<span class="xrb-unsaved-label" data-settings-unsaved role="status" ${configIsDirty(plugin) ? '' : 'hidden'}>Not saved</span>`; }
function refreshConfigDirty(plugin) {
  for (const card of document.querySelectorAll('[data-settings-owner]')) if (card.dataset.settingsOwner === plugin.id) {
    const label = card.querySelector('[data-settings-unsaved]'); if (label) label.hidden = !configIsDirty(plugin);
  }
}

const debugShortcutField = (plugin, setting) => plugin.id?.split(':').at(-1) === 'debug' && setting.key === 'shortcut';
/** Fields whose controlling runtime setting is on; a field without `shownWhen` is always shown. Hidden fields never are. */
function shownConfigFields(plugin) {
  return (plugin.config ?? []).filter(setting => !setting.hidden && !debugShortcutField(plugin, setting)).filter((setting) => !setting.shownWhen || plugin.values?.[setting.shownWhen] === true);
}
function hasPluginSettings(plugin) {
  return (plugin.settings?.length ?? 0) > 0 || (plugin.panelSettings?.length ?? 0) > 0 || shownConfigFields(plugin).length > 0 || !!publisherAccessHtml(plugin.destinationStatus?.['']);
}

/** Running Install, Sign in and Sign out jobs by publisher name, so their button shows busy until the job ends. */
const publisherJobs = new Map();
function publisherBusy(name) {
  if (!name) return null;
  for (const [id, entry] of publisherJobs) {
    const job = typeof state === 'undefined' ? null : state.jobs?.get(id);
    if (job && !['queued', 'running'].includes(job.state)) { publisherJobs.delete(id); continue; }
    if (entry.publisher === name) return entry.action;
  }
  return null;
}
const PUBLISHER_JOB_TEXT = {
  'sign-in': { running: 'Signing in', done: 'Signed in', failed: 'Sign-in failed', message: 'Finish the sign-in in the browser window that opened.', success: 'You are signed in. Choose where apps are published below.' },
  'sign-out': { running: 'Signing out', done: 'Signed out', failed: 'Sign-out failed', message: 'Signing out on this computer…', success: 'You are signed out on this computer.' },
  'setup': { running: 'Installing', done: 'Installed', failed: 'Install failed', message: 'Installing the prerequisite…', success: 'The prerequisite is installed.' },
};
/** Install, Sign in or Sign out from a plugin's Settings: a job in the shared progress dialog; the page reloads with its result. */
async function runPublisherAction(pluginId, kind, publisher, button = null) {
  if (!PUBLISHER_JOB_TEXT[kind] || !publisher) return;
  if (button) button.disabled = true;
  try {
    const job = await api('POST', `/api/plugins/manage/${encodeURIComponent(pluginId)}/publishers/${encodeURIComponent(publisher)}/${kind}`, {});
    publisherJobs.set(job.id, { publisher, action: kind });
    // A setup step that is not an installation (for example "Enable website hosting") names itself.
    const label = kind === 'setup' ? button?.textContent.trim() : null;
    const words = label && label !== 'Install' ? { running: label, done: 'Done', failed: `${label} failed`, message: `${label}…`, success: 'Done. You can publish here now.' } : PUBLISHER_JOB_TEXT[kind];
    progressPublisher = { ...words, retry: () => runPublisherAction(pluginId, kind, publisher, null) };
    showProgressDialog('publisher', job);
    renderSettingsViews();
  } finally { if (button?.isConnected) button.disabled = false; }
}
document.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-publisher-action]');
  // Settings cards name their plugin; the Plugins page shows one plugin, the selected one.
  const owner = button?.closest('[data-settings-owner]')?.dataset.settingsOwner ?? state.managedId;
  if (button && !button.disabled && owner) action(() => runPublisherAction(owner, button.dataset.publisherAction, button.dataset.publisher, button))();
});
/** Configuration fields a runtime setting controls (`''` for fields shown regardless of settings). */
function configGroupFields(plugin, group) {
  return (plugin.config ?? []).filter(setting => !setting.hidden && !debugShortcutField(plugin, setting)).filter((setting) => (setting.shownWhen ?? '') === group);
}
const configFormId = (plugin, group) => `plugin-config-${plugin.id}-${group || 'general'}`;
const configDisabled = (plugin) => !plugin.enabled || !!plugin.configProblem;

function configControl(plugin, setting, formId) {
  const draft = pluginConfigDrafts.get(plugin.id) ?? {};
  const value = Object.hasOwn(draft, setting.key) ? draft[setting.key] : plugin.configValues?.[setting.key] ?? setting.default;
  // Fields belong to their group's own form, so typing never triggers the instant runtime-settings save.
  const control = setting.type === 'choice' ? choiceControl(plugin, setting, value) : pluginSettingControl(setting, value, configDisabled(plugin));
  return control.replaceAll(' name="', ` form="${esc(formId)}" name="`);
}

/**
 * Options of plugin-supplied `choice` fields, per plugin, field and the values of the fields it depends on. The
 * plugin lists them (for example from a signed-in account); a new inventory (plugins-changed) asks again.
 */
const configChoiceCache = new Map();
/** Choice fields whose dependency the person changed: once their options reload, a value no longer offered is cleared. */
const configChoiceResets = new Set();
function configValueOf(plugin, key) {
  const draft = pluginConfigDrafts.get(plugin.id) ?? {};
  return Object.hasOwn(draft, key) ? draft[key] : plugin.configValues?.[key] ?? plugin.config?.find((item) => item.key === key)?.default ?? '';
}
function choiceDependencies(plugin, setting) {
  return Object.fromEntries((setting.dependsOn ?? []).map((key) => [key, configValueOf(plugin, key)]));
}
async function loadConfigChoices(plugin, setting, dependencies, cacheKey) {
  let result;
  try { result = await api('POST', `/api/plugins/manage/${encodeURIComponent(plugin.id)}/config/choices`, { key: setting.key, values: dependencies }); }
  catch (error) { result = { options: [], problem: error.message }; }
  configChoiceCache.set(cacheKey, { loading: false, options: Array.isArray(result?.options) ? result.options : [], problem: result?.problem ?? '' });
  const resetKey = `${plugin.id} ${setting.key}`;
  if (configChoiceResets.has(resetKey) && JSON.stringify(choiceDependencies(plugin, setting)) === JSON.stringify(dependencies)) {
    configChoiceResets.delete(resetKey);
    const value = configValueOf(plugin, setting.key);
    if (value && !configChoiceCache.get(cacheKey).options.some((option) => option.value === value)) {
      pluginConfigDrafts.set(plugin.id, { ...pluginConfigDrafts.get(plugin.id), [setting.key]: '' });
      refreshConfigDirty(plugin);
    }
  }
  if (['settings', 'plugins'].includes(state.page)) renderSettingsViews();
}
function choiceControl(plugin, setting, value) {
  const dependencies = choiceDependencies(plugin, setting);
  const missing = (setting.dependsOn ?? []).map((key) => plugin.config.find((item) => item.key === key)).filter((item) => item && !dependencies[item.key]);
  const disabled = configDisabled(plugin);
  if (missing.length) return field(esc(setting.label), setting.key, value ?? '', { options: value ? [value] : [], raw: true, defaultLabel: 'None', disabled: true, hint: `Choose ${missing.map((item) => item.label).join(' and ')} first.` });
  const cacheKey = `${plugin.id} ${setting.key} ${JSON.stringify(dependencies)}`;
  let entry = configChoiceCache.get(cacheKey);
  if (!entry && !disabled) {
    entry = { loading: true, options: [], problem: '' };
    configChoiceCache.set(cacheKey, entry);
    void loadConfigChoices(plugin, setting, dependencies, cacheKey);
  }
  const options = entry?.options ?? [], offered = options.some((option) => option.value === value);
  // A saved value the plugin no longer offers stays selected and is flagged, never silently replaced.
  const stale = !!value && !entry?.loading && !offered;
  const values = [...options.map((option) => option.value), ...(stale ? [value] : [])];
  const labels = Object.fromEntries([...options.map((option) => [option.value, option.label]), ...(stale ? [[value, `${value} (not offered)`]] : [])]);
  const details = Object.fromEntries(options.filter((option) => option.detail).map((option) => [option.value, option.detail]));
  const hint = entry?.problem || (stale ? 'This saved value is no longer offered. Choose another one.' : setting.hint);
  const html = field(esc(setting.label), setting.key, value ?? '', { options: values, labels, optionDetails: details, raw: true, defaultLabel: options.length ? 'Choose…' : 'None',
    disabled: disabled || !!entry?.loading || !values.length, busyLabel: entry?.loading ? 'Loading…' : null, hint });
  return stale ? html.replace('<button type="button" class="dropdown-btn"', '<button type="button" class="dropdown-btn" aria-invalid="true" data-choice-stale') : html;
}

/** Fields, folded Advanced fields, problems, the inline error and Save for one configuration group. */
function configBody(plugin, group, problem = '') {
  const fields = configGroupFields(plugin, group), formId = configFormId(plugin, group);
  const basic = fields.filter((setting) => !setting.advanced), advanced = fields.filter((setting) => setting.advanced);
  const controls = (list) => `<div class="settings-card-fields">${list.map((setting) => configControl(plugin, setting, formId)).join('')}</div>`;
  return `${plugin.configProblem ? `<p class="errors" role="alert">${esc(plugin.configProblem)}</p>` : ''}
    ${basic.length ? controls(basic) : ''}
    ${advanced.length ? `<details class="xrb-disclosure settings-config-advanced"><summary>Advanced</summary>${controls(advanced)}</details>` : ''}
    ${problem ? `<p class="xrb-help settings-destination-problem">${esc(problem)}</p>` : ''}
    <p class="errors" id="${esc(formId)}-error" data-config-error role="alert" hidden></p>
    <div class="settings-config-actions"><button type="submit" form="${esc(formId)}" class="action-button" ${configDisabled(plugin) ? 'disabled' : ''}>Save</button></div>`;
}

/** One destination as a settings section: heading, description, status and switch; its configuration opens below while on. */
function destinationRow(plugin, setting, on, divided = false) {
  const status = on ? plugin.destinationStatus?.[setting.key] : null;
  const chip = !status ? '' : status.configured
    ? '<span class="state ok">ready</span>'
    : `<span class="state busy" title="${esc(status.problem)}">not configured</span>`;
  return `<section class="settings-destination ${divided ? 'xrb-section-divider' : ''}" data-destination="${esc(setting.key)}">
    <div class="settings-destination-head">
      <div class="settings-destination-title"><h2 class="settings-section">${esc(setting.label)}</h2>${setting.hint ? `<span class="xrb-help">${esc(setting.hint)}</span>` : ''}</div>
      ${chip}
      <label class="xrb-switch"><input type="checkbox" role="switch" name="${esc(setting.key)}" aria-label="${esc(setting.label)}" ${on ? 'checked' : ''} ${plugin.enabled ? '' : 'disabled'}></label>
    </div>
    ${on ? `<div class="settings-destination-body">${publisherAccessHtml(status, { disabled: !plugin.enabled, busy: publisherBusy(status?.publisher) })}${configBody(plugin, setting.key, status && !status.configured && !publisherAccessExplains(status) ? status.problem : '')}</div>` : ''}
  </section>`;
}

/** Configuration not tied to a runtime setting. */
function generalConfigBlock(plugin) {
  // A publisher without an enabling setting shows its account or prerequisite here, above the general fields.
  const status = plugin.enabled ? plugin.destinationStatus?.[''] : null, access = publisherAccessHtml(status, { busy: publisherBusy(status?.publisher) });
  return configGroupFields(plugin, '').length ? `<div class="settings-config">${access}${configBody(plugin, '', status && !status.configured && !publisherAccessExplains(status) ? status.problem : '')}</div>`
    : access ? `<div class="settings-config">${access}</div>` : '';
}

/** One empty form per shown group; its fields and Save button attach through the `form` attribute. */
function configForms(plugin) {
  const groups = [...new Set(shownConfigFields(plugin).map((setting) => setting.shownWhen ?? ''))];
  return groups.map((group) => `<form id="${esc(configFormId(plugin, group))}" data-plugin-config="${esc(plugin.id)}" data-config-group="${esc(group)}" hidden></form>`).join('');
}

function configControlValue(setting, input) {
  return setting.type === 'boolean' ? input.checked : setting.type === 'number' ? (input.value.trim() === '' ? input.value : Number(input.value)) : input.value.trim();
}

function bindPluginConfig(form) {
  form.addEventListener('submit', action((event) => { event.preventDefault(); return whilePluginSaving(form.dataset.pluginConfig, () => savePluginConfig(form)); }));
}

/** Remembers typed configuration so a switch change or redraw keeps it. */
function rememberConfigDraft(event) {
  const owner = event.target.form?.dataset?.pluginConfig;
  const plugin = owner && state.managedPlugins.find((candidate) => candidate.id === owner);
  const setting = plugin?.config?.find((item) => item.key === event.target.name);
  if (setting) { pluginConfigDrafts.set(plugin.id, { ...pluginConfigDrafts.get(plugin.id), [setting.key]: configControlValue(setting, event.target) }); refreshConfigDirty(plugin); }
  // A committed change of a field another choice depends on reloads that choice's options.
  const dependents = event.type === 'change' && setting ? plugin.config.filter((item) => item.type === 'choice' && item.dependsOn?.includes(setting.key)) : [];
  if (dependents.length) {
    for (const item of dependents) configChoiceResets.add(`${plugin.id} ${item.key}`);
    renderSettingsViews();
  }
}

async function savePluginConfig(form) {
  const plugin = state.managedPlugins.find((candidate) => candidate.id === form.dataset.pluginConfig);
  const group = form.dataset.configGroup ?? '';
  const fields = plugin ? shownConfigFields(plugin).filter((setting) => (setting.shownWhen ?? '') === group) : [];
  if (!fields.length) return;
  // Hidden destinations keep their stored values: only shown fields are sent.
  const values = Object.fromEntries(fields.map((setting) => [setting.key, configControlValue(setting, form.elements.namedItem(setting.key))]));
  const status = document.getElementById(`plugin-settings-status-${plugin.id}`);
  const showError = (formId, message) => { const box = document.getElementById(`${formId}-error`); if (box) { box.textContent = message; box.hidden = !message; } };
  const controls = () => [...form.elements];
  showError(form.id, '');
  controls().forEach((control) => { control.disabled = true; });
  try {
    const saved = await api('PUT', `/api/plugins/manage/${encodeURIComponent(plugin.id)}/config`, { values, revision: plugin.configRevision });
    plugin.configValues = saved.values; plugin.configRevision = saved.revision;
    const draft = { ...pluginConfigDrafts.get(plugin.id) };
    for (const [key, value] of Object.entries(values)) if (draft[key] === value) delete draft[key];
    if (Object.keys(draft).length) pluginConfigDrafts.set(plugin.id, draft); else pluginConfigDrafts.delete(plugin.id);
    refreshConfigDirty(plugin);
    if (status) { status.hidden = false; status.className = 'state ok'; status.textContent = 'saved'; }
    // Services refreshed: the destination's ready/not configured chip may have changed.
    await loadManagedPlugins().catch(() => {});
    renderSettingsViews();
    await loadProjects().catch(() => {});
  } catch (error) {
    if (!(error instanceof ApiError) || ![400, 409].includes(error.status)) throw error;
    if (error.status === 409 && (error.data?.details?.stale === 'config' || error.data?.details?.saved)) {
      // Show what is on disk now; never overwrite another editor's change.
      const current = await api('GET', `/api/plugins/manage/${encodeURIComponent(plugin.id)}/config`);
      plugin.configValues = current.values; plugin.configRevision = current.revision;
      pluginConfigDrafts.delete(plugin.id);
      renderSettingsViews();
      showError(form.id, error.message);
      return;
    }
    showError(form.id, error.message);
  } finally {
    if (form.isConnected) controls().forEach((control) => { control.disabled = configDisabled(plugin); });
  }
}

/**
 * A plugin change that the panel applies with a delay (settings, configuration, enabling) shows a spinner at the right
 * end of that plugin's settings heading, on the Plugins and the Settings page alike. Quick changes show none.
 */
const SETTINGS_SAVING_DELAY_MS = 300;
const settingsSaving = new Map();
const settingsSavingSpinner = (id) => settingsSaving.has(id) ? '<span class="xrb-spinner xrb-spinner-small xrb-spinner-accent settings-saving" role="status" aria-label="Saving"></span>' : '';
function syncSettingsSaving(id) {
  for (const heading of document.querySelectorAll('.settings-owner-heading[data-settings-heading]')) {
    if (heading.dataset.settingsHeading !== id) continue;
    const spinner = heading.querySelector(':scope > .settings-saving');
    if (settingsSaving.has(id) && !spinner) heading.insertAdjacentHTML('beforeend', settingsSavingSpinner(id));
    else if (!settingsSaving.has(id)) spinner?.remove();
  }
}
async function whilePluginSaving(id, work) {
  let shown = false;
  const timer = setTimeout(() => { shown = true; settingsSaving.set(id, (settingsSaving.get(id) ?? 0) + 1); syncSettingsSaving(id); }, SETTINGS_SAVING_DELAY_MS);
  try { return await work(); }
  finally {
    clearTimeout(timer);
    if (shown) { const left = settingsSaving.get(id) - 1; if (left > 0) settingsSaving.set(id, left); else settingsSaving.delete(id); syncSettingsSaving(id); }
  }
}

function settingsOwnerSection(id, title, card, status = '') {
  const heading = `<div class="settings-owner-heading xrb-card-heading" data-settings-heading="${esc(id)}"><h2>${esc(title)}</h2>${status}${settingsSavingSpinner(id)}</div>`;
  // The title is the card's first row; a card-less body still gets it above.
  const titled = /^\s*<div class="card[^>]*>/.test(card) ? card.replace(/^(\s*<div class="card[^>]*>)/, `$1${heading}`) : heading + card;
  return `<section class="settings-owner-section" data-settings-module="${esc(id)}">${titled}</section>`;
}

function pluginSettingsSection(plugin) {
  const status = `<span id="plugin-settings-status-${esc(plugin.id)}" class="state ${plugin.enabled ? 'ok' : 'none'}" ${plugin.enabled ? 'hidden' : ''}>${plugin.enabled ? '' : 'disabled'}</span>`;
  return settingsOwnerSection(plugin.id, managerName(plugin), pluginSettingsCard(plugin), configDirtyLabel(plugin) + status);
}

/** Plugin settings live on both Settings and Plugins: redraw whichever page is open. */
function renderSettingsViews() { if (state.page === 'plugins') renderManagedPlugins(); else renderGlobalSettings(); }

function renderGlobalSettings() {
  // Provider scans may finish before the requested settings module/preferences arrive.
  // Do not expose default preferences or discard route intent from an incomplete inventory.
  if (!state.settingsReady) return;
  const plugins = state.managedPlugins.filter((plugin) => !plugin.problem && hasPluginSettings(plugin));
  const defaultFilter = plugins.length ? 'all' : 'control-panel';
  const filters = new Set([...(plugins.length ? ['all'] : []), 'control-panel', ...plugins.map((plugin) => plugin.id)]);
  const requestedModule = new URLSearchParams(location.search).get('module');
  // Links from other pages may name a plugin by its origin-qualified key; select that plugin's own entry.
  const requestedFilter = requestedModule && !filters.has(requestedModule) ? plugins.find((plugin) => plugin.key === requestedModule)?.id ?? requestedModule : requestedModule;
  // Route intent wins: the plain menu destination always opens All, not the last sidebar module.
  state.settingsFilter = requestedFilter && filters.has(requestedFilter) ? requestedFilter : defaultFilter;
  if (requestedFilter && !filters.has(requestedFilter)) {
    const url = new URL(location.href);
    url.searchParams.delete('module');
    history.replaceState(null, '', url);
  }
  const nav = $('#settings-nav');
  const rows = [
    ...(plugins.length ? [{ id: 'all', name: 'All', meta: 'settings', icon: settingsGlyph('⚙️') }] : []),
    { id: 'control-panel', name: 'Apps', meta: 'core', icon: settingsGlyph(APPS_GLYPH, true) },
    ...plugins.map((plugin) => ({ id: plugin.id, name: managerName(plugin), meta: managerType(plugin), icon: managerIcon(plugin), enabled: plugin.enabled, custom: plugin.origin !== 'bundled' })),
  ];
  const row = (item) => sidebarItem(`<span class="stripe"></span>${item.icon}<span class="text"><span class="name">${esc(item.name)}</span><span class="meta">${esc(item.meta)}</span></span>`, {
    details: true, class: `proj ${item.id === state.settingsFilter ? 'selected' : ''} ${item.enabled === false ? 'plugin-disabled' : ''}`,
    'data-settings-filter': item.id, 'aria-current': item.id === state.settingsFilter,
  });
  // Like the Plugins list: All on top, then Core (Apps and shipped plugins) and Custom sections.
  const section = (name, items) => items.length ? sidebarSection(items.map(row).join(''), { heading: name }) : '';
  const all = rows.filter((item) => item.id === 'all'), rest = rows.filter((item) => item.id !== 'all');
  nav.innerHTML = sidebarList(all.map(row).join('') + section('Core', rest.filter((item) => !item.custom)) + section('Custom', rest.filter((item) => item.custom)));
  nav.querySelectorAll('[data-settings-filter]').forEach((button) => button.addEventListener('click', () => {
    state.settingsFilter = button.dataset.settingsFilter;
    const url = new URL(location.href);
    if (state.settingsFilter === 'all') url.searchParams.delete('module');
    else url.searchParams.set('module', state.settingsFilter);
    history.replaceState(null, '', url);
    renderGlobalSettings();
  }));
  const shownPlugins = state.settingsFilter === 'all' ? plugins : plugins.filter((plugin) => plugin.id === state.settingsFilter);
  const apps = ['all', 'control-panel'].includes(state.settingsFilter) ? settingsOwnerSection('control-panel', 'Apps',
    `<div class="card"><form id="panel-appearance" class="settings-card-fields">${field('Theme', 'theme', window.xrbTheme.get(), {
      options: ['system', 'light', 'dark'], raw: true,
      optionLabels: { system: 'System', light: 'Light', dark: 'Dark' },
    })}</form></div>`) : '';
  $('#settings-content').innerHTML = apps + shownPlugins.map(pluginSettingsSection).join('');
  $('#panel-appearance')?.addEventListener('change', event => window.xrbTheme.set(event.currentTarget.elements.namedItem('theme').value));
  $('#settings-content').querySelectorAll('[data-plugin-settings]').forEach((form) => form.addEventListener('change', action((event) => {
    if (event.target.form !== form) return; // a configuration field inside a destination row
    return whilePluginSaving(form.dataset.pluginSettings, () => savePluginSettings(form));
  })));
  $('#settings-content').addEventListener('input', rememberConfigDraft);
  $('#settings-content').addEventListener('change', rememberConfigDraft);
  $('#settings-content').querySelectorAll('[data-plugin-config]').forEach(bindPluginConfig);
}

async function savePluginSettings(form) {
  const plugin = state.managedPlugins.find((candidate) => candidate.id === form.dataset.pluginSettings);
  const scope = form.dataset.settingsScope;
  const fields = scope === 'panelSettings' ? plugin?.panelSettings : plugin?.settings;
  if (!plugin || !fields || !['settings', 'panelSettings'].includes(scope)) return;
  const values = Object.fromEntries(fields.map((setting) => {
    const input = form.elements.namedItem(setting.key);
    return [setting.key, setting.type === 'boolean' ? input.checked : setting.type === 'number' ? Number(input.value) : input.value];
  }));
  form.querySelectorAll('input[name],button').forEach((control) => { if (!control.form || control.form === form) control.disabled = true; });
  // The Plugins page's settings card has no status label (Settings has one): save there all the same, without it.
  const status = document.getElementById(`plugin-settings-status-${plugin.id}`) ?? document.createElement('span'), timerKey = plugin.id;
  clearTimeout(pluginSettingsTimers.get(timerKey));
  status.hidden = true;
  status.textContent = '';
  try {
    await api('PUT', `/api/plugins/manage/${encodeURIComponent(plugin.id)}`, { [scope]: values });
    clearTimeout(pluginSettingsTimers.get(timerKey));
    if (scope === 'panelSettings') plugin.panelValues = values;
    else {
      plugin.values = values;
      if (plugin.config?.some((setting) => setting.shownWhen)) {
        // A destination opened or closed: reload its ready/not configured state and redraw (drafts are kept).
        await loadManagedPlugins().catch(() => {});
        renderSettingsViews();
        return;
      }
    }
    status.hidden = false;
    status.className = 'state ok';
    status.textContent = 'saved';
    pluginSettingsTimers.set(timerKey, setTimeout(() => {
      status.hidden = true;
      status.textContent = '';
      pluginSettingsTimers.delete(timerKey);
    }, 2500));
  } catch (error) {
    clearTimeout(pluginSettingsTimers.get(timerKey));
    status.hidden = false;
    status.className = 'state err';
    status.textContent = 'save failed';
    throw error;
  } finally {
    form.querySelectorAll('input[name],button').forEach((control) => { if (!control.form || control.form === form) control.disabled = false; });
  }
}

async function showPage(page) {
  return pageLoading.track(async () => {
  closeMenu();
  if (page === 'plugins') {
    state.dashboardScroll = scrollY;
    await loadManagedPlugins();
  } else if (page === 'settings') {
    await loadManagedPlugins();
    state.settingsReady = true;
  }
  state.page = page;
  $('#dashboard').hidden = page !== 'projects';
  $('#plugins-manager').hidden = page !== 'plugins';
  $('#global-settings').hidden = page !== 'settings';
  document.body.classList.toggle('plugins-page', page === 'plugins');
  document.body.classList.toggle('settings-page', page === 'settings');
  const plugins = page === 'plugins', settings = page === 'settings';
  const title = plugins ? 'Plugins' : settings ? 'Settings' : 'Apps';
  $('#panel-menu-button').textContent = title;
  syncPanelIdentity();
  renderPanelNavigation();
  if (page === 'plugins') { renderManagedPlugins(); scrollTo(0, 0); }
  else if (page === 'settings') { renderGlobalSettings(); scrollTo(0, 0); }
  else {
    renderProjects(); renderDetail(true); syncEmptyProjectUi();
    scrollTo(0, state.dashboardScroll);
  }
  });
}

function syncPanelIdentity() {
  const plugins = state.page === 'plugins';
  const glyphs = getComputedStyle(document.documentElement);
  const tint = glyphs.getPropertyValue('--xrb-glyph-filter').trim();
  const detailTint = glyphs.getPropertyValue('--xrb-glyph-detail-filter').trim();
  if (state.page === 'settings') setPageIdentity('Settings', '⚙️', tint);
  else setPageIdentity(plugins ? 'Plugins' : 'Apps', plugins ? '🧩' : APPS_GLYPH, plugins ? tint : detailTint);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncPanelIdentity);
window.addEventListener('xrb-theme-change', () => {
  syncPanelIdentity();
  const input = $('#panel-appearance [name="theme"]');
  if (input) input.value = window.xrbTheme.get();
});

// ---- header -------------------------------------------------------------------------------

let navigationTools=[];
function renderPanelNavigation(){
  renderNavigationMenu($('#panel-menu'),{origin:location.origin,tools:navigationTools,current:state.page,indicators:true});
  if(state.host)renderHost();if(state.panel)renderPanelFreshness();renderUpdate();
}
renderPanelNavigation();

$('#panel-menu-button').addEventListener('click', (event) => {
  event.stopPropagation();
  const button = event.currentTarget;
  const menu = $('#panel-menu');
  if (!menu.hidden) return closeMenu();
  closeMenu();
  const r = button.getBoundingClientRect();
  placeMenu(menu, r.left, r.bottom + 6);
  button.setAttribute('aria-expanded', 'true');
  menu.querySelector('[aria-current="page"]')?.focus();
});

async function loadNavigation() {
  const data=await api('GET','/api/navigation');navigationTools=data.tools??[];renderPanelNavigation();
  if(shouldReportNavigationError(data.error,state.panel))report(new Error(data.error));
  else if(data.error)console.warn(`[navigation] ${data.error}`);
}
$('#panel-menu').addEventListener('click',event=>{
  const item=event.target.closest('[data-navigation]');if(!item)return;const id=item.dataset.navigation;
  if(id==='rebuild'||id==='rebuild-all'||id==='restart'||id==='update')event.preventDefault();
  if(id==='rebuild'||id==='rebuild-all')void rebuildHost(id==='rebuild-all');else if(id==='restart')void restartPanel().catch(report);
  else if(id==='update'&&item.getAttribute('aria-disabled')!=='true')void updateBoth();
});
$('#panel-menu').addEventListener('keydown',e=>menuKeyboard(e,$('#panel-menu'),()=>{closeMenu();$('#panel-menu-button').focus();}));
$('#panel-menu-button').addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if($('#panel-menu').hidden)$('#panel-menu-button').click();$('#panel-menu [role="menuitem"]')?.focus();}});

async function restartPanel() { closeMenu();await restartPanelInPlace(location.origin); }

const finishedSetups = new Map();
async function finishPackageSetup(job) {
  let check = finishedSetups.get(job.id);
  if (!check) {
    const p = allProjects().find((project) => project.id === job.projectId);
    check = p?.packaging?.setupSupported && p.packaging.platform === job.result?.platform
      ? refreshPackageSetup(p) : Promise.resolve(null);
    finishedSetups.set(job.id, check);
    if (finishedSetups.size > 30) finishedSetups.delete(finishedSetups.keys().next().value);
  }
  const status = await check;
  if (progressKind !== 'setup' || progressJobId !== job.id || !$('#job-progress').open) return;
  // A single checklist step (result.step) succeeds on its own; the checklist it returns to shows what is still missing.
  if (job.state === 'done' && (!status || status.state === 'ready' || job.result?.step)) $('#job-progress').close();
  else if (job.state === 'done') {
    progressError = status.reason ?? 'Package tools are not ready after setup.';
    renderProgressDialog();
  }
}

let progressJobId = null;
let progressError = null;
let progressKind = 'package';
/** What Retry repeats in a publish's job dialog: Publish or Update. */
let publishRetryOperation = 'publish';
/**
 * A publish always ends visibly, in the same job dialog as Build: while it runs its progress; then either the version
 * that is live and where it is reachable, or the reason it failed with Retry and the log.
 */
function publishedAddress(job) {
  const p = allProjects().find((project) => project.id === job?.projectId), publisher = p?.manifest?.publication?.publisher;
  const status = (publisher && p?.publicationDestinations?.[publisher]?.status) ?? p?.publication?.status ?? null;
  return job?.result?.url ?? status?.deployedUrl ?? status?.selectedUrl ?? null;
}
function renderPublishProgress(job, running, failed) {
  const queued = queuedJobText(job), version = job?.result?.version ?? null, url = publishedAddress(job);
  $('#job-progress-status-icon').dataset.state = running ? 'running' : failed ? 'failed' : 'done';
  setProgressTitle($('#job-progress-title'), queued ? 'Queued' : running ? 'Publishing' : failed ? 'Publish failed' : 'Published', running ? jobLineProgress(job?.lines, job?.stage) : null);
  $('#job-progress-message').textContent = progressError || queued || (running ? activityText(job) ?? progressText(job) ?? 'Preparing the app…'
    : failed ? failureSummary(job?.error, 'See job output below.')
      // An address ends the message with no full stop after it, as in a question: copying it takes no punctuation.
      : `${version ? `Version ${version} is live` : 'The app is live'}${url ? ` at ${url}` : '.'}`);
  $('#job-progress-message').title = $('#job-progress-message').textContent;
  const output = followLog($('#job-progress-output'));
  if ($('#job-progress-output').dataset.job !== String(progressJobId)) { $('#job-progress-output').dataset.job = String(progressJobId); output.toEnd(); }
  output.show(job?.lines?.length ? displayJobLines(job.lines).join('\n') : progressError || 'Waiting for output…');
  $('#job-progress-restart').hidden = true;
  $('#job-progress-retry').hidden = running || !failed;
  const cancel = $('#job-progress-cancel');
  cancel.hidden = !running; cancel.disabled = !job?.cancellable || !!job?.cancelling;
  $('#job-progress-close').hidden = running || failed;
  $('#job-progress-close').classList.add('primary');
  $('#job-progress-actions').classList.toggle('is-building', running);
  $('#job-progress-autoclose').closest('label').hidden = false;
  // Closing on success is the person's choice; the form then shows the live version and its address.
  if (job?.state === 'done' && $('#job-progress-autoclose').checked) $('#job-progress').close();
}
/** Install, Sign in or Sign out of a publisher (progressPublisher holds its words and its Retry). */
let progressPublisher = null;
function renderPublisherProgress(job, running, failed) {
  const text = progressPublisher ?? PUBLISHER_JOB_TEXT['sign-in'], queued = queuedJobText(job);
  $('#job-progress-status-icon').dataset.state = running ? 'running' : failed ? 'failed' : 'done';
  setProgressTitle($('#job-progress-title'), queued ? 'Queued' : running ? text.running : failed ? text.failed : text.done, null);
  $('#job-progress-message').textContent = progressError || queued || (running ? text.message : failed ? failureSummary(job?.error, 'See job output below.') : text.success);
  $('#job-progress-message').title = $('#job-progress-message').textContent;
  const output = followLog($('#job-progress-output'));
  if ($('#job-progress-output').dataset.job !== String(progressJobId)) { $('#job-progress-output').dataset.job = String(progressJobId); output.toEnd(); }
  output.show(job?.lines?.length ? displayJobLines(job.lines).join('\n') : progressError || 'Waiting for output…');
  $('#job-progress-restart').hidden = true;
  $('#job-progress-retry').hidden = running || !failed;
  const cancel = $('#job-progress-cancel');
  cancel.hidden = !running; cancel.disabled = !job?.cancellable || !!job?.cancelling;
  $('#job-progress-close').hidden = running || failed;
  $('#job-progress-close').classList.add('primary');
  $('#job-progress-actions').classList.toggle('is-building', false);
  $('#job-progress-autoclose').closest('label').hidden = true;
}
function renderProgressDialog() {
  const dialog = $('#job-progress');
  if (!dialog.open) return;
  const job = state.jobs.get(progressJobId);
  const running = !progressError && (!job || job.state === 'running' || job.state === 'queued');
  const failed = !!progressError || job?.state === 'failed';
  const setup = progressKind === 'setup';
  const source = progressKind === 'source';
  if (progressKind === 'publish') return renderPublishProgress(job, running, failed);
  if (progressKind === 'publisher') return renderPublisherProgress(job, running, failed);
  $('#job-progress-status-icon').dataset.state = running ? 'running' : failed ? 'failed' : 'done';
  // A running job's progress, from its own output, follows the title as in every progress dialog.
  const queued = queuedJobText(job);
  setProgressTitle($('#job-progress-title'), queued ? 'Queued' : running
    ? (setup ? 'Setting up package tools' : source ? 'Exporting source' : 'Building package')
    : failed ? (setup ? 'Package setup failed' : source ? 'Source export failed' : 'Package build failed')
      : (setup ? 'Package tools ready' : source ? 'Source exported' : 'Package built'), running ? jobLineProgress(job?.lines, job?.stage) : null);
  $('#job-progress-message').textContent = progressError || queued || (running
    // The description says what runs now (with its count), as the job's own lines report it; the log shows its progress.
    ? (setup ? 'Installing prerequisites…' : activityText(job) ?? progressText(job) ?? (source ? 'Preparing the source archive…' : 'Preparing the package…'))
    // A failure shows its short summary; the full error is the log's FAILED line.
    : job?.state === 'failed' ? failureSummary(job.error, 'See job output below.')
      : setup ? 'You can build the package now.' : source ? 'The source archive is ready. Its output folder is open.' : 'The package is ready.');
  // The subtitle shows two lines at most; its tooltip keeps the whole message.
  $('#job-progress-message').title = $('#job-progress-message').textContent;
  // The whole log shows; it follows new lines only while scrolled to its end, with an arrow back to them otherwise.
  const output = followLog($('#job-progress-output'));
  if ($('#job-progress-output').dataset.job !== String(progressJobId)) { $('#job-progress-output').dataset.job = String(progressJobId); output.toEnd(); }
  // Each activity's progress lines show under one header line without their `<phase>: <activity>` prefix; the stored log keeps it.
  output.show(job?.lines?.length ? displayJobLines(job.lines).join('\n') : progressError || 'Waiting for output…');
  $('#job-progress-restart').hidden = running || !(job?.result?.restart || job?.result?.restartRequired);
  $('#job-progress-retry').hidden = running || !failed || !$('#job-progress-restart').hidden;
  const cancel = $('#job-progress-cancel');
  // Cancel is there from the first frame (disabled until the job exists and can be cancelled), so nothing jumps.
  cancel.hidden = !running;
  // While the job runs the bottom offers only Cancel (stop it); the corner X hides the dialog and the job keeps running.
  // The corner X closes the dialog in every state. A successful job also ends with one primary Close; a failure keeps
  // Retry or Restart instead.
  $('#job-progress-close').hidden = running || failed || !$('#job-progress-restart').hidden;
  $('#job-progress-close').classList.add('primary');
  cancel.disabled = !job?.cancellable || !!job?.cancelling;
  if (job?.cancelBlocked) cancel.dataset.tooltip = job.cancelBlocked; else delete cancel.dataset.tooltip;
  $('#job-progress-actions').classList.toggle('is-building', running && !setup);
  $('#job-progress-autoclose').closest('label').hidden = setup;
  if (!setup && job?.state === 'done' && $('#job-progress-autoclose').checked) dialog.close();
}
function showProgressDialog(kind, job) {
  progressKind = kind;
  progressJobId = job?.id ?? null;
  progressError = null;
  if (job && !state.jobs.has(job.id)) state.jobs.set(job.id, job);
  $('#job-progress-actions').classList.toggle('is-building', kind !== 'setup' && (!job || job.state === 'running' || job.state === 'queued'));
  $('#job-progress').showModal();
  renderProgressDialog();
}
// Copy takes the full stored lines, phase prefixes included.
installJobLogCopy($('#job-progress-copy'), () => readJobLog(location.origin, state.jobs.get(progressJobId), state.jobs.get(progressJobId)?.lines?.join('\n') ?? $('#job-progress-output').textContent));
$('#job-progress-autoclose').checked = localStorage.getItem('panel.progressAutoclose') === '1';
$('#job-progress-autoclose').addEventListener('change', (e) => localStorage.setItem('panel.progressAutoclose', e.target.checked ? '1' : '0'));
/** Opens the console on Jobs with that job's output open and in view (the `?job=` link). */
const openJobInActivity = (jobId) => activity.showJob(jobId);
async function rebuildHost(all = false) {
  closeMenu();
  await rebuildHostInPlace(location.origin, {
    all,
    onJob(job) {
      const previous = state.jobs.get(job.id);
      state.jobs.set(job.id, { ...job, lines: job.lines ?? previous?.lines ?? [] });
      renderJobsSoon();
    },
    onComplete: () => loadHost().then(() => renderDetail()).catch(report),
  });
}
async function updateBoth() {
  closeMenu();
  await updateInPlace(location.origin, {
    onJob(job) {
      const previous = state.jobs.get(job.id);
      state.jobs.set(job.id, { ...job, lines: job.lines ?? previous?.lines ?? [] });
      renderJobsSoon();
    },
    onComplete: () => loadHost().then(() => renderDetail()).catch(report),
  });
}
$('#job-progress-close').addEventListener('click', () => $('#job-progress').close());
$('#job-progress-cancel').addEventListener('click', action(async () => {
  const job = state.jobs.get(progressJobId);
  if (!job?.cancellable) return;
  $('#job-progress-cancel').disabled = true;
  await api('POST', `/api/jobs/${job.id}/cancel`, {});
}));
$('#job-progress-restart').addEventListener('click', () => { $('#job-progress').close(); void restartPanel().catch(report); });
$('#job-progress-retry').addEventListener('click', () => {
  const job = state.jobs.get(progressJobId), kind = progressKind;
  $('#job-progress').close();
  if (job?.projectId === selected()?.id) {
    const p = selected();
    if (kind === 'source') void startSourceExport(p).catch(report);
    // The publish again, as its button does (with the same version question), not a click on a button that may be busy.
    else if (kind === 'publish') void publishFromPage(p, publishRetryOperation).catch(report);
    else if (kind !== 'publisher') $('#act-package-setup, #act-package')?.click();
  }
  // A publisher's Install or Sign in is not a project's job: Retry repeats it from Settings.
  if (kind === 'publisher') void progressPublisher?.retry?.().catch(report);
});
$('#job-progress-x').addEventListener('click', () => $('#job-progress').close());

// The panel owns every contextual action; suppress the browser menu where no panel menu applies.
document.addEventListener('contextmenu', (event) => event.preventDefault());

// ---- live events --------------------------------------------------------------------------
// The console applies job and run log events (console.js); this page reacts to them here.
activity.onRunLog((text) => {
  // An app error before the first frame shows a note in Debug that opens Logs (null: the retained log has loaded).
  if (text === null || /\[page\]\s+Uncaught\b/.test(text) && state.status?.pageFps == null) renderRun();
});
/** A host rebuild or update is queued or running. */
function maintenanceRunning() {
  return [...state.jobs.values()].some(job => (job.kind === 'host-rebuild' || job.kind === 'update') && (job.state === 'queued' || job.state === 'running'));
}
activity.onJob((j, prev) => {
  // A Run that waits in the queue shows Queued on the Run button until it starts or is cancelled.
  if (['run', 'preview-run'].includes(j.kind) && j.projectId === selected()?.id && (j.state === 'queued' || prev?.state === 'queued') && prev?.state !== j.state) renderDetail();
  // Starting a rebuild or update hides its Rebuild needed notices; the end reloads and re-renders below.
  if ((j.kind === 'host-rebuild' || j.kind === 'update') && (j.state === 'queued' || j.state === 'running') && prev?.state !== j.state) { renderDetail(); syncPluginServicesToast(state.pluginServices?.problem); }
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
  // An app's Rebuild (a web build) can clear "Apps out of date": the status bar's Rebuild is read again when it ends too.
  if (['done', 'failed', 'cancelled'].includes(j.state) && prev?.state !== j.state && j.kind === 'web-build') loadHost().then(() => renderHost()).catch(report);
  if (['done', 'failed', 'cancelled'].includes(j.state) && (j.kind === 'host-rebuild' || j.kind === 'update')) loadHost().then(() => { renderDetail(); syncPluginServicesToast(state.pluginServices?.problem); }).catch(report);
});

let panelEvents = null;
addEventListener('pageshow', event => { if(event.persisted)connect(); });
function connect() {
  panelEvents?.close();
  const es = panelEvents = new EventSource('/api/events');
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
    // A new run starts from blank meters: nothing from the previous run, and no warm-up values (see statsSettled).
    if (r.phase === 'starting' && r.startedMs !== state.run?.startedMs) { state.status = null; state.statsSince = null; }
    // Starting or stopping changes which settings are editable and drops a stopped run's temporary values.
    const toggled = (state.run?.phase === 'idle') !== (r.phase === 'idle') || state.run?.startedMs !== r.startedMs;
    state.run = r;
    settleRunValues(r);
    void hydrateRunOverrides();
    if (r.phase === 'idle') { state.status = null; state.runtime = {}; state.statsSince = null; if (platformFlow.pinned()) void releaseRunSurfacePins().catch(report); }
    renderRun();
    renderDetail(toggled);
    // Whatever the render kept, the saved-settings lock follows the run state.
    lockSavedSettingsWhileRunning(selected());
  });
  on('rendering-baseline', ({ projectId, startedMs, baseline }) => {
    if (state.run?.phase === 'idle' || state.run?.projectId !== projectId || state.run.startedMs !== startedMs) return;
    const held = state.runtime?.[projectId];
    state.runtime = { ...state.runtime, [projectId]: { startedMs, values: { ...(held?.startedMs === startedMs ? held.values : {}), renderingBaseline: baseline } } };
    // Leave an in-progress settings draft alone; the next safe render reads the updated baseline from state.
    if (selected()?.id === projectId) renderDetailAfterPress(false);
  });
  on('status', (s) => {
    // Host status is asynchronous; evidence from a retired run must not affect the new run.
    if (s?.runEpoch && state.run?.capture?.epoch !== s.runEpoch) return;
    const wasUp = state.status?.pageFps != null;
    state.status = s;
    if (s?.runEpoch) state.run = { ...state.run, status: s };
    // When the app began drawing steadily; a gap in frames starts the wait again.
    if (!(s?.pageFps > 0)) state.statsSince = null;
    else state.statsSince ??= performance.now();
    renderRun();
    // launching -> running: the list and the project header show the run state too.
    if (!wasUp && s?.pageFps != null) { renderProjects(); renderDetail(); }
  });
  es.addEventListener('job', () => { renderJobsSoon(); if (platformFlow.pinned() && !(state.run && state.run.phase !== 'idle')) void releaseRunSurfacePins().catch(report); });
  es.addEventListener('job-line', () => renderJobsSoon());
  on('packages-changed', () => loadPackages().catch(report));
  on('platform-slots-changed', saved => platformFlow.reorder({ type: 'order-incoming', saved }));
  on('projects-changed', () => {
    loadProjects().catch(report);
    loadPackages().catch(report);
    loadHost().catch(report);
    if (state.page === 'plugins' || state.page === 'settings') loadManagedPlugins().catch(report);
  });
  // The panel's background check still pushes in an isolated development snapshot; its own answer (devSnapshot) wins.
  on('remote-update', status => { if (state.remoteUpdates?.devSnapshot) return; state.remoteUpdates = status;renderUpdate(); });
  // A preset's provider decides where Hand input runs; the inventory carries that per-platform answer.
  // The app's Run settings, or a library every app's settings refer to, changed here or in another page.
  on('run-settings-changed', ({ projectId }) => {
    const options = { forReceipt: true };
    if (!projectId) void runSettings.reloadAll(options);
    else if (runSettings.view(projectId)) void runSettings.reload(projectId, options).catch(() => {});
  });
  on('controller-mappings-changed', () => { void controllerMappingsChanged(api); });
  on('hands-changed', () => { handPresetStatus.clear(); void runSettings.reloadAll(); loadPlugins().catch(report); });
  on('plugins-changed', () => {
    void loadDebug().catch(() => {});
    void runSettings.reloadAll();
    state.packageSetup.clear(); state.packageSetupChecks.clear(); state.publicationOverrides.clear(); state.releaseOverrides.clear(); state.releaseSelection.clear(); state.publicationEffects.clear();
    loadNavigation().catch(report);
    loadPlugins().catch(report);
    if (state.page === 'plugins' || state.page === 'settings') loadManagedPlugins().catch(report);
  });
  on('project', () => loadProjects().catch(report));
  // A publisher's status arrives after the list (it may read remote state): reload the list, served from the cache.
  on('publication-status', () => loadProjects().catch(report));
  es.onerror = () => { /* EventSource reconnects by itself */ };
}

// Plugins and Settings are standalone routes; legacy ?page= links are consumed once.
const navigationRequest=initialNavigationRequest;
if(navigationRequest.page==='plugins'&&location.pathname!=='/plugins/'&&!navigationRequest.maintenance){location.replace('/plugins/');}
if(navigationRequest.page==='settings'&&location.pathname!=='/settings/'&&!navigationRequest.maintenance){const destination=new URL(navigationRequest.cleanUrl);destination.pathname='/settings/';location.replace(destination.href);}
if(navigationRequest.cleanUrl!==location.href)history.replaceState(null,'',navigationRequest.cleanUrl);
const initialPage = ['plugins', 'settings'].includes(navigationRequest.page) ? navigationRequest.page : 'projects';
// The server already painted the destination frame. Hydrate independent surfaces concurrently;
// projects need workspace identity and job overlays, not packages, native scans or menu discovery.
const jobsReady = activity.jobsReady.catch(report);
const identityReady = Promise.all([
  api('GET', '/api/ping').then(ping => { state.repo = ping.workspace ?? ''; }),
  loadWorkspace(), jobsReady,
]).catch(report);
const pageReady = showPage(initialPage).catch(report);
void loadNavigation().catch(report);
const debugDataReady = loadDebug().catch(() => {});
addEventListener('focus', () => { void loadDebug().catch(() => {}); });
void loadRemoteUpdates().catch(() => {});
const projectDataReady = identityReady.then(() => Promise.all([loadProjects(), loadRun()]));
void projectDataReady.then(async () => {
  // Keep the HTTP/1 connection pool available for interactions rather than launching
  // every scan at once (the SSE stream also owns a connection).
  await Promise.all([loadPackages(), loadHost(), loadPanelFreshness()]);
  await loadMonitors();
  if (!document.activeElement || document.activeElement === document.body) renderDetail();
}).catch(report);
const initialContentReady = initialPage === 'projects' ? Promise.all([pageReady, projectDataReady.catch(report), debugDataReady]) : pageReady;
await Promise.race([initialContentReady, legacyDiscovery]);
void pageLoading.finish().then(() => document.body.classList.remove('workspace-pending'));
// A legacy discovery refusal must not keep even the shell and console hidden while the initial reads retry.
void legacyDiscovery.then(() => {
  if (!document.body.hasAttribute('data-page-shell-pending')) return;
  pageLoading.dispose();
  document.body.classList.remove('workspace-pending');
  $('#dashboard').removeAttribute('data-loading');
});
document.body.removeAttribute('data-xrb-scrollbar');
connect();
// A View job link needs the retained job map, not merely the page frame. Keep
// the shell visible/connected while waiting, then consume the requested job once.
if(navigationRequest.job){await jobsReady;await openJobInActivity(navigationRequest.job);}
/**
 * A plugin-services problem is a notice with its recovery action, not an inline banner. It is raised once per
 * distinct message (re-renders do not reopen a dismissed one) and closes when the problem clears.
 */
function syncPluginServicesToast(problem) {
  if (!problem || maintenanceRunning()) { if (syncPluginServicesToast.shown) closeToast('plugin-services'); syncPluginServicesToast.shown = null; return; }
  if (problem === syncPluginServicesToast.shown) return;
  syncPluginServicesToast.shown = problem;
  const restart = /restart/i.test(problem) && !/rebuild/i.test(problem);
  toast({ id: 'plugin-services', title: restart ? 'Restart needed' : 'Rebuild needed', message: problem, tone: restart ? 'err' : 'rebuild',
    actions: [{ label: restart ? 'Restart' : 'Rebuild', onClick: () => void (restart ? restartPanel() : rebuildHost()).catch(report) }] });
}

// A maintenance link is an explicit one-shot action; shared tool navigation normally handles it in place.
if(navigationRequest.maintenance){
  if(navigationRequest.maintenance==='rebuild'||navigationRequest.maintenance==='rebuild-all')void rebuildHost(navigationRequest.maintenance==='rebuild-all').catch(report);
  else if(navigationRequest.maintenance==='update')void updateBoth().catch(report);
  else void restartPanel().catch(report);
}
setInterval(() => { renderProjects(); loadHost().catch(() => {}); loadPanelFreshness().catch(() => {}); loadRemoteUpdates().catch(() => {}); }, 30000);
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

// ---- run dock ------------------------------------------------------------------------------
// The project's Run / Stop, pinned in the top bar while its own button is scrolled away, so a
// run can be stopped (or started) from anywhere on the page. It mirrors the button and clicks it.


function syncRunDock(p) {
  const dock = $('#run-dock');
  if (!p) {
    runDockVisible = false;
    dock.hidden = true;
    renderStatsDock(null);
    return;
  }
  const btn = dock.querySelector('button');
  const m = p.manifest, running = projectRunning(p);
  const pending = running && (state.run?.phase === 'starting' || state.run?.phase === 'stopping');
  const busy = !!state.run && state.run.phase !== 'idle';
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
  const unsupported = headsetChoice(runChoice);
  const runnable = m?.kind === 'app' && displayChoices.length > 0;
  const available = !onRunChoice || !isHeadset(m) || p.entryExists || !!m?.scripts?.build || (p.canDev && (!p.entryExists || devMode(p)));
  btn.hidden = !running && !runnable;
  // Start/Stop like Hands: the label flips at once and the button is disabled while starting or stopping, never "...".
  btn.className = '';  // a bare play / stop icon, as on Hands (setRunButtonLabel styles it)
  setRunButtonLabel(btn, running ? 'Stop' : 'Start');
  const blocker = running || unsupported ? null : runBlocker(p);
  btn.title = running ? 'Stop' : unsupported ? 'Running on a headset is not supported yet. Build a package instead.' : blocker ?? 'Start';
  btn.dataset.tooltip = btn.title;
  btn.disabled = pending || (!running && (busy || !runnable || !available || unsupported || !!blocker));
  // Pause holds a native run's frame loop; browser previews have no host channel to pause.
  setPauseButton(dock.querySelector('[data-run-pause]'), { paused: !!state.run?.paused, enabled: running && state.run?.phase === 'running' && !!state.run?.channelUrl });
  runDockVisible = true;
  dock.hidden = false;
  renderStatsDock(state.run && state.run.phase !== 'idle' ? state.status : null);
}
$('#run-dock [data-run-pause]').addEventListener('click', action(async () => {
  const r = state.run;
  if (!r || r.phase !== 'running') return;
  const show = () => { renderRun(); const p = selected(); if (p) syncRunDock(p); };
  state.run = { ...r, paused: !r.paused }; show();  // respond on the click; the host confirms below
  try { state.run = await api('POST', '/api/run/pause', { paused: !r.paused }); }
  catch (error) { if (state.run?.startedMs === r.startedMs) state.run = { ...state.run, paused: r.paused }; show(); throw error; }
  show();
}));
$('#run-dock button:not([data-run-pause])').addEventListener('click', action(async () => {
  const p = selected();
  if (!p || $('#run-dock button').disabled) return;
  if (projectRunning(p)) return stopManagedRun();
  if (p.manifest?.kind !== 'app') return;
  // From Build or Publish the app runs what Run selects (its platform and preset), and the tab stays where it is: a pin
  // holds the tab while Run's platform saves and the run starts (platform-state.js decides whether one is needed). A
  // platform save still in progress (a choice just made) queues this one: the run reads the saved platform, so it starts
  // only when every save has landed.
  return platformFlow.runPress(p, () => {
    const current = selected();
    if (current?.id !== p.id || current.manifest?.kind !== 'app') return;
    return startProjectRun(current);
  });
}));
