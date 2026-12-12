// The Run page's decisions as data: which checked declaration runs a project, its values, fields with the DOM names the
// page and launch read, what one field edit writes and what follows it, and the settings sections it owns. Pure:
// observations (manifest, preferences, facts, monitors, providers) are supplied; no DOM, storage, network or clock.
// Platform knowledge lives only in declarations; the page renders these answers with its existing widgets.
import { BUILTIN_RUN_ENTRIES, RESERVED_RUN_MARKERS } from './platform-declarations.js';
import { displayChipLabel, displayOptions, runChipObservations, runEntryFor, runFeatureTabs, runFields, runProjection, runRegistry, runSnapshot, writeParameter } from './run-model.js';
import { runParameterTags } from './run-parameter-summary.js';

/**
 * The panel's Run registry: the built-in entries and each platform's checked declaration with the owner identity the
 * server serves for it (`platformRunOwners`); the page never chooses an owner. Without a served owner a declaration is
 * left out, as is any served one naming a built-in platform.
 * @param {{ platformRuns?: Record<string, object>, platformRunOwners?: Record<string, { runPlatform: string, builds?: object | null }> } | null | undefined} plugins
 */
export function pageRunRegistry(plugins) {
  const runs = plugins?.platformRuns ?? {}, owners = plugins?.platformRunOwners ?? {};
  const builtin = new Set(BUILTIN_RUN_ENTRIES.map(entry => entry.ownerKey));
  const declared = Object.entries(runs).flatMap(([ownerKey, declaration]) => {
    const owner = Object.hasOwn(owners, ownerKey) ? owners[ownerKey] : null;
    return owner && typeof owner.runPlatform === 'string' && !builtin.has(ownerKey)
      ? [{ declaration, runPlatform: owner.runPlatform, ownerKey, builds: owner.builds ?? null }] : [];
  });
  return runRegistry([...BUILTIN_RUN_ENTRIES, ...declared], { reservedMarkers: [...RESERVED_RUN_MARKERS] });
}

/** The browser preferences a declaration binds (Fullscreen, 2D, Dev server), by preference name. */
export const runPreferenceNames = declaration => declaration.parameters.flatMap(p => p.binding && 'preference' in p.binding ? [p.binding.preference] : []);

/** The current app-level Run preference key, followed by its historical read aliases in precedence order. */
export function runPreferenceKeys(name, { preferenceId, projectId, platformChoice }) {
  return [`panel.${name}.${preferenceId}`, `panel.${name}.${projectId}`, `panel.${name}.${projectId}.${platformChoice}`];
}

/** Resolve supplied storage strings without IO; only a used legacy alias asks for a compatibility copy. */
export function runPreferenceRead(keys, saved) {
  const index = saved.findIndex(value => value !== null);
  return { value: index < 0 ? undefined : saved[index] === '1', copy: index > 0 ? { key: keys[0], value: saved[index] } : null };
}

/**
 * Facts only field evaluation sees. A saved display whose provider is disabled unlocks the Fullscreen switch, which
 * shows the saved choice; what Run starts, its chips and Custom comparison still count that display as fullscreen.
 */
const FIELD_ONLY_FACTS = new Set(['displayUnavailable']);

/**
 * One project's Run view: its registered declaration (null when its platform declares nothing), the facts its fields
 * judge, the facts its values judge and the snapshot of its values (stored, as run, effective).
 * @param {object} registry
 * @param {{ manifest: object | null | undefined, preferences?: Record<string, boolean | undefined>, runDefaults?: Record<string, boolean> | null, facts?: Record<string, unknown> }} source
 */
export function runView(registry, { manifest, preferences = {}, runDefaults = null, facts = {} }) {
  const entry = manifest ? runEntryFor(registry, manifest) : null;
  if (!entry) return null;
  const valueFacts = Object.fromEntries(Object.entries(facts).filter(([name]) => !FIELD_ONLY_FACTS.has(name)));
  const snapshot = runSnapshot(entry.declaration, { manifest, preferences, runDefaults, ownerKey: entry.ownerKey, facts: valueFacts });
  return { entry, facts, valueFacts, snapshot };
}

/** Registered option sources: Display's monitors and display providers (Desktop), or monitors only (Browser). */
const OPTION_SOURCES = { displays: { monitorsOnly: false }, monitors: { monitorsOnly: true } };
/**
 * The option sources a view's fields read, from the observed monitors and display providers.
 * @param {{ monitors?: object[], providers?: object[], disabled?: string[], loaded?: boolean }} observed
 */
export function runOptionSources(view, observed) {
  const sources = {};
  for (const p of view.entry.declaration.parameters) {
    const source = Object.hasOwn(OPTION_SOURCES, p.optionSource ?? '') ? OPTION_SOURCES[p.optionSource] : null;
    if (source) sources[p.optionSource] = displayOptions({ ...observed, value: view.snapshot.values[p.id], monitorsOnly: source.monitorsOnly });
  }
  return sources;
}

/** Display identities whose summary label may have been cached, selected by declared option source, not parameter id. */
export function runSummaryDisplays(view) {
  return [...new Set(view.entry.declaration.parameters.filter(p => p.summary && Object.hasOwn(OPTION_SOURCES, p.optionSource ?? ''))
    .map(p => view.snapshot.effective[p.id].display).filter(display => display !== 'desktop'))];
}

/**
 * Snapshot-based chips, never live field values or field-only availability labels. The page supplies cached names and
 * executes the returned remember effects; source-specific label policy and declared order/visibility remain pure.
 */
export function runSummary(view, observed = {}) {
  const labels = {}, remember = [];
  for (const p of view.entry.declaration.parameters) {
    if (!p.summary || !Object.hasOwn(OPTION_SOURCES, p.optionSource ?? '')) continue;
    const resolved = displayChipLabel(view.snapshot.effective[p.id], observed);
    labels[p.id] = () => resolved.label;
    if (resolved.remember) remember.push(resolved.remember);
  }
  return { tags: runParameterTags(runChipObservations(view.entry.declaration, view.snapshot.effective, { facts: view.valueFacts, labels })), remember };
}

const capitalized = id => id.charAt(0).toUpperCase() + id.slice(1);
const kebab = id => id.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
/**
 * The DOM names of one field, kept as the page has always named them: the built-in platforms' dropdowns by parameter id
 * and their switches as `act-<id>` on Run (Run reads them) or `data-run-option` in the Run dialog, a forced switch with
 * neither; a declaring owner's fields in its own namespace (`<owner>Inputs`, `act-<owner>-<id>`, `data-<owner>-input`).
 * @returns {{ name?: string, id?: string, labelId?: string, attributes: Record<string, string> }}
 */
export function runFieldDom(entry, field, { dialog = false } = {}) {
  const core = entry.runPlatform.startsWith('core:'), owner = entry.ownerKey, prefix = dialog ? 'dialog-' : '';
  if (field.group === 'platform-row') return { id: `act-${field.id}`, attributes: {} };
  if (field.control !== 'switch') return { name: core ? field.id : `${owner}${dialog ? 'Dialog' : ''}${capitalized(field.id)}`, attributes: {} };
  const labelId = `${prefix}settings-${core ? 'run' : owner}-${kebab(field.id)}-label`;
  if (!core) return { labelId, id: `${prefix}act-${owner}-${field.id}`, attributes: { [`data-${owner}-input`]: field.id } };
  if (field.forced) return { labelId, attributes: {} };
  return dialog ? { labelId, attributes: { 'data-run-option': field.id } } : { labelId, id: `act-${field.id}`, attributes: {} };
}

/**
 * The fields a view shows on Run (`dialog: false`, with its Platform row) or in the Run dialog, each with its DOM names.
 * @param {{ sources?: object, live?: Record<string, unknown>, dialog?: boolean, factsPending?: boolean }} context
 */
export function runFieldViews(view, { sources = {}, live = {}, dialog = false, factsPending = false } = {}) {
  const { entry, facts, snapshot } = view;
  return runFields(entry.declaration, { values: snapshot.values, facts, sources, live, dialog, factsPending })
    .map(field => ({ ...field, dom: runFieldDom(entry, field, { dialog }) }));
}

/**
 * One field edit, written through its declaration under the checked owner: the new manifest, or the browser preference
 * to set. A multi-select keeps a saved choice the platform does not offer now (Hands with no hand provider here) for
 * where it is offered; a dropdown of a compound projection writes only what that choice sets.
 * @param {{ checked?: boolean, value?: string }} input the switch's state, or the dropdown's value (a multi-select's JSON list)
 * @returns {{ param: object, manifest: object, preference: { name: string, value: boolean } | null } | null}
 */
export function runParameterEdit(view, id, input, { manifest, runDefaults = null }) {
  const param = view.entry.declaration.parameters.find(candidate => candidate.id === id);
  if (!param) return null;
  const stored = view.snapshot.stored[id];
  let value;
  if (param.control === 'switch') value = input.checked === true;
  else if (param.control === 'multi-select') {
    const chosen = JSON.parse(input.value || '[]'), offered = view.snapshot.values[id];
    value = [...chosen, ...stored.filter(option => !offered.includes(option) && !chosen.includes(option))];
  } else {
    const projection = param.binding && 'projection' in param.binding ? runProjection(param.binding.projection) : null;
    value = projection ? projection.fromOption(input.value, stored) : input.value;
  }
  const written = writeParameter(param, value, manifest, { ownerKey: view.entry.ownerKey, runDefaults, edit: true });
  return { param, ...written };
}

/**
 * What follows one edit. A browser preference: `live` when the running app's view channel takes it on Run (it re-renders
 * once that app confirms), else a redraw where something else shows it (its chip; the Run dialog always redraws). A
 * manifest value: a switch saves in the background and rolls back with Not saved; a dropdown is awaited with its spinner,
 * a multi-select rolls back on failure too.
 * @param {{ param: object, preference: object | null }} edit
 * @param {{ dialog?: boolean, liveChannel?: boolean }} context `liveChannel`: the page's channel takes live values now
 */
export function runEditEffects(edit, { dialog = false, liveChannel = false } = {}) {
  const { param } = edit;
  if (edit.preference) {
    const live = !dialog && !!param.live && liveChannel;
    return { kind: 'preference', live, render: dialog || (!!param.summary && !live) };
  }
  if (param.control === 'switch') return { kind: 'manifest', await: false, rollback: true };
  return { kind: 'manifest', await: true, rollback: param.control === 'multi-select' };
}

/**
 * The settings sections a project's platform owns, in declaration order, judged on its stored values with the
 * platform's served capabilities (its target's when it declares none).
 * @param {{ capabilities?: Record<string, boolean> | null }} context
 */
export function runSettingsFeatures(view, { capabilities = null } = {}) {
  if (!view) return [];
  const declaration = { ...view.entry.declaration, capabilities: capabilities ?? view.entry.declaration.capabilities };
  return runFeatureTabs(declaration, { values: view.snapshot.stored, facts: view.facts });
}
