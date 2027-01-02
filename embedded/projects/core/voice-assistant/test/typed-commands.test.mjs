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
/** Whether a label says this text, shown. */
const said = (state, text) => { let found = false; state.app.scene.traverse(o => { if (o.text === text && o.visible) found = true; }); return found; };
/** Plays this many seconds of frames, as the window would. */
const play = async (state, seconds) => { let time = 1000; await state.act(async () => { for (let frame = 0; frame < seconds * 60; frame++) { time += 1000 / 60; state.tick(time); } }); };

test('typed commands walk the Gift Workshop through all six steps by the handlers a click uses', async () => {
  const state = await componentApp(root, { entry: '../test/typed-commands-entry.tsx' });
  try {
    const { assistant, script } = state.exports;
    // The scene is named by an effect, which runs when React commits the first render.
    for (let waited = 0; assistant.registry.scene !== 'gift' && waited < 100; waited++) await new Promise(resolve => setTimeout(resolve, 20));
    const say = async (sentence, output) => { script(sentence, output); let outcome; await state.act(async () => { outcome = await assistant.handle(sentence, 'typed'); }); return outcome.status; };
    const scene = () => assistant.registry.scene;

    // 1 Gift: Continue stays pressable and says what is missing.
    assert.ok(titled(state, 'Gift') && titled(state, 'Continue') && titled(state, 'Steps'));
    assert.equal(await say('go on', call('press_continue')), 'ran');
    assert.equal(scene(), 'gift');
    assert.ok(said(state, 'Choose a gift first'), 'the missing gift is said where the person looks');
    assert.equal(await say('the teddy bear', call('choose_gift', { option: 'Teddy bear' })), 'ran');
    assert.equal(titled(state, 'Gift').index, 1);
    assert.equal(await say('continue', call('press_continue')), 'ran');
    assert.equal(scene(), 'customize');

    // 2 Customize: each control by its own handler, and Reset puts them back.
    assert.equal(await say('make it blue', call('choose_color', { option: 'Blue' })), 'ran');
    assert.equal(titled(state, 'Color').index, 2);
    assert.equal(await say('size eight', call('set_size', { value: 8 })), 'ran');
    assert.equal(titled(state, 'Size').step, 7);
    assert.equal(await say('gold ribbon', call('choose_ribbon', { option: 'Gold' })), 'ran');
    assert.equal(titled(state, 'Ribbon').index, 2);
    assert.equal(await say('in a bag', call('choose_packaging', { option: 'Bag' })), 'ran');
    assert.equal(titled(state, 'Packaging').index, 1);
    assert.equal(await say('no decoration', call('switch_decoration', { state: 'off' })), 'ran');
    assert.equal(titled(state, 'Decoration').isOn, false);
    assert.equal(await say('reset', call('press_reset')), 'ran');
    assert.deepEqual([titled(state, 'Color').index, titled(state, 'Size').step, titled(state, 'Ribbon').index, titled(state, 'Packaging').index, titled(state, 'Decoration').isOn], [1, 4, 1, 0, true]);
    assert.equal(await say('next', call('press_continue')), 'ran');
    assert.equal(scene(), 'card');

    // 3 Card: the fields take text, a missing one keeps the person here, and the style is chosen.
    assert.equal(await say('to Anna', call('fill_to', { text: 'Anna' })), 'ran');
    assert.equal(titled(state, 'To').value, 'Anna');
    assert.equal(await say('carry on', call('press_continue')), 'declined', 'From is still empty');
    assert.equal(scene(), 'card');
    assert.equal(await say('from Ben', call('fill_from', { text: 'Ben' })), 'ran');
    assert.equal(await say('write the message', call('fill_message', { text: 'Happy birthday!' })), 'ran');
    assert.equal(await say('festive', call('choose_card_style', { option: 'Festive' })), 'ran');
    assert.equal(titled(state, 'Card style').index, 1);
    assert.equal(await say('carry on', call('press_continue')), 'ran');
    assert.equal(scene(), 'delivery');

    // 4 Delivery
    for (const [id, text] of [['recipient_name', 'Anna Smith'], ['street_address', '12 Oak Street'], ['city', 'Warsaw'], ['postal_code', '00-001'], ['country', 'Poland']]) assert.equal(await say(`fill ${id}`, call(`fill_${id}`, { text })), 'ran');
    assert.equal(titled(state, 'City').value, 'Warsaw');
    assert.equal(await say('carry on', call('press_continue')), 'ran');
    assert.equal(scene(), 'review');

    // 5 Review: a quantity, Edit goes to its step, the Review step of the bar comes back, and the order asks first.
    assert.equal(await say('three', call('set_quantity', { value: 3 })), 'ran');
    assert.equal(titled(state, 'Quantity').value, 3);
    assert.equal(await say('edit the card', call('press_edit_card')), 'ran');
    assert.equal(scene(), 'card');
    assert.equal(await say('to review', call('press_steps_review')), 'ran');
    assert.equal(scene(), 'review');
    assert.equal(await say('confirm', call('press_confirm_order')), 'ran');
    assert.equal(scene(), 'review-dialog');
    assert.ok(titled(state, 'Place the order?'));
    assert.equal(await say('no', call('press_order_cancel')), 'ran');
    assert.equal(scene(), 'review');
    assert.equal(await say('confirm', call('press_confirm_order')), 'ran');
    // A commands model guess never places the order: only its own words do (window-and-step-commands.test.mjs), or a press.
    assert.equal(await say('place it', call('press_order_place_order')), 'declined');
    assert.equal(scene(), 'review-dialog');
    await state.act(async () => { assistant.registry.control('order-place-order').perform({ type: 'activate' }); });
    assert.equal(scene(), 'done');

    // 6 Done: the bar is locked at its end, and Start again comes once the completion has played.
    assert.equal(await say('back to the gift', call('press_steps_gift')), 'declined');
    assert.equal(assistant.registry.control('start-again').read().enabled, false, 'Start again waits for the completion');
    await play(state, 4);
    assert.ok(said(state, 'The gift is on its way'));
    assert.equal(assistant.registry.control('start-again').read().enabled, true);
    assert.equal(await say('again', call('press_start_again')), 'ran');
    assert.equal(scene(), 'gift');
    assert.equal(titled(state, 'Gift').index, -1, 'no gift is chosen again');
  } finally { await state.dispose(); }
});
