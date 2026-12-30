// Headset's Run parameters, declared through the public version-one Run declaration contract (PlatformRunDeclarationV1
// from @xr-build/plugin-api): passive data, no code. Core checks it at discovery and every Run consumer reads it. The
// bindings keep this platform's existing `headset` settings and preset records (reviewed compatibility).
const RUNNING = [{ when: { equals: [{ fact: 'running' }, true] }, reason: 'Stop the app to change its Run values.' }];
const HANDS = { includes: [{ param: 'inputs' }, 'hand'] }, CONTROLLERS = { includes: [{ param: 'inputs' }, 'controller'] };
export const RUN_DECLARATION = Object.freeze({
  version: 1, platform: 'headset',
  presets: { kind: 'headset', legacy: { marker: 'headset', constants: { display: 'desktop', monitor: 0, fullscreen: false, flat: false } } },
  capabilities: {},
  parameters: [
    // Output, then Input, as Desktop and Station order them. VR or MR: what the session shows behind the app. MR is the
    // default and is never stored; the id and the stored path stay `mode`, so saved apps and presets keep their value.
    { id: 'mode', label: 'Output', control: 'dropdown', default: 'mr', disabledWhen: RUNNING,
      tooltip: "VR uses the app's background. MR shows your room behind the app when the headset browser supports it.",
      options: [{ value: 'vr', label: 'VR' }, { value: 'mr', label: 'MR' }],
      binding: { path: 'headset.mode', elideDefault: true }, record: { path: 'headset.mode' } },
    // Hands and Controllers both on by default (a headset uses both); each stored only when turned off. They change while the
    // app runs: a Run always asks for hand tracking and attaches controllers, and the page gates each from the live value.
    { id: 'inputs', label: 'Input', control: 'multi-select', default: ['hand', 'controller'],
      options: [{ value: 'hand', label: 'Hands' }, { value: 'controller', label: 'Controllers' }],
      binding: { membership: { hand: 'headset.hands', controller: 'headset.controllers' }, elideDefault: true },
      record: { membership: { hand: 'headset.hands', controller: 'headset.controllers' }, list: 'inputs' } },
    // The Pointer tab draws these three as its Controller switch and Ray pointer's Mode, and each changes while the app runs.
    // Hands in the Mode: far pointing with a tracked hand's drawn ray; off by default, only while Hands is selected.
    { id: 'handRay', label: 'Hand ray', control: 'switch', default: false, visibleWhen: HANDS, placement: 'pointer',
      binding: { path: 'headset.handRay', elideDefault: true }, record: { path: 'headset.handRay' } },
    // The Controller switch and Controllers in the Mode, stored as the earlier Style so saved apps keep their look: Realistic
    // (default) is the model and its ray, Simple ray the ray alone, Off neither. Only while Controllers is selected.
    { id: 'controllerModels', label: 'Controller models', control: 'dropdown', default: 'realistic', visibleWhen: CONTROLLERS, placement: 'pointer',
      tooltip: 'How controllers look in the headset: no ray (only the dot where it points), a simple ray, or realistic models with their buttons moving.',
      options: [{ value: 'off', label: 'Off' }, { value: 'simple', label: 'Simple ray' }, { value: 'realistic', label: 'Realistic' }],
      binding: { path: 'headset.controllerModels', elideDefault: true }, record: { path: 'headset.controllerModels' } },
    // A realistic model without its ray: stored only as `false`, with the Controller switch on and Controllers out of the Mode.
    // Controller models' chip already names the controller's look, so this adds none.
    { id: 'controllerRay', label: 'Controller ray', control: 'switch', default: true, summary: false, visibleWhen: CONTROLLERS, placement: 'pointer',
      binding: { path: 'headset.controllerRay', elideDefault: true }, record: { path: 'headset.controllerRay' } },
    // The same switch Desktop has: edits show live on the headset instead of the last build. Core keeps the choice on this PC.
    { id: 'dev', label: 'Dev server', control: 'switch', defaultSource: 'runDefaults', tooltip: 'Run from source with live reload instead of the last build.',
      preset: false, summary: false, placement: 'platform-row', live: true, visibleWhen: { equals: [{ fact: 'devAvailable' }, true] },
      disabledWhen: [{ when: { any: [{ equals: [{ fact: 'running' }, true] }, { equals: [{ fact: 'busy' }, true] }] }, reason: 'Stop the app to change its Run values.' }],
      binding: { preference: 'dev' } },
  ],
  tabs: [
    // A headset's hands come from WebXR, so the Hands tab holds the preset's appearance, drawing and correction, not a tracker.
    // Rays and the dot where a ray meets a control: shown whenever a hand or a controller points.
    { feature: 'pointer', visibleWhen: { any: [HANDS, CONTROLLERS] } },
    { feature: 'hands', visibleWhen: { any: [HANDS, { equals: [{ fact: 'handsPresetMissing' }, true] }] } },
    { feature: 'controller-left', visibleWhen: CONTROLLERS },
    { feature: 'controller-right', visibleWhen: CONTROLLERS },
  ],
});
