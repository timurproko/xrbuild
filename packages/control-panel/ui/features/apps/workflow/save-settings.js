import { projectRunning, headsetRunning, applyRunOverride, saveAppHandPreset, RENDER_FIELD, runOverrides, applyAppRunSetting, applyRuntimeSettings, syncPackageId, savedManifest, adoptServedProject, representProject, selected, runProject } from '../detail.js';
import { saveRunChoice, cursorScaleRange, rememberedCursorDot, rememberCursorDot, setGovernorTuningLive, FOLLOW_RENDERING, headsetUnsavedRender, headsetRender, holdLayerRefresh, hasAppSettingSlider, redrawSettingsCard, pointerChoices } from '../run-params.js';
import { shownSettings, api, settingsWriter, busyFields, renderSettingsStatus, ask, action } from '../api.js';
import { patchSavedRender } from '../../../shared/models/render-settings.ts';
import { runGroupValues, runFieldValues } from '../../../shared/models/run-settings-state.ts';
import { projectUrl, state, $ } from '../core.js';
import { loadProjects, allProjects } from '../loading.js';
import { GOVERNOR_TUNING, governorTuningPosition } from '../../../shared/models/frame-governor-tuning.ts';
import { withShownPublication } from '../../../shared/models/settings-save-state.ts';
import { selectPlatform } from '../../../shared/models/platform-choice.ts';
import { versionFieldProblem } from '../../../shared/models/package-version.ts';
import { publishedVersions } from '../menus.js';
import { ApiError } from '../../../shared/panel-api-error.js';
import { toast } from '../../../design-system/enhancers/toast.js';
import { renderDetail, invalidDraft, setInvalidDraft, setWorkflowGeneralError, refreshWorkflow } from './card.js';
import { rebasePublicationSettings } from './platform-package.js';
import { POINTER_FIELDS, POINTER_DOT_SCALE, controllerStored, dotModePatch } from '../../../shared/models/headset-pointer.ts';
import { withPointerSave } from '../run-params/run-edit.js';
import { changeLiveEnvironment, liveEnvironmentView, liveMrValues } from '../detail/live-environment.ts';
import { MR_FIELDS, MR_PERCENT, pickTint, savedMr, withMr } from '../../../shared/models/environment-mr.ts';
import { platformFlow } from '../detail.js';

function queueAppManifest(p, before, after, { redraw = true, rollbackOnError = true } = {}) {
  const saving = settingsWriter.enqueue(p.id, before, after, { rollbackOnError });
  for (const candidate of allProjects()) if (candidate.id === p.id) candidate.manifest = settingsWriter.overlay(p.id, candidate.manifest);
  if (redraw) renderDetail(true);
  return saving;
}


/**
 * The Pointer tab's Controller switch, Ray pointer's Mode and Dot's Mode. Each writes only the inputs it offers, so one
 * that Input hides keeps its choice; the Controller switch and Controllers in Ray pointer's Mode are one stored controller
 * choice (`controllerStored`). Like the look, a run takes the change alone; otherwise it is saved with the app's Run values.
 */
function savePointerChoice(p, form, name) {
  const choices = pointerChoices(p, runProject(p));
  if (!choices) return;
  let chosen = [];
  try { chosen = name === 'pointerController' ? [] : JSON.parse(String(form.get(name) || '[]')); } catch { return; }
  const general = {};
  let pointer = null;
  if (name === 'pointerDotMode') {
    pointer = dotModePatch(choices.hands ? chosen.includes('hand') : choices.handDot, choices.controllers ? chosen.includes('controller') : choices.controllerDot);
  } else {
    const drawn = name === 'pointerController' ? form.get(name) === 'on' : choices.controller.drawn;
    const ray = name === 'pointerMode' && choices.controllers ? chosen.includes('controller') : choices.controller.ray;
    if (choices.controllers) Object.assign(general, controllerStored(drawn, ray));
    if (name === 'pointerMode' && choices.hands) {
      general.handRay = chosen.includes('hand');
      // An unset hand dot follows the hand ray (`handDotOn`): it is written as it shows now, so the Modes stay apart.
      if (choices.look.handDot === undefined) pointer = { handDot: choices.handDot };
    }
  }
  const live = { ...general, ...('controllerRay' in general ? { controllerRay: general.controllerRay !== false } : {}), ...(pointer ? { pointer } : {}) };
  return withPointerSave(p.id, name, () => projectRunning(p)
    ? applyRunOverride(p, 'headset', live)
    : saveRunChoice(p.id, () => shownSettings(p.id).edit(p.id, ({ values }) => {
      const next = runGroupValues(values, 'general', general);
      return pointer ? runGroupValues(next, 'pointer', pointer) : next;
    }), { name, pointer: true }));
}

/** The Environment color: a run takes it as its temporary choice, confirmed by the headset (Stop restores the saved one); otherwise it is saved with the app's Headset choices. */
function saveEnvironmentChoice(p, form, name) {
  const color = String(form.get(name) ?? '').trim().toLowerCase();
  if (!color) return;
  if (projectRunning(p)) {
    // Only the Display surface of a running Headset app is live; Build's copy of the control is locked while it runs.
    const live = liveEnvironmentView(p);
    if (platformFlow.surface(p) !== 'display' || live?.pending === color || (live && !live.pending && live.confirmed === color)) return;
    return changeLiveEnvironment(p, color);
  }
  const manifestEnvironment = runProject(p).manifest?.headset?.environment;
  if (manifestEnvironment?.color === color) return;
  return withPointerSave(p.id, name, () => saveRunChoice(p.id, () => shownSettings(p.id).edit(p.id, ({ values }) => runGroupValues(values, 'general', { environment: { ...savedEnvironment(manifestEnvironment, values), color } })), { name, pointer: true }));
}

/** The saved Environment as the edit sees it: the Run values' own choice, else the manifest's. Each edit keeps the parts it does not change. */
const savedEnvironment = (manifestEnvironment, values) => values.general?.environment ?? manifestEnvironment ?? {};

/** MR's Brightness, Tint and Tint Strength: a run takes the edit as its temporary look, confirmed by the headset; otherwise it is saved beside the Color, each value left out at its default. */
function saveMrChoice(p, form, name) {
  const key = MR_FIELDS[name], raw = String(form.get(name) ?? '').trim();
  const typed = key === 'tint' ? raw.toLowerCase() : Number.parseFloat(raw);
  if (key === 'tint' ? !typed : !Number.isFinite(typed)) return;
  const value = key === 'tint' ? typed : Math.min(MR_PERCENT.max, Math.max(MR_PERCENT.min, Math.round(typed)));
  const manifestEnvironment = runProject(p).manifest?.headset?.environment, saved = savedMr(manifestEnvironment);
  if (projectRunning(p)) {
    const live = liveEnvironmentView(p);
    if (platformFlow.surface(p) !== 'display') return;
    const next = liveMrValues(p, saved, { [key]: value }), shown = { ...saved, ...(live?.confirmedMr ?? {}) };
    if (!live?.waiting && shown[key] === value) return;
    return changeLiveEnvironment(p, { mr: next });
  }
  if (saved[key] === value) return;
  return withPointerSave(p.id, name, () => saveRunChoice(p.id, () => shownSettings(p.id).edit(p.id, ({ values }) => {
    const environment = savedEnvironment(manifestEnvironment, values);
    const look = savedMr(environment);
    return runGroupValues(values, 'general', { environment: withMr(environment, key === 'tint' ? pickTint(look, value) : { ...look, [key]: value }) });
  }), { name, pointer: true }));
}

export async function saveRenderEdit(p, patch) {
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
  if (changedName === 'domain') {
    // Domain is a Desktop Run value: a preset saves it, and a typed empty one is the explicit choice of no Domain.
    if (projectRunning(p)) return;
    await saveRunChoice(p.id, () => shownSettings(p.id).edit(p.id, ({ values }) => runGroupValues(values, 'main', { domain: get('domain') })), { name: changedName }); return;
  }
  if (changedName === 'handPreset') {
    if (projectRunning(p) || !get('handPreset')) return;
    await saveAppHandPreset(p.id, get('handPreset'), 'handPreset'); return;
  }
  if (changedName === 'closeButton') {
    // Debug > Close button, a Desktop Run value: unset, the app's own choice applies; switched, true or an explicit false, so
    // turning it off also overrides an app whose own code defaults it on.
    if (projectRunning(p)) return;
    await saveRunChoice(p.id, () => shownSettings(p.id).edit(p.id, ({ values }) => runGroupValues(values, 'debug', { closeButton: form.get('closeButton') === 'on' })), { name: changedName }); return;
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
      // Ring with dot (cursorDot on) is the runtime's ring-dot; the choice is remembered for when Ring comes back.
      const style = get('cursor'), dot = changedName === 'cursorDot' ? form.get('cursorDot') === 'on' : style === 'ring' && (form.has('cursorDot') ? form.get('cursorDot') === 'on' : rememberedCursorDot(p));
      if (changedName === 'cursorDot' || style === 'ring') rememberCursorDot(p, dot);
      patch = { cursor: style === 'ring' && dot ? 'ring-dot' : style };
    }
    if (projectRunning(p)) return applyRunOverride(p, 'cursor', patch);
    await saveRunChoice(p.id, () => shownSettings(p.id).edit(p.id, ({ values }) => runGroupValues(values, 'mouse', patch)), { name: changedName }); return;
  }
  if (changedName === 'environmentColor') return saveEnvironmentChoice(p, form, changedName);
  if (MR_FIELDS[changedName]) return saveMrChoice(p, form, changedName);
  if (changedName === 'pointerController' || changedName === 'pointerMode' || changedName === 'pointerDotMode') return savePointerChoice(p, form, changedName);
  if (POINTER_FIELDS[changedName]) {
    // Like the cursor: a run takes the edited choice alone; otherwise it is saved with the app's pointer group.
    const key = POINTER_FIELDS[changedName];
    let value;
    if (key === 'dotScale') {
      const typed = Number.parseFloat(get(changedName));
      if (!Number.isFinite(typed)) return;
      const bounded = Math.min(POINTER_DOT_SCALE.max, Math.max(POINTER_DOT_SCALE.min, typed));
      value = Number((Math.round(bounded / POINTER_DOT_SCALE.step) * POINTER_DOT_SCALE.step).toFixed(1));
    } else value = get(changedName);
    const patch = { [key]: value };
    return withPointerSave(p.id, changedName, () => projectRunning(p)
      ? applyRunOverride(p, 'headset', { pointer: patch })
      : saveRunChoice(p.id, () => shownSettings(p.id).edit(p.id, ({ values }) => runGroupValues(values, 'pointer', patch)), { name: changedName, pointer: true }));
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
    // Choosing what a headset runs with when nothing is saved clears the saved value: the app's own choice as a headset applies
    // it (MSAA 4x runs as Off), else Auto, 100% and the default Foveation. Any other pick is saved, so Auto over an app's MSAA 4x holds.
    const headset = headsetRender(p), number = key === 'renderScale' || key === 'foveation';
    const value = raw === FOLLOW_RENDERING || headset && String(headsetUnsavedRender(p)[key]) === raw ? null : number ? Number(raw) : raw;
    // A running headset makes its layer again for these two.
    if (headset && headsetRunning(p) && (key === 'antialias' || key === 'renderScale')) holdLayerRefresh(p, key);
    return saveRenderEdit(p, key === 'quality' ? { preset: raw } : { [key]: value });
  }
  if (changedName?.startsWith('appSettings.')) {
    const setting = m.appSettings?.find(setting => changedName === `appSettings.${setting.id}`);
    if (!setting) { renderDetail(true); return; }
    const text = setting.type === 'text' ? String(form.get(changedName) ?? '') : get(changedName);
    const value = setting.type === 'toggle' ? form.has(changedName) : setting.type === 'number' ? (text ? Number(text) : NaN) : text;
    const prior = runOverrides(p)?.appSettings?.[setting.id] ?? m.appSettingValues?.[setting.id] ?? setting.default;
    const slider = hasAppSettingSlider(setting);
    // The old value typed back is no longer a refused draft, even though it saves nothing.
    if (invalidDraft && invalidDraft === field && !(typeof value === 'number' && !Number.isFinite(value))) setInvalidDraft(null);
    if ((setting.type === 'text' || slider) && value === prior) return;
    if (typeof value === 'number' && !Number.isFinite(value)) { setInvalidDraft(field); return showFieldErrors({ [changedName]: 'Enter a finite number' }); }
    // The card draws this error from state.fieldErrors, so a value that now passes must drop it before the card is drawn again.
    delete state.fieldErrors[changedName];
    if (projectRunning(p)) return applyAppRunSetting(p, setting.id, value, slider);
    const saved = { ...m.appSettingValues };
    if (value === setting.default) delete saved[setting.id]; else saved[setting.id] = value;
    return queueAppManifest(p, previousManifest, { ...m, appSettingValues: saved }, { redraw: !slider });
  }
  if (changedName?.startsWith('componentSettings.')) {
    const group = p.componentGroups?.find(group => Object.keys(group.parameters).some(name => changedName === `componentSettings.${group.id}.${name}`));
    if (!group) return;
    const name = Object.keys(group.parameters).find(name => changedName === `componentSettings.${group.id}.${name}`);
    const parameter = group.parameters[name];
    // A switch that is off is absent from the form; a choice of several is a JSON list, saved as its values joined by `|`.
    const chosen = parameter.type === 'toggle' ? (form.has(changedName) ? 'on' : 'off') : parameter.type === 'several' ? JSON.parse(get(changedName) || '[]').join('|') : get(changedName);
    if (parameter.type === 'heading' || parameter.lock === 'next-start' && projectRunning(p) || !chosen) return;
    if (projectRunning(p)) {
      // Play-mode style: while the app runs, a change reaches that run only and is never saved.
      const current = runOverrides(p)?.componentSettings ?? {};
      return applyRuntimeSettings(p, { componentSettings: { ...current, [group.id]: { ...current[group.id], [name]: chosen } } });
    }
    const componentSettings = { ...m.componentSettings, [group.id]: { ...m.componentSettings?.[group.id], [name]: chosen } };
    // A conflicting library edit must remain available for Retry, unlike invalid app-defined input.
    const saving = queueAppManifest(p, previousManifest, { ...m, componentSettings }, { rollbackOnError: false });
    if (group.id === 'bundled:voice-assistant' && name === 'languages') return saving.then(() => {
      if (!settingsWriter.entry(p.id)?.error) document.dispatchEvent(new CustomEvent('voice-languages-saved', { detail: { id: p.id } }));
    });
    return saving;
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
  const savedChanges = savedManifest({ ...p, manifest: previousManifest }, m);
  const written = changedName?.startsWith('publication.') ? withShownPublication(savedChanges, m.publication) : savedChanges;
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
      toast({ id: `settings-save-${p.id}`, title: 'Not saved', message: error.message, tone: 'err', action: { label: 'Reload', onClick: action(async () => {
        await loadProjects(); renderDetail(true);
      }) } });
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
  setWorkflowGeneralError(Object.entries(state.fieldErrors).filter(([n]) => !forms.some((form) => form.querySelector(`[name="${CSS.escape(n)}"]`))).map(([, m]) => m).join('; '));
  redrawSettingsCard();
  refreshWorkflow();
}
