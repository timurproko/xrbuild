// Literal Run behavior of the merged base (main a8d02cf3 with PR #182), captured from ui/app.js (runFields,
// headsetRunFields, desktopRunSwitches, browserRunSwitches, runOptionFields, currentRunValues, runPresetOptions().defaults,
// runPresetKey, appRunOption, runValueChips, runDisplayLabel), ui/headset-inputs.js and ui/run-presets.js
// BEFORE the declaration refactor replaced them. Expected answers are written out here, never
// computed by the production model under test; the refactored models must reproduce them unchanged.

export type BaselinePlatform = 'desktop' | 'browser' | 'headset';

/** Field order, controls, options, labels, defaults and placement as the Run tab and Run dialog render them. */
export const BASELINE_FIELDS = {
  desktop: {
    // Dropdowns first (half columns), then the switches line; Dev server only on the Platform row of Run, never in the dialog.
    fields: [
      { id: 'display', label: 'Display', control: 'dropdown', options: 'monitors and display providers (desktop:<index> | provider name)', default: 'desktop:0' },
      { id: 'inputs', label: 'Input', control: 'multi-select', options: [['mouse', 'Mouse'], ['keyboard', 'Keyboard'], ['hand', 'Hands']], handsOnlyWhenOffered: true, default: ['mouse', 'keyboard'] },
    ],
    switches: [
      { id: 'fullscreen', label: 'Fullscreen', tip: 'Run borderless on the selected display.', forcedOnExternalDisplay: { checked: true, disabled: true, tip: '3D displays always run fullscreen.' } },
      { id: 'flat', label: 'Perspective', tip: 'Camera projection is perspective when on and orthographic (flat) when off.' },
    ],
    platformRow: [{ id: 'dev', label: 'Dev server', inDialog: false, inPreset: false, inSummary: false }],
  },
  browser: {
    fields: [
      { id: 'display', label: 'Display', control: 'dropdown', options: 'monitors only (desktop:<index>)', default: 'desktop:0' },
      { id: 'inputs', label: 'Input', control: 'multi-select', options: [['mouse', 'Mouse'], ['keyboard', 'Keyboard'], ['hand', 'Hands']], handsOnlyWhenOffered: true, default: ['mouse', 'keyboard'] },
    ],
    switches: [
      { id: 'fullscreen', label: 'Fullscreen', tip: 'Open the browser preview in fullscreen on the selected display.' },
      { id: 'flat', label: 'Perspective', tip: 'Camera projection is perspective when on and orthographic (flat) when off.' },
    ],
    platformRow: [{ id: 'dev', label: 'Dev server', inDialog: false, inPreset: false, inSummary: false }],
  },
  headset: {
    // Input and Controller models share one row (half columns); Hand ray is on the following switches line.
    fields: [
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
  { platform: 'headset', values: { display: 'desktop', monitor: 0, inputs: ['hand', 'controller'], fullscreen: false, flat: false, headset: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } }, chips: ['Hands, Controllers', 'Realistic'] },
  { platform: 'headset', values: { inputs: ['hand', 'controller'], headset: { hands: true, controllers: true, handRay: true, controllerModels: 'simple' } }, chips: ['Hands, Controllers', 'Hand ray', 'Simple ray'] },
  { platform: 'headset', values: { inputs: ['hand'], headset: { hands: true, controllers: false, handRay: true, controllerModels: 'off' } }, chips: ['Hands', 'Hand ray'] },
  { platform: 'headset', values: { inputs: ['controller'], headset: { hands: false, controllers: true, handRay: true, controllerModels: 'off' } }, chips: ['Controllers', 'Off'] },
  { platform: 'headset', values: { inputs: [], headset: { hands: false, controllers: false, handRay: false, controllerModels: 'realistic' } }, chips: [] },
];

/**
 * Page summary cases captured against main 92eb7ffd's actual renderer BEFORE replacing chip consumers, since re-typed
 * for chips that name only what is selected (no empty Input chip, 2D or 3D, a provider's screen without its mode).
 */
export const BASELINE_PAGE_CHIPS = [
  { name: 'Desktop named monitor', manifest: { display: 'desktop', plugins: { desktop: { monitor: 2 } }, inputs: ['keyboard', 'mouse'] }, monitors: [{ index: 2, name: 'Work screen' }], chips: ['Work screen', 'Keyboard, Mouse', '3D'] },
  { name: 'Desktop missing monitor fallback', manifest: { plugins: { desktop: { monitor: 3 } }, inputs: [] }, monitors: [{ index: 0, name: 'Main' }], chips: ['Monitor 4', '3D'] },
  { name: 'Desktop known provider with mode', manifest: { display: 'stereo-panel', inputs: ['mouse'] }, providers: [{ role: 'display', name: 'stereo-panel', screenName: 'Wall', displayMode: '3D' }], chips: ['Wall', 'Mouse', 'Fullscreen', '3D'] },
  { name: 'Desktop provider name without screen or mode', manifest: { display: 'stereo-panel', inputs: [] }, providers: [{ role: 'display', name: 'stereo-panel' }], chips: ['stereo-panel', 'Fullscreen', '3D'] },
  { name: 'Desktop provider screen without mode', manifest: { display: 'stereo-panel' }, providers: [{ role: 'display', name: 'stereo-panel', screenName: 'Wall' }], chips: ['Wall', 'Mouse, Keyboard', 'Fullscreen', '3D'] },
  { name: 'Desktop cached provider while loading', manifest: { display: 'stereo-panel' }, loaded: false, prefs: { 'panel.displayLabel.stereo-panel': 'Wall' }, chips: ['Wall', 'Mouse, Keyboard', 'Fullscreen', '3D'] },
  { name: 'Desktop unavailable provider raw ID', manifest: { display: 'missing-display' }, chips: ['missing-display', 'Mouse, Keyboard', 'Fullscreen', '3D'] },
  { name: 'Desktop disabled provider keeps Fullscreen chip', manifest: { display: 'stereo-panel' }, disabled: [{ role: 'display', name: 'stereo-panel' }], prefs: { 'panel.fullscreen.pref-id': '0' }, chips: ['stereo-panel', 'Mouse, Keyboard', 'Fullscreen', '3D'] },
  { name: 'Desktop unavailable Hands and Dev server excluded', manifest: { inputs: ['hand', 'mouse'] }, hands: false, prefs: { 'panel.dev.pref-id': '1' }, chips: ['Primary monitor', 'Mouse', '3D'] },
  { name: 'Desktop all switches on and no input', manifest: { inputs: [] }, prefs: { 'panel.fullscreen.pref-id': '1', 'panel.flat.pref-id': '1', 'panel.dev.pref-id': '1' }, chips: ['Primary monitor', 'Fullscreen', '2D'] },
  { name: 'Browser ignores host provider and unavailable Hands', manifest: { target: 'webxr', display: 'stereo-panel', inputs: ['hand', 'keyboard'] }, hands: false, prefs: { 'panel.dev.pref-id': '1' }, chips: ['Primary monitor', 'Keyboard', '3D'] },
  { name: 'Browser named monitor and switches', manifest: { target: 'webxr', plugins: { desktop: { monitor: 1 } }, inputs: ['mouse', 'keyboard'] }, monitors: [{ index: 1, name: 'Side' }], prefs: { 'panel.fullscreen.pref-id': '1', 'panel.flat.pref-id': '1' }, chips: ['Side', 'Mouse, Keyboard', 'Fullscreen', '2D'] },
  { name: 'Browser missing monitor while loading', manifest: { target: 'webxr', plugins: { desktop: { monitor: 4 } }, inputs: [] }, loaded: false, chips: ['Monitor 5', '3D'] },
  { name: 'Headset defaults ignore host switches and Dev server', manifest: { target: 'webxr', platform: 'headset', display: 'stereo-panel' }, prefs: { 'panel.fullscreen.pref-id': '1', 'panel.flat.pref-id': '1', 'panel.dev.pref-id': '1' }, chips: ['Hands, Controllers', 'Realistic'] },
  { name: 'Headset Hands without local provider still offered', manifest: { target: 'webxr', platform: 'headset', headset: { controllers: false, handRay: true, controllerModels: 'simple' } }, hands: false, chips: ['Hands', 'Hand ray'] },
  { name: 'Headset hidden true ray and selected Off model', manifest: { target: 'webxr', platform: 'headset', headset: { hands: false, handRay: true, controllerModels: 'off' } }, chips: ['Controllers', 'Off'] },
  { name: 'Headset all conditional values hidden', manifest: { target: 'webxr', platform: 'headset', headset: { hands: false, controllers: false, handRay: true, controllerModels: 'simple' } }, chips: [] },
];
