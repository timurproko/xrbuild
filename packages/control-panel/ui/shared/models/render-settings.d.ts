import type { QualityPreset, RenderingChoice, EyeWidthReport, FoveationReport, RenderingPatch, UpscaleReport } from '@app/runtime';

export interface RenderIntent extends RenderingChoice { preset?: QualityPreset }
export interface RenderEdit extends RenderingPatch { preset?: QualityPreset | null }
export interface RenderManifest { rendering?: RenderingChoice; renderingPreset?: QualityPreset; renderingDefaults?: RenderingChoice }
export interface RenderBaseline { authored: RenderingChoice; legacyScale?: number; upscale?: UpscaleReport; eyeWidth?: EyeWidthReport; foveation?: FoveationReport }
export const RENDER_FIELDS: readonly (keyof RenderingChoice)[];
export const UPSCALE_FIELDS: readonly ('upscale' | 'upscaler' | 'foveation')[];
export const UPSCALE_DEFAULTS: Readonly<{ upscale: 'off'; upscaler: 'linear'; eyeWidth: 'full'; foveation: 0.5 }>;
export const RENDER_RECIPES: Readonly<Record<QualityPreset, Readonly<Required<Omit<RenderingChoice, 'upscale' | 'upscaler' | 'foveation'>>>>>;
export function renderIntent(manifest?: RenderManifest): RenderIntent;
export function withRenderIntent<T extends RenderManifest>(manifest: T, intent: RenderIntent): T;
export function renderForRuntime(manifest?: RenderManifest, intent?: RenderIntent): RenderingChoice;
export function renderDeliveryOptions(manifest: RenderManifest): { rendering?: RenderingChoice };
export function renderValues(manifest: RenderManifest, intent: RenderIntent, report?: RenderBaseline): RenderingChoice;
export function matchingQuality(values: RenderingChoice): QualityPreset | '';
export function patchRenderIntent(manifest: RenderManifest, intent: RenderIntent, patch: RenderEdit, report?: RenderBaseline): RenderIntent;
export function patchSavedRender(manifest: RenderManifest, saved: RenderIntent, patch: RenderingPatch): RenderIntent;
