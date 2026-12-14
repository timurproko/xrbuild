// Literal Run behavior of the merged base (main a8d02cf3 with PR #182), captured from ui/app.js (runFields,
// headsetRunFields, desktopRunSwitches, browserRunSwitches, runOptionFields, currentRunValues, runPresetOptions().defaults,
// runPresetKey, appRunOption, runValueChips, runDisplayLabel), ui/headset-inputs.js, ui/run-presets.js and
// src/run-presets-state.ts BEFORE the declaration refactor replaced them. Expected answers are written out here, never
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
      { id: 'flat', label: 'Perspective camera', tip: 'On: a Perspective camera (3D). Off: an Orthographic camera (2D).' },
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
      { id: 'flat', label: 'Perspective camera', tip: 'Off: an Orthographic camera in the local preview; published WebXR stays Perspective.' },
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

/** Browser-preference and selected-preset keys (`<pref>` is the app's preference id). */
export const BASELINE_KEYS = {
  selectedPreset: { desktop: 'panel.runPreset.<pref>', browser: 'panel.runPreset.<pref>.browser', headset: 'panel.runPreset.<pref>.headset' },
  preferences: { fullscreen: 'panel.fullscreen.<pref>', flat: 'panel.flat.<pref>', dev: 'panel.dev.<pref>' },
  legacyPreferences: ['panel.<name>.<projectId>', 'panel.<name>.<projectId>.<platformChoice>'],
  presetFile: 'config/run/presets.json',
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

/** What Reset puts back (runPresetOptions().defaults), for an app without and with runDefaults. */
export const BASELINE_RESET = {
  desktop: { display: 'desktop', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: false, flat: false },
  desktopWithRunDefaults: { display: 'desktop', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: true, flat: true },
  browser: { platform: 'browser', display: 'desktop', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: false, flat: false },
  headset: { display: 'desktop', monitor: 0, inputs: ['hand', 'controller'], fullscreen: false, flat: false, headset: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } },
} as const;

/** Preset records as stored (version 1), one per platform kind; reading never rewrites them. */
export const BASELINE_RECORDS = {
  desktop: { id: 'r-00000000-0000-4000-8000-000000000001', name: 'Wall', display: 'sr-display', monitor: 1, inputs: ['mouse', 'hand'], fullscreen: true, flat: false },
  browser: { id: 'r-00000000-0000-4000-8000-000000000002', name: 'Browser wall', platform: 'browser', display: 'desktop', monitor: 1, inputs: ['mouse'], fullscreen: true, flat: true },
  headset: { id: 'r-00000000-0000-4000-8000-000000000003', name: 'Hands only', display: 'desktop', monitor: 0, inputs: ['hand'], fullscreen: false, flat: false, headset: { hands: true, controllers: false, handRay: true, controllerModels: 'realistic' } },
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
  { platform: 'headset', values: BASELINE_RESET.headset, chips: ['Hands, Controllers', 'Realistic'] },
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

/** Custom comparison (sameRunValues): whether two value sets start the app the same way. */
export const BASELINE_SAME: Array<{ name: string; a: Record<string, unknown>; b: Record<string, unknown>; same: boolean }> = [
  { name: 'inputs compare as sets', a: { display: 'desktop', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: false, flat: false }, b: { display: 'desktop', monitor: 0, inputs: ['keyboard', 'mouse'], fullscreen: false, flat: false }, same: true },
  { name: 'a 3D display ignores the stored fullscreen flag', a: { display: 'sr-display', monitor: 0, inputs: [], fullscreen: false, flat: false }, b: { display: 'sr-display', monitor: 0, inputs: [], fullscreen: true, flat: false }, same: true },
  { name: 'the desktop display compares fullscreen', a: { display: 'desktop', monitor: 0, inputs: [], fullscreen: false, flat: false }, b: { display: 'desktop', monitor: 0, inputs: [], fullscreen: true, flat: false }, same: false },
  { name: 'monitor compares as a number', a: { display: 'desktop', monitor: 1, inputs: [], fullscreen: false, flat: false }, b: { display: 'desktop', monitor: '1', inputs: [], fullscreen: false, flat: false }, same: true },
  { name: 'Browser never matches Desktop', a: { platform: 'browser', display: 'desktop', monitor: 0, inputs: [], fullscreen: false, flat: false }, b: { display: 'desktop', monitor: 0, inputs: [], fullscreen: false, flat: false }, same: false },
  { name: 'Headset compares its four settings', a: BASELINE_RESET.headset, b: { ...BASELINE_RESET.headset, headset: { ...BASELINE_RESET.headset.headset, handRay: true } }, same: false },
  { name: 'Headset ignores the constant host fields', a: BASELINE_RESET.headset, b: { ...BASELINE_RESET.headset, monitor: 3, flat: true }, same: true },
];

/** Server validation of preset values (runPresetValues): refused shapes with the base's exact messages. */
export const BASELINE_REFUSED_VALUES: Array<{ name: string; values: unknown; error: RegExp }> = [
  { name: 'unknown platform marker', values: { ...BASELINE_RESET.desktop, platform: 'phone' }, error: /platform is invalid/ },
  { name: 'Browser with a native display', values: { ...BASELINE_RESET.browser, display: 'sr-display' }, error: /^\w*Error: A Browser run preset shows the app on a monitor$/ },
  { name: 'monitor out of range', values: { ...BASELINE_RESET.desktop, monitor: 256 }, error: /monitor is invalid/ },
  { name: 'repeated input', values: { ...BASELINE_RESET.desktop, inputs: ['mouse', 'mouse'] }, error: /inputs are invalid/ },
  { name: 'none as an input', values: { ...BASELINE_RESET.desktop, inputs: ['none'] }, error: /inputs are invalid/ },
  { name: 'non-boolean switch', values: { ...BASELINE_RESET.desktop, flat: 'yes' }, error: /^\w*Error: Run preset fullscreen and 2D must be true or false$/ },
  { name: 'unknown headset key', values: { ...BASELINE_RESET.headset, headset: { startMode: 'framed' } }, error: /headset settings are invalid/ },
  { name: 'headset inputs disagree', values: { ...BASELINE_RESET.headset, inputs: ['hand'] }, error: /headset inputs do not match/ },
];

/** Menu lifecycle captured from main's mountRunPresets before replacing that consumer. No model-derived answers. */
export const BASELINE_PRESET_LIFECYCLE = [
  { kind: 'desktop', chosen: 'desk', record: { id: 'desk', name: 'Desk', display: 'desktop', monitor: 1, inputs: ['mouse'], fullscreen: true, flat: true },
    values: { display: 'desktop', monitor: 1, inputs: ['mouse'], fullscreen: true, flat: true }, defaults: BASELINE_RESET.desktop },
  { kind: 'browser', chosen: 'web', record: { id: 'web', name: 'Web', platform: 'browser', display: 'desktop', monitor: 1, inputs: [], fullscreen: false, flat: true },
    values: { platform: 'browser', display: 'desktop', monitor: 1, inputs: [], fullscreen: false, flat: true }, defaults: BASELINE_RESET.browser },
  { kind: 'headset', chosen: 'vr', record: { id: 'vr', name: 'VR', display: 'desktop', monitor: 0, inputs: ['hand'], fullscreen: false, flat: false, headset: { hands: true, controllers: false, handRay: true, controllerModels: 'off' } },
    values: { display: 'desktop', monitor: 0, inputs: ['hand'], fullscreen: false, flat: false, headset: { hands: true, controllers: false, handRay: true, controllerModels: 'off' } }, defaults: BASELINE_RESET.headset },
] as const;

// A legal old Headset record's constant host fields are ignored in comparison, but Duplicate still copies them.
export const BASELINE_HEADSET_COPY = {
  record: { id: 'old-vr', name: 'Old VR', display: 'stereo-panel', monitor: 3, inputs: ['hand', 'controller'], fullscreen: true, flat: true,
    headset: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } },
  values: { display: 'stereo-panel', monitor: 3, inputs: ['hand', 'controller'], fullscreen: true, flat: true,
    headset: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } },
} as const;

export const BASELINE_PRESET_ORDER = {
  records: [
    { id: 'd1', name: 'One', ...BASELINE_RESET.desktop },
    { id: 'b1', name: 'Web', ...BASELINE_RESET.browser },
    { id: 'h1', name: 'VR', ...BASELINE_RESET.headset },
    { id: 'd2', name: 'Two', ...BASELINE_RESET.desktop },
    { id: 'gone', name: 'Unavailable', runPlatform: 'workspace:missing/missing', parameters: { enabled: true } },
    { id: 'd3', name: 'Three', ...BASELINE_RESET.desktop },
  ],
  moved: ['d3', 'b1', 'h1', 'd1', 'gone', 'd2'],
} as const;

/**
 * Known baseline facts for the browser fixtures run against the merged base before consumers were replaced:
 * browser-run-presets-browser and headset-run-presets-browser passed; run-field-layout-browser timed out once waiting for
 * the Run dialog's headset Input on a cold first run and passed on rerun (a historical flake, not a waived failure).
 */
export const BASELINE_BROWSER_RUN = {
  base: 'a8d02cf3 + run-parameter-declaration plan',
  passed: ['browser-run-presets-browser.test.ts', 'headset-run-presets-browser.test.ts', 'run-field-layout-browser.test.ts (rerun)'],
  flaky: ['run-field-layout-browser.test.ts: cold first run timed out waiting for .run-adjust-dialog [name="headsetDialogInputs"]'],
} as const;
