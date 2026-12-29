import { toast } from '../../../design-system/enhancers/toast.js';
import { isHeadset, runOverrides, projectRunning } from '../detail.js';
import { renderIntent, renderValues, matchingQuality } from '../../../shared/models/render-settings.js';
import { report } from '../api.js';
import { state } from '../core.js';
import { projectRunView, selectModel } from './run-fields.js';
import { ANTIALIAS_MENU_CHOICES } from '../run-params.js';

/** The full set follows the runtime; the list puts Off and Auto ahead of the mode-specific choices. On is a headset's choice, left out of the other platforms' menu. */
export const ANTIALIAS_CHOICES = [['auto', 'Auto'], ['on', 'On'], ['off', 'Off'], ['msaa-2', 'MSAA 2x'], ['msaa-4', 'MSAA 4x'], ['msaa-8', 'MSAA 8x'], ['fxaa', 'FXAA'], ['smaa', 'SMAA']];

export const antialiasOrder = mode => mode === 'off' ? 0 : mode === 'auto' ? 1 : 2;

export const RENDER_SCALE_CHOICES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export const UPSCALE_CHOICES = [['off', 'Off'], ['75', '75%'], ['67', '67%'], ['50', '50%'], ['40', '40%'], ['33', '33%'], ['25', '25%']];

export const UPSCALER_CHOICES = [['linear', 'Linear'], ['fsr1', 'FSR1']];

export const EYE_WIDTH_CHOICES = [['full', 'Full'], ['panel', 'Panel']];

export const QUALITY_CHOICES = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];

export const AO_CHOICES = [['off', 'Off'], ['half', 'Half'], ['full', 'Full']];

// Pixels drawn per frame, both eyes, on a 3840 x 2160 3D display: Panel eyes draw 3840 x 2160 in all, Full eyes 7680 x 2160.
export const QUALITY_TOOLTIP = 'Apply a complete rendering preset: Low draws 4.7 million pixels per frame, Medium 8.3 million, High 16.6 million (on a 3840 x 2160 3D display).';

/** The Anti-aliasing choices a headset session has: the context's multisampling is on or off, and Auto leaves it to the runtime. */
export const HEADSET_ANTIALIAS_CHOICES = ANTIALIAS_CHOICES.filter(([id]) => ['auto', 'on', 'off'].includes(id));

/** Defaults a headset app shows when it has no saved choice; the runtime's own (FOVEATION.default) for Foveation. */
export const HEADSET_RENDER_DEFAULTS = Object.freeze({ antialias: 'auto', renderScale: 1, foveation: 0.5 });

export const FOVEATION_RANGE = Object.freeze({ min: 0, max: 1, step: 0.1 });

const HEADSET_LOCKED = 'Stop the app to change its Run values.';

/** Whether the Run platform this app shows is a headset (not a WebXR app in a browser, which has no headset session). */
export const headsetRender = p => isHeadset(p?.manifest) && projectRunView(p)?.entry.declaration.platform === 'headset';

export const FOLLOW_RENDERING = '~follow';

export const PRESET_NOTICE_KEY = 'panel.renderTiersNotice';

/** An app saved with a preset saw its values change when the tiers were retuned; say so once per app. */
export function noticePresetRetuned(p) {
  if (!p.manifest.renderingPreset) return;
  let seen;
  try { seen = JSON.parse(localStorage.getItem(PRESET_NOTICE_KEY) ?? '[]'); } catch { seen = []; }
  if (!Array.isArray(seen) || seen.includes(p.id)) return;
  try { localStorage.setItem(PRESET_NOTICE_KEY, JSON.stringify([...seen, p.id])); } catch { return; }
  toast({ id: `render-tiers-${p.id}`, title: 'Quality values changed',
    message: `${p.manifest.name ?? 'This app'} uses the ${p.manifest.renderingPreset} Quality preset. Low, Medium and High now set Eye width, Render scale, Anti-aliasing and Ambient Occlusion for less GPU use.` });
}

export const scaleLabel = (value) => `${Number((value * 100).toFixed(4))}%`;

/** Saved Render choices; while running the same controls apply to that run only. Null where the app has none (a headset app). */
export function renderModel(p) {
  const m = p.manifest;
  if (m?.kind !== 'app' || isHeadset(m) && !headsetRender(p)) return null;
  if (isHeadset(m)) return headsetRenderModel(p);
  noticePresetRetuned(p);
  const live = runOverrides(p);
  const intent = live?.rendering ?? renderIntent(m);
  // What was chosen here, over the app's own: only that can be cleared again.
  const chosen = live?.rendering ?? p.runSettingsView?.values.render ?? {};
  const values = renderValues(m, intent, live?.renderingBaseline);
  // An unreported field has a display default, not an app setting or an inferred quality preset.
  const { antialias = 'off', renderScale = 1, ambientOcclusion = 'off', upscale = 'off', upscaler = 'fsr1', eyeWidth = 'full' } = values;
  const match = matchingQuality(values);
  // A tuple can match without a complete preset being applied. Give that display-only state its own key so
  // picking the matching preset still changes the value and applies its profile as well as the three fields.
  const complete = intent.preset === match && Object.keys(intent).length === 1;
  const selectedQuality = match && !complete ? `~match:${match}` : match;
  const matchLabel = QUALITY_CHOICES.find(([id]) => id === match)?.[1];
  const choose = (label, key, value, choices, tooltip, disabledOptions = [], unavailable = false) => {
    // Eye width lists no Default: of its two values, picking the one its preset or app gives already stops choosing it
    // (saveRenderEdit while idle, patchRenderIntent during a run), so Default would only ever sit beside Panel.
    const follow = key !== 'quality' && key !== 'eyeWidth' && Object.hasOwn(chosen, key);
    const options = follow ? [...choices, [FOLLOW_RENDERING, 'Default']] : choices;
    return { label, ...selectModel(`rendering.${key}`, value, {
      options: options.map(([id]) => id), optionLabels: {
        ...Object.fromEntries(options), ...(key === 'quality' && matchLabel ? { [selectedQuality]: matchLabel } : {}),
      }, ...(key === 'quality' ? { defaultLabel: 'Custom', placeholder: matchLabel ?? 'Custom' } : {}),
      disabledOptions, raw: true, disabled: unavailable, title: tooltip,
    }) };
  };
  const quality = choose('Quality', 'quality', selectedQuality, QUALITY_CHOICES,
    matchLabel && !complete ? `Values match ${matchLabel}. Select it to apply the complete preset.` : QUALITY_TOOLTIP);
  const occlusion = choose('Ambient Occlusion', 'ambientOcclusion', ambientOcclusion, AO_CHOICES, 'Adds contact shading to opaque scenery. Half uses fewer pixels in each eye.');
  const aa = choose('Anti-aliasing', 'antialias', antialias, ANTIALIAS_MENU_CHOICES, 'Auto uses browser multisampling in 2D, none side by side. MSAA multisamples each eye; FXAA and SMAA filter it.');
  const specialScale = !RENDER_SCALE_CHOICES.includes(renderScale);
  const scales = (specialScale ? [...RENDER_SCALE_CHOICES, renderScale].sort((a, b) => a - b) : RENDER_SCALE_CHOICES).map(value => [String(value), scaleLabel(value)]);
  const scale = choose('Render scale', 'renderScale', String(renderScale), scales,
    'Pixels drawn per view pixel of each eye: above 100% supersamples (sharper, slower), below saves GPU.', specialScale ? [String(renderScale)] : []);
  // A run's report says who draws the scene smaller. Without a run, or from an app that reports nothing, there is no one to ask.
  const report = live ? live.renderingBaseline?.upscale : undefined;
  const unrunnable = UPSCALER_CHOICES.map(([id]) => id).filter(id => report && report.applied !== 'unused' && !report.types.includes(id));
  const upscaling = choose('Resolution', 'upscale', upscale, UPSCALE_CHOICES,
    'Draws the 3D scene at this share of each eye\'s output, then enlarges it. Kit UI, hands and the cursor stay at full output.');
  const upscaleType = choose('Type', 'upscaler', upscaler, UPSCALER_CHOICES,
    'How the smaller scene is enlarged. Linear blends neighbouring pixels. FSR1 (AMD FidelityFX Super Resolution 1) enlarges along edges, then sharpens.', unrunnable, upscale === 'off');
  // A run says whether its window shows each eye narrower than the page draws it. Without a run the display is unknown, so both choices stay.
  const squeezed = live ? live.renderingBaseline?.eyeWidth && live.renderingBaseline.eyeWidth.shown < live.renderingBaseline.eyeWidth.page : true;
  const eyeWidths = squeezed ? choose('Eye width', 'eyeWidth', eyeWidth, EYE_WIDTH_CHOICES,
    'Full draws each eye at the page\'s whole width. Panel draws it at the width the display shows, which costs less GPU; edges lose the smoothing the display\'s squeeze gave.')
    : choose('Eye width', 'eyeWidth', 'full', EYE_WIDTH_CHOICES.slice(0, 1), 'This display shows each eye at the width the page draws it, so there is one value.', [], true);
  return { selects: [quality, occlusion, aa, scale, eyeWidths], upscaler: [upscaling, upscaleType] };
}

/** What a headset app shows and runs with: this run's choice while it runs, else the saved one. */
export function headsetRenderValues(p) {
  const m = p.manifest, live = runOverrides(p);
  const intent = live?.rendering ?? renderIntent(m);
  const { antialias, renderScale, foveation } = renderValues(m, intent, live?.renderingBaseline);
  return { antialias: antialias ?? HEADSET_RENDER_DEFAULTS.antialias, renderScale: renderScale ?? HEADSET_RENDER_DEFAULTS.renderScale, foveation: foveation ?? HEADSET_RENDER_DEFAULTS.foveation };
}

/**
 * A headset's Render choices: only what a headset session takes. Anti-aliasing and Render scale are read when the page
 * creates its context and session, so they are locked while the app runs; Foveation changes the running session at once.
 */
function headsetRenderModel(p) {
  const running = projectRunning(p), live = runOverrides(p);
  const values = headsetRenderValues(p);
  const locked = running ? HEADSET_LOCKED : undefined;
  const choose = (label, key, value, choices, tooltip) => ({ label, ...selectModel(`rendering.${key}`, value, {
    options: choices.map(([id]) => id), optionLabels: Object.fromEntries(choices), raw: true, disabled: running, title: locked ?? tooltip }) });
  const aa = choose('Anti-aliasing', 'antialias', values.antialias, HEADSET_ANTIALIAS_CHOICES,
    'Auto and On smooth edges with 4 samples per pixel; Off draws jagged edges and costs less. Takes effect on the next Run.');
  const scales = (RENDER_SCALE_CHOICES.includes(values.renderScale) ? RENDER_SCALE_CHOICES : [...RENDER_SCALE_CHOICES, values.renderScale].sort((a, b) => a - b))
    .map(value => [String(value), scaleLabel(value)]);
  const scale = choose('Render scale', 'renderScale', String(values.renderScale), scales,
    'Pixels drawn per pixel of each eye: above 100% is sharper and slower, below saves GPU. Takes effect on the next Run.');
  // A run says whether the headset's browser takes Foveation; before that, and without a run, it is offered.
  const unsupported = live?.renderingBaseline?.foveation?.supported === false;
  const foveation = { kind: 'range', label: 'Foveation', name: 'rendering.foveation', value: values.foveation, ...FOVEATION_RANGE, unit: '', error: null,
    disabled: unsupported, title: unsupported ? 'This headset browser cannot change foveation.'
      : 'How much the edges of the view are drawn with less detail to save power: 0 is sharp everywhere, 1 is coarsest. Changes the running app at once.' };
  return { selects: [aa, scale], foveation };
}

export const appSettingRun = p => projectRunning(p) ? state.run.startedMs : null;
