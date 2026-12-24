// Apps page script: workflow.
import { platformChoiceOf, selectPlatform, switchRunSettings } from '../../shared/models/platform-choice.js';
import { hideWorkflowCard, showWorkflowCard, workflowStore } from './workflow-card.tsx';
import { watchPairedPlatformSlotWidths } from '../../shared/models/platform-slot-width.js';
import { ApiError } from '../../shared/panel-api-error.js';
import { openPackageSetupChecklist } from '../console/package-setup.js';
import { toast, closeToast } from '../../design-system/enhancers/toast.js';
import { resumeAnimations, stabilizePanelHeight, transitionPanelHeight } from '../../design-system/design-system.js';
import { packageEmbedded, withPackageEmbed } from '../../shared/models/package-embed.js';
import { runFieldValues, runGroupValues } from '../../shared/models/run-settings-state.js';
import { patchSavedRender } from '../../shared/models/render-settings.js';
import { GOVERNOR_TUNING, governorTuningPosition } from '../../shared/models/frame-governor-tuning.js';
import { versionFieldProblem } from '../../shared/models/package-version.js';
import { $, projectUrl, state } from './core.js';
import { allProjects, componentsPending, loadProjects } from './loading.js';
import { RENDER_FIELD, adoptServedProject, applyAppRunSetting, applyRunOverride, applyRuntimeSettings, choicesForSurface, choosePlatform, effectivePublicationStatus, effectiveReleases, freshProject, identityModels, isPackagedHeadset, liveRows, lockSavedSettingsWhileRunning, openProjectTools, openReleaseMenu, packageModel, packageSetupSettledStatus, packageSetupStatus, platformFlow, platformModel, projectRunning, projectSurface, publicationKey, publicationModel, publishFromPage, publishTabShown, reanchorProjectTools, refreshPackageSetup, releaseLabel, releasesOf, representProject, runOverrides, runPin, runProject, saveAppHandPreset, savedManifest, selectProjectSurface, selected, setupKey, startPublicationJob, surfaceKey, syncPackageId, syncPlatformSlotWidths, wirePlatformDrag } from './detail.js';
import { FOLLOW_RENDERING, appSettingRun, clearAppSettingError, currentNumberValue, cursorScaleRange, discardNumberEdit, dropSettings, editRunParameter, hasAppSettingSlider, redrawSettingsCard, rememberCursorDot, rememberedCursorDot, runRowToggles, saveRunChoice, setGovernorTuningLive, settingsFocus, settingsHost, settingsManifestFor, showSettings, syncNumberSlider, wireNumberSlider } from './run-params.js';
import { action, activity, api, ask, busyFields, confirmable, ensureRunSettings, renderSettingsStatus, report, buildSettings, settingsWriter, shownSettings, statusBar, withRunReceipt } from './api.js';
import { closeMenu, placeMenu, publishedVersions, versionInputProblem, wireVersionField } from './menus.js';
import { finishPackageSetup, finishedSetups, rebuildHost, renderProgressDialog, showProgressDialog } from './header.js';
import { installPackageStep, openPackagerSettings } from '../plugins/plugin-manager.js';
import { syncRunDock } from './run-dock.js';
import { maintenanceRunning } from './live-events.js';
import { refreshBuilds } from './debug.js';


/** The element React draws the workflow card into (it adds no box of its own), the first child of #detail. */
let workflowHost = null;

/** The Run form's general error line as showFieldErrors last worked it out; a redraw from the state starts over. */
let workflowGeneralError = null;

/** A redraw waited for the field being edited in the Settings card; it runs when the edit ends. */
export let settingsRefreshPending = false;

/** The field whose value was refused: it keeps the draft on screen, and with it the redraws wait, until a redraw is forced. */
let invalidDraft = null;


/** Publish and Build are locked while an app runs, and until a pending component rebuild loads publishers and packagers. */
function workflowLock(p, surface) {
  if (surface !== 'publish' && surface !== 'build') return null;
  if (state.run && state.run.phase !== 'idle') return 'run';
  return componentsPending(p) ? 'rebuild' : null;
}


function buildWorkflowModel(p, rp, surface) {
  const m = p.manifest;
  const tags = [
    ...(p.archived ? [{ text: 'archived', title: 'Kept in the archive folder; right-click it in the list to unarchive' }] : []),
    ...(m && p.icon?.custom && p.icon.changedSincePackage ? [{ text: 'icon changed', title: 'Changed since the last package build: the next package uses it' }] : []),
  ];
  const model = {
    projectId: p.id, manifest: !!m, surface, tabs: null, platform: null, toggles: [], scope: '', generalError: '', settingsForm: false,
    build: null, action: null, showBuilds: false, live: null, lock: null, heightFrom: null, actions: workflowActions,
    notices: { tags, errors: p.errors.map((e) => ({ field: e.field, message: e.message })) },
  };
  if (!m) return model;
  const displaySurface = surface === 'display', publishSurface = surface === 'publish', buildSurface = surface === 'build';
  // A run started from Build uses the Run tab's platform; Build's own platform stays selected on its tab meanwhile.
  const buildPin = buildSurface && runPin(p.id)?.surface === 'build' ? runPin(p.id) : null;
  // Its package fields too: the title and version of Build's own platform, never the Run platform's.
  const pinnedPackaging = buildPin ? p.packagingChoices?.[buildPin.choice] : null;
  const bp = pinnedPackaging ? { ...p, packaging: pinnedPackaging } : p;
  const packageControl = buildSurface ? packageModel(bp) : null;
  const publicationControl = publishSurface ? publicationModel(p) : null;
  const packageFields = buildSurface && !!bp.packaging?.available;
  model.tabs = {
    display: { disabled: !choicesForSurface(p, 'display').length },
    publish: m.kind === 'app' && publishTabShown(p),
    build: { disabled: !(choicesForSurface(p, 'build').length || componentsPending(p)) },
  };
  model.settingsForm = !publishSurface;
  if (m.kind === 'app' && !publishSurface) model.platform = platformModel(buildPin ? settingsManifestFor(m, buildPin.choice) : m, surface);
  model.scope = `${p.id}:${platformChoiceOf(m)}`;
  model.generalError = workflowGeneralError ?? state.fieldErrors[''] ?? '';
  // Run toggles exist only on Develop; Build's Embedded toggle only where the platform embeds the app.
  if (displaySurface) model.toggles = runRowToggles(rp);
  else if (buildSurface && p.packaging?.available && !p.packaging.publishedOnly) {
    model.toggles = [{ id: 'act-embed', label: 'Embedded', checked: !!shownPackageEmbed(p, m), busy: !!embedSaving(p),
      tooltip: 'Include the built app for offline use. Uncheck to open its published address.' }];
  }
  let packageForm = null;
  if (packageFields) {
    const saved = m.plugins?.[bp.packaging.platform] ?? {};
    const versionName = `plugins.${bp.packaging.platform}.version`;
    const appPublicationHint = !!bp.manifest?.appSettings?.length;
    const headsetPublicationHint = bp.packaging.publishedOnly && isPackagedHeadset(bp.manifest);
    const opensPublishedPage = bp.packaging.publishedOnly || (bp.packaging.available && !shownPackageEmbed(bp, bp.manifest));
    packageForm = {
      title: identityModels(bp, true),
      version: { name: versionName, value: saved.version ?? '0.1.0', busy: busyFields.has(versionName), error: state.fieldErrors[versionName] ?? null },
      extra: identityModels(bp),
      details: packageControl.details,
      hint: headsetPublicationHint
        ? { text: `${appPublicationHint ? 'Input settings, controller mappings and App settings' : 'Input settings and controller mappings'} take effect after re-publishing; rebuilding the launcher alone does not apply them.`, headset: true, appSettings: appPublicationHint }
        : appPublicationHint && opensPublishedPage ? { text: 'App settings take effect after re-publishing; rebuilding this package alone does not apply them.', headset: false, appSettings: true } : null,
    };
  }
  if (!displaySurface && (packageForm || publicationControl?.publication)) model.build = { package: packageForm, publication: publicationControl?.publication ?? null };
  model.action = publishSurface ? publicationControl?.action ?? null : buildSurface ? packageControl.action : null;
  // Builds list under the Build button, so a new or deleted build never moves the button; on Publish, the Live list.
  if (model.build) {
    if (publishSurface) model.live = liveRows(p);
    else model.showBuilds = !!packageForm;
  }
  model.lock = workflowLock(p, surface);
  return model;
}


/** Draws the workflow card for `p` into its host; `animateFrom` is the card's height before this redraw, to ease from. */
function publishWorkflow(p, { remount = false, animateFrom = null } = {}) {
  // A manifest with errors has no platforms to read: it keeps its own copy.
  const rp = p.manifest ? runProject(p) : p, surface = p.manifest ? projectSurface(p) : 'display';
  Object.assign(workflowCtx, { p, rp, surface });
  showWorkflowCard(workflowHost, buildWorkflowModel(p, rp, surface), { remount, animateFrom });
  if (p.manifest) wireWorkflowDom();
}

/** The state behind the card changed (a job, a check, a field error): drawn again, its fields left as they are. */
export function refreshWorkflow() {
  const p = selected();
  if (!p?.manifest || !workflowHost?.isConnected || !workflowStore.getSnapshot().model) return;
  publishWorkflow(p);
  lockSavedSettingsWhileRunning(p);
}

/**
 * Wires the parts of the page the card and the Settings cards draw that React does not own the behavior of: each once
 * per element, whether the redraw made it again or kept it.
 */
function wireWorkflowDom() {
  for (const input of [$('#act-version'), $('#build-settings [name="publication.version"]')]) {
    if (input && !wiredVersionInputs.has(input)) { wiredVersionInputs.add(input); wireVersionField(input); }
  }
  // A version's menu: right-click the chosen version, or the context-menu key or Shift+F10 on the field; an entry of
  // the open list has the same menu (see openReleaseMenu).
  const liveSelect = $('#build-settings [name="publication.live"]'), liveButton = liveSelect?.closest('.dropdown')?.querySelector('.dropdown-btn');
  if (liveButton && !wiredLiveButtons.has(liveButton)) {
    wiredLiveButtons.add(liveButton);
    const liveField = () => $('#build-settings [name="publication.live"]')?.closest('.dropdown')?.querySelector('.dropdown-btn');
    liveButton.addEventListener('mousedown', (event) => { if (event.button === 2) event.preventDefault(); });
    liveButton.addEventListener('contextmenu', (event) => { if (openReleaseMenu(workflowCtx.p, liveSelect.value, { x: event.clientX, y: event.clientY }, liveField)) event.preventDefault(); });
    liveButton.addEventListener('keydown', (event) => {
      if (!(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
      const box = liveButton.getBoundingClientRect();
      if (openReleaseMenu(workflowCtx.p, liveSelect.value, { x: box.left, y: box.bottom }, liveField, true)) { event.preventDefault(); event.stopPropagation(); }
    });
  }
  // Live: a running app's overlay follows at once (/api/debug/overlay); otherwise the next run takes it.
  const overlay = $('#settings-debug-overlay');
  if (overlay && !wiredOverlays.has(overlay)) { wiredOverlays.add(overlay); overlay.addEventListener('change', (event) => activity.debug.setOverlay(workflowCtx.rp, event.target.checked)); }
  // The app icon's actions live under Favicon in the project row's context menu.
  const displayInput = $('#component-settings [name="display"]'), dropdown = displayInput?.closest('.dropdown');
  if (dropdown && !wiredDropdowns.has(dropdown)) {
    wiredDropdowns.add(dropdown);
    dropdown.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      closeMenu();
      Object.assign($('#display-menu').dataset, { project: workflowCtx.p.id, param: displayInput.dataset.runParam, field: displayInput.name });
      placeMenu($('#display-menu'), e.clientX, e.clientY);
    });
  }
  document.querySelectorAll('#detail [data-cursor-scale-range], #detail [data-app-setting-range]').forEach(wireNumberSlider);
  wireComponentSettings($('#component-settings'));
}


/**
 * The lower Settings card edits the app as the Run tab shows it (`workflowCtx.rp`). A drag started on a running app must
 * not become an idle save if the run ends before change.
 */
function wireComponentSettings(form) {
  if (!form || wiredForms.has(form)) return;
  wiredForms.add(form);
  const rangeRun = new WeakMap();
  const rangeProject = () => {
    const current = selected();
    return current?.id === workflowCtx.rp.id && current.manifest ? current : null;
  };
  const beginRange = event => {
    if (event.target.matches('[data-app-setting-range]') && !event.target.disabled) rangeRun.set(event.target, appSettingRun(workflowCtx.rp));
  };
  form.addEventListener('pointerdown', beginRange);
  form.addEventListener('input', action(async ({ target: input }) => {
    if (input.name) editedFields.add(input);
    if (input.matches('[data-app-setting-text]')) clearAppSettingError(input);
    if (!input.matches('[data-app-setting-range]') || input.disabled) return;
    const project = rangeProject();
    if (!project || project.readOnly) return;
    const number = input.parentElement.querySelector('input[type="number"]');
    clearAppSettingError(number);
    const run = appSettingRun(project);
    if (!rangeRun.has(input)) rangeRun.set(input, run);
    if (run !== null && rangeRun.get(input) === run) await saveSettings(project, new FormData(form), number.name, number);
  }));
  form.addEventListener('keydown', event => {
    beginRange(event);
    if (event.key !== 'Enter' || event.isComposing || !event.target.matches('[data-app-setting-text], :is(.cursor-scale-row, .app-setting-range-row) input[type="number"]')) return;
    event.preventDefault();
    event.target.blur(); // Native change-on-blur is the single commit path, including after Enter.
  });
  form.addEventListener('submit', (ev) => { ev.preventDefault(); ev.target.querySelector(':focus')?.blur(); });
  form.addEventListener('change', action(async (event) => {
    const p = workflowCtx.rp;
    editedFields.delete(event.target);
    // Run's switches (Fullscreen, Camera Projection, Dev server, a platform's own) carry no form name: they save through the declaration.
    if (event.target.type === 'checkbox' && event.target.dataset.runParam) { await editRunParameter(p, event.target); return; }
    if (!event.target.name) return;
    // A locked field never saves (its value would be missing from the form): put the shown choice back instead.
    if (event.target.disabled) { renderDetail(false); return; }
    if (event.target.dataset.runParam) { await editRunParameter(p, event.target); return; }
    // Debug layouts are the app's Run values, saved by the Debug module's adapter (which also keeps a run's change to that run).
    if (event.target.name === 'debugLayouts') { await activity.debug.setLayouts(p, JSON.parse(event.target.value || '[]')); return; }
    const input = event.target;
    const slider = input.closest('.cursor-scale-row, .app-setting-range-row')?.querySelector('input[type="range"]');
    if (slider) {
      const project = rangeProject(), run = rangeRun.get(slider);
      rangeRun.delete(slider);
      if (!project) return;
      if (run !== undefined && run !== appSettingRun(project)) { renderDetail(true); return; }
      if (run != null) return; // Live input already applied.
      // Scale normally snaps to its bounds, but an invalid edit must never overwrite a newer choice.
      const scale = input.name === 'cursorScale';
      const scaleBase = cursorScaleDraftBase.get(input) ?? Number(input.defaultValue);
      cursorScaleDraftBase.delete(input);
      if (!input.validity.valid && (!scale || !input.value || scaleBase !== currentNumberValue(input))) {
        discardNumberEdit(input); return;
      }
      clearAppSettingError(input);
      input.defaultValue = input.value;
      syncNumberSlider(input);
      await saveSettings(runProject(project), new FormData(form), input.name, input);
      return;
    }
    await saveSettings(p, new FormData(form), input.name, input);
  }));
}


/** The card has nothing to show: its tree and its host go. */
function hideWorkflow() {
  hideWorkflowCard();
  workflowHost?.remove();
}


/**
 * The Rebuild needed notice of a Publish or Build that waits for a rebuild. It comes only once the status bar shows
 * Rebuild, never before it: the page can learn that a rebuild is needed before it tells the bar, so the notice waits for
 * the bar to say it shows Rebuild (status-bar.js). A rebuild or update in progress already answers the notice: it stays
 * hidden until that job ends.
 */
function syncRebuildToast(p, lockedByRebuild) {
  if (lockedByRebuild && maintenanceRunning()) { if (state.rebuildToastShown) closeToast('components-rebuild'); state.rebuildToastShown = false; }
  else if (lockedByRebuild && !state.rebuildToastShown) {
    if (!statusBar.shows('rebuild')) return;
    state.rebuildToastShown = true;
    toast({ id: 'components-rebuild', tone: 'rebuild', title: 'Rebuild needed', message: 'Publish and Build unlock after the rebuild.', actions: [{ label: 'Rebuild', onClick: () => rebuildHost().catch(report) }] });
  } else if (p?.manifest && !componentsPending(p) && state.rebuildToastShown) { state.rebuildToastShown = false; closeToast('components-rebuild'); }
}

document.addEventListener('xrb-status-shown', () => {
  const p = selected();
  syncRebuildToast(p, !!p?.manifest && workflowLock(p, projectSurface(p)) === 'rebuild');
});


/**
 * Draws the selected app's view. A redraw from the state (`force`) makes the forms' controls again; any other redraw
 * updates the card where it stands, so a value being typed, the focused control and the tools button keep their place.
 * `animate` eases the card from the height it has now to its new one. One asked for during a mouse press waits for its
 * release (endPress).
 */
export function renderDetail(force = false, { animate = false } = {}) {
  if (pointerPressed) { afterPress = { force: force || !!afterPress?.force, animate: animate || !!afterPress?.animate }; return; }
  const p = selected();
  // Keep what is being typed in the Settings card: its redraw waits for the edit to end.
  const typing = document.activeElement;
  if (!force && ((typing && editedFields.has(typing) && settingsHost?.contains(typing)) || invalidDraft?.isConnected)) {
    settingsRefreshPending = true;
    if (!p?.manifest) syncRunDock(p);
    return;
  }
  settingsRefreshPending = false;
  invalidDraft = null;
  // Do not cut a card height animation short (a platform save's own refresh arrives mid-animation): render after it.
  const animating = (state.detailAnimationUntil ?? 0) - performance.now();
  if (!force && animating > 0) {
    if (!p?.manifest) syncRunDock(p);
    clearTimeout(state.detailRenderTimer);
    state.detailRenderTimer = setTimeout(() => renderDetail(), animating);
    return;
  }
  ensureRunSettings(p);
  const el = $('#detail');
  const toolsMenu = $('#project-tools-menu');
  if (!toolsMenu.hidden && (!p || toolsMenu.dataset.project !== p.id)) closeMenu();
  // The page's own placeholder (Select a project) goes once anything is drawn; the two React hosts are all #detail holds.
  for (const child of [...el.children]) if (child !== workflowHost && child !== settingsHost) child.remove();
  if (!p) {
    hideWorkflow();
    dropSettings();
    syncRunDock(null);
    return;
  }
  const animateFrom = animate ? $('#project-content').getBoundingClientRect().height : null;
  const m = p.manifest;
  const surface = m ? projectSurface(p) : 'display';
  if (m) localStorage.setItem(surfaceKey(), surface);
  workflowGeneralError = null;
  syncRebuildToast(p, m && workflowLock(p, surface) === 'rebuild');
  workflowHost ??= Object.assign(document.createElement('div'), { className: 'workflow-host' });
  if (el.firstElementChild !== workflowHost) el.prepend(workflowHost);
  // A redraw makes the Settings controls again: read the focus before anything changes and give it back after.
  const focused = settingsFocus();
  // The Builds rows are in place before the card draws, so its height transition measures the final layout.
  refreshBuilds();
  if (m?.kind === 'app') showSettings(el, p, runProject(p), focused); else dropSettings();
  publishWorkflow(p, { remount: force, animateFrom });
  stabilizePanelHeight(el, { stableKey: `${p.id}:${surface}:${platformChoiceOf(m)}` });
  resumeAnimations(el);
  reanchorProjectTools();
  syncRunDock(p);
  if (!m) return;
  syncPlatformSlotWidths();
  lockSavedSettingsWhileRunning(p);
  // Swatch colours come from data, not inline markup styles.
  for (const swatch of document.querySelectorAll('[data-component-color][data-color-value]')) swatch.style.backgroundColor = swatch.dataset.colorValue;
  renderSettingsStatus();
}


/**
 * Switching platform tab keeps each tab's Display and Input: the current tab's settings are saved under
 * `platformSettings`, and the new tab's come back (a tab never used starts from the current settings).
 */
export function platformChoiceManifest(p, previous, choice) {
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
export function animateDetailHeights(render) {
  // Keep the card in normal layout while it extends or shrinks; surrounding cards follow its height.
  const duration = transitionPanelHeight($('#project-content'), render, { selector: ':scope' });
  if (duration) state.detailAnimationUntil = performance.now() + duration;
}


export async function rebasePlatformChoice(p, choice) {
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


// A redraw makes the Settings card's controls again. One drawn between a mouse press and its release would replace the
// pressed control, and the browser would drop its click: whatever asks for it then, such as a background load that
// answers or a field that saves on blur when the next control is pressed, the redraw waits for the release. The asks
// made during one press become one redraw, which runs after the click the release ends.
let pointerPressed = false, afterPress = null;

function endPress() {
  pointerPressed = false;
  if (afterPress) setTimeout(() => {
    const asked = afterPress;
    afterPress = null;
    if (asked) renderDetail(asked.force, { animate: asked.animate });
  });
}


async function saveRenderEdit(p, patch) {
  if (p.readOnly) { renderDetail(true); return; }
  if (projectRunning(p)) return applyRunOverride(p, 'rendering', patch);
  // A Quality preset replaces every Render choice; an individual edit changes only that field.
  await saveRunChoice(p.id, () => shownSettings(p.id).edit(p.id, ({ values }) => {
    if (Object.hasOwn(patch, 'preset')) return { ...values, render: { preset: patch.preset } };
    // Picking the value a field's preset or app gives stops choosing it, as a run does; Eye width relies on it, having no
    // Default (renderModel). `p.manifest` already carries the saved values, so the app's own choices come from `served`.
    const render = patchSavedRender(p.served?.manifest ?? p.manifest, values.render ?? {}, patch);
    return runGroupValues(values, 'render', Object.fromEntries(Object.keys(patch).map(key => [key, render[key] ?? null])));
  }));
}

/** `field` is the control that was edited: a number the page refuses stays on screen while it is the draft. */
export async function saveSettings(p, form, changedName, field = null) {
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
    // A deferred refresh can leave sibling fields stale. Patch only the edited choice, idle or live.
    let patch;
    if (changedName === 'cursorScale') {
      const range = cursorScaleRange(), typed = Number.parseFloat(get('cursorScale'));
      if (!Number.isFinite(typed)) return;
      const bounded = Math.min(range.max, Math.max(range.min, typed));
      patch = { cursorScale: Number((Math.round(bounded / range.step) * range.step).toFixed(1)) };
    } else {
      // Ring with Dot on is the runtime's ring-dot; Dot's choice is remembered for when Ring comes back.
      const style = get('cursor'), dot = changedName === 'cursorDot' ? form.get('cursorDot') === 'on' : style === 'ring' && (form.has('cursorDot') ? form.get('cursorDot') === 'on' : rememberedCursorDot(p));
      if (changedName === 'cursorDot' || style === 'ring') rememberCursorDot(p, dot);
      patch = { cursor: style === 'ring' && dot ? 'ring-dot' : style };
    }
    if (projectRunning(p)) return applyRunOverride(p, 'cursor', patch);
    await saveRunChoice(p.id, () => shownSettings(p.id).edit(p.id, ({ values }) => runGroupValues(values, 'mouse', patch)), { name: changedName }); return;
  }
  const tuning = GOVERNOR_TUNING.find(setting => setting.key === changedName);
  if (tuning) {
    // A desktop Run value, saved like the switch above the steppers; during a run it reaches that run only.
    const value = governorTuningPosition(tuning, Number.parseFloat(get(changedName)));
    if (value === undefined) return;
    if (projectRunning(p)) return setGovernorTuningLive(p, field, tuning.key, value);
    await saveRunChoice(p.id, () => shownSettings(p.id).edit(p.id, (saved) => runFieldValues(saved, tuning.key, value)), { name: changedName }); return;
  }
  if (RENDER_FIELD.test(changedName ?? '')) {
    const key = changedName.split('.')[1], raw = get(changedName);
    if (!raw) return;
    return saveRenderEdit(p, key === 'quality' ? { preset: raw } : { [key]: raw === FOLLOW_RENDERING ? null : key === 'renderScale' ? Number(raw) : raw });
  }
  if (changedName?.startsWith('appSettings.')) {
    const setting = m.appSettings?.find(setting => changedName === `appSettings.${setting.id}`);
    if (p.readOnly || !setting) { renderDetail(true); return; }
    const text = setting.type === 'text' ? String(form.get(changedName) ?? '') : get(changedName);
    const value = setting.type === 'toggle' ? form.has(changedName) : setting.type === 'number' ? (text ? Number(text) : NaN) : text;
    const prior = runOverrides(p)?.appSettings?.[setting.id] ?? m.appSettingValues?.[setting.id] ?? setting.default;
    const slider = hasAppSettingSlider(setting);
    // The old value typed back is no longer a refused draft, even though it saves nothing.
    if (invalidDraft && invalidDraft === field && !(typeof value === 'number' && !Number.isFinite(value))) invalidDraft = null;
    if ((setting.type === 'text' || slider) && value === prior) return;
    if (typeof value === 'number' && !Number.isFinite(value)) { invalidDraft = field; return showFieldErrors({ [changedName]: 'Enter a finite number' }); }
    // The card draws this error from state.fieldErrors, so a value that now passes must drop it before the card is drawn again.
    delete state.fieldErrors[changedName];
    if (projectRunning(p)) return applyAppRunSetting(p, setting.id, value, slider);
    const saved = { ...m.appSettingValues };
    if (value === setting.default) delete saved[setting.id]; else saved[setting.id] = value;
    const saving = settingsWriter.enqueue(p.id, previousManifest, { ...m, appSettingValues: saved }, { rollbackOnError: true });
    for (const candidate of allProjects()) if (candidate.id === p.id) candidate.manifest = settingsWriter.overlay(p.id, candidate.manifest);
    if (!slider) renderDetail(true);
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
  // The field a save spins on. The card draws the spinner from busyFields when it draws, so a save also sets and clears the
  // attribute on the field itself: a save that ends with no later redraw would otherwise leave the field spinning.
  const busyOwner = () => document.querySelector(`#detail :is(.dropdown, .version-field):has(input[name="${CSS.escape(changedName ?? '')}"])`);
  if (!changedName?.startsWith('publication.') && changedName !== 'platform-choice') {
    const liveInput = !!document.querySelector(`.dropdown[data-live="1"] [name="${CSS.escape(changedName ?? '')}"]`);
    const saving = settingsWriter.enqueue(p.id, previousManifest, m, { rollbackOnError: liveInput });
    p.manifest = settingsWriter.overlay(p.id, previousManifest);
    // The page may hold a newer copy of this project than the one this form was drawn from: it shows the value just
    // set too, or the next redraw would put the earlier one back until the save lands.
    for (const list of [state.projects, state.archived]) for (const project of list) if (project.id === p.id && project !== p) project.manifest = settingsWriter.overlay(p.id, project.manifest);
    // Show the choice at once (Hands settings appear with Hands); the saved manifest refreshes it after the write.
    renderDetail(true);
    // The spinner represents this write only, not subsequent project-catalogue refreshes.
    const busy = setTimeout(() => { busyFields.add(changedName); busyOwner()?.setAttribute('aria-busy', 'true'); }, 150);
    try { await saving; } finally { clearTimeout(busy); busyFields.delete(changedName); busyOwner()?.removeAttribute('aria-busy'); }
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
  // `saved` is the app as the panel answered the write. The page's copies are taken from it: the copy read before the save
  // still names the old publisher, and a redraw from it before the next projects read lands (a plugins or Run settings
  // answer) would show that publisher again, and give it to an unpublish started meanwhile.
  const clearPublicationSave = (saved = null) => {
    if (publicationSave && state.savingPublication.get(p.id) === publicationSave) {
      state.savingPublication.delete(p.id);
      if (saved) adoptServedProject(p.id, saved);
      // Other copies of the app show its publication again as the panel holds it; the form's own copy keeps what was typed
      // or is rolled back by the caller.
      else representProject(p.id, p);
      // The fields were locked while this saved. A projects load already under way can finish after this and draw nothing new,
      // so the card is drawn unlocked here.
      if (selected()?.id === p.id) renderDetail();
    }
  };
  if (publicationSave) {
    state.publicationJobViews.delete(p.id);
    state.savingPublication.set(p.id, publicationSave);
    // The page may hold a newer copy of this app than the one this form was drawn from (a projects read that landed and
    // waits to be drawn). Presented before this save began, it would draw the old publisher until the save answers.
    representProject(p.id, p);
    p.manifest = m;
    p.publication = { ...previousPublication, status: publicationSave.status };
  }
  if (switchingPublisher) {
    for (const name of Object.keys(state.fieldErrors)) if (name.startsWith('publication.')) delete state.fieldErrors[name];
  }
  if (publicationSave) renderDetail(true);
  // A save that takes noticeable time spins on its field, which keeps the value: the Publisher dropdown, or Next version as
  // Package version does.
  const busy = setTimeout(() => { busyFields.add(changedName); busyOwner()?.setAttribute('aria-busy', 'true'); }, 150);
  try {
    const saved = await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest: written, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
    state.fieldErrors = {};
    clearPublicationSave(saved);
    await loadProjects();
  } catch (e) {
    let error = e;
    if (publicationSave && state.savingPublication.get(p.id) !== publicationSave) return;
    if (editingPublication && error instanceof ApiError && error.status === 409 && !error.data?.details?.needsConfirm) {
      try {
        const saved = await rebasePublicationSettings(p, m.publication);
        state.fieldErrors = {};
        clearPublicationSave(saved);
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
        let saved = null;
        try {
          if (editingPublication) saved = await rebasePublicationSettings(p, m.publication, ['publication-route']);
          else await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest: written, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision, confirm: ['publication-route'] });
        } finally {
          clearPublicationSave(saved);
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
        clearPublicationSave();
        await loadProjects();
        return;
      }
      // A conflicting edit elsewhere: a toast whose one action loads the saved state, never an inline row.
      toast({ id: `settings-save-${p.id}`, title: 'Not saved', message: error.message, tone: 'err', actions: [{ label: 'Reload', onClick: action(async () => {
        await loadProjects(); renderDetail(true);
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
    clearTimeout(busy);
    busyFields.delete(changedName);
    busyOwner()?.removeAttribute('aria-busy');
  }
}


export function showFieldErrors(errors) {
  if (errors) state.fieldErrors = errors;
  // The cards show these errors from their models. An error on no field of the forms drawn is the Run form's general line.
  const forms = [$('#settings'), $('#component-settings'), $('#build-settings')].filter(Boolean);
  workflowGeneralError = Object.entries(state.fieldErrors).filter(([n]) => !forms.some((form) => form.querySelector(`[name="${CSS.escape(n)}"]`))).map(([, m]) => m).join('; ');
  redrawSettingsCard();
  refreshWorkflow();
}

export let workflowCtx;
export let editedFields;
export let cursorScaleDraftBase;
export let wiredVersionInputs;
export let wiredLiveButtons;
export let wiredDropdowns;
export let wiredOverlays;
export let wiredForms;
export let workflowActions;

export function init() {


// ---- the workflow card: the Run, Publish and Build tabs (react/workflow-card.tsx draws it) ----

/** The app the card is drawn for, read by the card's handlers when they run: the card stays mounted between redraws. */
workflowCtx = state.workflowCtx;

/** Number fields the person typed into and has not committed: leaving one without a change restores the saved value. */
editedFields = new WeakSet();

// A React redraw can update the input's defaultValue while its visible draft still belongs to the old scale.
cursorScaleDraftBase = new WeakMap();


wiredVersionInputs = new WeakSet();
wiredLiveButtons = new WeakSet();
wiredDropdowns = new WeakSet();
wiredOverlays = new WeakSet();
wiredForms = new WeakSet();


/** What the card's controls ask of the page. The card keeps one reference to it, so its handlers are wired once per element. */
workflowActions = {
  selectSurface: action(async (surface) => { await selectProjectSurface(workflowCtx.p, surface); }),
  choosePlatform: action(async (choice) => { await choosePlatform(workflowCtx.p, workflowCtx.surface, choice); }),
  openTools: (button) => openProjectTools(button, workflowCtx.p),
  wirePlatform: (group) => {
    wirePlatformDrag(group); syncPlatformSlotWidths();
    if (!state.platformWidthWatch) { state.platformWidthWatch = watchPairedPlatformSlotWidths(syncPlatformSlotWidths); addEventListener('pagehide', () => state.platformWidthWatch?.(), { once: true }); }
  },
  wireForm: (form) => {
    // The optional Publish form saves independently: Display/Input edits must not overwrite package or publication fields.
    // A title saves on Enter or blur, never while half typed.
    form.addEventListener('submit', (ev) => { ev.preventDefault(); ev.target.querySelector(':focus')?.blur(); });
    form.addEventListener('change', action(async (event) => {
      const p = workflowCtx.p, input = event.target;
      // Run's switches (Dev server, a platform's own) carry no form name: they save through the declaration.
      if (input.type === 'checkbox' && input.dataset.runParam) { await editRunParameter(p, input); return; }
      if (!input.name) return;
      // A locked field never saves (its value would be missing from the form): put the shown choice back instead.
      if (input.disabled) { renderDetail(true); return; }
      // Choosing a retained release in Live version only inspects it: Activate deploys it and Delete removes it, each after
      // confirmation. Choosing the live release again ends the inspection.
      if (input.name === 'publication.live') {
        const releaseKey = publicationKey(p.id, p.manifest?.publication?.publisher ?? '');
        const catalog = effectiveReleases(p, p.manifest?.publication?.publisher ?? '', releasesOf(p));
        if (input.value && input.value !== (catalog?.liveReleaseId ?? null)) state.releaseSelection.set(releaseKey, input.value);
        else state.releaseSelection.delete(releaseKey);
        renderDetail(true);
        return;
      }
      if (input.name.endsWith('.title') && !input.value.trim()) return showFieldErrors({ [input.name]: 'package title is required' });
      // A version set by hand (Build's Package version, Publish's Next version) is saved, so no redraw puts the stored
      // one back; one the shared rule refuses is not saved, and the sentence shows under the field.
      const versionProblem = versionInputProblem(p, input);
      if (versionProblem) return showFieldErrors({ [input.name]: versionProblem });
      delete state.fieldErrors[input.name];
      await saveSettings(p, new FormData(event.currentTarget), input.name);
    }));
  },
  embed: action(async (input) => {
    const p = workflowCtx.p, platform = p.packaging.platform, checked = input.checked;
    // One press, one save: a press while the last one saves is undone, so a quick second press never flips it back.
    if (state.embedSaving) { input.checked = !checked; return; }
    const busy = state.embedSaving = { projectId: p.id, platform, key: 'embed' };
    try { await saveEmbed(p, platform, checked); }
    finally { if (state.embedSaving === busy) state.embedSaving = null; if (selected()?.id === p.id) renderDetail(true); }
  }),
  build: action(async () => {
    const p = workflowCtx.p;
    // The press always answers at once: Build disables and the progress dialog opens; what the build has to wait for
    // (a platform save, a typed title, the packager check) happens behind it.
    state.buildPressing = p.id; refreshWorkflow();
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
      const job = await withRunReceipt(p.id, (receipt) => confirmable(`${projectUrl(p.id)}/package`, { version, receipt }), buildSettings);
      if (!job) { $('#job-progress').close(); return; }
      state.jobs.set(job.id, { ...state.jobs.get(job.id), ...job, lines: job.lines?.length ? job.lines : state.jobs.get(job.id)?.lines ?? [] });
      if ($('#job-progress').open && state.progressJobId === null) { state.progressJobId = job.id; renderProgressDialog(); }
    } catch (error) {
      if (error instanceof ApiError && error.data?.details?.needsSetup) { $('#job-progress').close(); await refreshPackageSetup(p); return; }
      // Shown in the open dialog (with Retry), not as a second popup.
      if ($('#job-progress').open && state.progressJobId === null) { state.progressError = error.message; renderProgressDialog(); return; }
      throw error;
    } finally { state.buildPressing = null; refreshWorkflow(); }
  }),
  setup: action(async () => {
    const p = workflowCtx.p;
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
  }),
  publish: action(async (operation) => { await publishFromPage(workflowCtx.p, operation); }),
  activate: action(async () => {
    const p = workflowCtx.p, releaseKey = publicationKey(p.id, p.manifest?.publication?.publisher ?? '');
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
  }),
  // The publication line's action opens this app's Publish tab, as its tab does.
  goPublish: () => document.querySelector('#detail [data-surface="publish"]')?.click(),
  // Unpublishing is a Live row's delete button, for that row's publisher, whatever the form selects.
  unpublish: action(async (publisher) => {
    const p = workflowCtx.p;
    const retained = releasesOf(p) ? ' Retained releases stay available to activate again; they are not erased.' : '';
    const yes = await ask({ title: 'Unpublish WebXR app?', message: `The public route will stop working, including installed packages that open it.${retained}`, ok: 'Unpublish', danger: true });
    if (yes) await startPublicationJob(p, 'unpublish', { publisher });
  }),
  animateHeights: (render) => animateDetailHeights(render),
  animating: (ms) => { state.detailAnimationUntil = performance.now() + ms; },
};

document.addEventListener('pointerdown', () => { pointerPressed = true; }, true);
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, endPress, true);
// A release the page missed must not hold the redraws back: the next move with no button down ends the press.
document.addEventListener('pointermove', (event) => { if (pointerPressed && !event.buttons) endPress(); }, true);
}
