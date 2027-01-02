// Apps page script: workflow.
import { packagerLabel, platformChoiceOf, selectPlatform, switchRunSettings } from '../../shared/models/platform-choice.ts';
import { hideWorkflowCard, showWorkflowCard, workflowStore } from './workflow-card.tsx';
import { watchPairedPlatformSlotWidths } from './platform-slot-width.ts';
import { ApiError } from '../../shared/panel-api-error.js';
import { openPackageSetupChecklist } from '../console/package-setup.js';
import { toast, closeToast } from '../../design-system/enhancers/toast.js';
import { resumeAnimations, stabilizePanelHeight, transitionPanelHeight } from '../../design-system/design-system.js';
import { packageEmbedded, withPackageEmbed } from '../../shared/models/package-embed.ts';
import { runFieldValues, runGroupValues } from '../../shared/models/run-settings-state.ts';
import { patchSavedRender } from '../../shared/models/render-settings.ts';
import { GOVERNOR_TUNING, governorTuningPosition } from '../../shared/models/frame-governor-tuning.ts';
import { versionFieldProblem } from '../../shared/models/package-version.ts';
import { $, projectUrl, state } from './core.js';
import { allProjects, backgroundWorkOnly, componentsPending, loadProjects, pluginsView, quietJobs } from './loading.js';
import { RENDER_FIELD, adoptServedProject, applyAppRunSetting, applyRunOverride, applyRuntimeSettings, choicesForSurface, choosePlatform, effectivePublicationStatus, effectiveReleases, freshProject, identityModels, isPackagedHeadset, liveRows, lockSavedSettingsWhileRunning, openProjectTools, openReleaseMenu, packageModel, packageSetupSettledStatus, packageSetupStatus, platformFlow, platformModel, projectRunning, projectSurface, publicationKey, publicationModel, publishFromPage, publishTabShown, reanchorProjectTools, refreshPackageSetup, releaseLabel, releasesOf, representProject, runOverrides, runPin, runProject, saveAppHandPreset, savedManifest, selectProjectSurface, selected, setupKey, startPublicationJob, surfaceKey, syncPackageId, syncPlatformSlotWidths, wirePlatformDrag } from './detail.js';
import { FOLLOW_RENDERING, appSettingRun, clearAppSettingError, currentNumberValue, cursorScaleRange, discardNumberEdit, dropSettings, editRunParameter, hasAppSettingSlider, redrawSettingsCard, rememberCursorDot, rememberedCursorDot, runRowToggles, saveRunChoice, setGovernorTuningLive, settingsFocus, settingsHost, settingsManifestFor, showSettings, syncNumberSlider, wireNumberSlider } from './run-params.js';
import { action, activity, api, ask, busyFields, confirmable, ensureRunSettings, renderSettingsStatus, report, buildSettings, settingsWriter, shownSettings, statusBar, withRunReceipt } from './api.js';
import { closeMenu, placeMenu, publishedVersions, versionInputProblem, wireVersionField } from './menus.js';
import { finishPackageSetup, finishRuntimeInstall, finishedSetups, rebuildHost, renderProgressDialog, showProgressDialog } from './header.js';
import { mergeJobSnapshot, sameJobInstance } from '../../shared/models/job-lines.ts';
import { awaitRuntimeJob } from './runtime-job-wait.js';
import { beginHeadsetRuntimeInstall, finishHeadsetRuntimeInstall, headsetConnection, headsetStatus, markHeadsetToolsInstalling } from './headset-link.ts';
import { installPackageStep, openPackagerSettings } from '../plugins/plugin-manager.ts';
import { pressRunDock, syncRunDock } from './run-dock.js';
import { maintenanceRunning } from './live-events.js';
import { refreshBuilds } from './debug.js';
import { renderDetail, refreshWorkflow, animateDetailHeights } from './workflow/card.js';
import { showFieldErrors, saveSettings } from './workflow/save-settings.js';
import { pressStarted, pointerIsPressed, endPress, endProjectionPress } from './workflow/card.js';
import { saveEmbed } from './workflow/platform-package.js';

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

// ---- the workflow card: the Run, Publish and Build tabs (features/apps/workflow-card.tsx draws it) ----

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
  retryHeadsetRun: action(async () => {
    const run = state.run;
    if (run?.phase === 'idle' && run.headsetLaunchError && run.projectId === workflowCtx.p?.id) await pressRunDock();
  }),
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
      if (input.name.endsWith('.title') && !input.value.trim()) return showFieldErrors({ [input.name]: 'Package title is required' });
      // A version set by hand (Build's Package version, Publish's Next version) is saved, so no redraw puts the stored
      // one back; one the shared rule refuses is not saved, and the sentence shows under the field.
      const versionProblem = versionInputProblem(p, input);
      if (versionProblem) return showFieldErrors({ [input.name]: versionProblem });
      delete state.fieldErrors[input.name];
      await saveSettings(p, new FormData(event.currentTarget), input.name);
    }));
  },
  embed: action(async (embedded) => {
    const p = workflowCtx.p, platform = p.packaging.platform;
    // One save at a time: if the control changed while a save was already in flight, show its previous value.
    if (state.embedSaving) { renderDetail(true); return; }
    const busy = state.embedSaving = { projectId: p.id, platform, key: 'embed' };
    try {
      const saving = saveEmbed(p, platform, embedded);
      if (state.queuedEmbed) refreshWorkflow();
      await saving;
    } finally { if (state.embedSaving === busy) state.embedSaving = null; if (selected()?.id === p.id) renderDetail(true); }
  }),
  build: action(async () => {
    const p = workflowCtx.p;
    // The press always answers at once: Build disables and the progress dialog opens; what the build has to wait for
    // (a platform save, a typed title, the packager check) happens behind it.
    state.buildPressing = p.id; refreshWorkflow();
    const version = $('#act-version')?.value.trim();
    const quiet = componentsPending(p);
    if (!quiet) showProgressDialog('package', null);
    try {
      await platformFlow.settled(p.id);
      // A title typed just before Build saves on its blur: the package is built with it, not the one saved before.
      while (settingsWriter.entry(p.id)?.running) await settingsWriter.entry(p.id).running;
      if (settingsWriter.entry(p.id)?.error) throw settingsWriter.entry(p.id).error;
      const current = allProjects().find((project) => project.id === p.id) ?? p;
      // While only the panel's own background work runs, the check cannot finish (the server answers the setup read only once
      // its services are back): the press goes on and reaches the request that makes that work give way. The request checks the
      // prerequisites itself.
      for (let waited = 0; !backgroundWorkOnly() && packageSetupStatus(current).state === 'checking' && waited < 30000; waited += 200) await new Promise((resolve) => setTimeout(resolve, 200));
      const setup = packageSetupStatus(current);
      if (setup.state === 'setup-required' || setup.state === 'unavailable') { $('#job-progress').close(); renderDetail(); return; }
      // Build packages what RUN shows; a confirmation repeats the request over the same settings.
      const job = await withRunReceipt(p.id, (receipt) => confirmable(`${projectUrl(p.id)}/package`, { version, receipt }), buildSettings);
      if (quiet && job?.id) quietJobs.add(job.id);
      if (!job) { $('#job-progress').close(); return; }
      state.jobs.set(job.id, mergeJobSnapshot(job, state.jobs.get(job.id)));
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
      const label = packagerLabel(p.packaging.packager, pluginsView());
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
      const label = packagerLabel(p.packaging.packager, pluginsView());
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
    // One sentence says what Install does, the terms it accepts linked in it; what the packager adds goes in the log block.
    if (acceptTerms && !(await ask({ title: 'Install package tools?', message: 'Install the package tools and accept their terms.', link: status.termsUrl, linkLabel: 'terms', details: status.reason ?? '', ok: 'Install' }))) return;
    if (selected()?.id !== p.id || selected()?.packaging?.platform !== p.packaging.platform) return;
    const job = await api('POST', `${projectUrl(p.id)}/package-setup`, { acceptTerms });
    showProgressDialog('setup', job);
    if (['done', 'failed'].includes(job.state) || finishedSetups.has(job.id)) void finishPackageSetup(state.jobs.get(job.id) ?? job);
  }),
  installHeadsetTools: action(async () => {
    const setup = headsetStatus()?.setup, connection = headsetConnection();
    if (!setup) return;
    if (setup.termsUrl && !(await ask({ title: `Install ${setup.label}?`, message: `${setup.detail ? `${setup.detail}. ` : ''}Read and accept its license before installing.`, link: setup.termsUrl, ok: 'Accept and install' }))) return;
    const currentSetup = headsetStatus()?.setup;
    if (connection !== headsetConnection() || !currentSetup || currentSetup.label !== setup.label || currentSetup.termsUrl !== setup.termsUrl || currentSetup.detail !== setup.detail) return;
    const ticket = markHeadsetToolsInstalling(true);
    let success = false;
    try {
      const job = await api('POST', '/api/headset/tools', { acceptTerms: !!setup.termsUrl });
      showProgressDialog('setup', job);
      // A quick install can finish before the dialog holds its id; its done event then closed nothing, so this closes it.
      if (['done', 'failed'].includes(job.state) || finishedSetups.has(job.id)) void finishPackageSetup(state.jobs.get(job.id) ?? job);
      let ended = state.jobs.get(job.id)?.state ?? job.state;
      while (!['done', 'failed', 'cancelled'].includes(ended)) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        ended = state.jobs.get(job.id)?.state ?? job.state;
      }
      success = ended === 'done';
    } finally {
      await markHeadsetToolsInstalling(false, success, ticket);
    }
  }),
  removeHeadsetRuntime: action(async () => {
    const status = headsetStatus(), runtime = status?.runtime, connection = headsetConnection();
    if (!status?.quest || !runtime || (!runtime.installed && !runtime.reason)) return;
    if (!(await ask({ title: 'Remove XR Build Dev?', message: 'Removes XR Build Dev from the connected Quest. Its Runs stop until it is installed again.', ok: 'Remove', danger: true }))) return;
    await api('POST', '/api/headset/runtime/remove', { connection });
  }),
  installHeadsetRuntime: action(async () => {
    const status = headsetStatus(), runtime = status?.runtime, connection = headsetConnection();
    if (!status?.quest || !runtime || runtime.installed || runtime.reason) return;
    if (!(await ask({ title: 'Install XR Build Dev?', message: 'Install XR Build Dev on the connected Quest and accept the Meta SDK License Agreement.', link: runtime.termsUrl, linkLabel: 'Meta SDK License Agreement',
      details: 'XR Build builds and signs the development runtime on this PC, then installs it on the connected Quest.\nYou can Run in Meta Browser without installing.', ok: 'Install' }))) return;
    const current = headsetStatus();
    if (connection !== headsetConnection() || !current?.quest || current.runtime?.installed || current.runtime?.reason || current.runtime?.termsUrl !== runtime.termsUrl) return;
    const ticket = beginHeadsetRuntimeInstall();
    if (!ticket) return;
    try {
      const job = await api('POST', '/api/headset/runtime', { connection, acceptTerms: true });
      showProgressDialog('headset-runtime', job);
      const waited = await awaitRuntimeJob(job, { jobs: state.jobs, sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
        fetchJob: id => api('GET', `/api/jobs/${id}`) });
      if (waited.outcome === 'restarted') {
        if (state.progressJobId === job.id) { state.progressError = 'The panel restarted. Check the Runtime tag or try installing again.'; renderProgressDialog(); }
        return;
      }
      if (waited.outcome === 'gone') return;
      let latest = waited.latest;
      // A quick failure can finish before the progress dialog subscribed. Fetch its own retained output if needed.
      if (latest.state === 'failed' && !latest.lines?.length) {
        const full = await api('GET', `/api/jobs/${job.id}`).catch(() => null);
        if (sameJobInstance(job, full) && sameJobInstance(job, state.jobs.get(job.id))) {
          latest = mergeJobSnapshot(full, state.jobs.get(job.id));
          state.jobs.set(job.id, latest);
        }
      }
      finishRuntimeInstall(latest);
    } finally {
      await finishHeadsetRuntimeInstall(ticket);
      renderProgressDialog();
    }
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
  // Unpublishing is a Live row's delete button, for that row's publisher, whatever the form selects.
  unpublish: action(async (publisher) => {
    const p = workflowCtx.p;
    const retained = releasesOf(p) ? ' Retained releases stay available to activate again; they are not erased.' : '';
    const yes = await ask({ title: 'Unpublish WebXR app?', message: `The public route will stop working, including installed packages that open it.${retained}`, ok: 'Unpublish', danger: true });
    if (yes) await startPublicationJob(p, 'unpublish', { publisher });
  }),
  animateHeights: (render, card) => animateDetailHeights(render, card),
  animating: (ms) => { state.detailAnimationUntil = performance.now() + ms; },
};

document.addEventListener('pointerdown', () => { pressStarted(); }, true);
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, endPress, true);
// A release the page missed must not hold the redraws back: the next move with no button down ends the press.
document.addEventListener('pointermove', (event) => { if (pointerIsPressed() && !event.buttons) endPress(); }, true);
document.addEventListener('keyup', (event) => { if (event.key === ' ') endProjectionPress(); }, true);
document.addEventListener('focusout', (event) => { endProjectionPress(event.target); }, true);
window.addEventListener('blur', () => endProjectionPress());
}

export { settingsRefreshPending, refreshWorkflow, renderDetail, platformChoiceManifest, animateDetailHeights } from './workflow/card.js';
export { rebasePlatformChoice } from './workflow/platform-package.js';
export { saveSettings, showFieldErrors } from './workflow/save-settings.js';
