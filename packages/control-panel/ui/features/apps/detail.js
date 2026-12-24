// Apps page script: detail.
import { enhanceHelpText, enhanceSelects, setTabDot, installDropdowns, openColorPopover, installIcons, installNumberSteppers, installRanges, installTabs, installTooltips, mountPositionPicker, openFloating, renderField } from '../../design-system/design-system.js';
import { mountShortcutRecorder } from '../../shared/shortcut.js';
import { inReactRoot } from '../../shared/react-root.js';
import { installLogFollowing } from '../../design-system/enhancers/job-log.js';
import { LiveComponentEdits } from '../../shared/models/live-component-edits.js';
import { toast, closeToast } from '../../design-system/enhancers/toast.js';
import { patchRenderIntent, renderIntent } from '../../shared/models/render-settings.js';
import { GOVERNOR_TUNING } from '../../shared/models/frame-governor-tuning.js';
import { onControllerMappingsLoaded, setControllerMappingUsage } from '../hands/controller-mapping.js';
import { runGroupValues } from '../../shared/models/run-settings-state.js';
import { logicalInputNames } from '../../shared/models/provider-choice.js';
import { handPresetReadiness, handPresetBadge } from '../../shared/models/hand-preset-status.js';
import { PLATFORM_SLOT_MAPPING } from '../../shared/models/platform-declarations.js';
import { platformChoiceOf, platformChoices } from '../../shared/models/platform-choice.js';
import { sizePairedPlatformSlots } from '../../shared/models/platform-slot-width.js';
import { platformOrderSurface, platformSlotFor, platformSlotsAfterDrop, orderedPlatformChoices } from '../../shared/models/platform-order.js';
import { horizontalDropSlot, unchangedHorizontalDrop } from '../../design-system/enhancers/horizontal-drop.js';
import { bumpPackageVersion, nextPublicationVersion, versionFieldProblem } from '../../shared/models/package-version.js';
import { failureSummary } from '../../shared/job-lines.js';
import { ApiError } from '../../shared/panel-api-error.js';
import { ago } from '../../shared/panel-format.js';
import { mountReleaseMenu, showProjectTools } from './page-menus.tsx';
import { menuKeyboard } from '../shell/navigation.js';
import { defaultProjectSlug, hasProjectPublishers } from '../../shared/models/project-workflow.js';
import { handBuildReason } from '../../shared/models/hand-package-support.js';
import { packageEmbedded, packagePublicationReady } from '../../shared/models/package-embed.js';
import { RUN_SLOTS, applicableValues, buildChoice, buildPlatformOf, projectPortableValues, runPlatformOn, runPlatformSeed } from '../../shared/models/portable-run-adapter.js';
import { runPlatformChoice, surfacePlatformChoice } from '../../shared/models/platform-state.js';
import { emptySaveState, enqueueEdits, overlayManifest } from '../../shared/models/settings-save-state.js';
import { createPlatformAdapters } from '../../shared/models/platform-adapters.js';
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
import { renderHost } from './host-run.js';



// ---- project detail -----------------------------------------------------------------------

/** The package identity: the platform's section of `plugins` (null standalone). */
const identity = (m) => (m?.platform ? (m.plugins?.[m.platform] ?? null) : null);


/** Generate package IDs only when the packager declares a title-to-ID rule. */
export function syncPackageId(m, previous, packaging) {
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


export const selected = () => allProjects().find((p) => p.id === state.selected) ?? null;


/** Use JSON labels: monitor and plugin names can contain colons or separators. */
const optionLabel = (o, owner) => {
  const labels = owner?.dataset.labels ? JSON.parse(owner.dataset.labels) : null;
  return labels?.[o] ?? (!o ? (owner?.dataset.default || 'Default') : owner?.dataset.raw ? o : o[0].toUpperCase() + o.slice(1));
};


export function field(label, name, value, opts = {}) {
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
 * Run and Run with dev server. While this project runs, the button that started it turns into
 * Stop (no extra button); while another project runs, both wait.
 */
export const projectRunning = (p) => state.run?.projectId === p.id && state.run.phase !== 'idle';

/** Temporary settings of this project's current run (play-mode style), by kind, or null when it is not running. */
export const runOverrides = (p) => {
  const held = state.runtime?.[p.id];
  return projectRunning(p) && held && held.startedMs === state.run?.startedMs ? held.values : null;
};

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
function savedRunValues(p, kind) {
  const m = p.manifest ?? {};
  if (kind === 'rendering') return renderIntent(m);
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
  show(kind === 'rendering' ? patchRenderIntent(p.manifest, base, changed, runOverrides(p)?.renderingBaseline) : { ...base, ...changed });
  renderDetail(true);
  try {
    const send = () => api('PUT', `/api/projects/${encodeURIComponent(p.id)}/runtime-settings`, { run: startedMs, [kind]: changed });
    const writeKey = `${key}|${startedMs}`;
    const request = kind === 'rendering' ? (runRenderWrites.get(writeKey) ?? Promise.resolve()).catch(() => {}).then(send) : send();
    if (kind === 'rendering') runRenderWrites.set(writeKey, request);
    const result = await request.finally(() => { if (runRenderWrites.get(writeKey) === request) runRenderWrites.delete(writeKey); });
    if (runOverrideSeq.get(key) === seq && result?.[kind]) { show(result[kind]); if (kind === 'rendering') renderDetail(true); }
  } catch (error) {
    if (runOverrideSeq.get(key) !== seq) return;
    show(previous);
    toast({ id: `runtime-${kind}-${p.id}`, title: 'Not applied', message: error.message, tone: 'err' });
    if (selected()?.id === p.id && state.run?.startedMs === startedMs) renderSettingsRollback('cursorScale' in changed ? 'cursorScale' : undefined);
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
export const RENDER_FIELD = /^rendering\.(antialias|renderScale|quality|ambientOcclusion|upscale|upscaler|eyeWidth)$/;

const LIVE_SETTINGS = /^(?:componentSettings\.|debugLayouts$|cursor$|cursorDot$|cursorScale$|rendering\.(?:antialias|renderScale|quality|ambientOcclusion|upscale|upscaler|eyeWidth)$)/;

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
    if (LIVE_SETTINGS.test(input.name) || input.name.startsWith('appSettings.') || GOVERNOR_TUNING.some(setting => setting.key === input.name)) continue;
    const owner = input.closest('label, .field, .dropdown');
    lock(input, owner);
    const dropdownButton = input.closest('.dropdown')?.querySelector('.dropdown-btn');
    if (dropdownButton) lock(dropdownButton, owner);
  }
  for (const button of document.querySelectorAll('#detail [data-choice]')) { lock(button, null); button.title = 'Stop the app to change this'; }
}


export async function startProjectRun(p) {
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
    receipt, mode,
    // From Build, the app shows the version Build shows for its own platform.
    ...(runPin(p.id)?.surface === 'build' ? { versionFrom: runPin(p.id).choice } : {}),
  })));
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
const MORE_CHIP = 'status-chips-more';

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

export async function selectControllerSchema(p, id) {
  const input = document.querySelector(`[data-controller-settings="${CSS.escape(p.id)}"] [name="controllerMapping"]`);
  if (!input || input.value === id) return;
  input.value = id;
  const form = new FormData();
  form.set('controllerMapping', id);
  await saveSettings(p, form, 'controllerMapping');
}

/** The app's Hands preset. Only a preset of the Hands list can be chosen: Custom values are saved as a preset first. */
export async function saveAppHandPreset(projectId, presetId, name = '') {
  return saveRunChoice(projectId, () => shownSettings(projectId).edit(projectId, (view) => runGroupValues(view.values, 'hands', { presetId })), { name });
}

/**
 * The Debug page's Overlay settings in a dialog: shared by every app, saved as they are chosen and shown at once by a
 * running app. The widgets stay on the Debug page, where they are arranged into presets.
 */
async function openDebugOverlaySettings() {
  const dialog = document.createElement('dialog');
  dialog.className = 'xrb-dialog debug-overlay-dialog';
  dialog.setAttribute('aria-labelledby', 'debug-overlay-dialog-title');
  drawDebugOverlayFrame(dialog, { icon: state.managedPlugins?.find((p) => p.id === 'bundled:debug') ?? { glyph: '〽️' } });
  document.body.append(dialog);
  installIcons(dialog);
  dialog.tabIndex = -1; dialog.showModal(); dialog.focus();
  let settings = null;
  const stopSelects = enhanceSelects(dialog);
  const close = () => { settings?.dispose(); stopSelects(); dialog.remove(); };
  dialog.querySelector('.xrb-dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', close, { once: true });
  const notify = (message, tone = 'warn') => toast({ id: 'debug-overlay-dialog', title: 'Debug', message, tone, timeoutMs: tone === 'warn' ? 8000 : 4000 });
  try {
    const status = await fetch('/api/debug', { cache: 'no-store' }).then((response) => response.json());
    if (!status.available) throw new Error(status.reason || 'The Debug plugin is unavailable.');
    if (!document.querySelector('link[data-debug-css]')) {
      const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = status.style; link.dataset.debugCss = ''; document.head.append(link);
    }
    const { mountOverlaySettings } = await import(status.board);
    if (!dialog.isConnected) return;
    const mounted = await mountOverlaySettings(dialog.querySelector('#debug-overlay-dialog-root'), { notify, shortcutRecorder: mountShortcutRecorder, positionPicker: mountPositionPicker });
    if (dialog.isConnected) settings = mounted; else mounted.dispose();
    dialog.querySelector('.debug-overlay-body')?.classList.remove('is-loading');
  } catch (error) {
    notify(`Could not show the overlay settings: ${error.message}`);
    if (dialog.open) dialog.close();
  }
}

async function openHandsAdjust(presetId, presetName) {
  // The same rule as the Hands page: an edit here never changes a saved preset. The first one copies the app's preset
  // into Custom values, shown here; the app uses them once Save preset… in this dialog's presets menu made them a preset.
  const projectId = selected()?.id;
  if (!document.querySelector('link[data-hands-css]')) {
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = '/features/hands/hands.css'; link.dataset.handsCss = ''; document.head.append(link);
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'xrb-dialog hands-adjust-dialog';
  dialog.setAttribute('aria-labelledby', 'hands-adjust-title');
  drawHandsAdjustFrame(dialog, { icon: state.managedPlugins?.find((p) => p.id === 'bundled:input-hands') ?? { glyph: '👋' }, presetLabel: presetId === 'default' ? 'Custom' : presetName });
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
  const [{ mountHandAdjustments }, { handsRuntimeRequests, movedPreset }, { mountHandLayers, LAYER_COLORS, layerColorKey }, { applyTabOrder }] = await Promise.all([import('../hands/hands-adjustments.js'), import('../hands/hands-runtime-target.js'), import('../hands/hands-layers.js'), import('../../design-system/enhancers/tab-reorder.js')]);
  const moved = movedPreset();
  const send = async (method, body, endpoint) => {
    if (method !== 'GET' && document.xrbPanelRestarting) throw new Error('The panel is restarting');
    // `x-xrb-preset-app`: an edit here lands in this app's own Custom values, never in a saved preset, another app's
    // values or the workspace's Custom values.
    const sent = moved.request(endpoint, body), started = moved.epoch();
    const response = await fetch(sent.endpoint, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json', 'x-xrb-preset-edit': 'custom', 'x-xrb-preset-app': encodeURIComponent(projectId) }, body: JSON.stringify(sent.body) } : {}) });
    const data = await response.json(); if (!response.ok) { const error = new Error(data.error ?? 'Hands request failed'); error.status = response.status; throw error; }
    // The server moved this edit to the app's own Custom values: every tab of this dialog reloads them.
    if (method !== 'GET' && !sent.redirected && typeof data?.presetId === 'string' && data.presetId !== presetId && !projectRunning(selected())) { const custom = data.presetId, token = moved.epoch(); if (moved.note(body?.presetId ?? presetId, custom, started)) queueMicrotask(() => void followCustom(custom, token)); }
    return moved.answer(data, sent.redirected);
  };
  const request = handsRuntimeRequests(send);
  // While its app runs, the running copy (the runtime target) is edited; otherwise the app's own preset.
  const load = id => id ? send('GET', null, `/api/hands?presetId=${encodeURIComponent(id)}`) : projectRunning(selected()) ? request('GET', null, '/api/hands') : send('GET', null, `/api/hands?presetId=${encodeURIComponent(presetId)}`);
  let queue = Promise.resolve();
  if (!dialog.isConnected) return;
  // Choosing a preset runs in the write queue, after any save already started, so its reads and refresh are the last thing the editors
  // adopt. From the choice until then the layer editors take no new edit: one made now would capture the old preset.
  // The choice starts at the row's click (`choosing`), not once the presets menu's list read still out has answered.
  let switching = 0, choosing = null;
  const holdEdits = () => {
    switching += 1; document.xrbHandsSwitching = true;
    let held = true;
    return () => { if (!held) return; held = false; if (--switching === 0) document.xrbHandsSwitching = false; };
  };
  function usePreset(id, name, options) {
    const release = holdEdits(); choosing?.(); choosing = null;
    const run = async () => { try { await applyPreset(id, name, options); } finally { release(); } };
    return queue = queue.then(run, run);
  }
  async function applyPreset(id, name, { save = true } = {}) {
    // The dialog shows the chosen values at once; the app's choice saves alongside.
    const saving = save ? saveAppHandPreset(projectId, id) : null;
    presetId = id; if (save) moved.clear();
    dialog.querySelector('[data-hands-adjust-preset]').textContent = id === 'default' ? 'Custom' : name ?? presetName;
    const [adjust, layer, filters] = await Promise.all([load(id), meshLoad(id), correctionLoad(id)]);
    editor?.refresh(adjust, { discard: true }); mesh?.mesh.refresh?.(layer, { discard: true }); mesh?.correction.refresh?.(filters, { discard: true }); mesh?.constraints?.refresh?.(filters, { discard: true });
    presetsMenu?.refresh();
    await saving;
  }
  async function followCustom(custom, token) {
    if (following || !dialog.isConnected) return;
    following = true;
    try { const follow = async () => { if (moved.epoch() === token) await applyPreset(custom, 'Custom', { save: false }); }; await (queue = queue.then(follow, follow)); } catch (error) { report(error); } finally { following = false; }
  }
  editor = mountHandAdjustments(dialog.querySelector('#hands-adjust-root'), {
    load,
    serialize: operation => (queue = queue.then(operation, operation)),
    apply: body => send('POST', body, '/api/hands/apply'),
  });
  // Layers: the Hands module's Layers tab as a third tab (same picker, cards, settings; saved and delivered the same way).
  // The tab keeps its `mesh` key, so a saved tab order still applies.
  const root = dialog.querySelector('#hands-adjust-root'), tabs = root.previousElementSibling?.querySelector('[role="tablist"]');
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
  panel.append(Object.assign(document.createElement('div'), { className: 'hands-adjust-mesh xrb-stack' }));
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
  { const { mountPresetMenu } = await import('../shell/preset-menu.js');
    const presetApi = (method = 'GET', suffix = '', body) => send(method, body, `/api/hands/presets${suffix}`);
    const listed = async () => { const data = await presetApi(); return { presets: data.presets.filter((item) => item.id !== 'default'), revision: data.revision, selected: presetId }; };
    const slot = dialog.querySelector('.hands-adjust-presets');
    presetsMenu = mountPresetMenu(slot, { classPrefix: 'hands', confirmDelete: true, onError: report, load: listed, waitForInitialLoad: true,
      onChoose: () => (choosing = holdEdits()),
      disabledReason: () => projectRunning(selected()) ? 'Locked while the app runs' : null,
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
      reset: async () => { if (document.xrbPanelRestarting) return; await Promise.all([editor, mesh?.mesh].filter((item) => item?.presetReady).map((item) => item.applyPreset(item.presetDefaults()))); },
    });
  }
  // Each skeleton layer's colour is the Hands view's own preference, kept per browser as on the Hands page; the swatch sits in its card's header.
  for (const [slot, rootId] of [['smoothing', 'hands-correction-root'], ['constraints', 'hands-constraints-root']]) {
    const layerSwatch = panel.querySelector(`#${rootId} [data-corrective-swatch]`);
    if (!layerSwatch) continue;
    let color = LAYER_COLORS[slot];
    try { color = localStorage.getItem(layerColorKey(slot)) || color; } catch { /* storage unavailable */ }
    const paint = () => { layerSwatch.style.backgroundColor = color; };
    paint();
    layerSwatch.addEventListener('click', () => openColorPopover(layerSwatch, { value: color,
      onInput: next => { color = next; paint(); },
      onClose: next => { color = next; paint(); try { localStorage.setItem(layerColorKey(slot), next); } catch { /* storage unavailable */ } } }));
  }
  // The layer card's colour and brightness are the preset's mesh appearance: edit them through the adjustments form.
  const linearHex = rgb => '#' + rgb.map(v => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, '0')).join('');
  let meshColor = linearHex(appearance.meshColorLinear ?? [.807, .473, .305]), meshLight = appearance.meshBrightness ?? 1;
  const swatch = panel.querySelector('#hands-mesh-color'), number = panel.querySelector('#hands-mesh-brightness'), range = panel.querySelector('#hands-mesh-brightness-range');
  const field = key => root.querySelector(`[data-field="appearance.${key}"]`);
  const commitMesh = commit => {
    if (document.xrbPanelRestarting) return;
    const colorField = field('meshColorLinear'), lightField = field('meshBrightness'); if (!colorField || !lightField) return;
    colorField.value = meshColor; lightField.value = String(meshLight);
    for (const f of [colorField, lightField]) { f.dispatchEvent(new Event('input', { bubbles: true })); if (commit) f.dispatchEvent(new Event('change', { bubbles: true })); }
  };
  const show = () => { if (swatch) swatch.style.backgroundColor = meshColor; if (number) number.value = String(meshLight); if (range) range.value = String(meshLight); };
  const light = (value, commit) => { if (document.xrbPanelRestarting) { show(); return; } const next = Number.parseFloat(value); if (!Number.isFinite(next)) return; meshLight = Math.min(2, Math.max(0, next)); show(); commitMesh(commit); };
  range?.addEventListener('input', () => light(range.value, false)); range?.addEventListener('change', () => light(range.value, true));
  number?.addEventListener('input', () => light(number.value, false)); number?.addEventListener('change', () => light(number.value, true));
  swatch?.addEventListener('click', () => {
    // The popover keeps the colour typed during a reload; once the panel is back, closing must not save it unless a fresh colour was chosen since.
    let discarded = false;
    openColorPopover(swatch, { value: meshColor, paused: () => !!document.xrbPanelRestarting,
      onInput: color => { discarded = !!document.xrbPanelRestarting; if (discarded) return; meshColor = color; show(); commitMesh(false); },
      onClose: color => { if (discarded || document.xrbPanelRestarting) return; meshColor = color; show(); commitMesh(true); } });
  });
  installNumberSteppers(panel); show();
  // Display tab: the same Display row as the Hands page (skeleton by provider name, mesh by layer name). While the app
  // runs it switches what the app draws; otherwise it is the Hands view preference shared with the Hands page.
  const appearancePanel = root.querySelector('[id$="-panel-appearance"]');
  if (appearancePanel) {
    const field = document.createElement('div'); field.className = 'xrb-field-label';
    // The tab is named Display.
    const toggles = Object.assign(document.createElement('div'), { className: 'hands-display-toggles' });
    toggles.setAttribute('role', 'group'); toggles.setAttribute('aria-label', 'Display'); toggles.dataset.handsAdjustDisplay = '';
    field.append(toggles);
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


const appInputs = m => logicalInputNames(m.inputs ?? ['mouse', 'keyboard', ...(m.input && m.input !== 'none' ? [m.input] : [])]);

export function currentHandPresetBadge(id, projectId) {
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

export function syncHandPresetBadges(id) {
  // The Settings card draws its own badge from the model: it is drawn again, never edited in place under React.
  refreshSettings();
  for (const badge of document.querySelectorAll('[data-hands-preset-status]')) {
    if (inReactRoot(badge)) continue;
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
export function refreshHandPresetStatus(id) {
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


/** The Hands preset whose facts Settings shows: the app's own while it exists, else the first named one, else Default. */
function appHandPresetId(p, m) {
  const presets = (p.handPresets ?? []).filter(preset => preset.id !== 'default');
  return presets.some(preset => preset.id === m.handPreset) ? m.handPreset : presets[0]?.id ?? 'default';
}

/** Whether Hand input runs on the app's platform: the server's shared per-platform answer for the app's preset. */
function appHandAvailability(p, m) {
  const platform = isHeadset(m) ? 'webxr' : 'native';
  const answer = pluginsView()?.handAvailability?.[appHandPresetId(p, m)]?.[platform];
  return { platform, available: !!answer?.available, mismatch: !!answer?.mismatch, reason: answer?.reason ?? '' };
}


/**
 * Whether Hands is an input of the app's platform at all: not where the preset's hands do not run on it (Browser with a
 * native-only preset). A preset that only needs setting up (a provider to choose) keeps its section, where that is done.
 * Until the plugins answer, the last known answer decides, so the section does not show and then vanish on reload.
 */
export const handsRunOnPlatform = (p, m) => !pluginsView() || !appHandAvailability(p, m).mismatch;

/** Hands is offered only where it runs: elsewhere it is not listed at all, and a saved choice stays for the platform that runs it. */
export const handsOffered = (p, m) => !pluginsView() || appHandAvailability(p, m).available;

/** The inputs the platform's Input field shows: a saved Hands choice the platform cannot run is not one of them. */
const offeredInputs = (p, m) => { const offered = handsOffered(p, m); return appInputs(m).filter(v => offered || v !== 'hand'); };

const platformSlotMapping = () => pluginsView()?.platformSlotMapping ?? PLATFORM_SLOT_MAPPING;

export function syncPlatformSlotWidths() {
  const p = selected(), group = document.querySelector('#settings .platform-options');
  if (!p?.manifest || !group) return;
  const labels = Object.assign({}, ...['display', 'build'].map(surface => platformChoices(p.manifest, pluginsView(), surface).labels));
  sizePairedPlatformSlots(group, platformSlotMapping(), Object.fromEntries(Object.entries(labels).map(([id, label]) => [id, String(label).replace(/ \(unavailable\)$/, '')])));
}

/** The saved platform order changed: the card is drawn again in it, and a focused tab keeps its focus. */
function syncPlatformOrder() {
  const focused = document.activeElement;
  refreshWorkflow();
  if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

/** Native platform drag visuals, shared horizontal geometry, and an immediate anywhere drop. */
export function wirePlatformDrag(group) {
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
  // Delegated: the card may add or make again the buttons while it stays drawn.
  group.addEventListener('dragstart', event => {
      const button = event.target.closest?.('button[data-choice]');
      if (!button) return;
      dragSurface = platformOrderSurface(projectSurface(selected()));
      if (!platformSlotFor(button.dataset.choice, dragSurface, platformSlotMapping())) { event.preventDefault(); dragSurface = null; return; }
      dragged = button;
      event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', button.dataset.choice);
      requestAnimationFrame(() => { if (dragged === button) button.classList.add('dragging'); });
      document.addEventListener('dragenter', enter, true); document.addEventListener('dragover', over, true);
      document.addEventListener('drop', drop, true); document.addEventListener('dragend', end, true);
      document.addEventListener('keydown', cancel, true); window.addEventListener('blur', end);
    });
  group.addEventListener('dragend', end);
}


/** Platform choices in the workspace's saved tab order (xrb-panel.json); new ones keep their place after them. */
function orderedPlatforms(options, surface) {
  return orderedPlatformChoices(options, state.layout, surface, platformSlotMapping());
}


/** A dropdown of the Build and Publish forms as the model the React card draws. */
function dropdownModel(label, name, value, opts) {
  const locked = !!(opts.disabled || opts.readonly);
  return {
    label, name, value: value ?? '', options: opts.options, labels: { ...opts.labels, ...opts.optionLabels }, raw: !!opts.raw,
    defaultLabel: opts.defaultLabel ?? '', marks: opts.marks, details: opts.optionDetails, disabled: !!opts.disabled,
    error: locked ? null : state.fieldErrors[name] ?? null, busy: busyFields.has(name),
  };
}

/** A text field of the Build and Publish forms as the model the React card draws. */
function textModel(label, name, value, opts = {}) {
  const locked = !!(opts.disabled || opts.readonly);
  return {
    label, name, value: value ?? '', className: opts.className, disabled: !!opts.disabled, readOnly: !!opts.readonly, title: opts.title || undefined,
    error: locked ? null : state.fieldErrors[name] ?? null, autoComplete: opts.autocomplete, busy: busyFields.has(name),
  };
}


export function platformModel(m, surface) {
  const { options: choices, labels, selected, warning } = platformChoices(m, pluginsView(), surface);
  // An unavailable chosen platform stays in place as a disabled tab (its reason is the tooltip), never a separate message.
  const unavailable = warning && !choices.includes(selected) ? selected : null;
  const options = orderedPlatforms(unavailable ? [...choices, selected] : choices, surface);
  const tabLabel = (value) => String(labels[value] ?? value).replace(/ \(unavailable\)$/, '');
  return { selected, options: options.map((value) => ({ value, label: tabLabel(value) })), warning: warning || null };
}


/** The identity fields the platform's packager declares (version excepted: it sits next to Build package). */
export function identityModels(p, titleOnly = false) {
  const pk = p.packaging, m = p.manifest;
  if (!pk?.available) return [];
  const id = m.plugins?.[pk.platform] ?? {};
  return pk.fields.filter((f) => f.kind !== 'version' && (f.key === 'title') === titleOnly && !f.hidden).map((f) => {
    const fixed = !!(f.fixed && id.lastPackaged);
    const label = f.key === 'title' ? 'Package title' : f.label;
    // The saved package title, as packaging uses it; the app name until one is set.
    return textModel(label, `plugins.${pk.platform}.${f.key}`, f.key === 'title' ? (id.title || m.name) : (id[f.key] ?? ''), {
      readonly: fixed, title: fixed ? `${label} is fixed after the first package` : (f.hint ?? ''),
    });
  });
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


export const publicationKey = (projectId, publisher) => `${projectId}\n${publisher}`;

export function activePublicationJob(projectId) {
  return [...state.jobs.values()].filter((job) => job.kind === 'publication' && job.projectId === projectId
    && (job.state === 'queued' || job.state === 'running'))
    .sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running') || a.id - b.id)[0] ?? null;
}

export function effectivePublicationStatus(p, publisher, status) {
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
export async function freshProject(p) {
  while (settingsWriter.entry(p.id)?.running) await settingsWriter.entry(p.id).running;
  await api('POST', `${projectUrl(p.id)}/publication-refresh`, {}).catch(() => {});
  await loadProjects();
  return allProjects().find((project) => project.id === p.id) ?? p;
}

export async function publishFromPage(p, operation) {
  if (state.preparingPublication.has(p.id)) return;
  const form = $('#build-settings'), typed = form?.querySelector('[name="publication.version"]')?.value.trim() ?? '';
  const draft = !p.manifest.publication?.publisher && form ? new FormData(form) : null;
  // The click answers at once: the button spins and stays disabled until the question opens or the attempt ends.
  state.preparingPublication.add(p.id);
  renderDetail(true);
  let current;
  try {
    if (draft) await saveSettings(p, draft, 'publication.publisher');
    current = await freshProject(p);
  } finally { state.preparingPublication.delete(p.id); renderDetail(true); }
  // A restored tab only previews the default. Do not send a publish request unless the server saved that destination.
  if (draft && (current.manifest.publication?.publisher !== draft.get('publication.publisher')
    || !(current.publicationStandalone ?? current.publication)?.available)) return;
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

export const releaseLabel = (release) => release?.version ?? 'Legacy (unversioned)';

export const releasesOf = (p) => { const info = p.publicationStandalone ?? p.publication; return info?.releases?.supported ? info.releases : null; };


/**
 * Release history as shown: a verified job result marks the live release until the publisher's catalog
 * converges. Only the publisher's catalog can clear it; local intent never labels a release Live.
 */
export function effectiveReleases(p, publisher, releases) {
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
export function setPublicationJobView(projectId, jobId, publication, status, target = publication?.publisher) {
  const earlier = state.publicationJobViews.get(projectId);
  const releaseId = earlier && (earlier.jobId === jobId || earlier.jobId === null) ? earlier.releaseId ?? null : null;
  state.publicationJobViews.set(projectId, { jobId, publication: structuredClone(publication), status, releaseId, target });
}

/**
 * What a running publication job shows: the form keeps the app's own publication, and the job works on its target
 * publisher, which for an unpublish from a Live row may be another one than the form selects.
 */
export function publicationJobTarget(job, manifestPublication) {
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

export function reportPublicationFailure(job) {
  const title = PUBLICATION_FAILURE_TITLES[job?.operation];
  if (!title || reportedPublicationFailures.has(job.id)) return;
  reportedPublicationFailures.add(job.id);
  toast({ id: `publication-failure-${job.projectId}`, title, message: failureSummary(job.error, 'See the job output in Logs.'), tone: 'err' });
}


export async function startPublicationJob(p, operation, body) {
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
    if (operation === 'publish' || operation === 'update') state.publishRetryOperation = operation;
    if ((operation === 'publish' || operation === 'update') && !$('#job-progress').open) showProgressDialog('publish', job);
    else if ($('#job-progress').open && progressKind === 'publish' && state.progressJobId === null) { state.progressJobId = job.id; renderProgressDialog(); }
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


export function finishPublicationJob(job) {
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
  state.publicationOverrides.set(key, override);
  const result = job.result && typeof job.result === 'object' ? job.result : null;
  const releaseOverride = releasesOf(p) ? {
    liveReleaseId: published && typeof result?.releaseId === 'string' ? result.releaseId : null,
    release: published && typeof result?.releaseId === 'string' ? { releaseId: result.releaseId, version: result.version ?? null, digest: '', createdMs: Date.now() } : null,
    expiresMs: Date.now() + 5000,
  } : null;
  if (releaseOverride) state.releaseOverrides.set(key, releaseOverride);
  renderProjects();
  if (selected()?.id === p.id) renderDetail(true);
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
 * Null when the app is published nowhere, as Builds is hidden when there is no build.
 */
export function liveRows(p) {
  const destinations = publishedDestinations(p);
  if (!destinations.length) return null;
  const selected = p.manifest?.publication?.publisher ?? '';
  const catalog = effectiveReleases(p, selected, releasesOf(p));
  const selectedLive = catalog?.liveReleaseId ? catalog.releases.find((release) => release.releaseId === catalog.liveReleaseId) ?? null : null;
  // An unpublish started from a row: that row is busy (its button disabled, the spinner after it) until it resolves.
  const job = activePublicationJob(p.id), view = state.publicationJobViews.get(p.id);
  const unpublishing = job?.operation === 'unpublish' ? view?.target ?? publicationJobTarget(job, p.manifest?.publication).target ?? selected : null;
  const locked = !!job || state.savingPublication.has(p.id);
  return destinations.map(({ name, label, url, reachable, error }) => {
    const destination = p.publicationDestinations?.[name];
    // The selected publisher's version follows its release list as the form shows it; another one's comes with its status.
    const version = name === selected && selectedLive ? selectedLive.version : destination?.liveVersion ?? null;
    const publishedMs = (destination?.status ?? (name === selected ? p.publication?.status : null))?.publishedMs;
    const reason = error ?? 'The published app is not reachable';
    // The row's edge bar alone says whether it is served: green, or the warning tone with the reason as the row's tooltip
    // (and on its address, for the keyboard). The address shows without its scheme; the full URL is in its link and tooltip.
    return {
      publisher: name, label, url, host: url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, ''), tone: reachable ? 'ok' : 'warn',
      tooltip: reachable ? '' : `Not served right now. ${reason}`,
      linkTooltip: reachable ? url : `${url}\nNot served right now. ${reason}`,
      tail: itemTitle(version, publishedMs ? ago(publishedMs) : ''), busy: unpublishing === name, locked,
    };
  });
}


/**
 * A retained version's own menu, from the Live version field or an entry of its open list: Open… (its archive in a
 * new tab) and Delete (after confirmation; not the live or the requested version, nor while a publication job runs).
 */
let releaseMenuTarget = null;

export function openReleaseMenu(p, releaseId, at, focusBack = null, fromKeyboard = false) {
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

/** An entry of the open Live version list has its version's menu too: right-click, or the context-menu key or Shift+F10. */
function liveListEntry(target) {
  const option = target?.closest?.('.dropdown-list [role="option"]'), select = $('#build-settings [name="publication.live"]');
  if (!option || !select || select.closest('.dropdown')?.querySelector('.dropdown-btn')?.getAttribute('aria-expanded') !== 'true') return null;
  // The field is the shared input-backed dropdown: an entry's index is its place in the owner's data-options.
  return { option, releaseId: (select.closest('.dropdown')?.dataset.options ?? '').split('|')[Number(option.dataset.i)] ?? '' };
}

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


export async function startSourceExport(p) {
  const pending = settingsWriter.entry(p.id);
  await pending?.running;
  if (pending?.error) throw pending.error;
  // Export packages what RUN shows, as Build does.
  const job = await withRunReceipt(p.id, (receipt) => api('POST', `${projectUrl(p.id)}/export-source`, { receipt }), buildSettings);
  showProgressDialog('source', job);
}


function projectFolderAction(p) {
  const surface = p.manifest ? projectSurface(p) : 'display';
  if (surface === 'publish') return null;
  return surface === 'build' && p.packaging?.available
    ? { id: 'out-path', label: 'Open package folder…', open: () => api('POST', '/api/packages/open-folder', { channel: p.packaging.channel }) }
    : { id: 'open-dir', label: 'Open project folder…', open: () => api('POST', `${projectUrl(p.id)}/open-folder`) };
}

/** The tools menu stays open across a redraw: it is anchored to the button again, which React keeps in place. */
export function reanchorProjectTools() {
  const button = $('#project-tools'), menu = $('#project-tools-menu');
  if (button && !menu.hidden) { openFloating(menu, { anchor: button, align: 'end', focus: false }); button.setAttribute('aria-expanded', 'true'); }
}

export function openProjectTools(button, p) {
  const menu = $('#project-tools-menu');
  if (!menu.hidden) return closeMenu();
  closeMenu();
  const busy = !!state.run && state.run.phase !== 'idle' || [...state.jobs.values()].some(job => ['running', 'queued'].includes(job.state));
  menu.dataset.project = p.id;
  const folder = projectFolderAction(p);
  showProjectTools(menu, { folder: folder ? { id: folder.id, label: folder.label } : null, hasManifest: !!p.manifest,
    disabled: busy || p.manifest?.kind !== 'app', bundled: p.origin === 'bundled',
    manifestUrl: p.manifest && p.origin !== 'bundled' ? vscodeLink(`${p.dir}/${p.manifestFile ?? 'app.json'}`) : '',
    onChoose: action(async (act, element) => {
      closeMenu();
      if (act === 'folder' && folder) await openWithStatus(element, folder.open, { silent: true });
      if (act === 'export') await startSourceExport(p);
      if (act === 'manifest' && p.origin === 'bundled') await api('POST', `${projectUrl(p.id)}/open-manifest`);
    }),
  });
  openFloating(menu, { anchor: button, align: 'end' });
  button.setAttribute('aria-expanded', 'true');
}


/** The Publish tab: its fields and its action, as the model the React card draws. Null for anything but an app. */
export function publicationModel(p) {
  // Publication is a WebXR deployment workflow, independent of the package target selected above.
  if (p.manifest?.kind !== 'app') return null;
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
  const defaultPublisher = pub.publisher ? null : info.publishers[0];
  const selectedPublisher = pub.publisher || defaultPublisher?.name || '';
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
  const hasBuild = p.manifest.scripts?.build || p.entryExists;
  // The server availability describes the saved choice. An unsaved default can be checked against the listed destination.
  const canPublishDefault = defaultPublisher?.configured === true && hasBuild;
  const canPublish = !!selectedPublisher && info.available ? hasBuild : canPublishDefault;
  const retainedVersions = catalog?.releases.map((release) => release.version) ?? [];
  const nextVersion = versioned ? nextPublicationVersion(pub.versions?.[selectedPublisher], retainedVersions) : '';
  const versionValid = !versioned || !!bumpPackageVersion(nextVersion, 'patch');
  const locked = pending || checking || savingDestination;
  const actionEnabled = !savingDestination && !checking && (actionName === 'publish' || actionName === 'update' ? canPublish && versionValid : !!selectedPublisher && info.available);
  // The button keeps its name while the publisher is checked: disabled, with the spinner after it saying Checking…
  const preparing = state.preparingPublication.has(p.id);
  const primaryBusy = preparing || checking || busyOperation === 'publish' || busyOperation === 'update';
  const actionButton = { id: `act-${actionName}`, label: ACTION_LABELS[actionName], disabled: !(!pending && !preparing && actionEnabled), busy: primaryBusy };
  // A running publication shows only as the disabled button and the status bar's spinner label, never a spinner here.
  const spinner = checking ? 'Checking…' : preparing ? 'Preparing…' : null;
  // A status problem is a state of the publisher, not a failed action: a calm note saying why and what to do. A failed
  // publish, activation or deletion is reported by its own job (its dialog), never here, so it never outlives that attempt.
  const statusTitle = status?.state === 'unavailable' ? 'Publisher unavailable' : status?.state === 'failed' ? 'Not served right now' : 'Publisher status';
  const failure = status?.error && !pending ? { tone: 'error', title: statusTitle, message: status.error, status: true } : null;
  const selectedItem = info.publishers.find((item) => item.name === selectedPublisher);
  const configure = selectedItem?.configured === false ? { tone: 'warn', title: 'Publisher not configured', message: selectedItem.configurationProblem ?? info.reason ?? 'This publisher is not configured',
    configureHref: selectedItem.settingsModule ? `/settings/?module=${encodeURIComponent(selectedItem.settingsModule)}` : null } : null;
  const selectedSlug = published && typeof status?.deployedSlug === 'string'
    ? status.deployedSlug
    : typeof pub.slug === 'string' ? pub.slug : defaultProjectSlug(p.id);
  // Next version is a draft: editing it (or Patch/Minor/Major from its context menu) deploys nothing. Live version
  // comes only from verified status. Publish/Update sits below the fields.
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
  const inspectAction = inspected && (!pending || jobRelease) ? { id: 'act-make-live', label: 'Activate', disabled: locked || !info.available, busy: busyOperation === 'activate' } : null;
  const versions = versioned ? {
    live: retained.length
      // While nothing is live, "Not live" stays a permanent first entry so an inspection can be ended again.
      ? { select: dropdownModel('Live version', 'publication.live', inspected?.releaseId ?? live?.releaseId ?? '', { options: [...(published ? [] : ['']), ...retained.map((release) => release.releaseId)],
        optionLabels: Object.fromEntries(retained.map((release) => [release.releaseId, releaseLabel(release)])),
        optionDetails: Object.fromEntries(retained.map((release) => [release.releaseId, ago(release.createdMs)])),
        marks: releaseMarks, raw: true, defaultLabel: liveLabel, disabled: locked || !info.available }) }
      : { text: liveLabel },
    next: textModel('Next version', 'publication.version', nextVersion, { autocomplete: 'off', className: 'version', disabled: locked || !!inspected }),
  } : null;
  return {
    // The action row holds Publish/Update, or Activate while a retained release is inspected.
    action: { button: inspectAction ?? actionButton, spinner },
    publication: {
      publisher: dropdownModel('Publisher', 'publication.publisher', selectedPublisher, { options: publisherNames, optionLabels: publisherLabels, marks: publisherMarks, defaultLabel: 'No publishers installed', raw: true, disabled: pending || checking || !publisherNames.length }),
      slug: textModel('App slug', 'publication.slug', selectedSlug, { autocomplete: 'off', disabled: pending || checking || !publisherNames.length, readonly: published }),
      versions, result: configure ?? failure, historyError: releases?.error ?? null,
    },
  };
}


export const setupKey = (p) => `${p.id}\n${p.packaging.platform}`;

export async function refreshPackageSetup(p) {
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

export function packageSetupStatus(p) {
  if (!p.packaging?.setupSupported) return { state: 'ready' };
  if (platformFlow.saving(p.id)) return { state: 'checking' };
  const key = setupKey(p);
  if (!state.packageSetup.has(key)) void refreshPackageSetup(p).catch(report);
  return state.packageSetup.get(key);
}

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
export async function openWithStatus(button, request, { silent = false } = {}) {
  if (silent) return request();
  const pressed = performance.now();
  showActionStatus(button, 'Opening');
  try { await request(); showActionStatus(button, 'Opening', true, Math.max(1, OPENING_HOLD_MS - (performance.now() - pressed))); }
  catch (error) { showActionStatus(button, 'Could not open', false, 2500); throw error; }
}

/** This app's package build is queued or running (Build stays disabled until it ends). */
const PUBLICATION_NEEDED = 'Publish the app first, or check Embedded to include it in the package.';

const packageBuildActive = (projectId) => [...state.jobs.values()].some((j) => j.kind === 'package' && j.projectId === projectId && (j.state === 'queued' || j.state === 'running'));

/**
 * The Build tab's action row and the lines under the package fields, through the packager plugin of the project's
 * platform. Without one (no plugin for the platform, or a standalone app) there is no package action.
 */
export function packageModel(p) {
  const pk = p.packaging, none = { action: null, details: { errors: [], publicationText: null } };
  // A pending component rebuild locks Build; the notice above the content offers the rebuild itself.
  if (componentsPending(p)) return { ...none, action: { button: { id: 'act-package', label: 'Build', disabled: true } } };
  if (!pk?.available) return none;
  const usesHands = appInputs(p.manifest).includes('hand') && !isHeadset(p.manifest);
  const preset = appHandPresetId(p, p.manifest);
  if (usesHands) refreshHandPresetStatus(preset);
  const handReason = handBuildReason({ usesHands, support: handPresetStatus.get(preset)?.value?.packageSupport });
  if (handReason) return { ...none, action: {
    guard: { attribute: 'data-build-hand-guard', tooltip: handReason, ariaLabel: `Build unavailable: ${handReason}` },
    button: { id: 'act-package', label: 'Build', disabled: true, ariaLabel: `Build: ${handReason}` },
  } };
  // Not an error: the disabled Build says on hover what makes it available (a disabled button gets no hover itself).
  // A published-only platform (Headset) has no Embed choice: it always needs the app's live publication.
  const publicationNeeded = pk.publishedOnly ? `Publish this app before building for ${state.plugins?.packagerLabels?.[pk.packager] ?? pk.packager}.` : PUBLICATION_NEEDED;
  if ((pk.publishedOnly || !packageEmbedded(p.manifest, pk.platform)) && !packagePublicationReady(p)) return {
    action: {
      guard: { attribute: 'data-package-publication', tooltip: publicationNeeded, ariaLabel: `Build unavailable: ${publicationNeeded}` },
      button: { id: 'act-package', label: 'Build', disabled: true, ariaLabel: `Build: ${publicationNeeded}` },
    },
    // Published-only: the same line in the existing help style, with the way to publish (it starts nothing).
    details: { errors: [], publicationText: pk.publishedOnly ? publicationNeeded : null },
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
    return { ...none, action: {
      guard: { attribute: 'data-package-setup-checking', tooltip: tipText, ariaLabel: tipText, busyGroup: true },
      button: { id: 'act-package-setup', label: settled === 'ready' ? 'Build' : 'Setup', disabled: true, busy: true },
      spinner: 'Checking…',
    } };
  }
  const building = packageBuildActive(p.id);
  // A press disables Build at once, before the build's own state arrives.
  const disabled = busy || building || state.buildPressing === p.id || (!setupNeeded && !recheckingSetup && !!pk.errors.length);
  // A setup step the user can take is advice on the Setup button, not an error; only an unavailable packager shows red.
  const reason = setup.reason && setup.state !== 'setup-required' ? [setup.reason] : [];
  const isSetup = !recheckingReady && (setupNeeded || recheckingSetup);
  const working = isSetup ? busy : building;
  // Busy: Setup while its tools install, Build while this app builds; the button only stays disabled, and the status bar's
  // spinner label shows the running job.
  return {
    action: {
      button: { id: `act-${setupNeeded || recheckingSetup ? 'package-setup' : 'package'}`, label: isSetup ? 'Setup' : 'Build', disabled, busy: working,
        tooltip: setup.reason && setup.state === 'setup-required' ? setup.reason : undefined },
      spinner: null,
    },
    details: { errors: [...reason, ...pk.errors.map((e) => e.message)], publicationText: null },
  };
}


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
function platformFacts(p) {
  const m = p.manifest, display = choicesForSurface(p, 'display');
  // `saved` is Build's own platform: the app's saved manifest, whichever platform Run shows it on.
  return { id: p.id, kind: m?.kind, current: platformChoiceOf(m), saved: m ? buildChoice(p.served?.manifest ?? m) : null, options: { display, build: choicesForSurface(p, 'build') },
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
export function presentProject(served, surface = null) {
  if (!served.manifest) return { ...served, served };
  let project = { ...served, served, runChoices: {}, runShown: false, manifest: settingsWriter.overlay(served.id, served.manifest) };
  const tab = surface ?? platformFlow.surface(project), own = project.manifest, view = (tab === 'build' ? buildSettings : runSettings).view(served.id), choice = shownPlatformChoice(project, view, tab);
  if (choice && choice !== platformChoiceOf(own)) {
    const { next, target, packaging } = platformChoiceManifest(project, own, choice);
    project = { ...project, manifest: next, packaging, publication: target === 'webxr' && !next.platform ? project.publicationStandalone ?? project.publication : project.publication };
  }
  const shown = platformChoiceOf(project.manifest);
  if (view && (tab === 'build' ? buildPlatformOf(shown) : runPlatformSeed(shown)) === view.platform) {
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
 * keeps the app's own (no slot known, Build locked, a platform outside the slots).
 */
function shownPlatformChoice(p, view, surface) {
  // Which platforms a tab offers is the plugins' answer, the last known one until the live one is here; with neither,
  // each app keeps its own.
  if (!pluginsView()) return null;
  const facts = platformFacts(p), slot = platformFlow.slot(p.id), mapping = platformSlotMapping(), pending = platformFlow.pendingChoice(p.id);
  // A platform outside the shared slots has no other tab to show on; every other press shows by its slot, on each tab.
  if (pending && !runPlatformOn(pending, 'run', mapping) && !runPlatformOn(pending, 'build', mapping)) return pending;
  if (surface === 'build') {
    if (facts.componentsPending) return null;
    const pressed = platformFlow.pendingOn(p.id, 'build');
    return pressed && facts.options.build.includes(pressed) ? pressed : surfacePlatformChoice(facts, null, 'build', mapping);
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
    if (index >= 0) list[index] = presentProject(served);
  }
}

/** The app as lower Settings shows it: on Build, on Build's own platform; on every other tab, on the active Run platform. */
export const runProject = (p) => !p?.served || ['display', 'build'].includes(projectSurface(p)) ? p : presentProject(p.served, 'display');

/** The app's saved manifest with the changes made to the shown one: what Run shows of other settings is never written into it. */
export const savedManifest = (p, next) => !p.served ? next
  : overlayManifest(enqueueEdits(emptySaveState(p.manifest), p.manifest, next), settingsWriter.overlay(p.id, p.served.manifest));

/** Saves the app's Run platform. Another page's newer choice is never overwritten: it shows instead. */
async function saveRunPlatform(projectId, choice) {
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
const writeBuildPlatform = async (projectId, choice) => {
  const current = await api('GET', projectUrl(projectId));
  if (platformChoiceOf(current.manifest) === choice) return;
  const { next } = platformChoiceManifest(projectById(projectId) ?? current, current.manifest, choice);
  await api('PUT', `${projectUrl(projectId)}/manifest`, { manifest: next, mtimeMs: current.manifestMtimeMs, revision: current.manifestRevision });
  // The Build view is of the platform just chosen: a preset or edit made right after must not address the old one.
  await buildSettings.reload(projectId).catch(() => {});
};

/** One platform write: after any field write of the app, onto the saved manifest; the projects reload before it settles. */
async function writePlatformChoice(projectId, surface, choice) {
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
async function rebasePlatformWrite(projectId, surface, choice) {
  if (surface === 'build') await rebasePlatformChoice(projectById(projectId) ?? { id: projectId }, choice);
  else await saveRunPlatform(projectId, choice);
  state.fieldErrors = {};
  await loadProjects();
}

const renderPlatformChange = (id, animate) => { representProject(id); if (selected()?.id !== id) return; renderDetail(true, { animate }); };

/** The platform the shared slot selects on this surface, or null when no slot is chosen yet. */
export const slotChoice = (p, surface) => platformFlow.slotChoice(p, surface);

/**
 * Choose a platform on a surface: the shared slot follows at once (both surfaces show it). When its save settles without
 * that platform saved (failed or refused) and nothing was chosen since, the slot goes back too, so both surfaces do.
 */
export const choosePlatform = (p, surface, choice) => platformFlow.press(p, surface, choice);

export const choicesForSurface = (p, surface) => platformChoices(p.manifest, pluginsView(), surface).options;

/** Publish stays a tab while a component rebuild is pending: its publishers load only after the rebuild, so the tab shows locked instead of vanishing. */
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

export function init() {


document.addEventListener('click', (event) => {
  const swatch = event.target.closest?.('[data-component-color]');
  if (!swatch) return;
  const input = swatch.closest('form')?.querySelector(`input[name="${CSS.escape(swatch.dataset.componentColor)}"]`);
  if (!input) return;
  const show = (color) => { swatch.style.backgroundColor = color; if (inReactRoot(swatch)) swatch.dataset.xrbTooltipTitle = color; else swatch.title = color; };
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
/** Chooses a Headset app's controller schema through its hidden Settings input, using the normal save path. */
onControllerMappingsLoaded(() => { if (selected()?.manifest) renderDetail(true); });

// The apps using a schema: Headset and Browser apps (WebXR) whose effective choice names it; unset means Default.
setControllerMappingUsage((id) => allProjects().filter((p) => p.manifest?.kind === 'app' && isHeadset(p.manifest) && (p.manifest.controllerMapping ?? 'default') === id).length);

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
  const target = releaseMenuTarget;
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
  writeOrder: ({ slots, revision }) => api('PATCH', '/api/layout/platform-slots', { revision, platformSlots: slots }),
  readOrder: () => api('GET', '/api/layout/platform-slots'),
});
}
