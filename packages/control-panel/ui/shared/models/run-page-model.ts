// The Run page's decisions as data: which checked declaration runs a project, its values, fields with the DOM names the
// page and launch read, what one field edit writes and what follows it, and the settings sections it owns. Pure:
// observations (manifest, preferences, facts, monitors, providers) are supplied; no DOM, storage, network or clock.
// Platform knowledge lives only in declarations; the page renders these answers with its existing widgets.
import { BUILTIN_RUN_ENTRIES, RESERVED_RUN_MARKERS } from './platform-declarations.ts';
import { displayOptions, evaluateCondition, runFeatureTabs, runFields, runProjection, runRegistry, valueFacts, writeParameter, type PickedMonitor, type RunFieldDescriptor, type RunOptionSource, type RunRegistry, type RunRegistryEntry } from './run-model.ts';
import { resolveRun, type ResolvedRunView, type RunViewSource } from './run-resolver.ts';
import type { CheckedRunDeclarationV1, CheckedRunParameterV1 } from './run-declaration.js';

type Manifest = Record<string, any>;

export interface PlatformRunOwner { runPlatform: string; builds?: { target: string; platform?: string } | null }
export interface RunFieldDom { name?: string; id?: string; labelId?: string; attributes: Record<string, string> }
export interface RunFieldView extends RunFieldDescriptor { dom: RunFieldDom }
export type RunView = ResolvedRunView;
export interface RunEdit<M extends object = object> { param: CheckedRunParameterV1; value: unknown; manifest: M; preference: { name: string; value: boolean } | null }
export type RunEditEffects =
  | { kind: 'preference'; live: boolean; render: boolean }
  | { kind: 'manifest'; await: boolean; rollback: boolean };

/**
 * The panel's Run registry: the built-in entries and each platform's checked declaration with the owner identity the
 * server serves for it (`platformRunOwners`); the page never chooses an owner. Without a served owner a declaration is
 * left out, as is any served one naming a built-in platform.
 */
export function pageRunRegistry(plugins: { platformRuns?: Record<string, Readonly<CheckedRunDeclarationV1>>; platformRunOwners?: Record<string, PlatformRunOwner> } | null | undefined): RunRegistry {
  const runs = plugins?.platformRuns ?? {}, owners = plugins?.platformRunOwners ?? {};
  const builtin = new Set(BUILTIN_RUN_ENTRIES.map(entry => entry.ownerKey));
  const declared = Object.entries(runs).flatMap(([ownerKey, declaration]) => {
    const owner = Object.hasOwn(owners, ownerKey) ? owners[ownerKey] : null;
    return owner && typeof owner.runPlatform === 'string' && !builtin.has(ownerKey)
      ? [{ declaration, runPlatform: owner.runPlatform, ownerKey, builds: owner.builds ?? null }] : [];
  });
  return runRegistry([...BUILTIN_RUN_ENTRIES, ...declared] as RunRegistryEntry[], { reservedMarkers: [...RESERVED_RUN_MARKERS] });
}

/** The browser preferences a declaration binds (Fullscreen, 2D, Dev server), by preference name. */
export const runPreferenceNames = (declaration: Readonly<CheckedRunDeclarationV1>): string[] => declaration.parameters.flatMap(p => p.binding && 'preference' in p.binding ? [p.binding.preference] : []);

/** The current app-level Run preference key, followed by its historical read aliases in precedence order. */
export function runPreferenceKeys(name: string, { preferenceId, projectId, platformChoice }: { preferenceId: string; projectId: string; platformChoice: string }): string[] {
  return [`panel.${name}.${preferenceId}`, `panel.${name}.${projectId}`, `panel.${name}.${projectId}.${platformChoice}`];
}

/** Resolve supplied storage strings without IO; only a used legacy alias asks for a compatibility copy. */
export function runPreferenceRead(keys: string[], saved: (string | null)[]): { value: boolean | undefined; copy: { key: string; value: string } | null } {
  const index = saved.findIndex(value => value !== null);
  return { value: index < 0 ? undefined : saved[index] === '1', copy: index > 0 ? { key: keys[0]!, value: saved[index]! } : null };
}

/** One project's declared view, or null when its platform declares nothing. */
export function runView(registry: RunRegistry, source: Omit<RunViewSource, 'operation' | 'registry'>): RunView | null {
  return resolveRun({ operation: 'view', registry, ...source });
}

/** Registered option sources: Display's monitors and display providers (Desktop), or monitors only (Browser). */
const OPTION_SOURCES: Record<string, { monitorsOnly: boolean }> = { displays: { monitorsOnly: false }, monitors: { monitorsOnly: true } };
/**
 * The option sources a view's fields read, from the observed monitors and display providers.
 */
export function runOptionSources(view: RunView, observed: { monitor?: PickedMonitor; monitors?: object[]; providers?: object[]; disabled?: string[]; loaded?: boolean; rebuilding?: boolean }): Record<string, RunOptionSource> {
  const sources: Record<string, RunOptionSource> = {};
  for (const p of view.entry.declaration.parameters) {
    const optionSource = 'optionSource' in p ? p.optionSource : undefined;
    const source = optionSource && Object.hasOwn(OPTION_SOURCES, optionSource) ? OPTION_SOURCES[optionSource] : null;
    if (source && optionSource) sources[optionSource] = displayOptions({ ...observed, value: view.snapshot.values[p.id] as { display?: string; monitor?: number }, monitorsOnly: source.monitorsOnly } as Parameters<typeof displayOptions>[0]);
  }
  return sources;
}

const capitalized = (id: string): string => id.charAt(0).toUpperCase() + id.slice(1);
const kebab = (id: string): string => id.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
/**
 * The DOM names of one field, kept as the page has always named them: the built-in platforms' dropdowns by parameter id
 * and their switches as `act-<id>` on Run (Run reads them) or `data-run-option` in the Run dialog, a forced switch with
 * neither; a declaring owner's fields in its own namespace (`<owner>Inputs`, `act-<owner>-<id>`, `data-<owner>-input`).
 */
export function runFieldDom(entry: Readonly<RunRegistryEntry>, field: Pick<RunFieldDescriptor, 'id' | 'control' | 'group' | 'forced'>, { dialog = false }: { dialog?: boolean } = {}): RunFieldDom {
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
 */
export function runFieldViews(view: RunView, { sources = {}, live = {}, dialog = false, factsPending = false }: { sources?: Record<string, RunOptionSource>; live?: Record<string, unknown>; dialog?: boolean; factsPending?: boolean } = {}): RunFieldView[] {
  const { entry, facts, snapshot } = view;
  return runFields(entry.declaration, { values: snapshot.values, stored: snapshot.stored, facts, sources, live, dialog, factsPending })
    .map(field => ({ ...field, dom: runFieldDom(entry, field, { dialog }) }));
}

/**
 * Whether the facts the fields read from the plugins are pending: not read yet (`loaded` false), or read while plugins
 * rebuild (`rebuilding`) and hiding a saved choice of a multi-select (Hands in Input), which may be hidden only until the
 * rebuild ends. Pending, the field keeps that choice checked and reads Refreshing. Given the facts read before the rebuild
 * (`settled`), only a choice they offered is pending: one hidden before the rebuild too stays hidden.
 */
export function runFactsPending(view: RunView, { loaded, rebuilding, settled }: { loaded: boolean; rebuilding: boolean; settled?: Record<string, unknown> }): boolean {
  if (!loaded) return true;
  if (!rebuilding) return false;
  const { declaration } = view.entry, stored = view.snapshot.stored;
  const before = settled && { values: stored, facts: valueFacts(declaration, stored, { ...view.valueFacts, ...settled }), capabilities: declaration.capabilities };
  return declaration.parameters.some(p => p.control === 'multi-select' && (view.unavailable[p.id] ?? []).some(value => {
    const option = p.options?.find(o => o.value === value);
    return !before || !option?.availableWhen || evaluateCondition(option.availableWhen, before);
  }));
}

/**
 * One field edit, written through its declaration under the checked owner: the new manifest, or the browser preference
 * to set. A multi-select's saved choice the field does not show (Hands with no hand provider here) stays saved; a
 * dropdown of a compound projection writes only what that choice sets.
 * `input` is the switch's state, or the dropdown's value (a multi-select's JSON list). `factsPending` is as the field was drawn.
 */
export function runParameterEdit<M extends object>(view: RunView, id: string, input: { checked?: boolean; value?: string }, { manifest, runDefaults = null, factsPending = false }: { manifest: M; runDefaults?: Record<string, boolean> | null; factsPending?: boolean }): RunEdit<M> | null {
  const param = view.entry.declaration.parameters.find(candidate => candidate.id === id) as CheckedRunParameterV1 | undefined;
  if (!param) return null;
  const stored = view.snapshot.stored[id];
  let value: unknown;
  if (param.control === 'switch') value = input.checked === true;
  else if (param.control === 'multi-select') {
    // Only what the field shows can be checked or unchecked: a hidden saved choice is kept for a platform that runs it.
    const chosen: string[] = JSON.parse(input.value || '[]'), shown = runFieldViews(view, { factsPending }).find(field => field.id === id)?.options ?? [];
    const hidden = Array.isArray(stored) ? stored.filter(option => !shown.some(item => item.value === option) && param.options?.some(item => item.value === option)) : [];
    value = [...chosen.filter(option => shown.some(item => item.value === option)), ...hidden];
  } else {
    const projectionName: string | undefined = (param.binding as Manifest | undefined)?.projection;
    const projection = projectionName ? runProjection(projectionName) : null;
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
 * `liveChannel`: the page's channel takes live values now.
 */
export function runEditEffects(edit: Pick<RunEdit, 'param' | 'preference'>, { dialog = false, liveChannel = false }: { dialog?: boolean; liveChannel?: boolean } = {}): RunEditEffects {
  const { param } = edit;
  if (edit.preference) {
    const live = !dialog && 'live' in param && !!param.live && liveChannel;
    return { kind: 'preference', live, render: live ? edit.preference.name === 'flat' : dialog || !!param.summary };
  }
  if (param.control === 'switch') return { kind: 'manifest', await: false, rollback: true };
  return { kind: 'manifest', await: true, rollback: param.control === 'multi-select' };
}

/**
 * The settings sections a project's platform owns, in declaration order, judged on its stored values with the
 * platform's served capabilities (its target's when it declares none).
 */
export function runSettingsFeatures(view: RunView | null, { capabilities = null }: { capabilities?: Record<string, boolean | undefined> | null } = {}): string[] {
  if (!view) return [];
  const declaration = { ...view.entry.declaration, capabilities: capabilities ?? view.entry.declaration.capabilities } as Readonly<CheckedRunDeclarationV1>;
  return runFeatureTabs(declaration, { values: view.snapshot.stored, facts: view.facts });
}
