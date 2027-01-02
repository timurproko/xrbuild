import { applyRunOverride, headsetRunning, isHeadset, projectById, projectRunning, runProject, platformFlow, selected, savedManifest, representProject } from '../detail.js';
import { api, report, shownSettings, busyFields, settingsWriter } from '../api.js';
import { renderDetail } from '../workflow.js';
import { platformChoiceOf } from '../../../shared/models/platform-choice.ts';
import { loadMonitors, loadProjects } from '../loading.js';
import { toast } from '../../../design-system/enhancers/toast.js';
import { runParameterEdit, runEditEffects } from '../../../shared/models/run-page-model.ts';
import { state } from '../core.js';
import { runFieldValues } from '../../../shared/models/run-settings-state.ts';
import { signalPreviewProjection } from './managed-run.js';
import { pendingRunValues } from '../run-params.js';
import { renderSettingsRollback } from './number-sliders.js';
import { projectRunView, holdGovernorRequest, releaseGovernorRequest, holdRunValue, viewFactsPending } from './run-fields.js';
import { devPreferenceKeys } from './preferences.js';
import { sharedRun } from './presets.js';
import { LIVE_RUN_PARAMS } from '../detail/run-overrides.js';
import { beginPointerSave } from './pointer-saves.ts';
import { redrawSettingsCard } from './settings-card.js';
import { refreshWorkflow, wireWorkflowDom } from '../workflow/card.js';
import { changeLiveMode, liveModeView } from '../detail/live-mode.ts';

/** Launch backend: the running app follows its view switch (the browser preview page, or the host's view channel). */
export function followRunningView(p, preference, input) {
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
export async function saveRunChoice(id, write, { name = '', after = () => {}, pointer = false } = {}) {
  const p = projectById(id);
  if (!p?.manifest) throw new Error('The app is no longer listed');
  if (projectRunning(p)) throw new Error('Stop the app to change its Run values');
  const shownRun = () => runProject(projectById(id)), shown = platformChoiceOf(runProject(p).manifest), store = shownSettings(id);
  if (!store.view(id)) await store.ensure(id);
  if (platformFlow.saving(id) || !shownRun()?.runShown) {
    // A cached view can paint already; a write still waits for the selected slot to be saved.
    await platformFlow.settled(id);
  }
  if (shownSettings(id) !== store || platformChoiceOf(shownRun()?.manifest ?? {}) !== shown || store.view(id)?.platform !== shownRun()?.runSettingsPlatform) {
    throw new Error('The platform was not changed. Make the change again.');
  }
  if (!shownRun()?.runShown) throw new Error('These settings belong to another platform than the app runs on. Choose the platform on Run first.');
  const saving = write();
  if (!pointer) renderDetail(true);
  after();
  const owner = () => name ? document.querySelector(`#detail .dropdown:has(input[name="${CSS.escape(name)}"])`) : null;
  const busy = name && !pointer ? setTimeout(() => { busyFields.add(name); owner()?.setAttribute('aria-busy', 'true'); }, 150) : null;
  const ended = () => { if (busy === null) return; clearTimeout(busy); busyFields.delete(name); owner()?.removeAttribute('aria-busy'); };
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

export async function withPointerSave(id, field, write) {
  const release = beginPointerSave(id, field);
  if (!release) return;
  try { return await write(); }
  finally {
    release();
    if (selected()?.id === id) { redrawSettingsCard(); refreshWorkflow(); wireWorkflowDom(); }
  }
}

async function chooseOutput(p, mode) {
  const view = liveModeView(p), why = await changeLiveMode(p, mode, view?.startedMs ?? state.run?.startedMs, view?.document ?? null);
  if (why && !view) report(new Error(why));
}

// An open Output list whose field was disabled or redrawn before the click still reaches the run.
document.addEventListener('dropdown-refused', event => {
  const p = selected();
  if (p && event.detail.param === 'mode' && isHeadset(p.manifest) && headsetRunning(p)) void chooseOutput(p, event.detail.value);
});

/**
 * One Run field edit, on Run or in the Run dialog (`after` redraws the dialog): read through the app's declaration
 * (run-page-model.js), then saved as the app's Run choice. Live switches change only the matching run.
 */
export async function editRunParameter(project, input, { dialog = false, after = () => {} } = {}) {
  const p = runProject(projectById(project.id) ?? project), view = projectRunView(p);
  if (!view) return;
  const edit = runParameterEdit(view, input.dataset.runParam, input.type === 'checkbox' ? { checked: input.hasAttribute('data-run-inverted') ? !input.checked : input.checked } : { value: input.value }, { manifest: p.manifest, runDefaults: p.runDefaults ?? null, factsPending: viewFactsPending(p, view) });
  if (!edit) return;
  if (edit.param.id === 'mode' && input.dataset.modeRun !== undefined) {
    input.value = liveModeView(p)?.confirmed ?? p.manifest?.headset?.mode ?? 'mr';
    const why = await changeLiveMode(p, edit.value, Number(input.dataset.modeRun), input.dataset.modeDocument || null);
    if (why && !liveModeView(p)) report(new Error(why));
    after();
    return;
  }
  // Bind the edit to the run that drew the control. A late click after Stop must never become a saved edit.
  const runEpoch = input.dataset.governorRun;
  if (view.entry.runPlatform === 'core:desktop' && edit.param.id === 'frameGovernor' && (runEpoch !== undefined || projectRunning(p))) {
    if (!view.facts.governorSwitchable || !runEpoch || runEpoch !== state.run?.capture?.epoch) return;
    const request = holdGovernorRequest({ projectId: p.id, runEpoch, enabled: edit.value });
    renderDetail(true);
    try {
      const status = await api('POST', '/api/run/frame-governor', request);
      if (state.run?.capture?.epoch === runEpoch && projectRunning(p)) state.run.status = status;
    } catch (error) {
      if (state.run?.capture?.epoch === runEpoch && projectRunning(p)) report(error);
    } finally {
      releaseGovernorRequest(request);
      if (state.run?.capture?.epoch === runEpoch) renderDetail(true);
    }
    return;
  }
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
  const pointer = !dialog && (edit.param.id === 'controllerModels' || edit.param.id === 'handRay');
  if (projectRunning(p)) {
    // An Output choice reaches the headset or shows why it cannot; it never returns without a word.
    if (edit.param.id === 'mode' && isHeadset(p.manifest) && headsetRunning(p)) {
      await chooseOutput(p, edit.value);
      after();
      return;
    }
    // Input, Controller models and Hand ray take effect in the running headset app and are not saved.
    if (isHeadset(p.manifest) && LIVE_RUN_PARAMS.has(edit.param.id) && (edit.param.id !== 'inputs' || headsetRunning(p))) {
      const change = edit.param.id === 'inputs' ? { hands: edit.value.includes('hand'), controllers: edit.value.includes('controller') } : { [edit.param.id]: edit.value };
      const apply = () => applyRunOverride(p, 'headset', change);
      await (pointer ? withPointerSave(p.id, edit.param.id, apply) : apply());
      after();
    }
    return;
  }
  if (!sharedRun(p)) {
    // The platform's own declared field: a value of the app's manifest, shown at once and saved like its other settings.
    const saving = settingsWriter.enqueue(p.id, p.served?.manifest ?? p.manifest, savedManifest(p, edit.manifest), { rollbackOnError: true });
    representProject(p.id);
    renderDetail(true); after();
    await saving; await loadProjects();
    after();
    return;
  }
  const { id, optionSource } = edit.param, screen = optionSource && input.value.startsWith('desktop:') ? input.value.slice('desktop:'.length) : null;
  const save = () => saveRunChoice(p.id, () => screen ? shownSettings(p.id).monitor(p.id, screen) : shownSettings(p.id).edit(p.id, (saved) => runFieldValues(saved, id, edit.value)),
    { name: input.type === 'checkbox' ? '' : input.name, after, pointer });
  await (pointer ? withPointerSave(p.id, id, save) : save());
}
