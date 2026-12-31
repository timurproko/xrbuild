import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.XRB_CORE) throw new Error('Tests require XRB_CORE');
const { componentApp } = await import(pathToFileURL(createRequire(path.join(process.env.XRB_CORE, 'packages/plugin-api/index.ts')).resolve('@xr-build/react/testing')));

const call = (name, args = {}) => `<start_function_call>call:${name}{${Object.entries(args).map(([k, v]) => `${k}:${typeof v === 'string' ? `<escape>${v}<escape>` : v}`).join(',')}}<end_function_call>`;
const controls = state => { const found = []; state.app.scene.updateMatrixWorld(true); state.app.scene.traverse(o => { if (o.userData.control === o) found.push(o); }); return found; };
const titled = (state, title) => controls(state).find(c => c.title?.text === title);
const titles = state => controls(state).map(c => c.title?.text).filter(Boolean);
/** The glow the app's summary line says, in percent. */
const saidGlow = state => { let said; state.app.scene.traverse(o => { const found = typeof o.text === 'string' && /glow (\d+)%/.exec(o.text); if (found) said = Number(found[1]); }); return said; };

const DESIGN = ['Color', 'Size', 'Ribbon', 'Gift wrap', 'Glow', 'Turn', 'Next'];
const REVIEW = ['Quantity', 'Gift card', 'Back', 'Order', 'Order placed'];

test('typed commands drive the test app in both of its states through the handlers a click uses', async () => {
  const state = await componentApp(root, { entry: '../test/typed-commands-entry.tsx' });
  try {
    const { assistant, script } = state.exports;
    // The scene is named by an effect, which runs when React commits the first render.
    for (let waited = 0; assistant.registry.scene !== 'design' && waited < 100; waited++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(assistant.registry.scene, 'design');
    const say = async (sentence, output) => { script(sentence, output); let outcome; await state.act(async () => { outcome = await assistant.handle(sentence, 'typed'); }); return outcome.status; };

    assert.deepEqual(titles(state).filter(t => DESIGN.includes(t)), DESIGN);
    // Reported: the summary said glow 50% while the Glow dial stood at 0.
    assert.equal(saidGlow(state), 50);
    assert.equal(titled(state, 'Glow').value, 0.5);
    assert.equal(await say('make it gold', call('choose_color', { option: 'Gold' })), 'ran');
    assert.equal(titled(state, 'Color').index, 1);
    assert.equal(await say('size seventy', call('set_size', { value: 70 })), 'ran');
    assert.equal(titled(state, 'Size').value, 0.7);
    assert.equal(await say('wrap it', call('switch_gift_wrap', { state: 'on' })), 'ran');
    assert.equal(titled(state, 'Gift wrap').isOn, true);
    assert.equal(await say('turn around y', call('choose_turn', { option: 'Y' })), 'ran');
    assert.equal(titled(state, 'Turn').axis, 'y');
    assert.equal(await say('glow to 20', call('set_glow', { value: 20 })), 'ran');
    assert.equal(Math.round(titled(state, 'Glow').value * 100), 20);
    assert.equal(saidGlow(state), 20);

    // "Next" is the app's own onClick: the second state appears only if the click path ran.
    assert.equal(await say('next', call('press_next')), 'ran');
    assert.deepEqual(titles(state).filter(t => REVIEW.includes(t)), REVIEW);
    assert.equal(titled(state, 'Color'), undefined);
    assert.equal(await say('three please', call('set_quantity', { value: 3 })), 'ran');
    assert.equal(titled(state, 'Quantity').step, 2);
    assert.equal(await say('add a card', call('switch_gift_card', { state: 'on' })), 'ran');
    assert.equal(titled(state, 'Gift card').isOn, true);
    assert.equal(await say('order it', call('press_order')), 'ran');
    assert.equal(titled(state, 'Order placed').isOpen, true);
    assert.equal(await say('close that', call('close_confirmation')), 'ran');
    assert.equal(titled(state, 'Order placed').isOpen, false);

    // A control of the other state is not on screen, so a call to it changes nothing.
    assert.equal(await say('red', call('choose_color', { option: 'Red' })), 'declined');

    assert.equal(await say('start over', call('start_over')), 'ran');
    assert.deepEqual(titles(state).filter(t => DESIGN.includes(t)), DESIGN);
    assert.equal(titled(state, 'Color').index, 0);
    assert.equal(titled(state, 'Gift wrap').isOn, false);
    assert.equal(titled(state, 'Glow').value, 0.5);

    assert.equal(await say('go on', call('press_next')), 'ran');
    assert.equal(await say('take that back', call('undo')), 'undone');
    assert.deepEqual(titles(state).filter(t => REVIEW.includes(t)), REVIEW, 'a button press cannot be taken back, so Undo leaves the second state shown');
  } finally { await state.dispose(); }
});
