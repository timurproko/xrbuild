import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCalls } from '../src/parser.ts';
import { buildContext, contextText } from '../src/context.ts';
import { buildTools, expandCall } from '../src/vocabulary.ts';
import { checkCalls, describe } from '../src/validator.ts';
import { VoiceRegistry } from '../src/registry.ts';
import { SimulatedApp } from '../src/test-app/simulation.ts';

// Outputs below are what FunctionGemma 270M wrote for the test app's screens (half precision, greedy decoding).
test('parser reads the calls FunctionGemma wrote and ignores prose', () => {
  assert.deepEqual(parseCalls('<start_function_call>call:choose_color{option:<escape>Gold<escape>}<end_function_call><start_function_response>'),
    [{ name: 'choose_color', args: { option: 'Gold' } }]);
  assert.deepEqual(parseCalls('<start_function_call>call:set_size{value:8}<end_function_call><start_function_call>call:switch_decoration{state:<escape>off<escape>}<end_function_call>'),
    [{ name: 'set_size', args: { value: 8 } }, { name: 'switch_decoration', args: { state: 'off' } }]);
  assert.deepEqual(parseCalls('call:start_over{}'), [{ name: 'start_over', args: {} }]);
  assert.deepEqual(parseCalls('I can certainly help with that. Could you give the names of the three individuals?<end_of_turn>'), []);
});

test('parser keeps a text value that holds braces and commas whole', () => {
  assert.deepEqual(parseCalls('call:fill_note{text:<escape>a, {b}: c<escape>}'), [{ name: 'fill_note', args: { text: 'a, {b}: c' } }]);
});

test('context shows the visible controls, their values, the pointer and the last change', () => {
  const app = new SimulatedApp('customize', {}, 'size');
  app.registry.setRecent('color');
  assert.equal(contextText(buildContext(app.registry)), [
    'screen: customize',
    'color (choice) "Color" = gold; options: Red, Gold, Blue, Green',
    'size (slider) "Size" = 5; 1 to 10',
    'ribbon (choice) "Ribbon" = silk; options: None, Silk, Gold, Striped',
    'packaging (choice) "Packaging" = box; options: Box, Bag, Paper',
    'decoration (switch) "Decoration" = on',
    'reset (button) "Reset"',
    'back (button) "Back"',
    'continue (button) "Continue"',
    'steps-gift (button) "Gift"',
    'steps-customize (button) "Customize"; disabled',
    'steps-card (button) "Card"; disabled',
    'steps-delivery (button) "Delivery"; disabled',
    'steps-review (button) "Review"; disabled',
    'steps-done (button) "Done"; disabled',
    'action start_over: Put every choice back to how it began and return to the first step.',
    'pointer on: size',
    'last changed: color',
  ].join('\n'));
});

test('a control of the other scene is not on the screen the model reads', () => {
  const ids = buildContext(new SimulatedApp('review').registry).controls.map(c => c.id);
  assert.deepEqual(ids, ['edit-gift', 'edit-customize', 'edit-card', 'edit-delivery', 'quantity', 'back', 'confirm-order',
    'steps-gift', 'steps-customize', 'steps-card', 'steps-delivery', 'steps-review', 'steps-done']);
});

test('functions are named for the controls on screen, and the pointer and last change are said in their descriptions', () => {
  const app = new SimulatedApp('customize', {}, 'size');
  app.registry.setRecent('color');
  const tools = buildTools(buildContext(app.registry), app.registry.allActions());
  assert.deepEqual(tools.map(t => t.function.name), [
    'choose_color', 'set_size', 'increase_size', 'decrease_size', 'choose_ribbon', 'choose_packaging', 'switch_decoration', 'press_reset', 'press_back',
    'press_continue', 'press_steps_gift', 'choose_option', 'start_over', 'undo']);
  const by = name => tools.find(t => t.function.name === name).function;
  assert.match(by('set_size').description, /pointer is on it/);
  assert.match(by('choose_color').description, /changed last/);
  assert.deepEqual(by('choose_color').parameters.properties.option.enum, ['Red', 'Gold', 'Blue', 'Green']);
  // Gold is a Ribbon and a Color; the function for a value that fits both is what lets the person be asked.
  assert.deepEqual(by('choose_option').parameters.properties.option.enum, ['gold']);
});

test('a per-control call becomes the generic call the check reads', () => {
  const none = () => false;
  assert.deepEqual(expandCall({ name: 'set_size', args: { value: 70 } }, none), { name: 'set_value', args: { value: 70, control: 'size' } });
  assert.deepEqual(expandCall({ name: 'decrease_quantity', args: {} }, none), { name: 'change_value', args: { control: 'quantity', direction: 'down' } });
  assert.deepEqual(expandCall({ name: 'choose_option', args: { option: 'Gold' } }, none), { name: 'choose', args: { option: 'Gold' } });
  assert.deepEqual(expandCall({ name: 'set_theme', args: {} }, name => name === 'set_theme'), { name: 'set_theme', args: {} });
});

const check = (app, ...calls) => checkCalls(calls.map(([name, args]) => ({ name, args })), app.registry);
const kinds = result => result.actions.map(describe);

test('check accepts a choice by its label, any case, and resolves the stable value', () => {
  const app = new SimulatedApp('customize');
  const result = check(app, ['choose', { control: 'color', option: 'gOLD' }]);
  assert.deepEqual(result.actions.map(a => a.action), [{ type: 'choose', option: 'gold' }]);
  assert.deepEqual(result.refused, []);
});

test('check refuses a function on the wrong kind of control, and a control that is not on screen', () => {
  const app = new SimulatedApp('customize');
  const result = check(app, ['switch', { control: 'size', state: 'on' }], ['press', { control: 'confirm-order' }], ['press', { control: 'nothing-here' }]);
  assert.deepEqual(result.actions, []);
  assert.deepEqual(result.refused.map(r => r.code), ['wrong-kind', 'unknown-control', 'unknown-control']);
});

test('check refuses a number outside the slider range and one that is not a number', () => {
  const app = new SimulatedApp('customize');
  const result = check(app, ['set_value', { control: 'size', value: 15 }], ['set_value', { control: 'size', value: 'lots' }]);
  assert.deepEqual(result.refused.map(r => r.code), ['out-of-range', 'bad-value']);
  assert.match(result.refused[0].reason, /15 is outside 1 to 10/);
});

test('a change up or down moves from the current value and stays inside the range', () => {
  const app = new SimulatedApp('customize', { size: 9 });
  const up = check(app, ['change_value', { control: 'size', direction: 'up', amount: 'large' }]);
  assert.deepEqual(up.actions.map(a => a.action), [{ type: 'set', value: 10 }]);
  const down = check(new SimulatedApp('customize'), ['change_value', { control: 'size', direction: 'down' }]);
  assert.deepEqual(down.actions.map(a => a.action), [{ type: 'set', value: 4 }]);
});

test('a stepped slider snaps to its step', () => {
  const app = new SimulatedApp('review');
  assert.deepEqual(check(app, ['set_value', { control: 'quantity', value: 2.6 }]).actions.map(a => a.action), [{ type: 'set', value: 3 }]);
});

test('a value two choices offer is a question, not a guess', () => {
  const result = check(new SimulatedApp('customize'), ['choose', { option: 'Gold' }]);
  assert.deepEqual(result.actions, []);
  assert.deepEqual(result.ambiguous.map(a => a.candidates.map(c => c.id)), [['color', 'ribbon']]);
});

test('a value only one choice offers finds its choice even when the call names none', () => {
  const result = check(new SimulatedApp('customize'), ['choose', { option: 'Blue' }]);
  assert.deepEqual(kinds(result), ['Color: Blue']);
});

test('the control under the pointer and the one changed last answer to those words', () => {
  const app = new SimulatedApp('customize', {}, 'size');
  app.registry.setRecent('size');
  const result = check(app, ['change_value', { control: 'pointer', direction: 'down' }], ['change_value', { control: 'last', direction: 'up' }]);
  assert.deepEqual(result.actions.map(a => [a.control.id, a.action.value]), [['size', 4], ['size', 6]]);
});

test('with nothing under the pointer, "this one" is refused', () => {
  const result = check(new SimulatedApp('customize'), ['change_value', { control: 'pointer', direction: 'up' }]);
  assert.deepEqual(result.refused.map(r => r.code), ['unknown-control']);
});

test('the same call written twice runs once', () => {
  const result = check(new SimulatedApp('review'), ['set_value', { control: 'quantity', value: 2 }], ['set_value', { control: 'quantity', value: 2 }]);
  assert.equal(result.actions.length, 1);
});

test('a disabled control is refused and an app action is checked against its declared parameters', () => {
  const registry = new VoiceRegistry();
  registry.registerControl({ id: 'save', kind: 'button', label: 'Save', read: () => ({ enabled: false, visible: true }), perform() { throw new Error('must not run'); } });
  registry.registerAction({ id: 'go_to', description: 'Go to a step.', parameters: { step: { type: 'string', description: 'The step', enum: ['one', 'two'] } }, perform() {} });
  const result = checkCalls([{ name: 'press', args: { control: 'save' } }, { name: 'go_to', args: { step: 'three' } }, { name: 'go_to', args: { step: 'two' } }], registry);
  assert.deepEqual(result.refused.map(r => r.code), ['disabled', 'bad-value']);
  assert.deepEqual(result.actions.map(a => a.kind), ['custom']);
});

test('registering rejects ids the model could not address', () => {
  const registry = new VoiceRegistry();
  const read = () => ({ enabled: true, visible: true });
  assert.throws(() => registry.registerControl({ id: 'Gift Wrap', kind: 'toggle', label: 'x', read, perform() {} }), /lower-case words joined by "-"/);
  assert.throws(() => registry.registerAction({ id: 'undo', description: 'x', perform() {} }), /not a built-in action/);
});
