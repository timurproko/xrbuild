// Saved intent is sparse; only delivery expands a complete preset into runtime choices.
export const RENDER_FIELDS = ['ambientOcclusion', 'antialias', 'renderScale', 'eyeWidth'];
/** Render choices the Low, Medium and High presets leave alone. */
export const UPSCALE_FIELDS = ['upscale', 'upscaler', 'foveation'];
/** Defaults of the fields a preset may leave unset; Eye width is a preset field whose default is Full. Foveation's is the runtime's FOVEATION.default. */
export const UPSCALE_DEFAULTS = Object.freeze({ upscale: 'off', upscaler: 'fsr1', eyeWidth: 'full', foveation: 0.5 });
export const RENDER_RECIPES = Object.freeze({
  low: Object.freeze({ quality: 'low', ambientOcclusion: 'off', antialias: 'off', renderScale: .75, eyeWidth: 'panel' }),
  medium: Object.freeze({ quality: 'medium', ambientOcclusion: 'half', antialias: 'msaa-2', renderScale: 1, eyeWidth: 'panel' }),
  high: Object.freeze({ quality: 'high', ambientOcclusion: 'full', antialias: 'msaa-2', renderScale: 1, eyeWidth: 'full' }),
});

/** The Anti-aliasing a headset session can run with: its WebGL context multisamples (Auto, On) or does not (Off). */
export const HEADSET_ANTIALIAS_MODES = Object.freeze(['auto', 'on', 'off']);
/** What a headset app runs with where nothing gives a value; Foveation's is the runtime's FOVEATION.default. */
export const HEADSET_RENDER_DEFAULTS = Object.freeze({ antialias: 'auto', renderScale: 1, foveation: 0.5 });

/**
 * The Anti-aliasing, Render scale and Foveation a headset session runs with for resolved Render `values`. A desktop-only
 * Anti-aliasing (MSAA, FXAA, SMAA) runs as Off: the runtime creates the context without multisampling for it
 * (rendererOptions), and a headset session draws straight into the headset's layer, without the per-eye passes those
 * modes use elsewhere.
 */
export function headsetRendering(values = {}) {
  const antialias = values.antialias ?? HEADSET_RENDER_DEFAULTS.antialias;
  return {
    antialias: HEADSET_ANTIALIAS_MODES.includes(antialias) ? antialias : 'off',
    renderScale: values.renderScale ?? HEADSET_RENDER_DEFAULTS.renderScale,
    foveation: values.foveation ?? HEADSET_RENDER_DEFAULTS.foveation,
  };
}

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

/** Whether `key` resolves to `value` under `intent` anyway, so choosing it adds nothing. Without a report, a field whose app gives no value never does. */
const inherits = (manifest, intent, key, value, report) => (RENDER_FIELDS.includes(key) || UPSCALE_FIELDS.includes(key))
  && value === (renderValues(manifest, intent, report)[key] ?? UPSCALE_DEFAULTS[key]);

export function patchRenderIntent(manifest, intent, patch, report) {
  if (Object.hasOwn(patch, 'preset')) return patch.preset ? { preset: patch.preset } : {};
  const next = { ...intent };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) { delete next[key]; continue; }
    if (next[key] === value) continue; // An existing explicit choice stays explicit.
    const { [key]: _, ...inherited } = next;
    if (inherits(manifest, inherited, key, value, report)) delete next[key];
    else next[key] = value;
  }
  return next;
}

/**
 * The saved Run settings Render group after field edits made while no app runs (a preset replaces the group instead). The group
 * sits over the app's own choices in `manifest` unless it names a preset, as projectPortableValues reads it, so a field picked at
 * the value it shows without its saved choice keeps none, as patchRenderIntent drops it from a run's.
 */
export function patchSavedRender(manifest, saved, patch) {
  const own = renderIntent(manifest), next = { ...saved };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) { delete next[key]; continue; }
    if (next[key] === value) continue;
    const { [key]: _, ...rest } = next;
    if (inherits(manifest, rest.preset ? rest : { ...own, ...rest }, key, value)) delete next[key];
    else next[key] = value;
  }
  return next;
}
