// Saved intent is sparse; only delivery expands a complete preset into runtime choices.
export const RENDER_FIELDS = ['ambientOcclusion', 'antialias', 'renderScale', 'eyeWidth'];
/** Render choices the Low, Medium and High presets leave alone (the captain's choice on Upscale); their defaults are Off and Linear. */
export const UPSCALE_FIELDS = ['upscale', 'upscaler'];
/** Defaults of the fields a preset may leave unset; Eye width is a preset field whose default is Full. */
export const UPSCALE_DEFAULTS = Object.freeze({ upscale: 'off', upscaler: 'linear', eyeWidth: 'full' });
export const RENDER_RECIPES = Object.freeze({
  low: Object.freeze({ quality: 'low', ambientOcclusion: 'off', antialias: 'off', renderScale: .75, eyeWidth: 'panel' }),
  medium: Object.freeze({ quality: 'medium', ambientOcclusion: 'half', antialias: 'msaa-2', renderScale: 1, eyeWidth: 'panel' }),
  high: Object.freeze({ quality: 'high', ambientOcclusion: 'full', antialias: 'msaa-2', renderScale: 1, eyeWidth: 'full' }),
});

export const renderIntent = (manifest = {}) => ({ ...manifest.rendering, ...(manifest.renderingPreset ? { preset: manifest.renderingPreset } : {}) });

export function withRenderIntent(manifest, { preset, ...fields }) {
  const next = { ...manifest, rendering: fields, renderingPreset: preset };
  if (!Object.keys(fields).length) delete next.rendering;
  if (!preset) delete next.renderingPreset;
  return next;
}

export function renderForRuntime(manifest = {}, intent = renderIntent(manifest)) {
  const { preset, ...fields } = intent;
  return { ...manifest.renderingDefaults, ...RENDER_RECIPES[preset], ...fields };
}

/** No panel choice means delivery should leave any app-owned document metadata alone. */
export function renderDeliveryOptions(manifest) {
  const rendering = renderForRuntime(manifest);
  return Object.keys(rendering).length ? { rendering } : {};
}

/** A valid report says which authored options are absent, allowing the actual runtime fallbacks to be resolved. */
export function renderValues(manifest, intent, report) {
  const values = { ...report?.authored, ...renderForRuntime(manifest, intent) };
  if (!report) return values;
  const profile = RENDER_RECIPES[values.quality];
  return {
    ...values,
    antialias: values.antialias ?? 'auto',
    ambientOcclusion: values.ambientOcclusion ?? profile?.ambientOcclusion ?? 'off',
    renderScale: values.renderScale ?? profile?.renderScale ?? report.legacyScale ?? 1,
    eyeWidth: values.eyeWidth ?? profile?.eyeWidth ?? 'full',
  };
}

export function matchingQuality(values) {
  return Object.keys(RENDER_RECIPES).find(name => (!values.quality || values.quality === name)
    && RENDER_FIELDS.every(key => values[key] === RENDER_RECIPES[name][key])) ?? '';
}

export function patchRenderIntent(manifest, intent, patch, report) {
  if (Object.hasOwn(patch, 'preset')) return patch.preset ? { preset: patch.preset } : {};
  const next = { ...intent };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) { delete next[key]; continue; }
    if (next[key] === value) continue; // An existing explicit choice stays explicit.
    const inherited = { ...next };
    delete inherited[key];
    if ((RENDER_FIELDS.includes(key) || UPSCALE_FIELDS.includes(key)) && value === (renderValues(manifest, inherited, report)[key] ?? UPSCALE_DEFAULTS[key])) delete next[key];
    else next[key] = value;
  }
  return next;
}
