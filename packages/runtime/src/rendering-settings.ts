// Per-app Render choices shared by manifest validation, live updates, launch URLs and baked pages.
import { prependDocumentHead } from './html-document.ts';
export const ANTIALIAS_MODES = ['auto', 'off', 'msaa-2', 'msaa-4', 'msaa-8', 'fxaa', 'smaa'] as const;
export type AntialiasMode = typeof ANTIALIAS_MODES[number];
export const ANTIALIAS_LABELS: Readonly<Record<AntialiasMode, string>> = Object.freeze({
  auto: 'Auto', off: 'Off', 'msaa-2': 'MSAA 2x', 'msaa-4': 'MSAA 4x', 'msaa-8': 'MSAA 8x', fxaa: 'FXAA', smaa: 'SMAA',
});
export const QUALITY_PRESETS = ['low', 'medium', 'high'] as const;
export type QualityPreset = typeof QUALITY_PRESETS[number];
export const AMBIENT_OCCLUSION_MODES = ['off', 'half', 'full'] as const;
export type AmbientOcclusionMode = typeof AMBIENT_OCCLUSION_MODES[number];
/** Share of each eye's output the 3D scene is drawn at before it is enlarged: Off, then 75%, 67% and 50%. */
export const UPSCALE_MODES = ['off', '75', '67', '50'] as const;
export type UpscaleMode = typeof UPSCALE_MODES[number];
export const UPSCALE_LABELS: Readonly<Record<UpscaleMode, string>> = Object.freeze({ off: 'Off', '75': '75%', '67': '67%', '50': '50%' });
/** Linear is the only enlarging method so far; further types join this list. */
export const UPSCALER_TYPES = ['linear'] as const;
export type UpscalerType = typeof UPSCALER_TYPES[number];
export const UPSCALER_LABELS: Readonly<Record<UpscalerType, string>> = Object.freeze({ linear: 'Linear' });
/** Which graphics backend a WebGPU app draws with: WebGPU when the machine has it (Auto), or three.js's own WebGL 2 backend. */
export const BACKEND_MODES = ['auto', 'webgl'] as const;
export type BackendMode = typeof BACKEND_MODES[number];
export const BACKEND_LABELS: Readonly<Record<BackendMode, string>> = Object.freeze({ auto: 'Auto', webgl: 'WebGL 2' });
export const BACKEND_DEFAULT: BackendMode = 'auto';
export const UPSCALE_DEFAULT: UpscaleMode = 'off';
export const UPSCALER_DEFAULT: UpscalerType = 'linear';
const UPSCALE_FACTORS: Readonly<Record<UpscaleMode, number>> = Object.freeze({ off: 1, '75': .75, '67': .67, '50': .5 });
/** Which route draws the scene smaller: the runtime's own pass, the app itself, or nothing (the scene stays at output size). */
export const UPSCALE_APPLIED = ['runtime', 'app', 'unused'] as const;
export type UpscaleApplied = typeof UPSCALE_APPLIED[number];
/** What a run reports about Upscale: who applies it and which Upscaler types that route can run. */
export interface UpscaleReport { applied: UpscaleApplied; types: readonly UpscalerType[] }

/** One eye's 3D scene size for an Upscale choice; `eye` is the per-eye output already scaled by Render scale. Never below 1 pixel. */
export function upscaledSceneSize(eye: { width: number; height: number }, upscale: UpscaleMode): { width: number; height: number } {
  const factor = UPSCALE_FACTORS[upscale];
  return { width: Math.max(1, Math.round(eye.width * factor)), height: Math.max(1, Math.round(eye.height * factor)) };
}
export interface RenderingProfile {
  /** Recommended square shadow-map size, subject to GPU limits. */
  readonly shadowMapSize: number;
  /** Recommended PCF filter radius in shadow-map texels. */
  readonly shadowRadius: number;
  readonly bloomAllowed: boolean;
  readonly renderScale: number;
  readonly ambientOcclusion: AmbientOcclusionMode;
}
export const RENDER_PROFILES: Readonly<Record<QualityPreset, RenderingProfile>> = Object.freeze({
  low: Object.freeze({ shadowMapSize: 1024, shadowRadius: 1, bloomAllowed: false, renderScale: .75, ambientOcclusion: 'off' }),
  medium: Object.freeze({ shadowMapSize: 2048, shadowRadius: 2, bloomAllowed: true, renderScale: 1, ambientOcclusion: 'half' }),
  high: Object.freeze({ shadowMapSize: 4096, shadowRadius: 3, bloomAllowed: true, renderScale: 1.25, ambientOcclusion: 'full' }),
});
/** Pixels drawn per CSS pixel in each eye. */
export const RENDER_SCALE = Object.freeze({ min: 0.5, max: 2, step: 0.25, default: 1 });

/** Stored or authored choices. Unset is distinct from an explicit Off or 100% override. */
export interface RenderingChoice { antialias?: AntialiasMode; renderScale?: number; quality?: QualityPreset; ambientOcclusion?: AmbientOcclusionMode; upscale?: UpscaleMode; upscaler?: UpscalerType; backend?: BackendMode }
/** Input to a settings patch: null clears that field; omission leaves it alone. */
export type RenderingPatch = { [K in keyof RenderingChoice]?: RenderingChoice[K] | null };
export interface RenderingSettings {
  antialias: AntialiasMode;
  samples: number;
  filter: 'none' | 'fxaa' | 'smaa';
  renderScale: number;
  quality: QualityPreset | null;
  /** Recommendations for apps and lighting themes, not automatic changes to scene lights or bloom. */
  qualityProfile: RenderingProfile | null;
  ambientOcclusion: AmbientOcclusionMode;
  upscale: UpscaleMode;
  upscaler: UpscalerType;
  /** Read once at launch: a WebGPU app picks its backend when its renderer is created. */
  backend: BackendMode;
}

const oneOf = <T>(values: readonly T[], value: unknown): value is T => (values as readonly unknown[]).includes(value);
export const isAntialiasMode = (value: unknown): value is AntialiasMode => oneOf(ANTIALIAS_MODES, value);
export const isQualityPreset = (value: unknown): value is QualityPreset => oneOf(QUALITY_PRESETS, value);
export const isAmbientOcclusionMode = (value: unknown): value is AmbientOcclusionMode => oneOf(AMBIENT_OCCLUSION_MODES, value);
export const isBackendMode = (value: unknown): value is BackendMode => oneOf(BACKEND_MODES, value);
export const isUpscaleMode = (value: unknown): value is UpscaleMode => oneOf(UPSCALE_MODES, value);
export const isUpscalerType = (value: unknown): value is UpscalerType => oneOf(UPSCALER_TYPES, value);
export function isRenderScale(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < RENDER_SCALE.min || value > RENDER_SCALE.max) return false;
  const steps = (value - RENDER_SCALE.min) / RENDER_SCALE.step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}
const fields = {
  antialias: { valid: isAntialiasMode, param: 'app-aa', expectation: `one of ${ANTIALIAS_MODES.join(', ')}` },
  renderScale: { valid: isRenderScale, param: 'app-render-scale', expectation: `${RENDER_SCALE.min} to ${RENDER_SCALE.max} in steps of ${RENDER_SCALE.step}` },
  quality: { valid: isQualityPreset, param: 'app-quality', expectation: `one of ${QUALITY_PRESETS.join(', ')}` },
  ambientOcclusion: { valid: isAmbientOcclusionMode, param: 'app-ao', expectation: `one of ${AMBIENT_OCCLUSION_MODES.join(', ')}` },
  upscale: { valid: isUpscaleMode, param: 'app-upscale', expectation: `one of ${UPSCALE_MODES.join(', ')}` },
  upscaler: { valid: isUpscalerType, param: 'app-upscaler', expectation: `one of ${UPSCALER_TYPES.join(', ')}` },
  backend: { valid: isBackendMode, param: 'app-backend', expectation: `one of ${BACKEND_MODES.join(', ')}` },
} as const;
const keys = Object.keys(fields) as (keyof RenderingChoice)[];
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** Problems with a manifest choice, or a run/idle patch when resets are allowed. */
export function renderingChoiceErrors(value: unknown, allowReset = false): Array<{ field: string; message: string }> {
  if (value === undefined) return [];
  if (!object(value)) return [{ field: 'rendering', message: 'rendering must be an object' }];
  const errors: Array<{ field: string; message: string }> = [];
  for (const key of Object.keys(value)) if (!Object.hasOwn(fields, key)) errors.push({ field: `rendering.${key}`, message: `rendering.${key} is not a rendering setting` });
  for (const key of keys) {
    const v = value[key];
    if (v !== undefined && !(v === null && allowReset) && !fields[key].valid(v)) errors.push({ field: `rendering.${key}`, message: `rendering.${key} must be ${fields[key].expectation}` });
  }
  return errors;
}

/** Resolve explicit choices in priority order, without filling preset defaults yet. */
export function selectRendering(...sources: unknown[]): RenderingChoice {
  const pairs = keys.flatMap(key => {
    const value = sources.map(source => object(source) ? source[key] : undefined)
      .map(value => key === 'renderScale' && typeof value === 'string' ? Number(value) : value).find(fields[key].valid);
    return value !== undefined ? [[key, value]] : [];
  });
  return Object.fromEntries(pairs);
}

/** Merge validated panel input. Normalize Auto only when the patch explicitly selects it. */
export function patchRendering(base: RenderingChoice | undefined, patch: RenderingPatch): RenderingChoice {
  const choice = selectRendering({ ...base, ...patch });
  if (patch.antialias === 'auto') delete choice.antialias;
  return choice;
}

export function resolveRendering(...sources: unknown[]): RenderingSettings {
  const choice = selectRendering(...sources);
  const antialias = choice.antialias ?? 'auto', quality = choice.quality ?? null;
  const qualityProfile = quality ? RENDER_PROFILES[quality] : null;
  return { antialias, samples: antialias.startsWith('msaa-') ? Number(antialias.slice(5)) : 0,
    filter: antialias === 'fxaa' || antialias === 'smaa' ? antialias : 'none',
    renderScale: choice.renderScale ?? qualityProfile?.renderScale ?? RENDER_SCALE.default,
    quality, qualityProfile, ambientOcclusion: choice.ambientOcclusion ?? qualityProfile?.ambientOcclusion ?? 'off',
    upscale: choice.upscale ?? UPSCALE_DEFAULT, upscaler: choice.upscaler ?? UPSCALER_DEFAULT, backend: choice.backend ?? BACKEND_DEFAULT };
}

export function renderingFromLaunch(get: (parameter: string) => string | null): RenderingChoice {
  return selectRendering(Object.fromEntries(keys.map(key => [key, get(fields[key].param)])));
}

export function renderingLaunchParameters(choice: RenderingChoice | undefined): Array<[string, string]> {
  const data = selectRendering(choice);
  return keys.flatMap(key => data[key] !== undefined ? [[fields[key].param, String(data[key])]] : []);
}

/** Bounded deployment metadata a built page carries when there are no launch parameters. */
export function renderingDocument(html: string, choice: RenderingChoice | undefined): string {
  const clean = html.replace(/<!--app-rendering--><script>[\s\S]*?<\/script><!--\/app-rendering-->/g, '');
  const data = selectRendering(choice);
  if (!Object.keys(data).length) return clean;
  const block = `<!--app-rendering--><script>globalThis.__APP_RENDERING__=${JSON.stringify(data)};</script><!--/app-rendering-->`;
  return prependDocumentHead(clean, block);
}
