import assert from 'node:assert/strict';
import test from 'node:test';
import { runParameterTags } from '../ui/run-parameter-summary.js';
import { displayChipLabel } from '../ui/run-model.js';

test('display chips ignore inherited cache names, including the default empty cache', () => {
  const value = { display: 'constructor', monitor: 0 };
  for (const context of [undefined, { known: {} }, { known: Object.create({ constructor: 'Inherited name' }) }]) {
    assert.deepEqual(displayChipLabel(value, context), { label: 'constructor', remember: null });
  }
  assert.deepEqual(displayChipLabel(value, { known: { constructor: 'Saved screen' } }), { label: 'Saved screen', remember: null });
  assert.deepEqual(displayChipLabel(value, { providers: [{ role: 'display', name: 'constructor', screenName: 'Present screen' }] }),
    { label: 'Present screen', remember: { display: 'constructor', label: 'Present screen' } });
});

const labels = { hand: 'Hands', controller: 'Controllers', mouse: 'Mouse' };
const headset = (inputs: string[], handRay: boolean) => runParameterTags([
  { control: 'multi', value: inputs, optionLabels: labels, emptyLabel: 'No input' },
  { control: 'switch', label: 'Hand ray', value: handRay, visible: inputs.includes('hand') },
  { control: 'select', value: 'realistic', optionLabels: { realistic: 'Realistic' }, visible: inputs.includes('controller') },
]);

test('a switch tags its own label only while it is on, and a hidden parameter tags nothing', () => {
  assert.deepEqual(headset(['hand'], false), ['Hands']);
  assert.deepEqual(headset(['hand'], true), ['Hands', 'Hand ray']);
  assert.deepEqual(headset(['hand', 'controller'], false), ['Hands, Controllers', 'Realistic']);
  assert.deepEqual(headset(['controller'], true), ['Controllers', 'Realistic'], 'Hand ray hidden without Hands');
  const desktop = (fullscreen: boolean, flat: boolean) => runParameterTags([{ control: 'select', value: 'Primary monitor' },
    { control: 'multi', value: [], optionLabels: labels, emptyLabel: 'No input' },
    { control: 'switch', label: 'Fullscreen', value: fullscreen }, { control: 'switch', label: '2D', value: flat }]);
  assert.deepEqual(desktop(false, false), ['Primary monitor', 'No input'], 'no Windowed or 3D wording');
  assert.deepEqual(desktop(true, true), ['Primary monitor', 'No input', 'Fullscreen', '2D']);
});
