import { state, $ } from '../core.js';
import { componentsPending, servicesWait } from '../loading.js';
import { action, busyFields, activity, statusBar, report, ensureRunSettings, renderSettingsStatus } from '../api.js';
import { runPin, packageModel, publicationModel, choicesForSurface, publishTabShown, platformModel, isPackagedHeadset, identityModels, liveRows, runProject, projectSurface, selected, lockSavedSettingsWhileRunning, openReleaseMenu, surfaceKey, reanchorProjectTools, syncPlatformSlotWidths, syncPackageId } from '../detail.js';
import { settingsManifestFor, runRowToggles, wireNumberSlider, appSettingRun, clearAppSettingError, editRunParameter, currentNumberValue, discardNumberEdit, syncNumberSlider, settingsHost, dropSettings, settingsFocus, showSettings } from '../run-params.js';
import { platformChoiceOf, switchRunSettings, selectPlatform } from '../../../shared/models/platform-choice.js';
import { showWorkflowCard, workflowStore, hideWorkflowCard } from '../workflow-card.tsx';
import { wireVersionField, closeMenu, placeMenu } from '../menus.js';
import { maintenanceRunning } from '../live-events.js';
import { closeToast, toast } from '../../../design-system/enhancers/toast.js';
import { rebuildHost } from '../header.js';
import { syncRunDock } from '../run-dock.js';
import { refreshBuilds } from '../debug.js';
import { stabilizePanelHeight, resumeAnimations, transitionPanelHeight } from '../../../design-system/design-system.js';
import { workflowActions, workflowCtx, wiredVersionInputs, wiredLiveButtons, wiredOverlays, wiredDropdowns, wiredForms, editedFields, cursorScaleDraftBase } from '../workflow.js';
import { shownPackageEmbed, embedSaving } from './platform-package.js';
import { saveSettings } from './save-settings.js';

/** The element React draws the workflow card into (it adds no box of its own), the first child of #detail. */
let workflowHost = null;

/** The Run form's general error line as showFieldErrors last worked it out; a redraw from the state starts over. */
let workflowGeneralError = null;

/** A redraw waited for the field being edited in the Settings card; it runs when the edit ends. */
export let settingsRefreshPending = false;

/** The field whose value was refused: it keeps the draft on screen, and with it the redraws wait, until a redraw is forced. */
export let invalidDraft = null;

/** Publish and Build are locked while an app runs. */
export function workflowLock(p, surface) {
  if (surface !== 'publish' && surface !== 'build') return null;
  return state.run && state.run.phase !== 'idle' ? 'run' : null;
}

/**
 * Publish or Build is shown, not locked by a run, and its action waits for a pending component rebuild: the Rebuild
 * needed notice offers it. The tab itself stays drawn with its last known values (package-setup.js waitingAction).
 */
export const waitsForRebuild = (p, surface) => (surface === 'publish' || surface === 'build') && !workflowLock(p, surface) && servicesWait(p) === 'rebuild';

export function buildWorkflowModel(p, rp, surface) {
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
export function publishWorkflow(p, { remount = false, animateFrom = null } = {}) {
  // A manifest with errors has no platforms to read: it keeps its own copy.
  const rp = p.manifest ? runProject(p) : p, surface = p.manifest ? projectSurface(p) : 'display';
  Object.assign(workflowCtx, { p, rp, surface });
  showWorkflowCard(workflowHost, buildWorkflowModel(p, rp, surface), { remount, animateFrom });
  if (p.manifest) wireWorkflowDom();
}

/** The state behind the card changed (a job, a check, a field error): drawn again, its fields left as they are. */
export function refreshWorkflow() {
  const p = selected();
  if (!p?.manifest) return;
  // A job event only closes a notice that no longer applies. It never opens one: the readiness it reads is the cached one,
  // which still says Rebuild when a job has just made it current, so a notice waits for the refreshed reads (renderDetail).
  syncRebuildToast(p, false);
  if (!workflowHost?.isConnected || !workflowStore.getSnapshot().model) return;
  publishWorkflow(p);
  lockSavedSettingsWhileRunning(p);
}

/**
 * Wires the parts of the page the card and the Settings cards draw that React does not own the behavior of: each once
 * per element, whether the redraw made it again or kept it.
 */
export function wireWorkflowDom() {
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
export function wireComponentSettings(form) {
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
export function hideWorkflow() {
  hideWorkflowCard();
  workflowHost?.remove();
}

/**
 * The Rebuild needed notice of a Publish or Build that waits for a rebuild. It comes only once the status bar shows
 * Rebuild, never before it: the page can learn that a rebuild is needed before it tells the bar, so the notice waits for
 * the bar to say it shows Rebuild (status-bar.js). A rebuild or update in progress already answers the notice: it stays
 * hidden until that job ends.
 */
export function syncRebuildToast(p, lockedByRebuild) {
  if (lockedByRebuild && maintenanceRunning()) { if (state.rebuildToastShown) closeToast('components-rebuild'); state.rebuildToastShown = false; }
  else if (lockedByRebuild && !state.rebuildToastShown) {
    if (!statusBar.shows('rebuild')) return;
    state.rebuildToastShown = true;
    toast({ id: 'components-rebuild', tone: 'rebuild', title: 'Rebuild needed', message: 'Publish and Build are available after the rebuild.', actions: [{ label: 'Rebuild', onClick: () => rebuildHost().catch(report) }] });
  } else if (p?.manifest && servicesWait(p) !== 'rebuild' && state.rebuildToastShown) { state.rebuildToastShown = false; closeToast('components-rebuild'); }
}

document.addEventListener('ds-status-shown', () => {
  const p = selected();
  // An app whose app.json does not read has no tabs: its surface is not asked for.
  syncRebuildToast(p, !!p?.manifest && waitsForRebuild(p, projectSurface(p)));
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
  syncRebuildToast(p, waitsForRebuild(p, surface));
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

// A redraw makes the Settings card's controls again. One drawn between a mouse press and its release would replace the
// pressed control, and the browser would drop its click: whatever asks for it then, such as a background load that
// answers or a field that saves on blur when the next control is pressed, the redraw waits for the release. The asks
// made during one press become one redraw, which runs after the click the release ends.
let pointerPressed = false, afterPress = null;

export function endPress() {
  pointerPressed = false;
  if (afterPress) setTimeout(() => {
    const asked = afterPress;
    afterPress = null;
    if (asked) renderDetail(asked.force, { animate: asked.animate });
  });
}

export const pressStarted = () => { pointerPressed = true; };
export const pointerIsPressed = () => pointerPressed;

export const setInvalidDraft = (field) => { invalidDraft = field; };
export const setWorkflowGeneralError = (text) => { workflowGeneralError = text; };
