import { allProjects, componentsPending, keepKnownServices, pluginsView, loadProjects } from '../loading.js';
import { platformChoiceOf, platformChoices } from '../../../shared/models/platform-choice.ts';
import { buildChoice, buildPlatformOf, runPlatformSeed, applicableValues, projectPortableValues, runPlatformOn } from '../../../shared/models/portable-run-adapter.js';
import { ApiError } from '../../../shared/panel-api-error.js';
import { settingsWriter, buildSettings, runSettings, api } from '../api.js';
import { platformChoiceManifest, rebasePlatformChoice, renderDetail, workflowCtx, saveSettings } from '../workflow.js';
import { state, projectUrl, $ } from '../core.js';
import { surfacePlatformChoice, runPlatformChoice } from '../../../shared/models/platform-state.ts';
import { overlayManifest, enqueueEdits, emptySaveState } from '../../../shared/models/settings-save-state.ts';
import { toast } from '../../../design-system/enhancers/toast.js';
import { hasProjectPublishers } from '../../../shared/models/project-workflow.ts';
import { isPackagedHeadset, headsetChoice } from './run-overrides.js';
import { platformFlow } from '../detail.js';
import { appInputs } from './hand-adjust.js';
import { platformSlotMapping } from './platform-slots.js';
import { selected } from './project-basics.js';

export const preferenceId = (p) => p?.preferenceKey ?? p?.id;

export const surfaceKey = () => 'panel.surface';

/**
 * Run and Build share one selected platform per project, by slot of the shared slot table (platform-declarations.js):
 * each surface shows the slot's own platform. The panel keeps the slot with the app; only choosing a platform saves one.
 * Selection, saves, Run pins and the slot order are decided by platform-state.js; platform-adapters.js performs their
 * effects through this page's IO.
 */
export const projectById = (id) => allProjects().find((project) => project.id === id) ?? null;

/** What the selection decisions know of a project: its platform, each surface's offered platforms and tab facts. */
export function platformFacts(p) {
  const m = p.manifest, display = choicesForSurface(p, 'display');
  // `saved` is Build's own platform: the app's saved manifest, whichever platform Run shows it on.
  return { id: p.id, kind: m?.kind, current: platformChoiceOf(m), saved: m ? buildChoice(p.served?.manifest ?? m) : null, options: { display, build: choicesForSurface(p, 'build') },
    publishShown: publishTabShown(p), componentsPending: !!componentsPending(p),
    // Launch only: a packaged WebXR platform does not run here, and Publish never takes one (it shows the app as it runs).
    packagedHeadset: isPackagedHeadset(m), headsetChoices: display.filter(headsetChoice) };
}

export const platformFailure = (error) => error instanceof ApiError
  ? { status: error.status, needsConfirm: !!error.slot || !!error.data?.details?.needsConfirm, ...(error.status === 400 && error.data?.fields ? { fields: error.data.fields } : {}) } : {};

/**
 * The app as Settings shows it, from what the panel served: on the platform the tab's slot selects, with that platform's saved
 * Run values over the app's own and the edits still being saved on top. `served` stays what the panel saved, and every whole
 * write starts from it. `surface` is the tab (else the one open).
 */
export function presentProject(served, surface = null) {
  if (!served.manifest) return { ...served, served };
  let project = { ...served, served, runChoices: {}, runShown: false, manifest: settingsWriter.overlay(served.id, served.manifest) };
  const tab = surface ?? platformFlow.surface(project), own = project.manifest, settings = tab === 'build' ? buildSettings : runSettings;
  const choice = shownPlatformChoice(project, settings.view(served.id), tab);
  if (choice && choice !== platformChoiceOf(own)) {
    const { next, target, packaging } = platformChoiceManifest(project, own, choice);
    project = { ...project, manifest: next, packaging, publication: target === 'webxr' && !next.platform ? project.publicationStandalone ?? project.publication : project.publication };
  }
  const shown = platformChoiceOf(project.manifest), runSettingsPlatform = tab === 'build' ? buildPlatformOf(shown) : runPlatformSeed(shown);
  const view = settings.view(served.id, runSettingsPlatform);
  project = { ...project, runSettingsPlatform, runSettingsView: view };
  if (view) {
    const values = applicableValues(view.platform, shown, view.values, appInputs(project.manifest).includes('hand'));
    const { manifest, flat, fullscreen } = projectPortableValues(view.platform, project.manifest, values, { displayNames: (state.plugins?.providers ?? []).filter((provider) => provider.role === 'display').map((provider) => provider.name) });
    project = { ...project, manifest, runChoices: { flat, fullscreen }, runShown: true };
  }
  const pending = state.savingPublication.get(project.id) ?? state.publicationJobViews.get(project.id);
  if (!pending) return project;
  const status = pending.status ?? project.publicationDestinations?.[pending.publication.publisher]?.status ?? project.publication?.status ?? null;
  return { ...project, manifest: { ...project.manifest, publication: structuredClone(pending.publication) }, publication: { ...project.publication, status } };
}

/**
 * The platform a tab shows. Run and Publish: the slot's; Build: the app's own saved Build platform, whatever Run's slot is. Null
 * keeps the app's own (no slot known, a rebuild pending on Build, a platform outside the slots).
 */
export function shownPlatformChoice(p, view, surface) {
  // Which platforms a tab offers is the plugins' answer, the last known one until the live one is here; with neither,
  // each app keeps its own.
  if (!pluginsView()) return null;
  const facts = platformFacts(p), slot = platformFlow.slot(p.id), mapping = platformSlotMapping(), pending = platformFlow.pendingChoice(p.id);
  // A platform outside the shared slots has no other tab to show on; every other press shows by its slot, on each tab.
  if (pending && !runPlatformOn(pending, 'run', mapping) && !runPlatformOn(pending, 'build', mapping)) return pending;
  if (surface === 'build') {
    const pressed = platformFlow.pendingOn(p.id, 'build');
    if (pressed && facts.options.build.includes(pressed)) return pressed;
    // A pending rebuild can leave the offered platforms without the app's own: Build keeps it rather than another one.
    return facts.componentsPending ? null : surfacePlatformChoice(facts, null, 'build', mapping);
  }
  if (!slot) return null;
  if (surface === 'publish') {
    const choice = mapping[slot]?.publish;
    return facts.options.display.includes(choice) && !headsetChoice(choice) ? choice : runPlatformChoice(facts, slot, surface, mapping);
  }
  const own = mapping[slot]?.[surface === 'display' ? 'run' : surface];
  if (own && !facts.options[surface]?.includes(own)) {
    // A platform of its own (a plugin's, outside the shared slots) shows as itself where its slot's platform is not offered.
    if (view && facts.options[surface]?.includes(facts.current) && runPlatformSeed(facts.current) === view.platform) return null;
    // Run never shows another platform than the one it starts: one no plugin offers now stays selected and says so.
    if (surface === 'display') return own;
  }
  return surfacePlatformChoice(facts, slot, surface, mapping);
}

/** Shows every copy of an app the page holds afresh, from what the panel served for it. `except` is a copy left as it is. */
export function representProject(id, except = null) {
  for (const list of [state.projects, state.archived]) for (const project of list) if (project.id === id && project !== except && project.served) Object.assign(project, presentProject(project.served));
}

/**
 * The app as the panel answered a write: what the page holds of it from now on. Until the next projects read lands, a
 * redraw from the copy read before the write would show the old values again.
 */
export function adoptServedProject(id, served) {
  for (const list of [state.projects, state.archived]) {
    const index = list.findIndex((project) => project.id === id);
    if (index >= 0) list[index] = presentProject(keepKnownServices([served])[0]);
  }
}

/** The app as lower Settings shows it: on Build, on Build's own platform; on every other tab, on the active Run platform. */
export const runProject = (p) => !p?.served || ['display', 'build'].includes(projectSurface(p)) ? p : presentProject(p.served, 'display');

/** The app's saved manifest with the changes made to the shown one: what Run shows of other settings is never written into it. */
export const savedManifest = (p, next) => !p.served ? next
  : overlayManifest(enqueueEdits(emptySaveState(p.manifest), p.manifest, next), settingsWriter.overlay(p.id, p.served.manifest));

/** Saves the app's Run platform. Another page's newer choice is never overwritten: it shows instead. */
export async function saveRunPlatform(projectId, choice) {
  const platform = runPlatformOn(choice, 'run', platformSlotMapping()), saved = (await runSettings.ensure(projectId)).platform;
  if (platform === saved) return;
  try {
    if (!platform) throw new Error('Choose this platform on Build: Run starts apps on Desktop or Browser.');
    await runSettings.platform(projectId, platform);
  }
  catch (error) {
    toast({ id: `platform-save-${projectId}`, title: 'Not saved', message: error.message, tone: 'err' });
    throw Object.assign(error, { slot: true });
  }
}

/** Build's platform is the app's build target alone: it never touches the Run platform, nor does Run's choice touch it. */
export const writeBuildPlatform = async (projectId, choice) => {
  const current = await api('GET', projectUrl(projectId));
  if (platformChoiceOf(current.manifest) === choice) return;
  const { next } = platformChoiceManifest(projectById(projectId) ?? current, current.manifest, choice);
  await api('PUT', `${projectUrl(projectId)}/manifest`, { manifest: next, mtimeMs: current.manifestMtimeMs, revision: current.manifestRevision });
  // The Build view is of the platform just chosen: a preset or edit made right after must not address the old one.
  await buildSettings.reload(projectId).catch(() => {});
};

/** One platform write: after any field write of the app, onto the saved manifest; the projects reload before it settles. */
export async function writePlatformChoice(projectId, surface, choice) {
  // Embed cannot start while this platform save is pending. Conversely, an earlier Embed
  // write must finish before this whole-manifest write reads its base and starts.
  while (settingsWriter.entry(projectId)?.running) await settingsWriter.entry(projectId).running;
  if (settingsWriter.entry(projectId)?.error) throw settingsWriter.entry(projectId).error;
  if (surface === 'build') await writeBuildPlatform(projectId, choice);
  else await saveRunPlatform(projectId, choice);
  state.fieldErrors = {};
  await loadProjects();
}

/** A write refused as stale (409): the choice is written again onto the latest manifest. */
export async function rebasePlatformWrite(projectId, surface, choice) {
  if (surface === 'build') await rebasePlatformChoice(projectById(projectId) ?? { id: projectId }, choice);
  else await saveRunPlatform(projectId, choice);
  state.fieldErrors = {};
  await loadProjects();
}

export const renderPlatformChange = (id, animate) => { representProject(id); if (selected()?.id !== id) return; renderDetail(true, { animate }); };

/** The platform the shared slot selects on this surface, or null when no slot is chosen yet. */
export const slotChoice = (p, surface) => platformFlow.slotChoice(p, surface);

/**
 * Choose a platform on a surface: the shared slot follows at once (both surfaces show it). When its save settles without
 * that platform saved (failed or refused) and nothing was chosen since, the slot goes back too, so both surfaces do.
 */
export const choosePlatform = (p, surface, choice) => platformFlow.press(p, surface, choice);

export const choicesForSurface = (p, surface) => p?.manifest ? platformChoices(p.manifest, pluginsView(), surface).options : [];

/**
 * Publish stays a tab while a component rebuild is pending: its publishers load only after the rebuild. With none known
 * from before, the tab still shows, its action waiting for the rebuild, instead of vanishing.
 */
export const publishTabShown = p => hasProjectPublishers(p) || !!componentsPending(p);

/**
 * A run started from Build or Publish keeps that tab: the app runs on the Run tab's platform (saved, as a run needs),
 * while the tab the person is on stays selected for the length of the run. Choosing a tab ends the pin; when the run
 * ends, Build gets its own platform back.
 */
export const runPin = (id) => platformFlow.runPin(id);

export const releaseRunSurfacePins = () => platformFlow.releasePins();

/** The surface shown: a Run pin's, else the stored tab where it still fits the app's platform, else the platform's own. */
export const projectSurface = (p) => platformFlow.surface(p);

export async function selectProjectSurface(p, surface) {
  await platformFlow.switchSurface(p, surface);
  // The switch can redraw or replace the project. Only save the default for the current model of the app just opened.
  const current = workflowCtx.p;
  if (current?.id !== p.id) return;
  p = current;
  if (surface === 'publish' && projectSurface(p) === 'publish'
    && !platformFlow.saving(p.id) && !p.manifest.publication?.publisher) {
    const publisher = $('#build-settings [name="publication.publisher"]');
    if (publisher?.value) await saveSettings(p, new FormData(publisher.form), 'publication.publisher');
  }
}
