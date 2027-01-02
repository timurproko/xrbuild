import { pluginsRebuilding, pluginsView, settledPluginsView } from '../loading.js';
import { pageRunRegistry, runFactsPending, runPreferenceNames, runView, runOptionSources, runFieldViews } from '../../../shared/models/run-page-model.ts';
import { state } from '../core.js';
import { projectRunning, headsetRunning, runOverrides, handsOffered, handsRunOnPlatform, presentProject, projectSurface, runProject } from '../detail.js';
import { activity, busyFields } from '../api.js';
import { runEntryFor } from '../../../shared/models/run-model.ts';
import { renderDetail } from '../workflow.js';
import { buildsForHeadset } from './settings-models.js';
import { devPreference } from './preferences.js';
import { handsProblem, withHeadsetInput } from '../../../shared/models/headset-inputs.ts';
import { pendingRunValues } from '../run-params.js';
import { liveModeView } from '../detail/live-mode.ts';

// ---- Run parameters: one renderer for every platform's declaration (run-page-model.js decides, this draws) ----

/** The panel's Run registry, built from the declarations and owner identities the server serves. */
let pageRunRegistryCache = { key: null, registry: null };

export function panelRunRegistry() {
  const plugins = pluginsView(), key = JSON.stringify([plugins?.platformRuns ?? null, plugins?.platformRunOwners ?? null]);
  if (pageRunRegistryCache.key !== key) pageRunRegistryCache = { key, registry: pageRunRegistry(plugins) };
  return pageRunRegistryCache.registry;
}

export const displayProviderOff = (m) => (state.plugins?.disabled ?? []).some((plugin) => plugin.role === 'display' && plugin.name === m?.display);

/** What the Run declarations' conditions read, observed once for every platform. */
export function runFacts(p, m = p.manifest) {
  const run = state.run, running = projectRunning(p), started = running && run.phase === 'running';
  return {
    running, busy: !!run && run.phase !== 'idle', runReady: started,
    governorSwitchable: started && !!run.capture?.epoch && typeof run.status?.frameGovernor === 'boolean' && pendingGovernor?.runEpoch !== run.capture.epoch,
    viewSwitchable: started && !!run.channelUrl && (!run.switchView || !!run.switchable),
    // A list read while plugins rebuild can lack the hand provider being rebuilt: the Hands tab follows the one read before.
    handsAvailable: handsOffered(p, m), handsRun: handsRunOnPlatform(p, m, settledPluginsView()), displayUnavailable: displayProviderOff(m), handsPresetMissing: !!p.runSettingsView?.problems?.some((problem) => problem.field === 'hand'),
    devAvailable: !!p.canDev, debugAvailable: !!activity.debug.available, buildsForHeadset: buildsForHeadset({ ...p, manifest: m }),
    testProject: m?.kind !== 'app',
    // The tab the settings are drawn on, named as the slot table names it (Run's internal surface is 'display').
    surface: { display: 'run', build: 'build', publish: 'publish' }[projectSurface(p)] ?? 'run',
  };
}

/** The choices a Run declaration binds outside the manifest: the app's saved ones, and this browser's Dev server. */
export const runPreferences = (p, declaration) => Object.fromEntries(runPreferenceNames(declaration).map((name) => [name, name === 'dev' ? devPreference(p) : p.runChoices?.[name]]));

/** Whether the screen list can call the app's saved screen gone: it is read, and not being read again for that screen's slot. */
const screensKnown = (p) => state.monitorsLoaded && !state.monitorSlotsAsked?.has(p?.runSettingsView?.values.general?.monitor);

/** The app's saved screen as the Display field names it: a connected one by its option, else the label it was chosen with. */
export function pickedMonitor(p) {
  const view = p.runSettingsView, slot = view?.values.general?.monitor;
  if (view?.pendingMonitor) return { option: view.pendingMonitor };
  if (!slot || slot === 'primary') return { option: 'primary' };
  const screen = state.monitors.find((candidate) => candidate.slots?.includes(slot));
  return screen ? { option: screen.option } : { option: slot, label: view.monitor?.label ?? 'Selected monitor' };
}

/** The app's Run declaration, the facts it judges and its values (stored, as run, effective), or null. */
export function projectRunView(p, m = p?.manifest) {
  if (!p || !m) return null;
  // Input changes while a headset app runs: its field and the tabs it shows follow this run's choice over the saved one.
  const live = headsetRunning(p) ? runOverrides(p)?.headset : undefined;
  if (live) for (const [key, on] of [['hands', live.hands], ['controllers', live.controllers]]) if (typeof on === 'boolean') m = withHeadsetInput(m, key, on);
  const mode = headsetRunning(p) && projectSurface(p) === 'display' ? liveModeView(p)?.confirmed : null;
  if (mode) m = { ...m, headset: { ...m.headset, mode } };
  const registry = panelRunRegistry(), facts = runFacts(p, m);
  const entry = runEntryFor(registry, m);
  if (!entry) return null;
  const preferences = runPreferences(p, entry.declaration);
  // An unbuilt app starts from source. Keep that override separate from the saved Dev switch.
  const preferenceOverrides = 'dev' in preferences && !p.entryExists ? { dev: true } : undefined;
  // A provider missing while plugins rebuild is not called unavailable: it may only be being rebuilt.
  const screens = { monitors: screensKnown(p) ? state.monitors : undefined, monitor: pickedMonitor(p), providers: state.pluginsLoaded && !pluginsRebuilding() ? state.plugins?.providers ?? [] : undefined };
  return runView(registry, { manifest: m, preferences, preferenceOverrides, runDefaults: p.runDefaults ?? null, facts, screens });
}

/**
 * Whether the plugin facts of app `p`'s view are pending (run-page-model.ts runFactsPending), as its fields are drawn and
 * edited; `settled` is what the plugin list read before a running rebuild says.
 */
export const viewFactsPending = (p, view) => runFactsPending(view, { loaded: state.pluginsLoaded, rebuilding: pluginsRebuilding(),
  settled: { handsAvailable: handsOffered(p, p.manifest, settledPluginsView()) } });

/** The Sync render with tracking change waiting for the running host: `{ projectId, runEpoch, enabled }` or `{ ..., tuning }`. */
let pendingGovernor = null;
/** Shows a Frame governor change at once, before the run confirms it; the request is released when it settles. */
export const holdGovernorRequest = (request) => (pendingGovernor = request);
export const releaseGovernorRequest = (request) => { if (pendingGovernor === request) pendingGovernor = null; };
export const governorRequestHeld = () => pendingGovernor;

export const pendingGovernorFor = (key) => pendingGovernor && pendingGovernor.runEpoch === state.run?.capture?.epoch
  ? (key === 'frameGovernor' ? pendingGovernor.enabled : pendingGovernor.tuning?.[key]) : undefined;

/** Launch backend: what the running app reports takes precedence over saved choices only for that run. */
export const runningValues = () => ({
  flat: pendingRunValue('flat') ?? !!state.run?.flat, dev: state.run?.mode === 'dev',
  frameGovernor: pendingGovernorFor('frameGovernor') ?? state.run?.status?.frameGovernor,
});

/**
 * A live run value the user just chose, shown until the running app reports it (or refuses it, or a few seconds pass):
 * renders in between, from a status or run event that still carries the old value, never flick the control back.
 */
export const PENDING_RUN_MS = 5000;

export function pendingRunValue(name) {
  const held = pendingRunValues.get(name);
  if (!held) return undefined;
  if (held.startedMs !== state.run?.startedMs || held.projectId !== state.run?.projectId || Date.now() - held.at > PENDING_RUN_MS) { pendingRunValues.delete(name); return undefined; }
  return held.value;
}

export function holdRunValue(name, value) {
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
export function selectModel(name, value, opts = {}) {
  const locked = opts.disabled || opts.readonly;
  return { name, value: opts.multiple ? value : value ?? '', options: opts.options, labels: { ...opts.labels, ...opts.optionLabels }, raw: !!opts.raw, multiple: !!opts.multiple,
    defaultLabel: opts.defaultLabel ?? '', placeholder: opts.placeholder, disabledOptions: opts.disabledOptions, marks: opts.marks, details: opts.optionDetails,
    disabled: !!opts.disabled, title: opts.title, busyLabel: opts.busyLabel ?? null, busyDetail: opts.busyDetail ?? null, attributes: opts.attributes, error: locked ? null : state.fieldErrors[name] ?? null, busy: busyFields.has(name) };
}

/** The screens and plugins are still the ones the page before an Update knew (state.knownLists): this page has not read both. */
const fromKnownLists = () => state.knownLists && (!state.monitorsLoaded || !state.pluginsLoaded);

export const runDropdownModel = (f) => {
  // A list drawn from what the page before an Update knew keeps its value while it refreshes, disabled, and reads Refreshing.
  const known = f.refreshing && fromKnownLists();
  return { label: f.label, ...selectModel(f.dom.name, f.value, { options: f.options.map((option) => option.value),
    optionLabels: { ...Object.fromEntries(f.options.map((option) => [option.value, option.label])), ...(f.valueLabel !== undefined ? { [f.value]: f.valueLabel } : {}) }, raw: true, multiple: f.control === 'multi-select',
    // A screen that cannot be told from another one is shown, but cannot be chosen.
    disabledOptions: f.options.map((option) => option.value).filter((value) => value.startsWith('desktop:unidentified-')),
    disabled: f.disabled || known, title: f.tooltip ?? undefined, busyLabel: f.refreshing && !known ? 'Refreshing' : null, busyDetail: known ? 'Refreshing' : null,
    attributes: { 'data-run-param': f.id } }) };
};

/** A labelled switch on the line under the dropdowns; a forced one shows checked and disabled with its reason. */
export function runSwitchModel(f, core) {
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
export const runRowToggle = (f) => ({ id: f.dom.id, label: f.label, checked: !!f.value, disabled: !!f.disabled, tooltip: f.tooltip ?? null, runParam: f.id });

/**
 * The app's Run fields from its declaration: dropdowns two to a row, then the switches on a line below them; `row` is
 * what sits on the Platform row. The Run dialog (`dialog`) leaves the Platform row out.
 */
export function runParameterFields(p, view = projectRunView(p), { dialog = false } = {}) {
  if (!view) return [];
  const disabled = (state.plugins?.disabled ?? []).filter((plugin) => plugin.role === 'display').map((plugin) => plugin.name);
  const sources = runOptionSources(view, { monitor: pickedMonitor(p), monitors: state.monitors, providers: state.plugins?.providers ?? [], disabled, loaded: state.pluginsLoaded && screensKnown(p), rebuilding: pluginsRebuilding() });
  const fields = runFieldViews(view, { sources, live: runningValues(), dialog, factsPending: viewFactsPending(p, view) });
  if (!dialog && view.entry.runPlatform === 'core:desktop' && view.facts.running) {
    const governor = fields.find(f => f.id === 'frameGovernor');
    if (governor) governor.dom.attributes['data-governor-run'] = state.run.capture?.epoch ?? '';
  }
  return fields;
}

/** The Headset Run's Hands blocker (a Run reads the selected Hands preset even with Hands off), shown at Start with the panel's own message for it: a deleted preset and a damaged library need different repairs. The Hands tab opens so it can be repaired without ticking Hands. */
/** It reads the Run tab's own view, as Start launches that one, whichever tab Start is pressed from. */
export const headsetRunBlocker = (p) => (p?.served && handsProblem(presentProject(p.served, 'display').runSettingsView)) || null;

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
