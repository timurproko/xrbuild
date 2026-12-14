// Per-app rendering settings (rendering-settings): the app's anti-aliasing and render scale. Pure data, shared by the
// panel (validation, Settings > Rendering, launch parameters, package stamping) and the runtime (renderer and passes).

/**
 * Anti-aliasing choices. `auto` keeps the runtime's long-standing default: the browser's own multisampling in a 2D
 * view, none side by side (the biggest GPU cost on a 3D display). `msaa-N` multisamples the scene N times through a
 * WebGL2 multisampled render target; `fxaa` and `smaa` are post-processing filters (cheaper, a little softer).
 */
export const ANTIALIAS_MODES = ['auto', 'off', 'msaa-2', 'msaa-4', 'msaa-8', 'fxaa', 'smaa'] as const;
export type AntialiasMode = typeof ANTIALIAS_MODES[number];
export const ANTIALIAS_LABELS: Readonly<Record<AntialiasMode, string>> = Object.freeze({
  auto: 'Auto', off: 'Off', 'msaa-2': 'MSAA 2x', 'msaa-4': 'MSAA 4x', 'msaa-8': 'MSAA 8x', fxaa: 'FXAA', smaa: 'SMAA',
});
/** Render scale: pixels drawn per CSS pixel of each eye's view (above 1 supersamples, below 1 saves GPU). */
export const RENDER_SCALE = Object.freeze({ min: 0.5, max: 2, step: 0.25, default: 1 });

/** An app's stored choice (manifest `rendering`); each field unset means the default. */
export interface RenderingChoice { antialias?: AntialiasMode; renderScale?: number }
/** The settings a run uses, every field resolved. */
export interface RenderingSettings {
  antialias: AntialiasMode;
  /** multisampling samples the runtime asks for: 2, 4 or 8 for `msaa-N`, otherwise 0 */
  samples: number;
  /** the post-processing filter the runtime applies, if any */
  filter: 'none' | 'fxaa' | 'smaa';
  renderScale: number;
}

export function isAntialiasMode(value: unknown): value is AntialiasMode {
  return typeof value === 'string' && (ANTIALIAS_MODES as readonly string[]).includes(value);
}
export function isRenderScale(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < RENDER_SCALE.min || value > RENDER_SCALE.max) return false;
  const steps = (value - RENDER_SCALE.min) / RENDER_SCALE.step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}
/** Problems with a stored `rendering` object, by field (empty when valid). */
export function renderingChoiceErrors(value: unknown): Array<{ field: string; message: string }> {
  if (value === undefined) return [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [{ field: 'rendering', message: 'rendering must be an object' }];
  const o = value as Record<string, unknown>, errors: Array<{ field: string; message: string }> = [];
  for (const key of Object.keys(o)) if (key !== 'antialias' && key !== 'renderScale') errors.push({ field: `rendering.${key}`, message: `rendering.${key} is not a rendering setting` });
  if (o.antialias !== undefined && !isAntialiasMode(o.antialias)) errors.push({ field: 'rendering.antialias', message: `rendering.antialias must be one of ${ANTIALIAS_MODES.join(', ')}` });
  if (o.renderScale !== undefined && !isRenderScale(o.renderScale)) errors.push({ field: 'rendering.renderScale', message: `rendering.renderScale must be ${RENDER_SCALE.min} to ${RENDER_SCALE.max} in steps of ${RENDER_SCALE.step}` });
  return errors;
}

/** Resolves the first valid value of each field, in priority order; anything invalid is skipped. */
export function resolveRendering(...sources: Array<Partial<Record<'antialias' | 'renderScale', unknown>> | null | undefined>): RenderingSettings {
  const antialias = sources.map(s => s?.antialias).find(isAntialiasMode) ?? 'auto';
  const scale = sources.map(s => typeof s?.renderScale === 'string' ? Number(s.renderScale) : s?.renderScale).find(isRenderScale) ?? RENDER_SCALE.default;
  const samples = antialias.startsWith('msaa-') ? Number(antialias.slice(5)) : 0;
  const filter = antialias === 'fxaa' || antialias === 'smaa' ? antialias : 'none';
  return { antialias, samples, filter, renderScale: scale };
}

/** Launch parameters that carry a stored choice to a run; nothing for an unset field (the runtime default applies). */
export function renderingLaunchParameters(choice: RenderingChoice | undefined): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  if (isAntialiasMode(choice?.antialias)) out.push(['app-aa', choice!.antialias!]);
  if (isRenderScale(choice?.renderScale)) out.push(['app-render-scale', String(choice!.renderScale)]);
  return out;
}

/** Bounded deployment metadata a built page carries (`__APP_RENDERING__`), for runs without launch parameters. */
export function renderingDocument(html: string, choice: RenderingChoice | undefined): string {
  const clean = html.replace(/<!--app-rendering--><script>[\s\S]*?<\/script><!--\/app-rendering-->/g, '');
  const data: RenderingChoice = {};
  if (isAntialiasMode(choice?.antialias)) data.antialias = choice!.antialias;
  if (isRenderScale(choice?.renderScale)) data.renderScale = choice!.renderScale;
  if (!Object.keys(data).length) return clean;
  const block = `<!--app-rendering--><script>globalThis.__APP_RENDERING__=${JSON.stringify(data)};</script><!--/app-rendering-->`;
  return /<head(?:\s[^>]*)?>/i.test(clean) ? clean.replace(/<head(?:\s[^>]*)?>/i, head => head + block) : block + clean;
}
