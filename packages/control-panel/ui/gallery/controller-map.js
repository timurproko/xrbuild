// The shared controller map with sample schemas; menu choices change only this page.
import { installDropdowns } from '/design-system/design-system.js';
import { controllerMapHtml, mountControllerMap, setSlotValue } from '/features/hands/controller-map.js';
import { BUILT_IN_SCHEMAS } from '/sdk/controller-schemas.js';

const ACTIONS = [{ id: 'fire', label: 'Fire', kind: 'button' }, { id: 'reload', label: 'Reload', kind: 'button' }, { id: 'zoom', label: 'Zoom', kind: 'axis' }];
const builtIn = (id) => BUILT_IN_SCHEMAS.find((s) => s.id === id).bindings;
const STATES = {
  'user': { readOnly: false, actions: ACTIONS, bindings: { left: { ...builtIn('default').left }, right: { ...builtIn('default').right, 'button-a': 'fire', 'button-b': 'reload' } } },
  'built-in': { readOnly: true, actions: [], bindings: builtIn('left-handed') },
  'warnings': { readOnly: false, actions: ACTIONS, bindings: { left: { trigger: 'press', 'thumbstick-up': 'step-up', 'thumbstick-down': 'grab' }, right: { trigger: 'jump', 'button-a': 'zoom' } } },
};

try {
  const state = new URLSearchParams(location.search).get('state') ?? 'user';
  const fixture = STATES[state];
  if (!fixture) throw new Error('Unknown preview state.');
  const root = document.querySelector('#controller-case');
  let bindings = structuredClone(fixture.bindings), dispose = () => {};
  const render = () => {
    dispose();
    root.innerHTML = controllerMapHtml({ bindings, actions: fixture.actions, readOnly: fixture.readOnly });
    dispose = mountControllerMap(root, { onChange: (slot, value) => { bindings = setSlotValue(bindings, slot, value); render(); } });
  };
  installDropdowns(document);
  render();
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector('#case-error'); note.textContent = error.message; note.hidden = false;
}
