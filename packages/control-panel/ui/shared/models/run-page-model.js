// The Run page's decisions as data: which checked declaration runs a project, its values, fields with the DOM names the
// page and launch read, what one field edit writes and what follows it, and the settings sections it owns. Pure:
// observations (manifest, preferences, facts, monitors, providers) are supplied; no DOM, storage, network or clock.
// Platform knowledge lives only in declarations; the page renders these answers with its existing widgets.
import { BUILTIN_RUN_ENTRIES, RESERVED_RUN_MARKERS } from './platform-declarations.js';
import { displayOptions, runFeatureTabs, runFields, runProjection, runRegistry, writeParameter } from './run-model.js';
import { resolveRun } from './run-resolver.js';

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

/** One project's declared view, or null when its platform declares nothing. */
export function runView(registry, source) {
  return resolveRun({ operation: 'view', registry, ...source });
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
  return runFields(entry.declaration, { values: snapshot.values, stored: snapshot.stored, facts, sources, live, dialog, factsPending })
    .map(field => ({ ...field, dom: runFieldDom(entry, field, { dialog }) }));
}

/**
 * One field edit, written through its declaration under the checked owner: the new manifest, or the browser preference
 * to set. A multi-select's saved choice the field does not show (Hands with no hand provider here) stays saved; a
 * dropdown of a compound projection writes only what that choice sets.
 * @param {{ checked?: boolean, value?: string }} input the switch's state, or the dropdown's value (a multi-select's JSON list)
 * @param {{ manifest: object, runDefaults?: object|null, factsPending?: boolean }} context `factsPending` as the field was drawn
 * @returns {{ param: object, value: unknown, manifest: object, preference: { name: string, value: boolean } | null } | null}
 */
export function runParameterEdit(view, id, input, { manifest, runDefaults = null, factsPending = false }) {
  const param = view.entry.declaration.parameters.find(candidate => candidate.id === id);
  if (!param) return null;
  const stored = view.snapshot.stored[id];
  let value;
  if (param.control === 'switch') value = input.checked === true;
  else if (param.control === 'multi-select') {
    // Only what the field shows can be checked or unchecked: a hidden saved choice is kept for a platform that runs it.
    const chosen = JSON.parse(input.value || '[]'), shown = runFieldViews(view, { factsPending }).find(field => field.id === id)?.options ?? [];
    const hidden = Array.isArray(stored) ? stored.filter(option => !shown.some(item => item.value === option) && param.options?.some(item => item.value === option)) : [];
    value = [...chosen.filter(option => shown.some(item => item.value === option)), ...hidden];
  } else {
    const projection = param.binding && 'projection' in param.binding ? runProjection(param.binding.projection) : null;
    value = projection ? projection.fromOption(input.value, stored) : input.value;
  }
  const written = writeParameter(param, value, manifest, { ownerKey: view.entry.ownerKey, runDefaults, edit: true });
  return { param, value, ...written };
}

/**
 * What follows one edit. A browser preference: `live` when the running app's view channel takes it on Run. Redraw
 * the projection mode with the pending switch value, without waiting for the host to confirm. A
 * manifest value: a switch saves in the background and rolls back with Not saved; a dropdown is awaited with its spinner,
 * a multi-select rolls back on failure too.
 * @param {{ param: object, preference: { name: string } | null }} edit
 * @param {{ dialog?: boolean, liveChannel?: boolean }} context `liveChannel`: the page's channel takes live values now
 */
export function runEditEffects(edit, { dialog = false, liveChannel = false } = {}) {
  const { param } = edit;
  if (edit.preference) {
    const live = !dialog && !!param.live && liveChannel;
    return { kind: 'preference', live, render: live ? edit.preference.name === 'flat' : dialog || !!param.summary };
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
