// The Controller section of a headset app's Display card, drawn by the app's own Settings card and controller island
// (controllers-sample.ts) with sample data: the Left tab, the Right tab, read-only while the app runs, and the warnings
// a saved mapping and the schema store can show. A binding change draws the card again, as the app does once it saves.
import './memory-storage.ts';
import { installDropdowns, installIcons, installTabs, installTooltips } from '/design-system/design-system.js';
import { showSettingsCard } from '/features/settings/settings-card.tsx';
import { builtInSchema } from '/sdk/controller-schemas.js';
import { controllersSample, type ControllersSample } from './controllers-sample.ts';
import type { SettingsModel } from '../../state/types.ts';

const STATES: Record<string, ControllersSample & { hand: 'left' | 'right' }> = {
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

try {
  const state = STATES[new URLSearchParams(location.search).get('state') ?? 'left'];
  if (!state) throw new Error('Unknown preview state.');
  localStorage.setItem('panel.controllersHand', state.hand);
  const host = Object.assign(document.createElement('div'), { className: 'settings-host' });
  document.querySelector('#controller-case')!.append(host);
  const draw = () => showSettingsCard(host, model);
  const sample = await controllersSample({ ...state, redraw: draw });
  const model: SettingsModel = {
    ownerId: 'sample/headset', scope: 'sample/headset:webxr:headset', features: ['controller-left', 'controller-right'], recovery: null, presetsMenu: false,
    main: null, mouse: null, hands: null, pointer: null, debug: null, ai: null, render: null,
    general: {
      dropdowns: [
        { label: 'Output', name: 'headsetMode', value: 'mr', options: ['mr', 'vr'], labels: { mr: 'MR', vr: 'VR' }, raw: true, attributes: { 'data-run-param': 'mode' } },
        { label: 'Input', name: 'headsetInputs', value: ['hand', 'controller'], options: ['hand', 'controller'], labels: { hand: 'Hands', controller: 'Controllers' }, raw: true, multiple: true, attributes: { 'data-run-param': 'inputs' } },
      ],
      switches: [],
    },
    app: { own: [], libraries: [], controllers: sample.controllers },
    actions: { animateHeights: render => render(), presetsSlot: () => document.createElement('span'), syncRunPresets: () => {}, mountControllers: sample.mountControllers, afterRender: () => {}, restartPanel: () => {}, checkDomainFolder: async () => true, openDomainFolder: async () => true },
  };
  installIcons(document); installDropdowns(document); installTooltips(document); installTabs(document);
  draw();
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
