// The portable Run values beside the manifest the app was made with: how a saved choice shows and runs, and which preset it
// equals. Pure and shared by the panel server and the page; stores, devices and libraries are the caller's.
import type { PointerLook } from '@app/runtime';
import { GOVERNOR_TUNING } from './frame-governor-tuning.ts';
import { PLATFORM_SLOT_MAPPING } from './platform-declarations.ts';
import type { PlatformSlotMapping } from './platform-order.ts';
import { platformChoiceOf, selectPlatform, switchRunSettings, type PlatformManifest } from './platform-choice.ts';
import { renderIntent, withRenderIntent, type RenderManifest } from './render-settings.ts';
import type { DisplayChoice, PortableRunValues, RunPlatform } from './portable-run-types.ts';

type Surface = 'run' | 'build' | 'publish';
/** The headset fields a Run payload sets on an app's manifest: its inputs, ray, controller look, pointer and mode. */
export interface HeadsetValues {
  hands?: boolean;
  controllers?: boolean;
  handRay?: boolean;
  controllerModels?: 'realistic' | 'simple' | 'off';
  controllerRay?: boolean;
  pointer?: Partial<PointerLook>;
  mode?: 'vr' | 'mr';
  environment?: { color?: string; brightness?: number; tint?: string; tintStrength?: number };
}
/** The app manifest fields a portable Run payload reads and writes; the server's Manifest carries each of them. */
export interface PortableManifest extends PlatformManifest, RenderManifest {
  headset?: HeadsetValues;
  handPreset?: string;
  cursor?: string;
  cursorScale?: number;
  domain?: string;
  display?: string;
  closeButton?: boolean;
  plugins?: Record<string, Record<string, unknown>>;
}
/** The general fields a headset payload reads: the input set, the ray and controller look, and the mode. */
interface HeadsetGeneral { inputs?: readonly string[]; handRay?: boolean; controllerModels?: HeadsetValues['controllerModels']; controllerRay?: boolean; mode?: HeadsetValues['mode']; environment?: HeadsetValues['environment'] }

/** The shared slot each Run platform is. */
export const RUN_SLOTS: Readonly<Record<RunPlatform, string>> = Object.freeze({ desktop: 'desktop', browser: 'alt', headset: 'headset' });
/** `target:platform` a Run platform shows as on a surface ('run', 'build' or 'publish'). */
export const runPlatformChoiceOn = (platform: RunPlatform, surface: Surface = 'run', mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string | null =>
  mapping[RUN_SLOTS[platform]]?.[surface] ?? null;
/** The Run platform a surface's choice belongs to, or null for a platform outside the shared slots. */
export function runPlatformOn(choice: string, surface: Surface = 'run', mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): RunPlatform | null {
  return (Object.keys(RUN_SLOTS) as RunPlatform[]).find(platform => runPlatformChoiceOn(platform, surface, mapping) === choice) ?? null;
}
/** The Run platform an app starts on before one is chosen: that of the platform it was made for. */
export const runPlatformSeed = (choice: string): RunPlatform => runPlatformOn(choice, 'run') ?? runPlatformOn(choice, 'build') ?? (choice.startsWith('webxr:') ? 'browser' : 'desktop');
/** The target a platform shows on a surface. The shared mapping names every platform on every surface, so a missing one is a broken mapping. */
const choiceOn = (platform: RunPlatform, surface: Surface): string => {
  const choice = runPlatformChoiceOn(platform, surface);
  if (choice === null) throw new Error(`No ${surface} target for the ${platform} platform`);
  return choice;
};
/** The choice whose authored settings a Run platform starts from; a platform outside the shared slots keeps its own. */
export function runSettingsChoice(manifest: Pick<PlatformManifest, 'target' | 'platform'>, platform: RunPlatform): string {
  const own = platformChoiceOf(manifest);
  return !runPlatformOn(own, 'run') && !runPlatformOn(own, 'build') && runPlatformSeed(own) === platform ? own : choiceOn(platform, 'run');
}
/**
 * What Build and Export make: the app's own saved platform, on the Build side of its slot. It never follows the Run platform,
 * so Run can start Browser while Build packages Station or Desktop.
 */
export function buildChoice(manifest: Pick<PlatformManifest, 'target' | 'platform'>): string {
  const own = platformChoiceOf(manifest);
  if (runPlatformOn(own, 'build')) return own;
  const run = runPlatformOn(own, 'run');
  return run ? choiceOn(run, 'build') : own;
}
/** The Run platform whose saved values a Build choice packages: Station and Desktop take Desktop's, a WebXR target its own. */
export const buildPlatformOf = (choice: string): RunPlatform => choice.startsWith('host:') ? 'desktop' : runPlatformOn(choice, 'run') ?? 'browser';
/** The Run platform whose saved values Build and Export package. */
export const buildPlatform = (manifest: Pick<PlatformManifest, 'target' | 'platform'>): RunPlatform => buildPlatformOf(buildChoice(manifest));
/**
 * The values another target than the Run platform's own takes: those that mean the same there. Browser's window, screen and
 * Hand belong to the browser; a native platform built from it keeps its own (`takesHand`: whether that platform takes Hand).
 */
export function applicableValues(platform: RunPlatform, target: string, values: PortableRunValues, takesHand: boolean): PortableRunValues {
  if (platform !== 'browser' || !target.startsWith('host:')) return values;
  const { general, mouse, hands, render } = values as PortableRunValues<'browser'>;
  const inputs = general?.inputs && [...general.inputs.filter(input => input !== 'hand'), ...(takesHand ? (['hand'] as const) : [])];
  const shared = { ...(inputs ? { inputs } : {}), ...(general?.perspective !== undefined ? { perspective: general.perspective } : {}) };
  return { ...(Object.keys(shared).length ? { general: shared } : {}), ...(mouse ? { mouse } : {}), ...(hands ? { hands } : {}), ...(render ? { render } : {}) };
}
/** The app's manifest as another platform choice sees it: a copy, with that choice's own authored settings. */
export function manifestOn<M extends PortableManifest>(manifest: M, choice: string): M {
  return platformChoiceOf(manifest) === choice ? { ...manifest } : switchRunSettings(manifest, selectPlatform(manifest, choice), choice);
}

const stable = (value: unknown): unknown => Array.isArray(value) ? value.map(stable)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable((value as Record<string, unknown>)[key])])) : value;
/** Values without layouts that no longer exist. `known` null: the library is not available, so every id is kept. */
export function effectivePortableValues<T extends PortableRunValues | undefined>(values: T, known: readonly string[] | null = null): T {
  const ids = (values as PortableRunValues<'desktop'> | undefined)?.debug?.layoutIds;
  if (!known || !ids || ids.every(id => known.includes(id))) return values;
  const { debug } = values as PortableRunValues<'desktop'>;
  return { ...values, debug: { ...debug, layoutIds: ids.filter(id => known.includes(id)) } } as T;
}
/** Save preset stores the Domain shown even when empty, so for matching an empty Domain is none. */
function withoutEmptyDomain<T extends PortableRunValues>(values: T): T {
  const main = (values as PortableRunValues<'desktop'>).main;
  if (main?.domain !== '') return values;
  const { main: _main, ...rest } = values as PortableRunValues<'desktop'>, { domain: _domain, ...kept } = main;
  return (Object.keys(kept).length ? { ...rest, main: kept } : rest) as T;
}
/** Whether two stored values mean the same choice. An explicit choice differs from an unset one even at the same result. */
export const samePortableValues = (a: PortableRunValues | undefined, b: PortableRunValues | undefined, known: readonly string[] | null = null): boolean =>
  JSON.stringify(stable(withoutEmptyDomain(effectivePortableValues(a ?? {}, known)))) === JSON.stringify(stable(withoutEmptyDomain(effectivePortableValues(b ?? {}, known))));
/** Among equal presets prefer the last chosen one, then the original match order (independent of menu order). */
export function matchingPortablePreset<T extends { id: string; values: PortableRunValues }>(list: readonly T[] | undefined, values: PortableRunValues, previousId?: string, known: readonly string[] | null = null, matchOrder: readonly string[] = []): T | null {
  const matches = new Map((list ?? []).filter(preset => samePortableValues(preset.values, values, known)).map(preset => [preset.id, preset]));
  const matchFirst = matchOrder.find(id => matches.has(id));
  return (previousId === undefined ? undefined : matches.get(previousId)) ?? (matchFirst === undefined ? undefined : matches.get(matchFirst)) ?? matches.values().next().value ?? null;
}

/** A display provider's name as a stored choice can name it. */
export const logicalDisplay = (name: string | undefined): DisplayChoice => !name || name === 'desktop' ? 'desktop' : `provider:${String(name).toLowerCase().replace(/[^a-z0-9-]+/g, '-')}`;
/** The provider a stored display choice names among `names`; its saved id while it is not there. */
export const displayNameOf = (choice: string, names: readonly string[] = []): string =>
  choice === 'desktop' ? 'desktop' : names.find(name => logicalDisplay(name) === choice) ?? choice.slice('provider:'.length);

/** Headset choices as they act: a hidden Hand ray or model choice stays saved but has no effect while its input is off. */
export function headsetValues(manifest: Pick<PortableManifest, 'headset'> | null | undefined, general: HeadsetGeneral = {}, pointer?: Partial<PointerLook>): HeadsetValues {
  const saved: HeadsetValues = { ...manifest?.headset };
  if (general.inputs) { saved.hands = general.inputs.includes('hand'); saved.controllers = general.inputs.includes('controller'); }
  if (general.handRay !== undefined) saved.handRay = general.handRay;
  if (general.controllerModels !== undefined) saved.controllerModels = general.controllerModels;
  if (general.controllerRay !== undefined) saved.controllerRay = general.controllerRay;
  if (pointer) saved.pointer = { ...saved.pointer, ...pointer };
  if (general.mode !== undefined) saved.mode = general.mode;
  if (general.environment !== undefined) saved.environment = { ...general.environment };
  if (saved.hands === false) delete saved.handRay;
  if (saved.controllers === false) { delete saved.controllerModels; delete saved.controllerRay; }
  return saved;
}
/**
 * A manifest copy that carries the stored values over the authored ones, and the two values a manifest does not hold. An
 * unset value keeps the app's own. Screen numbers are dropped: they mean nothing beyond the machine they were chosen on.
 */
export function projectPortableValues<M extends PortableManifest>(platform: RunPlatform, manifest: M, values: PortableRunValues = {}, { displayNames = [] }: { displayNames?: readonly string[] } = {}): { manifest: M; flat: boolean | undefined; fullscreen: boolean | undefined } {
  let next: M = { ...manifest };
  const { main, general = {}, mouse = {}, hands, debug, render } = values as PortableRunValues<'desktop'>;
  const { pointer } = values as PortableRunValues<'headset'>;
  if (platform === 'headset') {
    const headset = headsetValues(next, general as HeadsetGeneral, pointer);
    if (Object.keys(headset).length) next.headset = headset; else delete next.headset;
    // Render holds Anti-aliasing, Render scale and Foveation here; a headset has no Quality preset to replace them.
    if (render) next = withRenderIntent(next, { ...renderIntent(next), ...render });
    if (hands) next.handPreset = hands.presetId; else delete next.handPreset;
    return { manifest: next, flat: undefined, fullscreen: undefined };
  }
  if (general.inputs) { next.inputs = [...general.inputs]; delete next.input; }
  if (platform === 'desktop' && general.display) next.display = displayNameOf(general.display, displayNames);
  if (platform === 'desktop' && main?.domain !== undefined) { if (main.domain) next.domain = main.domain; else delete next.domain; }
  if (platform === 'desktop' && debug?.closeButton !== undefined) next.closeButton = debug.closeButton;
  if (mouse.cursor !== undefined) next.cursor = mouse.cursor;
  if (mouse.cursorScale !== undefined) next.cursorScale = mouse.cursorScale;
  if (hands) next.handPreset = hands.presetId; else delete next.handPreset;
  if (render) next = withRenderIntent(next, render.preset ? render : { ...renderIntent(next), ...render });
  const { monitor: _monitor, ...desktop } = next.plugins?.desktop ?? {};
  if (general.fullscreen !== undefined) desktop.fullscreen = general.fullscreen;
  if (platform === 'desktop' && general.frameGovernor !== undefined) desktop.frameGovernor = general.frameGovernor;
  if (platform === 'desktop') for (const { key } of GOVERNOR_TUNING) if (general[key as keyof typeof general] !== undefined) desktop[key] = general[key as keyof typeof general];
  if (next.plugins?.desktop || Object.keys(desktop).length) next.plugins = { ...next.plugins, desktop };
  return { manifest: next, flat: general.perspective === undefined ? undefined : !general.perspective, fullscreen: general.fullscreen };
}
