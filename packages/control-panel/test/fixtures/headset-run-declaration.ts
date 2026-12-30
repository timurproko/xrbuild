// The public Headset packager's Run declaration as its owner publishes it (embedded/plugins/platform-headset/packager/
// src/run-declaration.mjs), written out for pure tests that cannot import another package's source. The HTTP test in
// package-run-parity.test.ts checks that real discovery serves exactly this checked declaration.
import { admitRunDeclaration, type CheckedRunDeclarationV1 } from '../../src/run-declarations.ts';
import { runRegistryOf } from '../../src/run-declarations.ts';

const RUNNING = [{ when: { equals: [{ fact: 'running' }, true] }, reason: 'Stop the app to change its Run values.' }];
const HANDS = { includes: [{ param: 'inputs' }, 'hand'] }, CONTROLLERS = { includes: [{ param: 'inputs' }, 'controller'] };
export const HEADSET_RUN = {
  version: 1, platform: 'headset',
  presets: { kind: 'headset', legacy: { marker: 'headset', constants: { display: 'desktop', monitor: 0, fullscreen: false, flat: false } } },
  capabilities: {},
  parameters: [
    { id: 'mode', label: 'Output', control: 'dropdown', default: 'mr', disabledWhen: RUNNING,
      tooltip: "VR uses the app's background. MR shows your room behind the app when the headset browser supports it.",
      options: [{ value: 'vr', label: 'VR' }, { value: 'mr', label: 'MR' }],
      binding: { path: 'headset.mode', elideDefault: true }, record: { path: 'headset.mode' } },
    { id: 'inputs', label: 'Input', control: 'multi-select', default: ['hand', 'controller'],
      options: [{ value: 'hand', label: 'Hands' }, { value: 'controller', label: 'Controllers' }],
      binding: { membership: { hand: 'headset.hands', controller: 'headset.controllers' }, elideDefault: true },
      record: { membership: { hand: 'headset.hands', controller: 'headset.controllers' }, list: 'inputs' } },
    { id: 'handRay', label: 'Hand ray', control: 'switch', default: false, visibleWhen: HANDS, placement: 'pointer',
      binding: { path: 'headset.handRay', elideDefault: true }, record: { path: 'headset.handRay' } },
    { id: 'controllerModels', label: 'Controller models', control: 'dropdown', default: 'realistic', visibleWhen: CONTROLLERS, placement: 'pointer',
      tooltip: 'How controllers look in the headset: no ray (only the dot where it points), a simple ray, or realistic models with their buttons moving.',
      options: [{ value: 'off', label: 'Off' }, { value: 'simple', label: 'Simple ray' }, { value: 'realistic', label: 'Realistic' }],
      binding: { path: 'headset.controllerModels', elideDefault: true }, record: { path: 'headset.controllerModels' } },
    { id: 'controllerRay', label: 'Controller ray', control: 'switch', default: true, summary: false, visibleWhen: CONTROLLERS, placement: 'pointer',
      binding: { path: 'headset.controllerRay', elideDefault: true }, record: { path: 'headset.controllerRay' } },
    { id: 'dev', label: 'Dev server', control: 'switch', defaultSource: 'runDefaults', tooltip: 'Run from source with live reload instead of the last build.',
      preset: false, summary: false, placement: 'platform-row', live: true, visibleWhen: { equals: [{ fact: 'devAvailable' }, true] },
      disabledWhen: [{ when: { any: [{ equals: [{ fact: 'running' }, true] }, { equals: [{ fact: 'busy' }, true] }] }, reason: 'Stop the app to change its Run values.' }],
      binding: { preference: 'dev' } },
  ],
  tabs: [
    { feature: 'pointer', visibleWhen: { any: [HANDS, CONTROLLERS] } },
    { feature: 'hands', visibleWhen: { any: [HANDS, { equals: [{ fact: 'handsPresetMissing' }, true] }] } },
    { feature: 'controller-left', visibleWhen: CONTROLLERS },
    { feature: 'controller-right', visibleWhen: CONTROLLERS },
  ],
};
const admitted = admitRunDeclaration(HEADSET_RUN, { pluginKey: 'bundled:platform-headset', platform: 'headset', where: 'fixture' });
if (!admitted.declaration) throw new Error(admitted.problem ?? 'Headset fixture declaration refused');
export const HEADSET_DECLARATION: Readonly<CheckedRunDeclarationV1> = admitted.declaration;
/** Built-ins plus the bundled Headset owner, as a panel with the Headset plugin discovers them. */
export const headsetRegistry = () => runRegistryOf([{ packager: { name: 'headset', target: 'webxr' }, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' } }]);
