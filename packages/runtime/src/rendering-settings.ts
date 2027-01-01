// Per-app Render choices shared by manifest validation, live updates, launch URLs and baked pages.
import { prependDocumentHead } from './html-document.ts';
export const ANTIALIAS_MODES = ['auto', 'on', 'off', 'msaa-2', 'msaa-4', 'msaa-8', 'fxaa', 'smaa'] as const;
export type AntialiasMode = typeof ANTIALIAS_MODES[number];
export const ANTIALIAS_LABELS: Readonly<Record<AntialiasMode, string>> = Object.freeze({
  auto: 'Auto', on: 'On', off: 'Off', 'msaa-2': 'MSAA 2x', 'msaa-4': 'MSAA 4x', 'msaa-8': 'MSAA 8x', fxaa: 'FXAA', smaa: 'SMAA',
});
export const QUALITY_PRESETS = ['low', 'medium', 'high'] as const;
export type QualityPreset = typeof QUALITY_PRESETS[number];
export const AMBIENT_OCCLUSION_MODES = ['off', 'half', 'full'] as const;
export type AmbientOcclusionMode = typeof AMBIENT_OCCLUSION_MODES[number];
/** Share of each eye's output the 3D scene is drawn at before it is enlarged: Off, then 75%, 67%, 50%, 40%, 33% and 25%. */
export const UPSCALE_MODES = ['off', '75', '67', '50', '40', '33', '25'] as const;
export type UpscaleMode = typeof UPSCALE_MODES[number];
export const UPSCALE_LABELS: Readonly<Record<UpscaleMode, string>> = Object.freeze({ off: 'Off', '75': '75%', '67': '67%', '50': '50%', '40': '40%', '33': '33%', '25': '25%' });
/** How the smaller scene is enlarged: Linear texture filtering, or FidelityFX Super Resolution 1 (EASU then RCAS). */
export const UPSCALER_TYPES = ['linear', 'fsr1'] as const;
export type UpscalerType = typeof UPSCALER_TYPES[number];
export const UPSCALER_LABELS: Readonly<Record<UpscalerType, string>> = Object.freeze({ linear: 'Linear', fsr1: 'FSR1' });
export const UPSCALE_DEFAULT: UpscaleMode = 'off';
export const UPSCALER_DEFAULT: UpscalerType = 'fsr1';
const UPSCALE_FACTORS: Readonly<Record<UpscaleMode, number>> = Object.freeze({ off: 1, '75': .75, '67': .67, '50': .5, '40': .4, '33': .33, '25': .25 });
/**
 * How wide each eye is drawn. Full draws the page's whole eye width. Panel draws only the width the display's window
 * shows: where the host squeezes each eye (a 3D display shows 1920 of a 3840-pixel eye), the canvas buffer is that
 * narrower width, stretched back with nearest sampling so the host's squeeze returns exactly the drawn pixels.
 */
export const EYE_WIDTH_MODES = ['full', 'panel'] as const;
export type EyeWidthMode = typeof EYE_WIDTH_MODES[number];
export const EYE_WIDTH_LABELS: Readonly<Record<EyeWidthMode, string>> = Object.freeze({ full: 'Full', panel: 'Panel' });
export const EYE_WIDTH_DEFAULT: EyeWidthMode = 'full';
/** What a run reports about Eye width: one eye's width on the page and the width its window shows (`shown` below `page` means the host squeezes). */
export interface EyeWidthReport { page: number; shown: number }
export const isEyeWidthReport = (value: unknown): value is EyeWidthReport => object(value) && Object.keys(value).every(k => k === 'page' || k === 'shown')
  && [value.page, value.shown].every(n => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 65535);
/** The share of the page's eye width to draw: Panel on a display whose window shows less than the page, else null (all of it). */
export function eyeWidthShare(mode: EyeWidthMode, report: EyeWidthReport | null | undefined): number | null {
  return mode === 'panel' && report && report.shown < report.page ? report.shown / report.page : null;
}
/**
 * What the open headset session really uses, read back from the browser: the context, the session layer and its
 * foveation. `framebufferScale` is the Render scale the layer was made with; `layerAntialias` whether it draws with
 * multisampling (an XRWebGLLayer's own antialias, or the samples of the target a projection layer is drawn through),
 * absent from a runtime that does not read it. `ignoreDepthValues` is the projection layer's, `multisampledRenderToTexture` whether
 * WEBGL_multisampled_render_to_texture exists, and `drawPath` how three.js draws into the layer.
 */
export interface XrReadback {
  contextAntialias: boolean; layer: 'projection' | 'base' | null; width: number; height: number; foveation: number | null;
  foveationSupported: boolean; framebufferScale: number; layerAntialias?: boolean; ignoreDepthValues?: boolean; multisampledRenderToTexture?: boolean;
  drawPath?: 'direct' | 'direct-multisampled' | 'copy'; chosen: { antialias: AntialiasMode; renderScale: number; foveation: number };
}
const READBACK_NUMBERS = ['width', 'height', 'framebufferScale'] as const;
export const isXrReadback = (value: unknown): value is XrReadback => object(value)
  && Object.keys(value).every(k => ['contextAntialias', 'layer', 'width', 'height', 'foveation', 'foveationSupported', 'framebufferScale', 'layerAntialias', 'ignoreDepthValues', 'multisampledRenderToTexture', 'drawPath', 'chosen'].includes(k))
  && typeof value.contextAntialias === 'boolean' && typeof value.foveationSupported === 'boolean'
  && [value.layerAntialias, value.ignoreDepthValues, value.multisampledRenderToTexture].every(v => v === undefined || typeof v === 'boolean')
  && (value.drawPath === undefined || value.drawPath === 'direct' || value.drawPath === 'direct-multisampled' || value.drawPath === 'copy')
  && (value.layer === null || value.layer === 'projection' || value.layer === 'base') && READBACK_NUMBERS.every(k => Number.isFinite(value[k]))
  && (value.foveation === null || Number.isFinite(value.foveation)) && object(value.chosen) && isAntialiasMode(value.chosen.antialias)
  && Number.isFinite(value.chosen.renderScale) && Number.isFinite(value.chosen.foveation);
/** What a headset run reports about Foveation: whether the browser's XR layer lets the page change it, and what the session reads back. */
export interface FoveationReport { supported: boolean; readback?: XrReadback }
export const isFoveationReport = (value: unknown): value is FoveationReport => object(value) && Object.keys(value).every(k => k === 'supported' || k === 'readback')
  && typeof value.supported === 'boolean' && (value.readback === undefined || isXrReadback(value.readback));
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
  readonly eyeWidth: EyeWidthMode;
}
export const RENDER_PROFILES: Readonly<Record<QualityPreset, RenderingProfile>> = Object.freeze({
  low: Object.freeze({ shadowMapSize: 1024, shadowRadius: 1, bloomAllowed: false, renderScale: .75, ambientOcclusion: 'off', eyeWidth: 'panel' }),
  medium: Object.freeze({ shadowMapSize: 2048, shadowRadius: 2, bloomAllowed: true, renderScale: 1, ambientOcclusion: 'half', eyeWidth: 'panel' }),
  high: Object.freeze({ shadowMapSize: 4096, shadowRadius: 3, bloomAllowed: true, renderScale: 1, ambientOcclusion: 'full', eyeWidth: 'full' }),
});
/**
 * A headset's fixed foveation: 0 draws every part of the view sharp, 1 draws its edges coarsest. three.js uses 1 when
 * nothing sets it. 0.5 keeps the edges softer than that without the cost of drawing all of the view in full detail.
 */
export const FOVEATION = Object.freeze({ min: 0, max: 1, step: 0.1, default: 0.5 });
/** Pixels drawn per CSS pixel in each eye. */
export const RENDER_SCALE = Object.freeze({ min: 0.5, max: 2, step: 0.25, default: 1 });

/** Stored or authored choices. Unset is distinct from an explicit Off or 100% override. */
export interface RenderingChoice { antialias?: AntialiasMode; renderScale?: number; quality?: QualityPreset; ambientOcclusion?: AmbientOcclusionMode; upscale?: UpscaleMode; upscaler?: UpscalerType; eyeWidth?: EyeWidthMode; foveation?: number }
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
  eyeWidth: EyeWidthMode;
  /** headset sessions only; 0 to 1 */
  foveation: number;
}

const oneOf = <T>(values: readonly T[], value: unknown): value is T => (values as readonly unknown[]).includes(value);
export const isAntialiasMode = (value: unknown): value is AntialiasMode => oneOf(ANTIALIAS_MODES, value);
export const isQualityPreset = (value: unknown): value is QualityPreset => oneOf(QUALITY_PRESETS, value);
export const isAmbientOcclusionMode = (value: unknown): value is AmbientOcclusionMode => oneOf(AMBIENT_OCCLUSION_MODES, value);
export const isUpscaleMode = (value: unknown): value is UpscaleMode => oneOf(UPSCALE_MODES, value);
export const isEyeWidthMode = (value: unknown): value is EyeWidthMode => oneOf(EYE_WIDTH_MODES, value);
export const isUpscalerType = (value: unknown): value is UpscalerType => oneOf(UPSCALER_TYPES, value);
export function isRenderScale(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < RENDER_SCALE.min || value > RENDER_SCALE.max) return false;
  const steps = (value - RENDER_SCALE.min) / RENDER_SCALE.step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}
export function isFoveation(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < FOVEATION.min || value > FOVEATION.max) return false;
  const steps = (value - FOVEATION.min) / FOVEATION.step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}
const fields = {
  antialias: { valid: isAntialiasMode, param: 'app-aa', expectation: `one of ${ANTIALIAS_MODES.join(', ')}` },
  renderScale: { valid: isRenderScale, param: 'app-render-scale', expectation: `${RENDER_SCALE.min} to ${RENDER_SCALE.max} in steps of ${RENDER_SCALE.step}` },
  quality: { valid: isQualityPreset, param: 'app-quality', expectation: `one of ${QUALITY_PRESETS.join(', ')}` },
  ambientOcclusion: { valid: isAmbientOcclusionMode, param: 'app-ao', expectation: `one of ${AMBIENT_OCCLUSION_MODES.join(', ')}` },
  upscale: { valid: isUpscaleMode, param: 'app-upscale', expectation: `one of ${UPSCALE_MODES.join(', ')}` },
  upscaler: { valid: isUpscalerType, param: 'app-upscaler', expectation: `one of ${UPSCALER_TYPES.join(', ')}` },
  eyeWidth: { valid: isEyeWidthMode, param: 'app-eye-width', expectation: `one of ${EYE_WIDTH_MODES.join(', ')}` },
  foveation: { valid: isFoveation, param: 'app-foveation', expectation: `${FOVEATION.min} to ${FOVEATION.max} in steps of ${FOVEATION.step}` },
} as const;
const keys = Object.keys(fields) as (keyof RenderingChoice)[];
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const storedRenderingValue = (key: keyof RenderingChoice, value: unknown): unknown =>
  key === 'upscaler' && value === 'default' ? UPSCALER_DEFAULT : value;

/** Stored values may contain the legacy Type spelling; a live or idle patch uses the current choices and null resets. */
export function renderingChoiceErrors(value: unknown, allowReset = false): Array<{ field: string; message: string }> {
  if (value === undefined) return [];
  if (!object(value)) return [{ field: 'rendering', message: 'rendering must be an object' }];
  const errors: Array<{ field: string; message: string }> = [];
  for (const key of Object.keys(value)) if (!Object.hasOwn(fields, key)) errors.push({ field: `rendering.${key}`, message: `rendering.${key} is not a rendering setting` });
  for (const key of keys) {
    const v = allowReset ? value[key] : storedRenderingValue(key, value[key]);
    if (v !== undefined && !(v === null && allowReset) && !fields[key].valid(v)) errors.push({ field: `rendering.${key}`, message: `rendering.${key} must be ${fields[key].expectation}` });
  }
  return errors;
}

/** Resolve explicit choices in priority order, without filling preset defaults yet. */
export function selectRendering(...sources: unknown[]): RenderingChoice {
  const pairs = keys.flatMap(key => {
    const value = sources.map(source => object(source) ? storedRenderingValue(key, source[key]) : undefined)
      .map(value => (key === 'renderScale' || key === 'foveation') && typeof value === 'string' ? Number(value) : value).find(fields[key].valid);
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
    upscale: choice.upscale ?? UPSCALE_DEFAULT, upscaler: choice.upscaler ?? UPSCALER_DEFAULT, eyeWidth: choice.eyeWidth ?? qualityProfile?.eyeWidth ?? EYE_WIDTH_DEFAULT, foveation: choice.foveation ?? FOVEATION.default };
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
