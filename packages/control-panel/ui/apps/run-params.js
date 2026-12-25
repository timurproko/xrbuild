// Apps page script: run-params.
import { pageRunRegistry, runEditEffects, runFieldViews, runOptionSources, runParameterEdit, runPreferenceKeys, runPreferenceNames, runPreferenceRead, runSettingsFeatures, runView } from '../run-page-model.js';
import { platformChoiceOf, selectPlatform, switchRunSettings } from '../platform-choice.js';
import { runEntryFor } from '../run-model.js';
import { toast } from '../toast.js';
import { runFieldValues, runGroupValues } from '../run-settings-state.js';
import { runPlatformOn } from '../portable-run-adapter.js';
import { mountRunPresets } from '../run-presets.js';
import { matchingQuality, renderIntent, renderValues } from '../render-settings.js';
import { GOVERNOR_TUNING } from '../frame-governor-tuning.js';
import { fieldFocusSelector, refreshDropdown } from '../design-system.js';
import { appSettingTabs } from '../app-setting-sections.js';
import { fillControllerSettings, mountControllerSettings } from '../controller-mapping.js';
import { platformCapabilities } from '../platform-declarations.js';
import { hideSettingsCard, showSettingsCard } from '../react/settings-card.tsx';
import { followStartedJobInPlace, reserveJobProgress } from '../rebuild-dialog.js';
import { isRestartingResponse } from '../navigation.js';
import { isPanelNetworkError } from '../panel-availability.js';
import { currentHandPresetBadge, handsOffered, handsRunOnPlatform, isHeadset, platformFlow, preferenceId, projectById, projectRunning, projectSurface, refreshHandPresetStatus, representProject, runOverrides, runProject, savedManifest, selected, watchStatusFields } from './detail.js';
import { loadMonitors, loadProjects, loadRun, monitorsQuiet, monitorsRequest, pluginRequests, pluginsView } from './loading.js';
import { $, state } from './core.js';
import { activity, api, busyFields, renderSettingsStatus, report, runSettingsRecovery, settingsOfShownTab, settingsWriter, shownSettings } from './api.js';
import { animateDetailHeights, cursorScaleDraftBase, editedFields, renderDetail, settingsRefreshPending } from './workflow.js';
import { renderRun } from './host-run.js';
import { renderJobsSoon } from './debug.js';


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

export const devMode = (p) => runPreference('dev', p);

export const flatMode = (p) => runPreference('flat', p);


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
    governorSwitchable: started && !!run.capture?.epoch && typeof run.status?.frameGovernor === 'boolean' && pendingGovernor?.runEpoch !== run.capture.epoch,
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
  const view = p.runShown ? shownSettings(p.id).view(p.id) : null, slot = view?.values.general?.monitor;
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

/** The Sync render with tracking change waiting for the running host: `{ projectId, runEpoch, enabled }` or `{ ..., tuning }`. */
let pendingGovernor = null;
const pendingGovernorFor = (key) => pendingGovernor && pendingGovernor.runEpoch === state.run?.capture?.epoch
  ? (key === 'frameGovernor' ? pendingGovernor.enabled : pendingGovernor.tuning?.[key]) : undefined;

/** Launch backend: what the running app reports takes precedence over saved choices only for that run. */
const runningValues = () => ({
  flat: pendingRunValue('flat') ?? !!state.run?.flat, dev: state.run?.mode === 'dev',
  frameGovernor: pendingGovernorFor('frameGovernor') ?? state.run?.status?.frameGovernor,
});

/**
 * A live run value the user just chose, shown until the running app reports it (or refuses it, or a few seconds pass):
 * renders in between, from a status or run event that still carries the old value, never flick the control back.
 */
const PENDING_RUN_MS = 5000;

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
export function settleRunValues(run) { if (pendingRunValues.get('flat')?.value === !!run?.flat) pendingRunValues.delete('flat'); }

/**
 * What the Select block draws for a dropdown field: `field()`'s own options, as data. A list still loading (`busyLabel`)
 * keeps its value but shows one neutral label and cannot open.
 */
function selectModel(name, value, opts = {}) {
  const locked = opts.disabled || opts.readonly;
  return { name, value: opts.multiple ? value : value ?? '', options: opts.options, labels: { ...opts.labels, ...opts.optionLabels }, raw: !!opts.raw, multiple: !!opts.multiple,
    defaultLabel: opts.defaultLabel ?? '', placeholder: opts.placeholder, disabledOptions: opts.disabledOptions, marks: opts.marks, details: opts.optionDetails,
    disabled: !!opts.disabled, title: opts.title, busyLabel: opts.busyLabel ?? null, attributes: opts.attributes, error: locked ? null : state.fieldErrors[name] ?? null, busy: busyFields.has(name) };
}

const runDropdownModel = (f) => ({ label: f.label, ...selectModel(f.dom.name, f.value, { options: f.options.map((option) => option.value),
  optionLabels: { ...Object.fromEntries(f.options.map((option) => [option.value, option.label])), ...(f.valueLabel !== undefined ? { [f.value]: f.valueLabel } : {}) }, raw: true, multiple: f.control === 'multi-select',
  // A screen that cannot be told from another one is shown, but cannot be chosen.
  disabledOptions: f.options.map((option) => option.value).filter((value) => value.startsWith('desktop:unidentified-')),
  disabled: f.disabled, title: f.tooltip ?? undefined, busyLabel: f.refreshing ? 'Refreshing' : null, attributes: { 'data-run-param': f.id } }) });

/** A labelled switch on the line under the dropdowns; a forced one shows checked and disabled with its reason. */
function runSwitchModel(f, core) {
  // An inverted switch is on while its value is off (Camera Projection: perspective unless the app runs flat), so its
  // label names what on means and assistive technology reads that state.
  const on = f.inverted ? !f.value : !!f.value;
  // The projection follows the displayed switch, not the physical display's 2D/3D state; the shared switch places just
  // the current mode after the input.
  const mode = core && f.id === 'flat' ? (on ? 'Perspective' : 'Orthographic') : '';
  const attributes = { ...(f.dom.id ? { id: f.dom.id } : {}), ...f.dom.attributes, ...(f.forced ? {} : { 'data-run-param': f.id }) };
  return { labelId: f.dom.labelId, label: f.label, tooltip: f.tooltip ?? null, checked: on, disabled: !!f.disabled, attributes, inverted: !!f.inverted,
    description: f.sides ? `${f.onLabel} when on, ${f.offLabel} when off` : mode || undefined,
    // A switch declaring side labels names both positions beside it, from the design system's switch.
    sides: mode ? { on: mode } : f.sides ? { off: f.offLabel, on: f.onLabel, reversed: f.sides === 'on-left' } : null };
}

/**
 * A switch placed on the Platform row (Dev server): a compact pill beside the platform choice, never in the Run dialog. Its
 * class (set by the card) keeps the stylesheet the prerequisite installer pins by exact bytes (src/prerequisite-resources.ts).
 */
const runRowToggle = (f) => ({ id: f.dom.id, label: f.label, checked: !!f.value, disabled: !!f.disabled, tooltip: f.tooltip ?? null, runParam: f.id });

/**
 * The app's Run fields from its declaration: dropdowns two to a row, then the switches on a line below them; `row` is
 * what sits on the Platform row. The Run dialog (`dialog`) leaves the Platform row out.
 */
function runParameterFields(p, view = projectRunView(p), { dialog = false } = {}) {
  if (!view) return [];
  const disabled = (state.plugins?.disabled ?? []).filter((plugin) => plugin.role === 'display').map((plugin) => plugin.name);
  const sources = runOptionSources(view, { monitor: pickedMonitor(p), monitors: state.monitors, providers: state.plugins?.providers ?? [], disabled, loaded: state.pluginsLoaded && state.monitorsLoaded });
  const fields = runFieldViews(view, { sources, live: runningValues(), dialog, factsPending: !state.pluginsLoaded });
  if (!dialog && view.entry.runPlatform === 'core:desktop' && view.facts.running) {
    const governor = fields.find(f => f.id === 'frameGovernor');
    if (governor) governor.dom.attributes['data-governor-run'] = state.run.capture?.epoch ?? '';
  }
  return fields;
}

/**
 * Why Start cannot run the app now: a selected display or screen that is not available, once the displays and screens are
 * known (the panel refuses that Run too). Nothing is chosen in its place; choosing another one in General unblocks it.
 */
export function runBlocker(p) {
  if (!p?.manifest || !state.pluginsLoaded || !state.monitorsLoaded) return null;
  const rp = runProject(p), view = projectRunView(rp);
  const param = view?.entry.declaration.parameters.find((candidate) => ['display-monitor', 'monitor'].includes(candidate.binding?.projection) && view.unavailable?.[candidate.id]);
  if (!param) return null;
  const label = runParameterFields(rp, view).find((f) => f.id === param.id)?.valueLabel ?? `${view.unavailable[param.id][0]} (not available)`;
  return `${label}: choose another one in Runtime > General to run`;
}

/** What sits on the Platform row (Dev server): a compact pill beside the platform choice. */
export function runRowToggles(p) {
  const view = projectRunView(p);
  return view ? runParameterFields(p, view).filter((f) => f.group === 'platform-row').map(runRowToggle) : [];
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
export async function saveRunChoice(id, write, { name = '', after = () => {} } = {}) {
  const p = projectById(id);
  if (!p?.manifest) throw new Error('The app is no longer listed');
  if (projectRunning(p)) throw new Error('Stop the app to change its Run values');
  if (!shownSettings(id).view(id)) await shownSettings(id).ensure(id);
  const shownRun = () => runProject(projectById(id));
  if (!shownRun()?.runShown) {
    // The platform just chosen is still being saved: the change belongs to it, so it waits for that.
    const shown = platformChoiceOf(runProject(p).manifest);
    await platformFlow.settled(id);
    if (platformChoiceOf(shownRun()?.manifest ?? {}) !== shown) throw new Error('The platform was not changed. Make the change again.');
  }
  if (!shownRun()?.runShown) throw new Error('These settings belong to another platform than the app runs on. Choose the platform on Run first.');
  const saving = write();
  renderDetail(true); after();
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
 * (run-page-model.js), then saved as the app's Run choice. Live switches change only the matching run.
 */
export async function editRunParameter(project, input, { dialog = false, after = () => {} } = {}) {
  const p = runProject(projectById(project.id) ?? project), view = projectRunView(p);
  if (!view) return;
  const edit = runParameterEdit(view, input.dataset.runParam, input.type === 'checkbox' ? { checked: input.hasAttribute('data-run-inverted') ? !input.checked : input.checked } : { value: input.value }, { manifest: p.manifest, runDefaults: p.runDefaults ?? null });
  if (!edit) return;
  // Bind the edit to the run that drew the control. A late click after Stop must never become a saved edit.
  const runEpoch = input.dataset.governorRun;
  if (view.entry.runPlatform === 'core:desktop' && edit.param.id === 'frameGovernor' && (runEpoch !== undefined || projectRunning(p))) {
    if (!view.facts.governorSwitchable || !runEpoch || runEpoch !== state.run?.capture?.epoch) return;
    const request = pendingGovernor = { projectId: p.id, runEpoch, enabled: edit.value };
    renderDetail(true);
    try {
      const status = await api('POST', '/api/run/frame-governor', request);
      if (state.run?.capture?.epoch === runEpoch && projectRunning(p)) state.run.status = status;
    } catch (error) {
      if (state.run?.capture?.epoch === runEpoch && projectRunning(p)) report(error);
    } finally {
      if (pendingGovernor === request) pendingGovernor = null;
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
  if (projectRunning(p)) return;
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
  await saveRunChoice(p.id, () => screen ? shownSettings(p.id).monitor(p.id, screen) : shownSettings(p.id).edit(p.id, (saved) => runFieldValues(saved, id, edit.value)),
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
export let runPresetMenu = null, runPresetSlot = null, runPresetFor = null;

/**
 * The one Run presets icon sits in lower Settings' header, before its chevron, on every workflow tab; one menu per app.
 * `slot` is the card's own span (null where the app has no shared Run settings); the menu is mounted into it again whenever
 * the card made a new one.
 */
function syncRunPresets(slot) {
  const p = settingsView.rp;
  if (!slot || !p) { runPresetMenu?.close(); return; }
  if (runPresetFor !== p.id || runPresetSlot !== slot) {
    runPresetMenu?.dispose(); runPresetFor = p.id; runPresetSlot = slot;
    runPresetMenu = mountRunPresets(slot, runPresetOptions(p.id));
  } else runPresetMenu.refresh();
}

/**
 * The menu's own element, which outlives the card's redraws: a redraw makes a new heading, and a menu mounted afresh
 * in it would read the presets again, whose load redraws the card once more.
 */
let presetsSlotElement = null;

function presetsSlot() {
  if (!presetsSlotElement) {
    presetsSlotElement = Object.assign(document.createElement('span'), { className: 'run-presets run-presets-menu' });
    presetsSlotElement.setAttribute('data-run-presets', ''); presetsSlotElement.setAttribute('data-react-island', '');
  }
  return presetsSlotElement;
}

/** What every Run presets menu of one app reads and writes; `after` runs once a change landed. */
const runPresetOptions = (projectId, after = () => {}) => ({ projectId, settings: settingsOfShownTab, onError: report, after,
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

export const cursorScaleRange = () => cursorChoices?.scale ?? { min: 1, max: 5, step: 0.1, default: 1 };

/**
 * Settings' MOUSE section: the app's own cursor style (the Cursor field), shown while Mouse is among the RUN section's inputs. Cursor lists
 * the runtime's styles with one Ring entry. Right after it, the cursor the run shows; then Ring's Dot switch (ring /
 * ring-dot underneath), and any later option after that. Unset, it shows the runtime default.
 */
const cursorDotKey = (p) => `panel.cursorDot.${p.id}`;

/** Ring's last Dot choice for this app, so Ring -> System -> Ring keeps it. */
export const rememberedCursorDot = (p) => { try { return localStorage.getItem(cursorDotKey(p)) === '1'; } catch { return false; } };

export const rememberCursorDot = (p, on) => { try { localStorage.setItem(cursorDotKey(p), on ? '1' : '0'); } catch { /* this view only */ } };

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
export function settingsManifestFor(m, choice) {
  if (choice === platformChoiceOf(m)) return m;
  try { return switchRunSettings(m, selectPlatform(m, choice), choice); } catch { return m; }
}

/** The MOUSE section; shown only where the platform's Run declaration shows the `mouse` feature (buildSettingsModel). */
function mouseModel(p) {
  // While the app runs, its temporary cursor shows; the saved one is back when the run ends.
  const live = runOverrides(p)?.cursor;
  const m = live ? { ...p.manifest, cursor: live.cursor, cursorScale: live.cursorScale } : p.manifest;
  if (m?.kind !== 'app') return null;
  if (!cursorChoices) void loadCursorChoices();
  const styles = (cursorChoices?.styles ?? []).filter((style) => style.value !== 'ring-dot');
  const label = (value) => cursorChoices?.styles.find((style) => style.value === value)?.label ?? value;
  const stored = m.cursor ?? cursorChoices?.default ?? '', style = stored === 'ring-dot' ? 'ring' : stored;
  // A scale stored below the minimum (from before it was 1) shows, and is used, as the minimum.
  const range = cursorScaleRange(), scale = typeof m.cursorScale === 'number' ? Math.min(range.max, Math.max(range.min, m.cursorScale)) : range.default;
  const shown = stored === 'auto' ? autoCursorFor(p) : stored, image = cursorChoices ? cursorPreviewImage(shown) : null;
  // Ring's Dot switch: an option of that cursor only. Cursor, Dot and Scale stay live while the app runs: a change is saved and reaches the running app at once.
  const dotOn = stored === 'ring-dot' || stored !== 'ring' && rememberedCursorDot(p);
  return {
    cursor: selectModel('cursor', style, { options: styles.map((entry) => entry.value), optionLabels: Object.fromEntries(styles.map((entry) => [entry.value, entry.label])), raw: true, busyLabel: cursorChoices ? null : 'Loading' }),
    preview: { shown, title: label(shown), image: image ? { src: image.src, ratio: image.ratio.toFixed(4) } : null },
    scale: { value: scale, min: range.min, max: range.max, step: range.step },
    dot: style === 'ring' ? { on: dotOn } : null,
  };
}

/** The full set follows the runtime; the list puts Off and Auto ahead of the mode-specific choices. */
const ANTIALIAS_CHOICES = [['auto', 'Auto'], ['off', 'Off'], ['msaa-2', 'MSAA 2x'], ['msaa-4', 'MSAA 4x'], ['msaa-8', 'MSAA 8x'], ['fxaa', 'FXAA'], ['smaa', 'SMAA']];

const antialiasOrder = mode => mode === 'off' ? 0 : mode === 'auto' ? 1 : 2;

const RENDER_SCALE_CHOICES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

const UPSCALE_CHOICES = [['off', 'Off'], ['75', '75%'], ['67', '67%'], ['50', '50%'], ['40', '40%'], ['33', '33%'], ['25', '25%']];

const UPSCALER_CHOICES = [['linear', 'Linear']];

const EYE_WIDTH_CHOICES = [['full', 'Full'], ['panel', 'Panel']];

const QUALITY_CHOICES = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];

const AO_CHOICES = [['off', 'Off'], ['half', 'Half'], ['full', 'Full']];

// Pixels drawn per frame, both eyes, on a 3840 x 2160 3D display: Panel eyes draw 3840 x 2160 in all, Full eyes 7680 x 2160.
const QUALITY_TOOLTIP = 'Apply a complete rendering preset: Low draws 4.7 million pixels per frame, Medium 8.3 million, High 16.6 million (on a 3840 x 2160 3D display).';

export const FOLLOW_RENDERING = '~follow';

const PRESET_NOTICE_KEY = 'panel.renderTiersNotice';

/** An app saved with a preset saw its values change when the tiers were retuned; say so once per app. */
function noticePresetRetuned(p) {
  if (!p.manifest.renderingPreset) return;
  let seen;
  try { seen = JSON.parse(localStorage.getItem(PRESET_NOTICE_KEY) ?? '[]'); } catch { seen = []; }
  if (!Array.isArray(seen) || seen.includes(p.id)) return;
  try { localStorage.setItem(PRESET_NOTICE_KEY, JSON.stringify([...seen, p.id])); } catch { return; }
  toast({ id: `render-tiers-${p.id}`, title: 'Quality values changed',
    message: `${p.manifest.name ?? 'This app'} uses the ${p.manifest.renderingPreset} Quality preset. Low, Medium and High now set Eye width, Render scale, Anti-aliasing and Ambient Occlusion for less GPU use.` });
}

const scaleLabel = (value) => `${Number((value * 100).toFixed(4))}%`;

/** Saved Render choices; while running the same controls apply to that run only. Null where the app has none (a headset app). */
function renderModel(p) {
  const m = p.manifest;
  if (m?.kind !== 'app' || isHeadset(m)) return null;
  const locked = !!p.readOnly, title = locked ? 'Duplicate this app to change its rendering' : undefined;
  noticePresetRetuned(p);
  const live = runOverrides(p);
  const intent = live?.rendering ?? renderIntent(m);
  // What was chosen here, over the app's own: only that can be cleared again.
  const chosen = live?.rendering ?? (p.runShown ? shownSettings(p.id).view(p.id)?.values.render : null) ?? {};
  const values = renderValues(m, intent, live?.renderingBaseline);
  // An unreported field has a display default, not an app setting or an inferred quality preset.
  const { antialias = 'off', renderScale = 1, ambientOcclusion = 'off', upscale = 'off', upscaler = 'linear', eyeWidth = 'full' } = values;
  const match = matchingQuality(values);
  // A tuple can match without a complete preset being applied. Give that display-only state its own key so
  // picking the matching preset still changes the value and applies its profile as well as the three fields.
  const complete = intent.preset === match && Object.keys(intent).length === 1;
  const selectedQuality = match && !complete ? `~match:${match}` : match;
  const matchLabel = QUALITY_CHOICES.find(([id]) => id === match)?.[1];
  const choose = (label, key, value, choices, tooltip, disabledOptions = [], unavailable = false) => {
    // Eye width lists no Default: of its two values, picking the one its preset or app gives already stops choosing it
    // (saveRenderEdit while idle, patchRenderIntent during a run), so Default would only ever sit beside Panel.
    const follow = key !== 'quality' && key !== 'eyeWidth' && Object.hasOwn(chosen, key);
    const options = follow ? [...choices, [FOLLOW_RENDERING, 'Default']] : choices;
    return { label, ...selectModel(`rendering.${key}`, value, {
      options: options.map(([id]) => id), optionLabels: {
        ...Object.fromEntries(options), ...(key === 'quality' && matchLabel ? { [selectedQuality]: matchLabel } : {}),
      }, ...(key === 'quality' ? { defaultLabel: 'Custom', placeholder: matchLabel ?? 'Custom' } : {}),
      disabledOptions, raw: true, disabled: locked || unavailable, title: title ?? tooltip,
    }) };
  };
  const quality = choose('Quality', 'quality', selectedQuality, QUALITY_CHOICES,
    matchLabel && !complete ? `Values match ${matchLabel}. Select it to apply the complete preset.` : QUALITY_TOOLTIP);
  const occlusion = choose('Ambient Occlusion', 'ambientOcclusion', ambientOcclusion, AO_CHOICES, 'Adds contact shading to opaque scenery. Half uses fewer pixels in each eye.');
  const aa = choose('Anti-aliasing', 'antialias', antialias, ANTIALIAS_MENU_CHOICES, 'Auto uses browser multisampling in 2D, none side by side. MSAA multisamples each eye; FXAA and SMAA filter it.');
  const specialScale = !RENDER_SCALE_CHOICES.includes(renderScale);
  const scales = (specialScale ? [...RENDER_SCALE_CHOICES, renderScale].sort((a, b) => a - b) : RENDER_SCALE_CHOICES).map(value => [String(value), scaleLabel(value)]);
  const scale = choose('Render scale', 'renderScale', String(renderScale), scales,
    'Pixels drawn per view pixel of each eye: above 100% supersamples (sharper, slower), below saves GPU.', specialScale ? [String(renderScale)] : []);
  // A run's report says who draws the scene smaller. Without a run, or from an app that reports nothing, there is no one to ask.
  const report = live ? live.renderingBaseline?.upscale : undefined;
  const unrunnable = UPSCALER_CHOICES.map(([id]) => id).filter(id => report && report.applied !== 'unused' && !report.types.includes(id));
  const upscaling = choose('Resolution', 'upscale', upscale, UPSCALE_CHOICES,
    'Draws the 3D scene at this share of each eye\'s output, then enlarges it. Kit UI, hands and the cursor stay at full output.');
  const upscaleType = choose('Type', 'upscaler', upscaler, UPSCALER_CHOICES,
    'How the smaller scene is enlarged. Linear is the only type so far.', unrunnable, upscale === 'off');
  // A run says whether its window shows each eye narrower than the page draws it. Without a run the display is unknown, so both choices stay.
  const squeezed = live ? live.renderingBaseline?.eyeWidth && live.renderingBaseline.eyeWidth.shown < live.renderingBaseline.eyeWidth.page : true;
  const eyeWidths = squeezed ? choose('Eye width', 'eyeWidth', eyeWidth, EYE_WIDTH_CHOICES,
    'Full draws each eye at the page\'s whole width. Panel draws it at the width the display shows, which costs less GPU; edges lose the smoothing the display\'s squeeze gave.')
    : choose('Eye width', 'eyeWidth', 'full', EYE_WIDTH_CHOICES.slice(0, 1), 'This display shows each eye at the width the page draws it, so there is one value.', [], true);
  return { selects: [quality, occlusion, aa, scale, eyeWidths], upscaler: [upscaling, upscaleType] };
}

export const appSettingRun = p => projectRunning(p) ? state.run.startedMs : null;

export function wireNumberSlider(slider) {
  if (wiredSliders.has(slider)) return;
  wiredSliders.add(slider);
  const number = slider.parentElement.querySelector('input[type="number"]');
  slider.addEventListener('input', () => { number.value = slider.value; syncNumberSlider(number); });
  slider.addEventListener('change', () => number.dispatchEvent(new Event('change', { bubbles: true })));
  number.addEventListener('input', () => {
    if (number.name === 'cursorScale' && !cursorScaleDraftBase.has(number)) cursorScaleDraftBase.set(number, Number(number.defaultValue));
    editedFields.add(number);
    if (number.validity.valid) syncNumberSlider(number);
  });
  number.addEventListener('blur', () => {
    // Reverting the text before blur fires no change. Finish the form edit against the latest project.
    if (editedFields.has(number)) discardNumberEdit(number);
  });
  syncNumberSlider(number);
}

export function clearAppSettingError(input) {
  if (!state.fieldErrors[input.name]) return;
  delete state.fieldErrors[input.name];
  // Every field this reaches is drawn by the React card, which takes its error from the model.
  redrawSettingsCard();
}

export function currentNumberValue(number) {
  const p = runProject(selected());
  if (!p?.manifest) return;
  const live = runOverrides(p);
  if (number.name === 'cursorScale') return live?.cursor?.cursorScale ?? p.manifest.cursorScale ?? cursorScaleRange().default;
  const id = number.name.slice('appSettings.'.length);
  return live?.appSettings?.[id] ?? p.manifest.appSettingValues?.[id] ?? p.manifest.appSettings?.find(s => s.id === id)?.default;
}

export function restoreNumberSlider(number) {
  if (!number?.matches('input[type="number"]') || !number.closest('.cursor-scale-row, .app-setting-range-row')) return;
  const value = currentNumberValue(number);
  if (value === undefined) return;
  if (!editedFields.has(number) || document.activeElement !== number) number.value = String(value);
  number.defaultValue = String(value);
  syncNumberSlider(number, value);
}

export function discardNumberEdit(number) {
  editedFields.delete(number);
  cursorScaleDraftBase.delete(number);
  if (!settingsRefreshPending) return restoreNumberSlider(number);
  // A press on a different stepper can cause this blur. Give it the new value before the click runs,
  // but leave its button in place until the press (or the browser's Tab navigation) has finished.
  number.form.querySelectorAll(':is(.cursor-scale-row, .app-setting-range-row) input[type="number"]').forEach(restoreNumberSlider);
  setTimeout(() => { if (number.isConnected && settingsRefreshPending) renderDetail(); });
}

export function renderSettingsRollback(name) {
  // Focus may already be on an unrelated control. Restore the failed field before the ordinary form refresh.
  if (name) restoreNumberSlider($(`#component-settings input[type="number"][name="${CSS.escape(name)}"]`));
  renderDetail();
  for (const dropdown of document.querySelectorAll('#settings .dropdown, #component-settings .dropdown')) refreshDropdown(dropdown);
}

export function syncNumberSlider(number, value = number.value) {
  const slider = number.closest('.cursor-scale-row, .app-setting-range-row')?.querySelector('input[type="range"]');
  if (!slider) return;
  slider.value = value;
  if (slider.hasAttribute('data-cursor-scale-range')) return showCursorPreviewScale(slider.valueAsNumber);
  const unit = slider.dataset.appSettingRange;
  if (unit) slider.setAttribute('aria-valuetext', `${slider.value}${unit}`);
}

// Restore reverted controls in place, not the whole form. An input may already contain a newer, uncommitted draft.
export function restoreAppSettingsFields(previous, saved) {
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

export function hasAppSettingSlider(setting) {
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

/** Own app settings as the APP section's controls: each setting's type picks its control (settings-model data, never markup). */
/**
 * The app's own settings as APPLICATION tabs: General (the settings no section names), then the sections its app.json
 * declares in `appSettingSections` (Sound), each with its controls.
 */
function appOwnSections(rp) {
  const settings = rp.manifest?.appSettings;
  if (!settings?.length) return [];
  const values = { ...rp.manifest.appSettingValues, ...runOverrides(rp)?.appSettings };
  const disabled = !!rp.readOnly, title = disabled ? 'Duplicate this app to change its app settings' : '';
  const control = setting => {
    const name = `appSettings.${setting.id}`, label = setting.label, value = values[setting.id] ?? setting.default;
    if (setting.type === 'enum') return { kind: 'select', select: { label, ...selectModel(name, value, { raw: true, disabled, title,
      options: setting.choices.map(choice => choice.id), optionLabels: Object.fromEntries(setting.choices.map(choice => [choice.id, choice.label])) }) } };
    if (setting.type === 'toggle') return { kind: 'boolean', label, name, checked: !!value, disabled, title };
    if (setting.type === 'text') {
      return { kind: 'text', label, name, value: value ?? '', disabled, title, error: (!disabled && state.fieldErrors[name]) || null, maxLength: setting.maxLength, url: setting.format === 'url' };
    }
    const bounds = { min: setting.min, max: setting.max, step: setting.step };
    if (hasAppSettingSlider(setting)) return { kind: 'range', label, name, value, ...bounds, unit: setting.unit ?? '', disabled, title, error: (!disabled && state.fieldErrors[name]) || null };
    return { kind: 'number', label, name, value, ...bounds, disabled, title, error: (!disabled && state.fieldErrors[name]) || null };
  };
  return appSettingTabs(settings, rp.manifest.appSettingSections).map(tab => ({ key: tab.key, title: tab.title, controls: tab.settings.map(control) }));
}

/**
 * APPLICATION, the card under Runtime, always present: the app's own settings (General and its declared sections), then the
 * settings of each library it exposes (UI Kit's Theme), then its controller mapping where the platform has controllers, each
 * a tab. Each keeps its own storage and live behaviour; only the controller bindings are a Run value (Headset's `controllers`).
 */
function appModel(p, rp, hands) {
  const m = rp.manifest, live = runOverrides(rp)?.componentSettings;
  const libraries = (rp.componentGroups ?? []).map(group => {
    const value = name => live?.[group.id]?.[name] ?? m.componentSettings?.[group.id]?.[name] ?? group.values[name];
    const values = Object.fromEntries(Object.keys(group.parameters).map(name => [name, value(name)]));
    // A parameter with `when` shows only while its sibling parameters have those values (Accent colour for Accent).
    const shown = Object.entries(group.parameters).filter(([, parameter]) => Object.entries(parameter.when ?? {}).every(([sibling, wanted]) => values[sibling] === wanted));
    // A library named like the section (App) says it is the library, so the two groups read apart.
    const title = group.label.trim().toLowerCase() === 'app' ? `${group.label} (library)` : group.label;
    return { id: group.id, title, fields: shown.map(([name, parameter]) => {
      const full = `componentSettings.${group.id}.${name}`;
      return parameter.type === 'color'
        ? { kind: 'color', label: parameter.label, name: full, value: values[name], error: state.fieldErrors[full] ?? null }
        : { kind: 'select', select: { label: parameter.label, ...selectModel(full, values[name], { options: parameter.options.map(option => option.value), optionLabels: Object.fromEntries(parameter.options.map(option => [option.value, option.label])), raw: true }) } };
    }) };
  });
  return { own: appOwnSections(rp), libraries, controllers: hands.length ? { running: projectRunning(p) } : null };
}

/** Hands settings belong to apps that take hand input where the platform runs the preset's hands; its readiness shows beside it. */
function handsModel(p, rp) {
  const m = rp.manifest, presets = (rp.handPresets ?? []).filter(preset => preset.id !== 'default');
  // An unset choice follows the list's first preset; a chosen one that was deleted stays chosen and says so.
  // `default` and `custom`, which an app may still hold from before, are no preset of the list: they read as unset.
  const chosenPreset = ['default', 'custom'].includes(m.handPreset) ? undefined : m.handPreset;
  const missingPreset = !!chosenPreset && !presets.some(preset => preset.id === chosenPreset);
  const appPreset = chosenPreset ?? presets[0]?.id ?? '', presetId = missingPreset ? '' : appPreset;
  if (presetId) refreshHandPresetStatus(presetId);
  const badge = presetId ? currentHandPresetBadge(presetId, rp.id) : null;
  return {
    select: selectModel('handPreset', appPreset, { options: presets.map(preset => preset.id), raw: true, defaultLabel: 'No presets', disabled: projectRunning(p) || !presets.length,
      optionLabels: { ...Object.fromEntries(presets.map(preset => [preset.id, preset.name])), ...(missingPreset ? { [appPreset]: 'Deleted preset (not available)' } : {}) } }),
    presetId,
    status: badge ? { projectId: rp.id, tone: badge.tone ?? 'neutral', label: badge.label ?? '', tooltip: badge.tip ?? '' } : null,
    // What hand plugins use (e.g. the tracking library version), after the preset's status.
    inUse: (state.plugins?.handsInUse ?? []).filter(item => item?.text).map(item => ({ text: item.text, running: !!item.running })),
  };
}

/** DEBUG: the Overlay switch and the Close button, saved for the app's next runs. */
function debugModel(rp) {
  // Presets: any of the Debug library's, in its order; a deleted one is silently gone. The overlay needs at least one.
  const layouts = activity.debug.layouts(), chosen = activity.debug.selection(rp);
  return {
    layouts: selectModel('debugLayouts', chosen, { options: layouts.map(layout => layout.id), optionLabels: Object.fromEntries(layouts.map(layout => [layout.id, layout.name])),
      raw: true, multiple: true, defaultLabel: layouts.length ? 'None' : 'No presets', disabled: !layouts.length }),
    overlay: { on: activity.debug.overlayOn(rp), empty: !chosen.length },
    closeButton: rp.manifest?.closeButton === true,
  };
}

/**
 * The GENERAL section's dropdowns and the switches under them, from the Run declaration; null when it declares none.
 * Switches placed in Render (Sync render with tracking) join them only where the app has no RENDER section (`renderShown` false).
 */
function generalModel(rp, { renderShown = true } = {}) {
  const view = projectRunView(rp);
  if (!view) return null;
  const fields = runParameterFields(rp, view);
  const core = view.entry.runPlatform.startsWith('core:');
  const displayWaiting = (monitorsRequest && !monitorsQuiet) || !state.monitorsLoaded || pluginRequests > 0 || !state.pluginsLoaded || (!shownSettings(rp.id).view(rp.id) && !shownSettings(rp.id).problem(rp.id));
  const dropdowns = fields.filter(f => f.group === 'dropdowns').map(f =>
    runDropdownModel(core && f.id === 'display' && displayWaiting ? { ...f, refreshing: true } : f));
  // Idle projection edits need the saved Run values; live edits use the running app's reported projection instead.
  const projectionWaiting = core && !rp.runShown && !view.facts.running;
  const switches = fields.filter(f => f.group === 'switches' || (f.group === 'render' && !renderShown)).map(f =>
    runSwitchModel(projectionWaiting && f.id === 'flat' ? { ...f, disabled: true } : f, core));
  return dropdowns.length || switches.length ? { dropdowns, switches } : null;
}

/**
 * The Run declaration's switches placed in the RENDER section, under its dropdowns. Sync render with tracking takes its
 * own cell with its steppers under it.
 */
function renderSwitchModels(rp) {
  const view = projectRunView(rp);
  if (!view) return { switches: [], syncRender: null };
  const core = view.entry.runPlatform.startsWith('core:');
  const fields = runParameterFields(rp, view).filter(f => f.group === 'render'), governor = fields.find(f => f.id === 'frameGovernor');
  return { switches: fields.filter(f => f !== governor).map(f => runSwitchModel(f, core)),
    syncRender: governor ? { toggle: runSwitchModel(governor, core), steppers: governorStepperModels(rp) } : null };
}

/**
 * Sync render with tracking's steppers under its switch, for a desktop app: the saved values, or while the app runs the
 * values that run uses. They follow the switch: off, or locked as it is, they are disabled too.
 */
function governorStepperModels(rp) {
  const view = projectRunView(rp);
  if (view?.entry.runPlatform !== 'core:desktop') return [];
  const governor = runParameterFields(rp, view).find(f => f.id === 'frameGovernor');
  if (!governor) return [];
  const running = view.facts.running, status = state.run?.status, epoch = state.run?.capture?.epoch;
  // A host that does not report the values cannot take them live either.
  const liveReady = GOVERNOR_TUNING.every(setting => typeof status?.[setting.key] === 'number');
  const saved = (rp.runShown ? shownSettings(rp.id).view(rp.id)?.values.general : null) ?? {};
  const disabled = !!governor.disabled || !governor.value || (running && !liveReady);
  const reason = governor.disabled ? governor.reason ?? governor.tooltip : !governor.value ? 'Turn on Sync render with tracking to change this.'
    : running && !liveReady ? 'This run cannot change it. Stop the app to change it.' : null;
  return GOVERNOR_TUNING.map(setting => ({
    name: setting.key, label: setting.label, unit: setting.unit, min: setting.min, max: setting.max, step: setting.step,
    value: (running ? pendingGovernorFor(setting.key) ?? status?.[setting.key] : saved[setting.key]) ?? setting.default,
    disabled, tooltip: reason ?? setting.tooltip, attributes: running ? { 'data-governor-run': epoch ?? '' } : {},
  }));
}

/** A stepper changed during a run: that run takes every stepper's value, and the saved ones stay as they are. */
export async function setGovernorTuningLive(p, input, key, value) {
  const runEpoch = input?.dataset.governorRun, status = state.run?.status;
  if (!runEpoch || runEpoch !== state.run?.capture?.epoch || !GOVERNOR_TUNING.every(setting => typeof status?.[setting.key] === 'number') || pendingGovernor) {
    renderDetail(true); return;
  }
  const tuning = { ...Object.fromEntries(GOVERNOR_TUNING.map(setting => [setting.key, status[setting.key]])), [key]: value };
  const request = pendingGovernor = { projectId: p.id, runEpoch, tuning };
  renderDetail(true);
  try {
    const applied = await api('POST', '/api/run/frame-governor', request);
    if (state.run?.capture?.epoch === runEpoch && projectRunning(p)) state.run.status = applied;
  } catch (error) {
    if (state.run?.capture?.epoch === runEpoch && projectRunning(p)) report(error);
  } finally {
    if (pendingGovernor === request) pendingGovernor = null;
    if (state.run?.capture?.epoch === runEpoch) renderDetail(true);
  }
}

function buildSettingsModel(p, rp) {
  const features = runSettingsFeatures(projectRunView(rp), { capabilities: platformCapabilities(rp.manifest, pluginsView()) });
  const hands = ['left', 'right'].filter((hand) => features.includes(`controller-${hand}`));
  const usesHands = features.includes('hands');
  Object.assign(settingsView, { p, rp, hands });
  const handsPart = usesHands ? handsModel(p, rp) : null;
  settingsView.handsKey = JSON.stringify(handsPart);
  const render = renderModel(rp);
  return {
    ownerId: rp.id, scope: `${rp.id}:${platformChoiceOf(rp.manifest)}`, features, recovery: runSettingsRecovery(p), presetsMenu: sharedRun(p),
    general: generalModel(rp, { renderShown: !!render }), mouse: features.includes('mouse') ? mouseModel(rp) : null, hands: handsPart,
    debug: features.includes('debug') ? debugModel(rp) : null, render: render && { ...render, ...renderSwitchModels(rp) }, app: appModel(p, rp, hands), actions: settingsActions,
  };
}

/**
 * The persistent element React draws the Settings and App cards into (it adds no box of its own). renderDetail may
 * clear #detail's other children, so it is put back as the last child whenever it is not there.
 */
export let settingsHost = null;

export function showSettings(el, p, rp, focused) {
  settingsHost ??= Object.assign(document.createElement('div'), { className: 'settings-host' });
  if (el.lastElementChild !== settingsHost) el.append(settingsHost);
  const model = buildSettingsModel(p, rp);
  showSettingsCard(settingsHost, model);
  restoreSettingsFocus(focused);
}

/**
 * The control inside `root` that has keyboard focus, with a field's caret or selection. A redraw makes the controls
 * again, which drops focus: read it before the redraw and give it back after it with giveFocusBack.
 */
export function focusIn(root) {
  const active = document.activeElement;
  if (!root || active === root || !root.contains(active)) return null;
  const selection = typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null;
  return { selector: fieldFocusSelector(active), element: active, selection };
}

export function giveFocusBack(root, focused) {
  // A control with no id or name is found again only if the redraw kept it, as the Run presets button is moved into the new heading.
  const control = focused.selector ? root.querySelector(focused.selector) : root.contains(focused.element) ? focused.element : null;
  if (!control) return;
  control.focus({ preventScroll: true });
  if (focused.selection && typeof control.selectionStart === 'number') control.setSelectionRange(...focused.selection);
  // A number field reports no caret, so typing would land after its value: select the value, as keyboard focus does.
  else if (control.type === 'number') control.select();
}

/**
 * The focused control in the Settings or App card, so a person who clicked into a field while the panel was still
 * loading keeps typing into it, and one who tabbed to a heading button tabs on from it.
 */
export function settingsFocus() {
  const card = document.activeElement?.closest('#component-settings'), focused = focusIn(card);
  return focused && { ...focused, scope: card.dataset.dropdownScope };
}

function restoreSettingsFocus(focused) {
  const card = $('#component-settings');
  // Another app or platform can use the same field names and ids: focus never moves to it.
  if (!focused || card?.dataset.dropdownScope !== focused.scope) return;
  giveFocusBack(card, focused);
}

/** The app has no Settings card in this view: its React tree and the menus the card held go. */
export function dropSettings() {
  hideSettingsCard();
  runPresetMenu?.close();
  settingsHost?.remove();
}

/** The card draws its field errors from the model (state.fieldErrors): draw it again, its controls left as they are. */
export function redrawSettingsCard() {
  const p = selected();
  if (!p?.manifest || p.manifest.kind !== 'app' || !settingsHost?.isConnected) return;
  showSettingsCard(settingsHost, buildSettingsModel(p, runProject(p)), { remount: false });
}

/** A status the card shows changed (a Hands readiness): drawn again from the page's state, its controls left as they are. */
export function refreshSettings() {
  const p = selected();
  if (!p?.manifest || p.manifest.kind !== 'app' || !settingsHost?.isConnected) return;
  const rp = runProject(p), features = runSettingsFeatures(projectRunView(rp), { capabilities: platformCapabilities(rp.manifest, pluginsView()) });
  if (!features.includes('hands') || JSON.stringify(handsModel(p, rp)) === settingsView.handsKey) return;
  showSettingsCard(settingsHost, buildSettingsModel(p, rp), { remount: false });
}


const previewPath = (p) => `/preview/${p.id.split('/').map(encodeURIComponent).join('/')}/`;

export const previewTokenKey = (p) => `panel.previewToken.${p.id}`;

function signalPreviewProjection(p, flat) {
  const route = previewPath(p), projection = flat ? 'orthographic' : 'perspective';
  previewProjectionChannel?.postMessage({ route, projection });
  legacyPreviewProjectionChannel?.postMessage({ route, projection });
  const token = sessionStorage.getItem(previewTokenKey(p));
  if (token) void api('POST', '/api/preview/projection', { route, token, projection }).catch(report);
}


export async function startManagedRun(p, mode, flat, request) {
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


export async function stopManagedRun() {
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
export function vscodeLink(workspaceRelative) {
  const root = (state.repo ?? '').replace(/\\/g, '/');
  return `vscode://file/${root}/${workspaceRelative}`.replace(/ /g, '%20');
}

export let pendingRunValues;
export let cursorPreviewImages;
export let ANTIALIAS_MENU_CHOICES;
export let wiredSliders;
export let settingsView;
export let settingsActions;
export let previewProjectionChannel;
export let legacyPreviewProjectionChannel;

export function init() {

pendingRunValues = state.pendingRunValues;

/**
 * The cursor itself, whole, as the runtime draws it: the scene arrow, the drawn system pointer (System, and Auto where it
 * resolves to the system pointer), or the ring. A data URL and its width-to-height ratio, made once per style; null before
 * the drawing code has loaded. Its size follows the scale (cursorPreviewShare).
 */
cursorPreviewImages = new Map();

ANTIALIAS_MENU_CHOICES = [...ANTIALIAS_CHOICES].sort(([a], [b]) => antialiasOrder(a) - antialiasOrder(b));

// Mouse Scale and App ranges: the number is the form field; the slider only mirrors and commits it (drawn by the React blocks).
wiredSliders = new WeakSet();


/**
 * The Runtime and Application cards are React (react/settings-card.tsx). They draw one model, built here from the panel's
 * state: Runtime's GENERAL, MOUSE, HANDS, DEBUG and RENDER where the active Run platform applies them, and the Application
 * card's tabs, always present. `p` is the app on the tab shown, whose run lock applies; `rp` is the app as the Run tab
 * shows it.
 */
settingsView = state.settingsView;

settingsActions = {
  animateHeights: (render) => animateDetailHeights(render),
  presetsSlot,
  syncRunPresets: (slot) => syncRunPresets(slot),
  // The controller map stays imperative (controller-mapping.js): the island is filled and wired here, and undone on removal.
  // Its bindings are the Headset Run value `controllers`, so a binding edit is a Run edit the block's preset menu shows.
  mountControllers(island) {
    const { p, rp, hands } = settingsView, running = projectRunning(p);
    const saved = () => shownSettings(rp.id).view(rp.id)?.values?.controllers ?? null;
    const edit = (change) => saveRunChoice(rp.id, () => shownSettings(rp.id).edit(rp.id, (view) => runGroupValues(view.values, 'controllers', change(view.values.controllers ?? null))), { name: 'controllers' });
    fillControllerSettings(island, rp, { running, hands, saved });
    void mountControllerSettings(island.querySelector('[data-controller-settings]'), rp, { api, report, running, saved, edit });
    return () => { void mountControllerSettings(null, null, { api, report }); };
  },
  afterRender: (card) => watchStatusFields(card),
};

previewProjectionChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('app-preview-projection');

legacyPreviewProjectionChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('xrb-preview-projection');
}
