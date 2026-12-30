import type { EyeWidthReport, FoveationReport, QualityPreset, RenderingChoice, RenderingPatch, UpscaleReport } from '@app/runtime';

// Saved intent is sparse; only delivery expands a complete preset into runtime choices.
export const RENDER_FIELDS: readonly (keyof RenderingChoice)[] = ['ambientOcclusion', 'antialias', 'renderScale', 'eyeWidth'];
/** Render choices the Low, Medium and High presets leave alone. */
export const UPSCALE_FIELDS: readonly ('upscale' | 'upscaler' | 'foveation')[] = ['upscale', 'upscaler', 'foveation'];
/** Defaults of the fields a preset may leave unset; Eye width is a preset field whose default is Full. Foveation's is the runtime's FOVEATION.default. */
export const UPSCALE_DEFAULTS = Object.freeze({ upscale: 'off', upscaler: 'fsr1', eyeWidth: 'full', foveation: 0.5 } as const);
type PresetFields = Required<Omit<RenderingChoice, 'upscale' | 'upscaler' | 'foveation'>>;
export const RENDER_RECIPES: Readonly<Record<QualityPreset, Readonly<PresetFields>>> = Object.freeze({
  low: Object.freeze({ quality: 'low', ambientOcclusion: 'off', antialias: 'off', renderScale: .75, eyeWidth: 'panel' }),
  medium: Object.freeze({ quality: 'medium', ambientOcclusion: 'half', antialias: 'msaa-2', renderScale: 1, eyeWidth: 'panel' }),
  high: Object.freeze({ quality: 'high', ambientOcclusion: 'full', antialias: 'msaa-2', renderScale: 1, eyeWidth: 'full' }),
} as const) as Readonly<Record<QualityPreset, Readonly<PresetFields>>>;

/** The Anti-aliasing a headset session can run with: its WebGL context multisamples (Auto, On) or does not (Off). */
export type HeadsetAntialiasMode = 'auto' | 'on' | 'off';
export interface HeadsetRendering { antialias: HeadsetAntialiasMode; renderScale: number; foveation: number }
export const HEADSET_ANTIALIAS_MODES: readonly HeadsetAntialiasMode[] = Object.freeze(['auto', 'on', 'off']);
/** What a headset app runs with where nothing gives a value; Foveation's is the runtime's FOVEATION.default. */
export const HEADSET_RENDER_DEFAULTS = Object.freeze({ antialias: 'auto', renderScale: 1, foveation: 0.5 } as const);

const isHeadsetAntialias = (value: unknown): value is HeadsetAntialiasMode => (HEADSET_ANTIALIAS_MODES as readonly unknown[]).includes(value);

/** A stored Render group: the choices a person made, a preset name, and the fields the app itself keeps. */
export interface RenderIntent extends RenderingChoice { preset?: QualityPreset }
/** A Render edit: a field value, null to clear it, or a preset (null clears the preset). */
export interface RenderEdit extends RenderingPatch { preset?: QualityPreset | null }
/** The manifest fields Render reads: the saved group, its preset and the app's own defaults. */
export interface RenderManifest { rendering?: RenderingChoice; renderingPreset?: QualityPreset; renderingDefaults?: RenderingChoice }
/** What an app's own build reports for its Render choices: what it authored, and the values it resolves to without a choice. */
export interface RenderBaseline { authored: RenderingChoice; legacyScale?: number; upscale?: UpscaleReport; eyeWidth?: EyeWidthReport; foveation?: FoveationReport }

/**
 * The Anti-aliasing, Render scale and Foveation a headset session runs with for resolved Render `values`. A desktop-only
 * Anti-aliasing (MSAA, FXAA, SMAA) runs as Off: the runtime creates the context without multisampling for it
 * (rendererOptions), and a headset session draws straight into the headset's layer, without the per-eye passes those
 * modes use elsewhere.
 */
export function headsetRendering(values: RenderingChoice = {}): HeadsetRendering {
  const antialias = values.antialias ?? HEADSET_RENDER_DEFAULTS.antialias;
  return {
    antialias: isHeadsetAntialias(antialias) ? antialias : 'off',
    renderScale: values.renderScale ?? HEADSET_RENDER_DEFAULTS.renderScale,
    foveation: values.foveation ?? HEADSET_RENDER_DEFAULTS.foveation,
  };
}

export const renderIntent = (manifest: RenderManifest = {}): RenderIntent => ({ ...manifest.rendering, ...(manifest.renderingPreset ? { preset: manifest.renderingPreset } : {}) });

export function withRenderIntent<T extends RenderManifest>(manifest: T, { preset, ...fields }: RenderIntent): T {
  const next: T = { ...manifest, rendering: fields, renderingPreset: preset };
  if (!Object.keys(fields).length) delete next.rendering;
  if (!preset) delete next.renderingPreset;
  return next;
}

export function renderForRuntime(manifest: RenderManifest = {}, intent: RenderIntent = renderIntent(manifest)): RenderingChoice {
  const { preset, ...fields } = intent;
  return { ...manifest.renderingDefaults, ...(preset ? RENDER_RECIPES[preset] : {}), ...fields };
}

/** No panel choice means delivery should leave any app-owned document metadata alone. */
export function renderDeliveryOptions(manifest: RenderManifest): { rendering?: RenderingChoice } {
  const rendering = renderForRuntime(manifest);
  return Object.keys(rendering).length ? { rendering } : {};
}

/** A valid report says which authored options are absent, allowing the actual runtime fallbacks to be resolved. */
export function renderValues(manifest: RenderManifest, intent: RenderIntent, report?: RenderBaseline): RenderingChoice {
  const values: RenderingChoice = { ...report?.authored, ...renderForRuntime(manifest, intent) };
  if (!report) return values;
  const profile = values.quality ? RENDER_RECIPES[values.quality] : undefined;
  return {
    ...values,
    antialias: values.antialias ?? 'auto',
    ambientOcclusion: values.ambientOcclusion ?? profile?.ambientOcclusion ?? 'off',
    renderScale: values.renderScale ?? profile?.renderScale ?? report.legacyScale ?? 1,
    eyeWidth: values.eyeWidth ?? profile?.eyeWidth ?? 'full',
  };
}

export function matchingQuality(values: RenderingChoice): QualityPreset | '' {
  return (Object.keys(RENDER_RECIPES) as QualityPreset[]).find(name => (!values.quality || values.quality === name)
    && RENDER_FIELDS.every(key => values[key] === RENDER_RECIPES[name][key as keyof PresetFields])) ?? '';
}

/** Whether `key` resolves to `value` under `intent` anyway, so choosing it adds nothing. Without a report, a field whose app gives no value never does. */
const inherits = (manifest: RenderManifest, intent: RenderIntent, key: string, value: unknown, report?: RenderBaseline): boolean => (RENDER_FIELDS.includes(key as keyof RenderingChoice) || (UPSCALE_FIELDS as readonly string[]).includes(key))
  && value === ((renderValues(manifest, intent, report) as Record<string, unknown>)[key] ?? (UPSCALE_DEFAULTS as Record<string, unknown>)[key]);

export function patchRenderIntent(manifest: RenderManifest, intent: RenderIntent, patch: RenderEdit, report?: RenderBaseline): RenderIntent {
  if (Object.hasOwn(patch, 'preset')) return patch.preset ? { preset: patch.preset } : {};
  const next: Record<string, unknown> = { ...intent };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) { delete next[key]; continue; }
    if (next[key] === value) continue; // An existing explicit choice stays explicit.
    const { [key]: _, ...inherited } = next;
    if (inherits(manifest, inherited as RenderIntent, key, value, report)) delete next[key];
    else next[key] = value;
  }
  return next as RenderIntent;
}

/**
 * The saved Run settings Render group after field edits made while no app runs (a preset replaces the group instead). The group
 * sits over the app's own choices in `manifest` unless it names a preset, as projectPortableValues reads it, so a field picked at
 * the value it shows without its saved choice keeps none, as patchRenderIntent drops it from a run's.
 */
export function patchSavedRender(manifest: RenderManifest, saved: RenderIntent, patch: RenderingPatch): RenderIntent {
  const own = renderIntent(manifest), next: Record<string, unknown> = { ...saved };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) { delete next[key]; continue; }
    if (next[key] === value) continue;
    const { [key]: _, ...rest } = next;
    const base = rest as RenderIntent;
    if (inherits(manifest, base.preset ? base : { ...own, ...base }, key, value)) delete next[key];
    else next[key] = value;
  }
  return next as RenderIntent;
}
