import { state, projectUrl, $ } from '../core.js';
import { LiveComponentEdits } from '../../../shared/models/live-component-edits.ts';
import { api, runSettings, withRunReceipt, shownSettings } from '../api.js';
import { toast } from '../../../design-system/enhancers/toast.js';
import { renderDetail } from '../workflow.js';
import { restoreNumberSlider, renderSettingsRollback, flatMode, devMode, startManagedRun, assertPressLive, previewTokenKey, saveRunChoice, redrawSettingsCard } from '../run-params.js';
import { renderIntent, patchRenderIntent } from '../../../shared/models/render-settings.ts';
import { GOVERNOR_TUNING } from '../../../shared/models/frame-governor-tuning.ts';
import { runGroupValues } from '../../../shared/models/run-settings-state.ts';
import { liveEdits, runOverrideSeq, runRenderWrites, hydratingRuns, platformFlow, chipFitting, chipChanges } from '../detail.js';
import { selected } from './project-basics.js';
import { presentProject, runPin } from './surface.js';
import { headsetConnection } from '../headset-link.ts';

/**
 * Run and Run with dev server. While this project runs, the button that started it turns into
 * Stop (no extra button); while another project runs, both wait.
 */
export const projectRunning = (p) => state.run?.projectId === p.id && state.run.phase !== 'idle';

/** This project runs on a headset: Input then changes live. The same app run on Desktop or Browser keeps Input locked. */
export const headsetRunning = (p) => projectRunning(p) && state.run?.platform === 'headset';

/** Temporary settings of this project's current run (play-mode style), by kind, or null when it is not running. */
export const runOverrides = (p) => {
  const held = state.runtime?.[p.id];
  return projectRunning(p) && held && held.startedMs === state.run?.startedMs ? held.values : null;
};

export function liveEditsOf(p, kind = 'componentSettings') {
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
export async function applyRuntimeSettings(p, values) {
  const startedMs = state.run.startedMs, { edits } = liveEditsOf(p);
  const show = () => {
    if (state.run?.startedMs !== startedMs) return;
    const held = state.runtime?.[p.id]?.startedMs === startedMs ? state.runtime[p.id].values : {};
    state.runtime = { ...state.runtime, [p.id]: { startedMs, values: { ...held, componentSettings: edits.settings() } } };
  };
  // Shown at once: a render before the app answers (a status or run event) keeps the new value, never the old one.
  const ticket = edits.begin(values.componentSettings);
  show();
  // The card's own redraws (a fold, an AI settings read) reuse its last model, which would put the old value back.
  redrawSettingsCard();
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

export async function applyAppRunSetting(p, id, value, slider) {
  const held = liveEditsOf(p, 'appSettings'), { edits, startedMs } = held;
  const active = () => projectRunning(p) && state.run.startedMs === startedMs;
  const show = () => {
    if (!active()) return;
    const values = runOverrides(p) ?? {};
    state.runtime = { ...state.runtime, [p.id]: { startedMs, values: { ...values, appSettings: edits.settings().app ?? {} } } };
  };
  const ticket = edits.begin({ app: { [id]: value } });
  show();
  if (!slider) renderDetail(true); // The slider already shows the edit; retain pointer capture and focus.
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
export function savedRunValues(p, kind) {
  const m = p.manifest ?? {};
  if (kind === 'rendering') return renderIntent(m);
  if (kind === 'headset') {
    const saved = m.headset ?? {};
    return { hands: saved.hands !== false, controllers: saved.controllers !== false, ...(saved.controllerModels !== undefined ? { controllerModels: saved.controllerModels } : {}), ...(saved.controllerRay !== undefined ? { controllerRay: saved.controllerRay } : {}), ...(saved.handRay !== undefined ? { handRay: saved.handRay } : {}), pointer: { ...saved.pointer } };
  }
  return { ...(m.cursor !== undefined ? { cursor: m.cursor } : {}), ...(typeof m.cursorScale === 'number' ? { cursorScale: m.cursorScale } : {}) };
}

export async function applyRunOverride(p, kind, changed) {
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
  show(kind === 'rendering' ? patchRenderIntent(p.manifest, base, changed, runOverrides(p)?.renderingBaseline)
    : kind === 'headset' ? { ...base, ...changed, ...(changed.pointer ? { pointer: { ...base.pointer, ...changed.pointer } } : {}) } : { ...base, ...changed });
  if (kind === 'headset' && !('hands' in changed || 'controllers' in changed)) redrawSettingsCard();
  else renderDetail(true);
  try {
    const send = () => api('PUT', `/api/projects/${encodeURIComponent(p.id)}/runtime-settings`, { run: startedMs, [kind]: changed });
    const writeKey = `${key}|${startedMs}`;
    // Each write of these carries a whole value (a render intent, Input's membership), so they go one after another: the last choice wins.
    const ordered = kind === 'rendering' || kind === 'headset';
    const request = ordered ? (runRenderWrites.get(writeKey) ?? Promise.resolve()).catch(() => {}).then(send) : send();
    if (ordered) runRenderWrites.set(writeKey, request);
    const result = await request.finally(() => { if (runRenderWrites.get(writeKey) === request) runRenderWrites.delete(writeKey); });
    if (runOverrideSeq.get(key) === seq && result?.[kind]) { show(result[kind]); if (kind === 'rendering') renderDetail(true); }
  } catch (error) {
    if (runOverrideSeq.get(key) !== seq) return;
    show(previous);
    toast({ id: `runtime-${kind}-${p.id}`, title: 'Not applied', message: error.message, tone: 'err' });
    if (selected()?.id === p.id && state.run?.startedMs === startedMs) renderSettingsRollback('cursorScale' in changed ? 'cursorScale' : changed.pointer && 'dotScale' in changed.pointer ? 'pointerDotScale' : undefined);
  }
}

export async function hydrateRunOverrides() {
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
    if (selected()?.id === projectId) renderDetail();
  } catch { hydratingRuns.delete(key); }
}

/** While an app runs, settings that only take effect on the next start are locked; live-capable ones stay editable. */
// The app's cursor (Cursor, Dot, Scale), Render settings and Sync render with tracking's steppers stay editable too: during
// a run they change that run only.
// So do its Debug layouts: a run's widgets and overlay follow them until it stops.
export const RENDER_FIELD = /^rendering\.(antialias|renderScale|quality|ambientOcclusion|upscale|upscaler|eyeWidth|foveation)$/;

const ENVIRONMENT_COLOR = 'environmentColor';
export const LIVE_RUN_PARAMS = new Set(['inputs', 'controllerModels', 'controllerRay', 'handRay']);

export const LIVE_SETTINGS = /^(?:componentSettings\.|debugLayouts$|cursor$|cursorDot$|cursorScale$|pointer(?:Controller|Mode|RayColor|DotMode|DotStyle|DotScale|DotColor)$|rendering\.(?:antialias|renderScale|quality|ambientOcclusion|upscale|upscaler|eyeWidth|foveation)$)/;

/**
 * Saved settings cannot change while the app runs. Locks them, including each dropdown's own button (a dropdown whose
 * value field is locked must not open: its choice would save without a value), and unlocks exactly what it locked
 * once the app stops, without waiting for a full re-render.
 */
export function lockSavedSettingsWhileRunning(p) {
  const running = !!p && projectRunning(p);
  const lock = (element, tooltipOwner) => {
    if (element.dataset.runLocked !== undefined) return;
    element.dataset.runLocked = element.disabled ? 'was-disabled' : '';
    element.disabled = true; tooltipOwner?.setAttribute('data-tooltip', 'Stop the app to change this');
  };
  const release = (element) => {
    if (element.dataset.runLocked === undefined) return;
    if (element.dataset.runLocked !== 'was-disabled') element.disabled = false;
    delete element.dataset.runLocked;
    element.closest('label, .field, .dropdown')?.removeAttribute('data-tooltip');
  };
  if (!running) {
    for (const element of document.querySelectorAll('[data-run-locked]')) release(element);
    return;
  }
  for (const input of document.querySelectorAll('#settings [name], #component-settings [name], #build-settings [name]')) {
    const dropdownButton = input.closest('.dropdown')?.querySelector('.dropdown-btn');
    // The Color swatch is a button of its own beside the hidden input, so it locks with it.
    const swatch = input.name === ENVIRONMENT_COLOR ? input.closest('form')?.querySelector(`[data-component-color="${ENVIRONMENT_COLOR}"]`) : null;
    // A setting the run takes live is released if an earlier pass locked it: a field is drawn before the run reports its
    // platform, so the first pass locks what the next one finds live.
    // Environment is live on Display for a Headset Run only; Build keeps it saved-only.
    if (LIVE_SETTINGS.test(input.name) || (input.name === ENVIRONMENT_COLOR && headsetRunning(p) && platformFlow.surface(p) === 'display') || (LIVE_RUN_PARAMS.has(input.dataset.runParam) && (input.dataset.runParam !== 'inputs' || headsetRunning(p))) || input.dataset.modeRun !== undefined || input.name.startsWith('appSettings.') || input.name.startsWith('ai-') || GOVERNOR_TUNING.some(setting => setting.key === input.name)) {
      release(input);
      if (dropdownButton) release(dropdownButton);
      if (swatch) release(swatch);
      continue;
    }
    const owner = input.closest('label, .field, .dropdown');
    lock(input, owner);
    if (dropdownButton) lock(dropdownButton, owner);
    if (swatch) lock(swatch, owner);
  }
  // The Platform tabs lock with no tooltip: the header's run controls already show that the app runs.
  for (const button of document.querySelectorAll('#detail [data-choice]')) lock(button, null);
}

export async function startProjectRun(p, clickedAt = Date.now(), attempt = null) {
  const clientSteps = [Date.now() - clickedAt]; // Run press and any platform save before this callback
  const startedAt = performance.now();
  await platformFlow.settled(p.id);
  clientSteps.push(Math.round(performance.now() - startedAt));
  const settingsAt = performance.now();
  const { platform } = await runSettings.ensure(p.id);
  clientSteps.push(Math.round(performance.now() - settingsAt));
  // The Run tab's own platform and values, whichever tab this is started from.
  const run = presentProject(p.served ?? p, 'display'), flat = flatMode(run);
  const mode = p.canDev && (!p.entryExists || devMode(run)) ? 'dev' : 'built';
  if (platform === 'browser' || platform === 'headset') {
    const launchAt = performance.now();
    return startManagedRun(p, mode, flat, async (current) => {
      const token = crypto.randomUUID();
      const headset = platform === 'headset';
      const steps = [...clientSteps, Math.round(performance.now() - launchAt)];
      const started = await withRunReceipt(p.id, receipt => assertPressLive(current) ?? api('POST', `${projectUrl(p.id)}/${headset ? 'headset-run' : 'preview'}`, { receipt, mode, token,
        ...(headset ? { connection: headsetConnection(), clickedAt, sentAt: Date.now(), clientSteps: steps } : {}) }), runSettings, headset ? steps : undefined);
      if (!current?.retired) sessionStorage.setItem(previewTokenKey(p), token);
      return started;
    }, { headset: platform === 'headset', attempt });
  }
  return startManagedRun(p, mode, flat, (current) => withRunReceipt(p.id, (receipt) => assertPressLive(current) ?? api('POST', `${projectUrl(p.id)}/run`, {
    receipt, mode,
    // From Build, the app shows the version Build shows for its own platform.
    ...(runPin(p.id)?.surface === 'build' ? { versionFrom: runPin(p.id).choice } : {}),
  })), { attempt });
}

/** Whether a project is built for a WebXR headset (manifest `target`; unset = the host). */
export const isHeadset = (m) => m?.target === 'webxr';

export const isPackagedHeadset = (m) => isHeadset(m) && !!m.platform;

export const headsetChoice = choice => choice?.startsWith('webxr:') && choice !== 'webxr:';

/**
 * A role selector: the providers the built host offers for the role (built-ins and plugins, from
 * `app-host --list-plugins`); the platform also lists the platforms a packager plugin packages for.
 * A name the project uses but the host lacks stays selectable (marked missing), so nothing is lost.
 */
// A dropdown's summary chips (the RUN values, the Hands readiness) stay on one line beside it, centred on it. When they do
// not all fit, as many as fit show whole, then a '…' chip whose tooltip (hover or keyboard focus) shows every label as the
// same chips, in order; if not even one fits, only '…'. Refitted whenever the line's width or a chip changes (zoom, resize, a hidden
// Settings tab shown again, a readiness label updated).
export const MORE_CHIP = 'status-chips-more';

export function fitChips(line) {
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

export function watchStatusFields(root) {
  // The Settings card is rendered anew each time: its earlier lines are gone.
  chipFitting.disconnect(); chipChanges.disconnect();
  for (const line of root.querySelectorAll('.status-chips')) {
    chipFitting.observe(line);
    for (const chip of line.querySelectorAll(':scope > .state')) chipFitting.observe(chip);
    chipChanges.observe(line, { subtree: true, characterData: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    fitChips(line);
  }
}

/** The app's Hands preset. Only a preset of the Hands list can be chosen: Custom values are saved as a preset first. */
export async function saveAppHandPreset(projectId, presetId, name = '') {
  return saveRunChoice(projectId, () => shownSettings(projectId).edit(projectId, (view) => runGroupValues(view.values, 'hands', { presetId })), { name });
}
