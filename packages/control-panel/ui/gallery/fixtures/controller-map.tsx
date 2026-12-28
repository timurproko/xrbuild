// The Controllers section of a headset app's Display card, drawn by the app's own Settings card and controller island
// (controllers-sample.ts) with sample data: the Left tab, the Right tab, read-only while the app runs, and the warnings
// a saved mapping and the schema store can show. A binding change draws the card again, as the app does once it saves.
import './memory-storage.ts';
import { installDropdowns, installIcons, installTabs, installTooltips } from '/design-system/design-system.js';
import { showSettingsCard } from '/features/settings/settings-card.tsx';
import { builtInSchema } from '/sdk/controller-schemas.js';
import { controllersSample } from './controllers-sample.ts';

const STATES: Record<string, { hand: 'left' | 'right'; running?: boolean; bindings?: object; problem?: string }> = {
  left: { hand: 'left' },
  right: { hand: 'right' },
  running: { hand: 'left', running: true },
  warnings: {
    hand: 'left', problem: 'Invalid controller mapping store',
    bindings: {
      left: { ...builtInSchema('default')!.bindings.left, 'thumbstick-up': 'step-up', 'thumbstick-down': 'grab', 'button-x': 'shield' },
      right: { trigger: 'jump', 'button-a': 'zoom' },
    },
  },
};

// The sample headset app's Display fields as the live panel builds them: Input, Controller models and Hand ray.
const dropdown = { raw: true, defaultLabel: '', disabledOptions: [], busyLabel: null, error: null, busy: false };
const general = (running: boolean) => ({
  dropdowns: [
    { ...dropdown, label: 'Input', name: 'headsetInputs', value: ['hand', 'controller'], options: ['hand', 'controller'], labels: { hand: 'Hands', controller: 'Controllers' }, multiple: true, disabled: running, attributes: { 'data-run-param': 'inputs' } },
    { ...dropdown, label: 'Controller models', name: 'headsetControllerModels', value: 'realistic', options: ['off', 'realistic', 'simple'], labels: { off: 'Off', realistic: 'Realistic', simple: 'Simple ray' }, multiple: false, disabled: running, attributes: { 'data-run-param': 'controllerModels' } },
  ],
  switches: [{ labelId: 'sample-hand-ray-label', label: 'Hand ray', tooltip: null, checked: false, disabled: running, attributes: { id: 'sample-hand-ray' }, inverted: false, sides: null }],
});

try {
  const state = STATES[new URLSearchParams(location.search).get('state') ?? 'left'];
  if (!state) throw new Error('Unknown preview state.');
  localStorage.setItem('panel.controllersHand', state.hand);
  const host = Object.assign(document.createElement('div'), { className: 'settings-host' });
  document.querySelector('#controller-case')!.append(host);
  const draw = () => showSettingsCard(host, model as never);
  const sample = await controllersSample({ running: state.running, bindings: state.bindings as never, problem: state.problem, redraw: () => draw() });
  const model = {
    ownerId: 'sample/headset', scope: 'sample/headset:webxr:headset', features: ['controller-left', 'controller-right'], recovery: null, presetsMenu: false,
    general: general(!!state.running), mouse: null, hands: null, debug: null, ai: null, render: null,
    app: { own: [], libraries: [], controllers: sample.controllers },
    actions: { animateHeights: (render: () => void) => render(), presetsSlot: () => null, syncRunPresets: () => {}, mountControllers: sample.mountControllers, afterRender: () => {}, openAgentsPlugin: () => {}, restartPanel: () => {} },
  };
  installIcons(document); installDropdowns(document); installTooltips(document); installTabs(document);
  draw();
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
