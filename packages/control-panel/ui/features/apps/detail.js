// Apps page script: detail.
import { enhanceHelpText, enhanceSelects, setTabDot, installDropdowns, openColorPopover, installIcons, installNumberSteppers, installRanges, installTabs, installTooltips, mountPositionPicker, openFloating, renderField } from '../../design-system/design-system.js';
import { mountShortcutRecorder } from '../../shared/shortcut-ui.ts';
import { inReactRoot } from '../../shared/react-root.js';
import { installLogFollowing } from '../../design-system/enhancers/job-log.js';
import { LiveComponentEdits } from '../../shared/models/live-component-edits.ts';
import { toast, closeToast } from '../../design-system/enhancers/toast.js';
import { patchRenderIntent, renderIntent } from '../../shared/models/render-settings.ts';
import { GOVERNOR_TUNING } from '../../shared/models/frame-governor-tuning.ts';
import { onControllerMappingsLoaded } from '../hands/controller-mapping.js';
import { runGroupValues } from '../../shared/models/run-settings-state.ts';
import { liveColorDrag, liveMrValues } from './detail/live-environment.ts';
import { runProject } from './detail/surface.js';
import { savedMr } from '../../shared/models/environment-mr.ts';
import { logicalInputNames } from '../../shared/models/provider-choice.ts';
import { handPresetReadiness, handPresetBadge } from '../../shared/models/hand-preset-status.ts';
import { PLATFORM_SLOT_MAPPING } from '../../shared/models/platform-declarations.ts';
import { platformChoiceOf, platformChoices } from '../../shared/models/platform-choice.ts';
import { sizePairedPlatformSlots } from './platform-slot-width.ts';
import { horizontalDropSlot, unchangedHorizontalDrop } from '../../design-system/enhancers/horizontal-drop.js';
import { bumpPackageVersion, nextPublicationVersion, versionFieldProblem } from '../../shared/models/package-version.ts';
import { failureSummary } from '../../shared/models/job-lines.ts';
import { ApiError } from '../../shared/panel-api-error.js';
import { ago } from '../../shared/panel-format.js';
import { mountReleaseMenu, showProjectTools } from './page-menus.tsx';
import { menuKeyboard } from '../shell/navigation.js';
import { defaultProjectSlug, hasProjectPublishers } from '../../shared/models/project-workflow.ts';
import { handBuildReason } from '../../shared/models/hand-package-support.ts';
import { packageEmbedded, packagePublicationReady } from '../../shared/models/package-embed.ts';
import { RUN_SLOTS, applicableValues, buildChoice, buildPlatformOf, projectPortableValues, runPlatformOn, runPlatformSeed } from '../../shared/models/portable-run-adapter.ts';
import { runPlatformChoice, surfacePlatformChoice } from '../../shared/models/platform-state.ts';
import { emptySaveState, enqueueEdits, overlayManifest } from '../../shared/models/settings-save-state.ts';
import { createPlatformAdapters } from '../../shared/models/platform-adapters.ts';
import { allProjects, componentsPending, loadProjects, pluginsView } from './loading.js';
import { $, esc, projectUrl, state } from './core.js';
import { action, api, ask, buildSettings, busyFields, fieldBusy, report, runSettings, settingsWriter, shownSettings, withRunReceipt } from './api.js';
import { platformChoiceManifest, rebasePlatformChoice, refreshWorkflow, renderDetail, saveSettings, showFieldErrors, workflowCtx } from './workflow.js';
import { devMode, flatMode, previewTokenKey, refreshSettings, renderSettingsRollback, restoreNumberSlider, saveRunChoice, startManagedRun, vscodeLink } from './run-params.js';
import { drawHandsAdjustFrame } from './hands-adjust-dialog.tsx';
import { drawDebugOverlayFrame } from './debug-overlay-dialog.tsx';
import { closeMenu, placeMenu, publishedVersions } from './menus.js';
import { progressKind, renderProgressDialog, showProgressDialog } from './header.js';
import { itemTitle, renderJobsSoon } from './debug.js';
import { renderProjects } from './projects-list.js';
import { selected, field } from './detail/project-basics.js';
import { projectRunning, runOverrides, applyRuntimeSettings, fitChips, MORE_CHIP, isHeadset } from './detail/run-overrides.js';
import { openDebugOverlaySettings, openHandsAdjust, refreshHandPresetStatus, appInputs, appHandPresetId } from './detail/hand-adjust.js';
import { projectSurface, projectById, platformFacts, renderPlatformChange, representProject, writePlatformChoice, rebasePlatformWrite, platformFailure } from './detail/surface.js';
import { currentReleaseMenuTarget, deleteRelease, liveListEntry, openReleaseMenu } from './detail/publication.js';
import { platformSlotMapping, syncPlatformOrder } from './detail/platform-slots.js';
import { refreshPackageSetup } from './detail/package-setup.js';

export let liveEdits;

export let runOverrideSeq;

export let runRenderWrites;

export let hydratingRuns;

export let chipFitting;

export let chipChanges;

export let handPresetStatus;

export let reportedPublicationFailures;

export let packageSetupSettled;

export let packageSetupSettledStatus;

export let actionPillTimers;

export let actionPills;

export let platformFlow;

/** The swatches of the Environment section: VR's Color and MR's Tint. */
const ENVIRONMENT_SWATCHES = new Set(['environmentColor', 'environmentTint']);

export function init() {

document.addEventListener('click', (event) => {
  const swatch = event.target.closest?.('[data-component-color]');
  if (!swatch) return;
  const input = swatch.closest('form')?.querySelector(`input[name="${CSS.escape(swatch.dataset.componentColor)}"]`);
  if (!input) return;
  // Only the Display surface of a running Headset app edits its Environment live; Build's copy never reaches the run.
  if (ENVIRONMENT_SWATCHES.has(input.name) && projectRunning(selected()) && projectSurface(selected()) !== 'display') return;
  const show = (color) => { swatch.style.backgroundColor = color; if (inReactRoot(swatch)) swatch.dataset.dsTooltipTitle = color; else swatch.title = color; };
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
  // An unset color (the app's own) stays unset until a color is picked: opening and closing changes nothing, and a first black counts.
  // A live Environment pick belongs to the project, run and page it opened in: after a restart, Stop or a new page it is dropped, never saved.
  let edited = false;
  const runAtOpen = projectRunning(selected());
  // The tint swatch drags the look's own colour, over what the headset confirmed and the Strength and Brightness as they stand.
  const tint = input.name === 'environmentTint', drag = ENVIRONMENT_SWATCHES.has(input.name) && runAtOpen ? liveColorDrag(selected(), tint ? color => ({ mr: liveMrValues(selected(), savedMr(runProject(selected()).manifest?.headset?.environment), { tint: color }) }) : undefined) : null;
  openColorPopover(swatch, {
    value: input.value || '#000000', onInput: (color) => { edited = true; if (!drag) show(color); live(color); drag?.send(color); },
    onClose: (color) => {
      if (ENVIRONMENT_SWATCHES.has(input.name) && (runAtOpen ? !drag?.stillHere() : projectRunning(selected()))) { show(input.value); return; }
      // A live pick goes through its own channel and never through the saved form; closing without an edit sends nothing, not the unset swatch's black.
      if (drag) { if (edited) drag.send(color); return; }
      if (color === input.value || (input.value === '' && !edited)) return; input.value = color; if (!drag) show(color); input.dispatchEvent(new Event('change', { bubbles: true })); },
  });
});

// Shared design-system dropdown behavior is state-model agnostic; this panel only supplies values.
installIcons(document);

installDropdowns(document);

// Every log in a copy block, in any dialog or page section, follows its output the same way.
installLogFollowing(document);

installNumberSteppers(document);
 installRanges(document);

installTooltips(document);

installTabs(document);

enhanceHelpText(document);

/** Live UI Kit edits of each project's current run, so overlapping requests settle per field (see live-component-edits.js). */
liveEdits = state.liveEdits;

/**
 * A Render or cursor change while the app runs: temporary, like every live setting. It shows at once and goes to that
 * run only, named by its start time, so the server applies it to that run and never saves it (an edit still on the way
 * at Stop is refused, not saved). Only the changed field is sent and merged over what the run uses. A refusal puts back
 * the value from before it, once, with the reason, unless a newer change of the same kind was sent since.
 */
runOverrideSeq = state.runOverrideSeq;
runRenderWrites = state.runRenderWrites;

/**
 * After a reload, or on opening a running app, the page learns that run's temporary choices from the server, so the
 * controls show what the run uses and a later edit merges over them instead of undoing them.
 */
hydratingRuns = state.hydratingRuns;

chipFitting = new ResizeObserver((entries) => { for (const line of new Set(entries.map((entry) => entry.target.closest('.status-chips')))) if (line) fitChips(line); });

chipChanges = new MutationObserver((records) => {
  for (const line of new Set(records.filter((record) => !record.target.classList?.contains(MORE_CHIP)).map((record) => (record.target.nodeType === 1 ? record.target : record.target.parentElement)?.closest('.status-chips')))) if (line) fitChips(line);
});

/**
 * Hands adjustments in a dialog: the Hands module's Transform and Display editor, on this app's preset (or, while the
 * app runs, on the running copy, so changes show at once). Edits autosave exactly as on the Hands page.
 */
/** Switch the app to a saved Hands preset, or with id 'default' (the base settings) to the Custom values: `custom`. */
onControllerMappingsLoaded(() => { if (selected()?.manifest) renderDetail(true); });

document.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-debug-overlay-settings]');
  if (button && !button.disabled) void openDebugOverlaySettings();
});

document.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-hands-adjust]');
  if (!button || button.disabled) return;
  const select = document.querySelector('[name="handPreset"]')?.closest('.dropdown');
  const labels = (() => { try { return JSON.parse(select?.dataset.labels ?? '{}'); } catch { return {}; } })();
  void openHandsAdjust(button.dataset.handsAdjust, labels[button.dataset.handsAdjust] ?? 'Preset');
});

handPresetStatus = state.handPresetStatus;

// Refresh preset and mesh diagnostics while visible. Native tracking updates separately from the live run stream.
setInterval(() => {
  if (document.hidden) return;
  for (const badge of document.querySelectorAll('[data-hands-preset-status]')) refreshHandPresetStatus(badge.dataset.handsPresetStatus);
  const p = selected();
  if (p?.manifest && projectSurface(p) === 'build' && appInputs(p.manifest).includes('hand') && !isHeadset(p.manifest)) refreshHandPresetStatus(appHandPresetId(p, p.manifest));
}, 2000);

reportedPublicationFailures = state.reportedPublicationFailures;

mountReleaseMenu($('#release-menu'), action(async (act) => {
  const target = currentReleaseMenuTarget();
  // Open… follows its own link to a new tab; the menu only closes.
  closeMenu();
  if (act === 'delete-release' && target) await deleteRelease(target.p, target.releaseId);
}));

// Escape returns to where the menu was opened; the Live version field is found again, as a redraw may have replaced it.
$('#release-menu').addEventListener('keydown', (e) => menuKeyboard(e, $('#release-menu'), () => {
  closeMenu();
  const back = currentReleaseMenuTarget()?.focusBack;
  (typeof back === 'function' ? back() : back?.isConnected ? back : null)?.focus();
}));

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

/** The last answered setup state per project/packager: a re-check keeps its Setup/Build label, only disabled. */
packageSetupSettled = new Map((() => { try { return Object.entries(JSON.parse(localStorage.getItem('panel.packageSetupSettled') ?? '{}')).filter(([k]) => !k.includes(String.fromCharCode(10))); } catch { return []; } })());

/** The last full setup answer per project/packager, so the checklist can open before a re-check returns. */
packageSetupSettledStatus = state.packageSetupSettledStatus;

/**
 * The copy blocks' status pill for an icon button whose work happens outside the page: "Opening" appears at once, left
 * of the icon, and fades shortly after the shell was asked; "Could not open" in the error tone.
 */
actionPillTimers = new WeakMap();

/** Pills still showing, by button id, so a redraw that replaces the button keeps its pill until it was due to fade. */
actionPills = state.actionPills;

platformFlow = createPlatformAdapters({
  storage: { get: (key) => localStorage.getItem(key), set: (key, value) => localStorage.setItem(key, value) },
  slot: (id) => RUN_SLOTS[runSettings.view(id)?.platform] ?? null,
  mapping: () => platformSlotMapping(), project: projectById, facts: platformFacts,
  run: () => state.run, jobs: () => [...state.jobs.values()],
  render: renderPlatformChange,
  preview: (p) => { representProject(p.id); if (selected()?.id === p.id) renderDetail(true, { animate: true }); },
  present: (p) => representProject(p.id),
  snapshot: (p) => ({ project: p }),
  restore: ({ project }) => renderPlatformChange(project.id, false),
  writeChoice: writePlatformChoice, rebaseChoice: rebasePlatformWrite, failure: platformFailure,
  reloadProjects: async () => { await loadProjects(); },
  fieldErrors: (fields) => { state.fieldErrors = Object.fromEntries(fields.map((field) => [field.field, field.message])); showFieldErrors(); },
  refreshPackageSetup: (id) => { if (selected()?.id === id && selected()?.packaging?.setupSupported) void refreshPackageSetup(selected()).catch(report); },
  layout: () => state.layout, setLayout: (layout) => { state.layout = layout; },
  syncOrder: () => syncPlatformOrder(),
  organizationRevision: (revision) => { for (const p of allProjects()) if (p.organizationRevision) p.organizationRevision = revision; },
  toast: (t) => toast(t),
  writeOrder: (edit) => api('PATCH', '/api/layout/platform-slots', edit),
  readOrder: () => api('GET', '/api/layout/platform-slots'),
});
}

export { syncPackageId, selected, field } from './detail/project-basics.js';
export { projectRunning, headsetRunning, runOverrides, applyRuntimeSettings, applyAppRunSetting, applyRunOverride, hydrateRunOverrides, RENDER_FIELD, lockSavedSettingsWhileRunning, startProjectRun, isHeadset, isPackagedHeadset, headsetChoice, watchStatusFields, saveAppHandPreset } from './detail/run-overrides.js';
export { currentHandPresetBadge, syncHandPresetBadges, refreshHandPresetStatus, handsRunOnPlatform, handsOffered } from './detail/hand-adjust.js';
export { syncPlatformSlotWidths, wirePlatformDrag, platformModel, identityModels } from './detail/platform-slots.js';
export { publicationKey, activePublicationJob, effectivePublicationStatus, freshProject, publishFromPage, releaseLabel, releasesOf, effectiveReleases, setPublicationJobView, publicationJobTarget, reportPublicationFailure, startPublicationJob, finishPublicationJob, liveRows, openReleaseMenu } from './detail/publication.js';
export { startSourceExport, reanchorProjectTools, openProjectTools } from './detail/project-tools.js';
export { publicationModel, setupKey, refreshPackageSetup, packageSetupStatus, openWithStatus, packageModel } from './detail/package-setup.js';
export { preferenceId, surfaceKey, projectById, presentProject, representProject, adoptServedProject, runProject, savedManifest, slotChoice, choosePlatform, choicesForSurface, publishTabShown, runPin, releaseRunSurfacePins, projectSurface, selectProjectSurface } from './detail/surface.js';
