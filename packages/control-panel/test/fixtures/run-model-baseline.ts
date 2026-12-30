// Literal Run behavior of the merged base (main a8d02cf3 with PR #182), captured from ui/pages/app.js (runFields,
// headsetRunFields, desktopRunSwitches, browserRunSwitches, runOptionFields, currentRunValues, runPresetOptions().defaults,
// runPresetKey, appRunOption, runValueChips, runDisplayLabel), ui/shared/models/headset-inputs.ts and ui/features/apps/run-presets.js
// BEFORE the declaration refactor replaced them. Expected answers are written out here, never
// computed by the production model under test; the refactored models must reproduce them unchanged.

export type BaselinePlatform = 'desktop' | 'browser' | 'headset';

/** Field order, controls, options, labels, defaults and placement as the Run tab and Run dialog render them. */
export const BASELINE_FIELDS = {
  desktop: {
    // Dropdowns first (half columns), then the switches line; Dev server only on the Platform row of Run, never in the dialog.
    fields: [
      { id: 'display', label: 'Output', control: 'dropdown', options: 'monitors and display providers (desktop:<index> | provider name)', default: 'desktop:0' },
      { id: 'inputs', label: 'Input', control: 'multi-select', options: [['mouse', 'Mouse'], ['keyboard', 'Keyboard'], ['hand', 'Hands']], handsOnlyWhenOffered: true, default: ['mouse', 'keyboard'] },
    ],
    switches: [
      { id: 'fullscreen', label: 'Fullscreen', tip: 'Run borderless on the selected display.', forcedOnExternalDisplay: { checked: true, disabled: true, tip: '3D displays always run fullscreen.' } },
      { id: 'flat', label: 'Camera Projection', tip: 'Camera projection is perspective when on and orthographic (flat) when off.' },
    ],
    platformRow: [{ id: 'dev', label: 'Dev server', inDialog: false, inPreset: false, inSummary: false }],
  },
  browser: {
    fields: [
      { id: 'display', label: 'Output', control: 'dropdown', options: 'monitors only (desktop:<index>)', default: 'desktop:0' },
      { id: 'inputs', label: 'Input', control: 'multi-select', options: [['mouse', 'Mouse'], ['keyboard', 'Keyboard'], ['hand', 'Hands']], handsOnlyWhenOffered: true, default: ['mouse', 'keyboard'] },
    ],
    switches: [
      { id: 'fullscreen', label: 'Fullscreen', tip: 'Open the browser preview in fullscreen on the selected display.' },
      { id: 'flat', label: 'Camera Projection', tip: 'Camera projection is perspective when on and orthographic (flat) when off.' },
    ],
    platformRow: [{ id: 'dev', label: 'Dev server', inDialog: false, inPreset: false, inSummary: false }],
  },
  headset: {
    // Output and Input share one row (half columns), Output first as on Desktop; Hand ray is on the following switches line.
    fields: [
      { id: 'mode', label: 'Output', control: 'dropdown', options: [['vr', 'VR'], ['mr', 'MR']], default: 'mr' },
      { id: 'inputs', label: 'Input', control: 'multi-select', options: [['hand', 'Hands'], ['controller', 'Controllers']], default: ['hand', 'controller'] },
      { id: 'controllerModels', label: 'Controller models', control: 'dropdown', options: [['off', 'Off'], ['realistic', 'Realistic'], ['simple', 'Simple ray']], default: 'realistic', visibleWhen: 'Controllers selected' },
    ],
    switches: [{ id: 'handRay', label: 'Hand ray', default: false, visibleWhen: 'Hands selected' }],
    platformRow: [],
  },
} as const;

/** appRunOption fallbacks without a saved browser preference: [runDefaults, manifest plugins.desktop.fullscreen] -> [fullscreen, flat]. */
export const BASELINE_SWITCH_FALLBACK: Array<{ runDefaults: Record<string, boolean> | null; manifestFullscreen: boolean; fullscreen: boolean; flat: boolean }> = [
  { runDefaults: null, manifestFullscreen: false, fullscreen: false, flat: false },
  { runDefaults: null, manifestFullscreen: true, fullscreen: true, flat: false },
  { runDefaults: { fullscreen: true, flat: true }, manifestFullscreen: false, fullscreen: true, flat: true },
];

/**
 * A saved external display whose provider is disabled, with Fullscreen saved off. Main is inconsistent here and this PR
 * keeps it: the switch (desktopRunSwitches) treats the app as on the desktop and shows the saved Fullscreen, while what
 * Run starts, the chips and Custom comparison (currentRunValues) still count the external display as fullscreen.
 */
export const BASELINE_DISABLED_PROVIDER = {
  manifest: { kind: 'app', display: 'sr-display' }, disabled: ['sr-display'], preferences: { fullscreen: false, flat: false },
  switch: { value: false, forced: false, disabled: false, tooltip: 'Run borderless on the selected display.' },
  current: { display: 'sr-display', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: true, flat: false },
  chips: ['sr-display', 'Mouse, Keyboard', 'Fullscreen', '3D'],
} as const;

/**
 * Summary chips (runValueChips) for value sets, with no monitor list loaded (runDisplayLabel's fallback names). Chips
 * have since named only what is selected: an empty Input has none, and the 2D switch reads 2D or 3D.
 */
export const BASELINE_CHIPS: Array<{ platform: BaselinePlatform; values: Record<string, unknown>; chips: string[] }> = [
  { platform: 'desktop', values: { display: 'desktop', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: false, flat: false }, chips: ['Primary monitor', 'Mouse, Keyboard', '3D'] },
  { platform: 'desktop', values: { display: 'desktop', monitor: 1, inputs: [], fullscreen: true, flat: true }, chips: ['Monitor 2', 'Fullscreen', '2D'] },
  { platform: 'desktop', values: { display: 'desktop', monitor: 0, inputs: ['hand', 'mouse'], fullscreen: false, flat: true }, chips: ['Primary monitor', 'Hands, Mouse', '2D'] },
  { platform: 'browser', values: { platform: 'browser', display: 'desktop', monitor: 0, inputs: ['mouse'], fullscreen: true, flat: false }, chips: ['Primary monitor', 'Mouse', 'Fullscreen', '3D'] },
  { platform: 'headset', values: { display: 'desktop', monitor: 0, inputs: ['hand', 'controller'], fullscreen: false, flat: false, headset: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } }, chips: ['Hands, Controllers', 'MR', 'Realistic'] },
  { platform: 'headset', values: { inputs: ['hand', 'controller'], headset: { hands: true, controllers: true, handRay: true, controllerModels: 'simple' } }, chips: ['Hands, Controllers', 'MR', 'Hand ray', 'Simple ray'] },
  { platform: 'headset', values: { inputs: ['hand'], headset: { hands: true, controllers: false, handRay: true, controllerModels: 'off' } }, chips: ['Hands', 'MR', 'Hand ray'] },
  { platform: 'headset', values: { inputs: ['controller'], headset: { hands: false, controllers: true, handRay: true, controllerModels: 'off' } }, chips: ['Controllers', 'MR', 'Off'] },
  { platform: 'headset', values: { inputs: [], headset: { hands: false, controllers: false, handRay: false, controllerModels: 'realistic' } }, chips: ['MR'] },
];

