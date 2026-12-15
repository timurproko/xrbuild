// Per-app Render choices shared by manifest validation, live updates, launch URLs and baked pages.
import { documentHeadOffset } from './document-head.ts';
export const ANTIALIAS_MODES = ['auto', 'off', 'msaa-2', 'msaa-4', 'msaa-8', 'fxaa', 'smaa'] as const;
export type AntialiasMode = typeof ANTIALIAS_MODES[number];
export const ANTIALIAS_LABELS: Readonly<Record<AntialiasMode, string>> = Object.freeze({
  auto: 'Auto', off: 'Off', 'msaa-2': 'MSAA 2x', 'msaa-4': 'MSAA 4x', 'msaa-8': 'MSAA 8x', fxaa: 'FXAA', smaa: 'SMAA',
});
export const QUALITY_PRESETS = ['low', 'medium', 'high'] as const;
export type QualityPreset = typeof QUALITY_PRESETS[number];
export const AMBIENT_OCCLUSION_MODES = ['off', 'half', 'full'] as const;
export type AmbientOcclusionMode = typeof AMBIENT_OCCLUSION_MODES[number];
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
export interface RenderingChoice { antialias?: AntialiasMode; renderScale?: number; quality?: QualityPreset; ambientOcclusion?: AmbientOcclusionMode }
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
}

const oneOf = <T>(values: readonly T[], value: unknown): value is T => (values as readonly unknown[]).includes(value);
export const isAntialiasMode = (value: unknown): value is AntialiasMode => oneOf(ANTIALIAS_MODES, value);
export const isQualityPreset = (value: unknown): value is QualityPreset => oneOf(QUALITY_PRESETS, value);
export const isAmbientOcclusionMode = (value: unknown): value is AmbientOcclusionMode => oneOf(AMBIENT_OCCLUSION_MODES, value);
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

/** Merge validated panel input, keeping the old sparse defaults except where a preset needs an explicit override. */
export function patchRendering(base: RenderingChoice | undefined, patch: RenderingPatch): RenderingChoice {
  const choice = selectRendering({ ...base, ...patch });
  if (choice.antialias === 'auto') delete choice.antialias;
  return choice;
}

export function resolveRendering(...sources: unknown[]): RenderingSettings {
  const choice = selectRendering(...sources);
  const antialias = choice.antialias ?? 'auto', quality = choice.quality ?? null;
  const qualityProfile = quality ? RENDER_PROFILES[quality] : null;
  return { antialias, samples: antialias.startsWith('msaa-') ? Number(antialias.slice(5)) : 0,
    filter: antialias === 'fxaa' || antialias === 'smaa' ? antialias : 'none',
    renderScale: choice.renderScale ?? qualityProfile?.renderScale ?? RENDER_SCALE.default,
    quality, qualityProfile, ambientOcclusion: choice.ambientOcclusion ?? qualityProfile?.ambientOcclusion ?? 'off' };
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
  const offset = documentHeadOffset(clean);
  return clean.slice(0, offset) + block + clean.slice(offset);
}
