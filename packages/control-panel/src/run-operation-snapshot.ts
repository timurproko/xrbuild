// The one admission boundary of Run, Publish, Build and Export: what the app's current Run platform is set to, read once from
// its own stores, shown with a receipt, and frozen for the operation that presents that receipt. Reading starts nothing and
// saves nothing; a device, provider or library that is gone refuses the operation instead of being replaced.
import { createHash } from 'node:crypto';
import { handAvailability } from '../ui/shared/models/hand-availability.ts';
import { applicableValues, buildChoice, buildPlatform, effectivePortableValues, logicalDisplay, manifestOn, matchingPortablePreset, projectPortableValues, runPlatformChoiceOn, runSettingsChoice } from '../ui/shared/models/portable-run-adapter.ts';
import { platformChoiceOf, selectPlatform } from '../ui/shared/models/platform-choice.ts';
import type { RunRegistry } from '../ui/shared/models/run-model.ts';
import { composeDebugLayouts, type DebugOperationState } from './debug-layouts.ts';
import { handProviderKey, webxrHandProvider, type HandProvider, type HandProviderKey, type HandRegistry } from './hand-providers.ts';
import { resolveOperationHands, type OperationHands } from './hands-presets-state.ts';
import { HttpError } from './http.ts';
import type { Monitor } from './monitors.ts';
import { admitPortablePluginBlocks, isRunPlatform, portablePluginRegistry, type PortablePluginRegistry, type UnavailablePluginBlock } from './portable-run-plugins.ts';
import { portableRunPresets, readPortableRunLibrary, readPortableRunWorkingCopy, type PortableRunAppScope, type PortableRunPreset } from './portable-run-store.ts';
import type { PortableRunValues, PortableRunValuesByPlatform, RunPlatform } from './portable-run-values.ts';
import { headsetInputsOf, selectionOf, type Manifest, type Project } from './projects.ts';
import { identifiedMonitors, monitorUnavailable, readMonitorBindings, type MonitorBinding, type MonitorPlacement } from './run-local-bindings.ts';
import { readActiveRunSlot, readRunLocalSettings, runSlotSeed } from './run-local-settings.ts';

export type RunOperation = 'native-run' | 'browser-preview' | 'headset-run' | 'publish' | 'build' | 'export';
export type RunChoice = { kind: 'preset'; id: string; name: string } | { kind: 'custom' };
/** What a page sends with an action: the platform and the opaque revision of the settings it showed. */
/** `hands`: the Hands preset a Headset Run reads while saved Hands is off, which Build and Publish never read, so only a Run checks it. */
export interface RunSettingsReceipt { platform: RunPlatform; revision: string; hands?: string }
/** Revisions of the libraries the shown settings refer to. Absent: that library does not matter here. */
export interface ReferenceRevisions {
  hands?: { libraryRevision: string; baseRevision?: string };
  debug?: { owner: string | null; libraryRevision?: string; shortcutRevision?: string };
}
export interface RunDisplay { name: string; owner: string; label: string; available: boolean }
/** Where the answers come from. Everything is read when asked, so one admission sees the current state. */
export interface RunOperationSources {
  core: string; workspace: string;
  app(): Promise<{ scope: PortableRunAppScope; key: string; project: Project }>;
  owners(): RunRegistry;
  hands(): Promise<HandRegistry>;
  displays(): Promise<RunDisplay[]>;
  monitors(): Promise<Monitor[]>;
  debug(): Promise<DebugOperationState | null>;
  plugins?(): PortablePluginRegistry;
}

interface RunIntent {
  key: string; project: Project; manifest: Manifest; platform: RunPlatform; revision: string;
  slotRevision: string; workingRevision: string; libraryRevision: string; localRevision: string; references: ReferenceRevisions;
  /** As stored, and without layouts that no longer exist. */
  values: PortableRunValues; effective: PortableRunValues; previousPresetId?: string;
  presets: PortableRunPreset[]; presetMatchOrder: string[]; choice: RunChoice;
  /**
   * Whether the Debug overlay shows: Desktop's stored `debug.overlay`, else the app's own choice, the switch earlier versions
   * kept on this computer (`localOverlay`, run-local.json).
   */
  overlayEnabled: boolean; localOverlay: boolean;
  hands?: OperationHands | null; debug: DebugOperationState | null; binding?: MonitorBinding;
  /** The Run-only Hands dependency of a Headset with Hands saved off: its preset's revisions, or why it could not be read. */
  runHands?: { revision: string } | { error: unknown };
}
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** The app's own defaults that a Run setting falls back to, and the target they belong to. */
const authoredDefaults = ({ project, manifest: m }: { project: Project; manifest: Manifest }) => [m.target, m.platform, m.display, m.input, m.inputs, m.platformSettings, m.plugins?.desktop, m.cursor, m.cursorScale,
  m.rendering, m.renderingPreset, m.renderingDefaults, m.headset,
  // A bundled app has none until its working copy exists; without a choice in them they say the same as none.
  project.runDefaults?.flat || null, project.runDefaults?.cameraView || null].map(value => value ?? null);

const takesHand = (m: Manifest) => !!selectionOf(m).inputs?.includes('hand');

/** Which saved platform an admission reads: the app's Run platform, or the one Build and Export package. */
export type RunSurface = 'run' | 'build';

async function readOnce(sources: RunOperationSources, surface: RunSurface, previewPlatform: RunPlatform | undefined, headsetRun: boolean): Promise<RunIntent> {
  const { core, workspace } = sources, { scope, key, project } = await sources.app(), manifest = project.manifest;
  if (!manifest) throw new HttpError(409, 'The app needs a valid manifest');
  const slot = await readActiveRunSlot(workspace, scope, runSlotSeed(manifest)), platform = surface === 'build' ? buildPlatform(manifest) : previewPlatform ?? slot.platform;
  const working = await readPortableRunWorkingCopy(workspace, scope), library = await readPortableRunLibrary(core, workspace), local = await readRunLocalSettings(workspace, scope);
  const entry = working.entries[platform], values: PortableRunValues = entry?.values ?? {}, references: ReferenceRevisions = {};
  const host = values as PortableRunValuesByPlatform['desktop'];
  let hands: OperationHands | null | undefined, debug: DebugOperationState | null = null, binding: MonitorBinding | undefined, runHands: RunIntent['runHands'];
  if (platform === 'headset') {
    // A headset's hands come from WebXR: the chosen preset still supplies its appearance, drawing and correction layers.
    const general = (values as PortableRunValuesByPlatform['headset']).general;
    // A Headset Run can turn Hands on while it plays, so it admits its preset whatever Input was saved; Build and Publish admit it only for a saved Hands.
    const savedHands = general?.inputs ? general.inputs.includes('hand') : headsetInputsOf(manifestOn(manifest, runSettingsChoice(manifest, platform))).hands;
    if (headsetRun || savedHands) {
      // With Hands saved off the preset is read for a Headset Run only. Its stamp rides in the receipt beside the shared revision, never inside it.
      try { hands = await resolveOperationHands(core, workspace, (values as PortableRunValuesByPlatform['headset']).hands?.presetId); } catch (error) { if (savedHands) throw error; runHands = { error }; }
      if (!savedHands && !runHands) runHands = { revision: hands ? `${hands.libraryRevision}:${hands.baseRevision ?? ''}` : 'missing-preset' };
      if (savedHands) references.hands = hands ? { libraryRevision: hands.libraryRevision, ...(hands.baseRevision ? { baseRevision: hands.baseRevision } : {}) } : { libraryRevision: 'missing-preset' };
    }
  } else {
    const delivered = (surface === 'build' ? [buildChoice(manifest)] : [runSettingsChoice(manifest, platform)]).map(choice => manifestOn(manifest, choice));
    if (host.general?.inputs?.includes('hand') || delivered.some(takesHand)) {
      hands = await resolveOperationHands(core, workspace, host.hands?.presetId);
      // A missing preset stays missing whatever else its library holds.
      references.hands = hands ? { libraryRevision: hands.libraryRevision, ...(hands.baseRevision ? { baseRevision: hands.baseRevision } : {}) } : { libraryRevision: 'missing-preset' };
    }
    const slotId = host.general?.monitor;
    if (slotId?.startsWith('slot:')) binding = (await readMonitorBindings(core, workspace)).bindings.find(item => item.slotId === slotId);
  }
  if (platform === 'desktop') {
    debug = await sources.debug();
    references.debug = debug ? { owner: debug.owner, libraryRevision: debug.libraryRevision, shortcutRevision: debug.shortcutRevision } : { owner: null };
  }
  const known = debug ? debug.layouts.map(layout => layout.id) : null, presets = portableRunPresets(library, platform), presetMatchOrder = library.matchOrder[platform];
  const match = matchingPortablePreset(presets, values, entry?.previousPresetId, known, presetMatchOrder);
  const revision = digest(['run-settings-receipt/v1', key, surface, platform, surface === 'build' ? buildChoice(manifest) : slot.revision, working.revision, library.revision, local.revision, authoredDefaults({ project, manifest }), references, binding?.targetKey ?? null]);
  return { key, project, manifest, platform, revision, slotRevision: slot.revision, workingRevision: working.revision, libraryRevision: library.revision, localRevision: local.revision, references,
    values, effective: effectivePortableValues(values, known), ...(entry?.previousPresetId ? { previousPresetId: entry.previousPresetId } : {}),
    presets, presetMatchOrder, choice: match ? { kind: 'preset', id: match.id, name: match.name } : { kind: 'custom' },
    overlayEnabled: host.debug?.overlay ?? local.debugOverlayEnabled, localOverlay: local.debugOverlayEnabled, hands, debug, ...(binding ? { binding } : {}), ...(runHands ? { runHands } : {}) };
}
const handsStamp = (intent: RunIntent) => intent.runHands ? 'revision' in intent.runHands ? intent.runHands.revision : 'unreadable' : undefined;
const stale = () => new HttpError(409, 'The app\'s Run settings changed since they were shown; reload them and try again', { stale: 'run-settings' });
/** The stores have no common lock: only two equal reads in a row are one state. */
/**
 * Only an admission waits for the Run-only Hands preset to hold still: the settings view, which every Publish and Update receipt
 * may come from, reports whatever that store says and never fails because of it.
 */
async function readRunIntent(sources: RunOperationSources, surface: RunSurface, previewPlatform: RunPlatform | undefined, headsetRun: boolean, admitting = false): Promise<RunIntent> {
  let last = await readOnce(sources, surface, previewPlatform, headsetRun);
  for (let attempt = 0; attempt < 3; attempt++) {
    const next = await readOnce(sources, surface, previewPlatform, headsetRun);
    if (next.revision === last.revision && (!admitting || handsStamp(next) === handsStamp(last))) return next;
    last = next;
  }
  throw stale();
}

export interface ResolvedRunHands extends OperationHands { policy: 'native' | 'webxr'; source: HandProviderKey; runtimeName?: string }
export interface ResolvedRunDebug { owner: string; libraryRevision: string; shortcut: string; layoutIds: string[]; preset: ReturnType<typeof composeDebugLayouts> }
export interface AdmittedRunSettings {
  readonly operation: RunOperation;
  readonly projectKey: string;
  readonly platform: RunPlatform;
  readonly revision: string; readonly slotRevision: string; readonly workingRevision: string; readonly libraryRevision: string;
  readonly references: ReferenceRevisions;
  readonly choice: RunChoice;
  readonly intent: PortableRunValues;
  /** The checked declaration owner of the Run platform. */
  readonly owner: { runPlatform: string; ownerKey: string };
  /** The `target:platform` the operation makes or runs. */
  readonly target: string;
  /** Logical inputs, display and platform provider. */
  readonly selection: { inputs: string[]; display: string; platform: string };
  readonly flat: boolean;
  readonly fullscreen: boolean;
  readonly bindings: { display?: { owner: string; name: string }; monitor?: MonitorPlacement; monitorLabel?: string };
  readonly hands?: ResolvedRunHands;
  readonly debug?: ResolvedRunDebug;
  /** Said once in the operation's log. */
  readonly notices: string[];
}
const freeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(freeze); }
  return value;
};
const unavailable = (label: string, reason: string, field: string) => new HttpError(409, `${label} (not available): ${reason}`, { reason: `${field}-unavailable` });

/** Where an operation executes: a native host, or a browser page. */
const runsNative = (operation: RunOperation, target: string) => operation === 'native-run' || (operation === 'build' || operation === 'export') && target.startsWith('host:');
function targetOf(intent: Pick<RunIntent, 'manifest' | 'platform'>, operation: RunOperation): string {
  if (operation === 'build' || operation === 'export') return buildChoice(intent.manifest);
  // A headset run opens the page a publication would make, so it takes the target Publish takes.
  if (operation === 'publish' || operation === 'headset-run') return intent.platform === 'headset' ? runPlatformChoiceOn('headset', 'publish')! : 'webxr:';
  return runSettingsChoice(intent.manifest, intent.platform);
}
function projected(m: Manifest, platform: RunPlatform, operation: RunOperation, target: string, values: PortableRunValues, displayNames: readonly string[]) {
  // A web publication of a host app keeps the app's own settings; only the page's target changes.
  const own = manifestOn(m, operation === 'publish' && platform !== 'headset' ? runSettingsChoice(m, platform) : target);
  const result = projectPortableValues(platform, own, applicableValues(platform, target, values, takesHand(own)), { displayNames });
  return operation === 'publish' && platform !== 'headset' ? { ...result, manifest: selectPlatform(result.manifest, target) } : result;
}

type Check = <T>(field: string, work: () => T | Promise<T>) => Promise<T | undefined>;
/** Resolve every reference the operation uses; `check` decides whether a refusal ends it (an action) or is listed (the view). */
async function resolveOperation(sources: RunOperationSources, intent: RunIntent, operation: RunOperation, check: Check) {
  const { platform, project } = intent, target = targetOf(intent, operation), native = runsNative(operation, target), managed = operation === 'native-run' || operation === 'browser-preview';
  const owner = await check('platform', () => ownerOf(sources.owners(), platform));
  const displays = native ? await sources.displays() : [];
  const { manifest, flat, fullscreen } = projected(intent.manifest, platform, operation, target, intent.effective, displays.map(item => item.name));
  const logical = selectionOf(manifest), selection = { inputs: [...logical.inputs ?? []], display: native ? logical.display : 'desktop', platform: native ? logical.platform : '' };
  const bindings: { display?: { owner: string; name: string }; monitor?: MonitorPlacement; monitorLabel?: string } = {}, notices: string[] = [];
  if (native && selection.display !== 'desktop') await check('display', () => { bindings.display = displayBinding(displays, selection.display); });
  if (managed && selection.display === 'desktop') await check('monitor', async () => {
    const slot = (intent.values as PortableRunValuesByPlatform['desktop']).general?.monitor;
    bindings.monitor = { kind: 'primary' };
    if (!slot || slot === 'primary') return;
    if (!intent.binding) throw monitorUnavailable('Selected monitor');
    bindings.monitorLabel = intent.binding.lastLabel;
    bindings.monitor = { kind: 'bound', targetKey: intent.binding.targetKey };
    checkMonitor(await sources.monitors(), bindings.monitor, intent.binding.lastLabel);
  });
  let hands: ResolvedRunHands | undefined;
  if (platform !== 'headset' && selection.inputs.includes('hand')) await check('hand', async () => {
    const reference = intent.hands;
    if (!reference) throw unavailable('Selected Hands preset', 'it was deleted; choose another one in Runtime > Hands', 'hands');
    const context = native ? 'native' : 'webxr', found = handAvailability({ exists: !!reference.provider, provider: reference.provider }, (await sources.hands()).providers, context);
    if (found.available) { hands = { ...reference, ...handSource(found.provider as HandProvider) }; return; }
    // Run hides Hands wherever its tracker cannot run, so a run leaves it out for any such reason and says why in its log.
    // A published page may leave it out only because its tracker never runs in a browser; Build and Export refuse.
    if (!managed && (operation !== 'publish' || !found.mismatch)) throw new HttpError(409, found.reason, { reason: 'hand-unavailable' });
    selection.inputs = selection.inputs.filter(input => input !== 'hand');
    notices.push(managed ? `Hands: ${found.reason}; running without hand input.` : `Hand is off in the published page: ${found.reason}.`);
  });
  if (platform === 'headset' && (operation === 'headset-run' || headsetInputsOf(manifest).hands)) await check('hand', async () => {
    if (intent.runHands && 'error' in intent.runHands) { const { error } = intent.runHands; throw error instanceof HttpError ? error : new HttpError(409, `The Hands presets could not be read: ${(error as Error)?.message ?? error}`, { reason: 'hands-unavailable' }); }
    const reference = intent.hands;
    if (!reference) throw unavailable('Selected Hands preset', 'it was deleted; choose another one in Runtime > Hands', 'hands');
    hands = { ...reference, ...handSource(webxrHandProvider()) };
  });
  let debug: ResolvedRunDebug | undefined;
  if (platform === 'desktop' && native) await check('debug', () => { debug = debugSelection(intent); });
  return { owner, target, selection, bindings, notices, hands, debug,
    flat: flat ?? (managed ? project.runDefaults?.flat : undefined) ?? false, fullscreen: fullscreen ?? manifest.plugins?.desktop?.fullscreen === true };
}
function ownerOf(owners: RunRegistry, platform: RunPlatform) {
  const name = platform === 'headset' ? runPlatformChoiceOn('headset')!.split(':')[1] : platform;
  const entry = owners.byKind(name);
  if (!entry) throw unavailable(platform[0].toUpperCase() + platform.slice(1), 'its platform plugin is missing, disabled or incompatible', 'platform');
  return { runPlatform: entry.runPlatform, ownerKey: entry.ownerKey };
}
function displayBinding(displays: readonly RunDisplay[], name: string) {
  const matches = displays.filter(item => item.available && item.name === name);
  if (matches.length !== 1) throw unavailable(displays.find(item => item.name === name)?.label ?? name, 'the selected display is missing or disabled. Enable its plugin or choose another display', 'display');
  return { owner: matches[0].owner, name };
}
function checkMonitor(monitors: readonly Monitor[], placement: MonitorPlacement, label = 'Selected monitor') {
  if (placement.kind === 'bound' && !identifiedMonitors(monitors).some(monitor => monitor.targetKey === placement.targetKey)) throw monitorUnavailable(label);
}
const handSource = (provider: HandProvider) => ({ policy: provider.transport, source: { owner: provider.owner, id: provider.id }, ...(provider.runtimeName ? { runtimeName: provider.runtimeName } : {}) });
function debugSelection({ debug, effective, values, overlayEnabled }: RunIntent): ResolvedRunDebug | undefined {
  const stored = (values as PortableRunValuesByPlatform['desktop']).debug?.layoutIds ?? [];
  if (!debug) {
    if (overlayEnabled && stored.length) throw unavailable('Debug overlay', 'the Debug plugin is missing or disabled. Enable it or turn Debug off', 'debug');
    return undefined;
  }
  const ids = overlayEnabled ? (effective as PortableRunValuesByPlatform['desktop']).debug?.layoutIds ?? [] : [], layouts = debug.layouts.filter(layout => ids.includes(layout.id));
  return { owner: debug.owner, libraryRevision: debug.libraryRevision, shortcut: debug.shortcut, layoutIds: layouts.map(layout => layout.id), preset: composeDebugLayouts(layouts, debug.overlay) };
}

/** What the app's Run controls show, with the receipt an action presents. */
export interface RunSettingsView {
  platform: RunPlatform; receipt: RunSettingsReceipt;
  slotRevision: string; workingRevision: string; libraryRevision: string; localRevision: string;
  values: PortableRunValues; previousPresetId?: string; presets: PortableRunPreset[]; presetMatchOrder: string[]; choice: RunChoice;
  debugOverlayEnabled: boolean;
  /** The app's own values where nothing is chosen; `overlay` is Desktop's Debug overlay without a stored choice. */
  defaults: { inputs: string[]; display: string; flat: boolean; fullscreen: boolean; overlay?: boolean; headset?: ReturnType<typeof headsetInputsOf> };
  monitor?: { slot: string; label: string };
  /** Selected layouts that no longer exist, or null while the Debug library is unavailable. */
  missingLayouts: string[] | null;
  plugins: UnavailablePluginBlock[];
  /** Why the selected values cannot run now, per field. They stay selected. */
  problems: Array<{ field: string; message: string }>;
}
export async function readRunIntentView(sources: RunOperationSources, surface: RunSurface = 'run', previewPlatform?: RunPlatform): Promise<RunSettingsView> {
  const intent = await readRunIntent(sources, surface, previewPlatform, surface === 'run'), { platform, values } = intent, problems: RunSettingsView['problems'] = [];
  const host = values as PortableRunValuesByPlatform['desktop'], own = manifestOn(intent.manifest, runSettingsChoice(intent.manifest, platform)), selection = selectionOf(own);
  await resolveOperation(sources, intent, surface === 'build' ? 'build' : platform === 'desktop' ? 'native-run' : platform === 'browser' ? 'browser-preview' : surface === 'run' ? 'headset-run' : 'publish', async (field, work) => {
    try { return await work(); } catch (error) { if (!(error instanceof HttpError)) throw error; problems.push({ field, message: error.message }); return undefined; }
  });
  const slot = host.general?.monitor, layouts = host.debug?.layoutIds ?? [], { debug } = intent;
  return { platform, receipt: { platform, revision: intent.revision, ...(handsStamp(intent) ? { hands: handsStamp(intent) } : {}) }, slotRevision: intent.slotRevision, workingRevision: intent.workingRevision, libraryRevision: intent.libraryRevision, localRevision: intent.localRevision,
    values, ...(intent.previousPresetId ? { previousPresetId: intent.previousPresetId } : {}), presets: intent.presets, presetMatchOrder: intent.presetMatchOrder, choice: intent.choice, debugOverlayEnabled: intent.overlayEnabled,
    defaults: { inputs: [...selection.inputs ?? []], display: logicalDisplay(selection.display), flat: intent.project.runDefaults?.flat ?? false, fullscreen: own.plugins?.desktop?.fullscreen === true,
      ...(platform === 'desktop' ? { overlay: intent.localOverlay } : {}), ...(platform === 'headset' ? { headset: headsetInputsOf(own) } : {}) },
    ...(slot?.startsWith('slot:') ? { monitor: { slot, label: intent.binding?.lastLabel ?? 'Selected monitor' } } : {}),
    missingLayouts: debug ? layouts.filter(id => !debug.layouts.some(layout => layout.id === id)) : null,
    plugins: admitPortablePluginBlocks(platform, values.plugins ?? [], sources.plugins?.() ?? portablePluginRegistry([])).unavailable, problems };
}

/** The app's manifest with its saved Run choices, for a page nobody launched: nothing is resolved, started or refused. */
export async function readSavedRunManifest({ workspace, app }: Pick<RunOperationSources, 'workspace' | 'app'>): Promise<Manifest> {
  const { scope, project: { manifest } } = await app();
  if (!manifest) throw new HttpError(409, 'The app needs a valid manifest');
  const { platform } = await readActiveRunSlot(workspace, scope, runSlotSeed(manifest)), values = (await readPortableRunWorkingCopy(workspace, scope)).entries[platform]?.values ?? {};
  const operation = platform === 'desktop' ? 'native-run' : platform === 'browser' ? 'browser-preview' : 'publish';
  return projected(manifest, platform, operation, targetOf({ manifest, platform }, operation), values, []).manifest;
}

/** The receipt of a request, and nothing else: a preset id, raw values or an old record is never authority. */
export function parseRunReceipt(raw: unknown): RunSettingsReceipt {
  const { platform, revision, hands, ...rest } = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  if (!isRunPlatform(platform) || typeof revision !== 'string' || !/^[0-9a-f]{64}$/.test(revision) || Object.keys(rest).length) throw new HttpError(400, 'Send the app\'s current Run settings receipt: its platform and revision');
  if (hands !== undefined && typeof hands !== 'string') throw new HttpError(400, 'Send the app\'s current Run settings receipt: its platform and revision');
  return { platform, revision, ...(hands !== undefined ? { hands } : {}) };
}
const throwing: Check = async (_field, work) => work();
/**
 * Admit one operation. With a receipt, only exactly what that receipt showed; a caller inside the server has none and takes the
 * current settings once. The result is detached and frozen, so no later edit or deletion reaches it.
 */
export async function captureRunOperation(sources: RunOperationSources, operation: RunOperation, receipt?: RunSettingsReceipt): Promise<AdmittedRunSettings> {
  const intent = await readRunIntent(sources, operation === 'build' || operation === 'export' ? 'build' : 'run', undefined, operation === 'headset-run', true), { platform } = intent;
  if (receipt && (receipt.platform !== platform || receipt.revision !== intent.revision)) throw stale();
  // Only a Headset Run depends on a preset it never saved, so its receipt must name that preset's state; with saved Hands off, Publish skips that store.
  if (operation === 'headset-run' && receipt && handsStamp(intent) !== undefined && receipt.hands !== handsStamp(intent)) throw stale();
  const runs = { 'native-run': 'desktop', 'browser-preview': 'browser', 'headset-run': 'headset' } as const;
  if (operation in runs && platform !== runs[operation as keyof typeof runs]) throw new HttpError(409, `The app's Run platform is ${platform[0].toUpperCase() + platform.slice(1)}; start it there or change the platform`);
  const { owner, ...resolved } = await resolveOperation(sources, intent, operation, throwing);
  return freeze(structuredClone({ operation, projectKey: intent.key, platform, revision: intent.revision, slotRevision: intent.slotRevision, workingRevision: intent.workingRevision, libraryRevision: intent.libraryRevision,
    references: intent.references, choice: intent.choice, intent: intent.effective, owner: owner!, ...resolved }));
}
/** Before a device, process, publisher or output is touched: what the snapshot needs is still there, with the same owner. */
export async function recheckRunCapabilities(snapshot: AdmittedRunSettings, sources: Omit<RunOperationSources, 'app' | 'core' | 'workspace'>): Promise<void> {
  const owner = ownerOf(sources.owners(), snapshot.platform), { display, monitor, monitorLabel } = snapshot.bindings;
  if (owner.runPlatform !== snapshot.owner.runPlatform || owner.ownerKey !== snapshot.owner.ownerKey) throw new HttpError(409, 'Another plugin now provides the selected platform; review the app\'s Run settings', { reason: 'platform-unavailable' });
  if (display && displayBinding(await sources.displays(), display.name).owner !== display.owner) throw unavailable(display.name, 'another plugin now provides the selected display', 'display');
  if (monitor?.kind === 'bound') checkMonitor(await sources.monitors(), monitor, monitorLabel);
  const { hands, debug } = snapshot;
  if (hands) {
    const found = handAvailability({ exists: true, provider: hands.source }, (await sources.hands()).providers, hands.policy);
    if (!found.available || (found.provider as HandProvider).runtimeName !== hands.runtimeName) throw new HttpError(409, found.reason || `${handProviderKey(hands.source)} changed; review it in Hands`, { reason: 'hand-unavailable' });
  }
  if (debug?.preset && (await sources.debug())?.owner !== debug.owner) throw unavailable('Debug overlay', 'the Debug plugin is missing, disabled or another one', 'debug');
}

/** The app's manifest as the operation uses it: a copy with the admitted values, never written back. */
export function projectRunOperation(manifest: Manifest, snapshot: AdmittedRunSettings): Manifest {
  const { display } = snapshot.bindings, result = projected(manifest, snapshot.platform, snapshot.operation, snapshot.target, snapshot.intent, display ? [display.name] : []).manifest;
  if (snapshot.platform === 'headset') return result;
  const next: Manifest = { ...result, inputs: [...snapshot.selection.inputs] };
  delete next.input;
  return next;
}
