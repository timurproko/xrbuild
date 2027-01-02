// Intent: recorded speech drives the mounted test app through all six steps of the Gift Workshop, in five languages. The scene is the one main.tsx mounts, the words come from the recordings through the
// real recogniser, and each result is read from the controls themselves, as typed-commands.test.mjs reads them.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { SpeechController } from '../src/speech/controller.ts';
import { createLocalEngine } from '../src/speech/runtime.ts';
import { clip, speak, speechFiles } from './speech/support.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.XRB_CORE) throw new Error('Tests require XRB_CORE');
const { componentApp } = await import(pathToFileURL(createRequire(path.join(process.env.XRB_CORE, 'packages/plugin-api/index.ts')).resolve('@xr-build/react/testing')));

const controls = state => { const found = []; state.app.scene.updateMatrixWorld(true); state.app.scene.traverse(o => { if (o.userData.control === o) found.push(o); }); return found; };
const titled = (state, title) => controls(state).find(c => c.title?.text === title);
const said = (state, text) => { let found = false; state.app.scene.traverse(o => { if (o.text === text && o.visible) found = true; }); return found; };
/** Types into a field as a person at the keyboard does, then leaves it. */
const type = (state, title, text) => { const field = titled(state, title); field.focus('keyboard'); field.insert(text, 'keyboard'); field.blur('keyboard'); };

test('speech in five languages takes the Gift Workshop from the gift to the order and starts it again', async () => {
  const files = await speechFiles();
  const state = await componentApp(root, { entry: '../test/spoken-commands-entry.tsx' });
  let speech;
  try {
    const booted = state.exports.boot(assistant => (speech = new SpeechController({ assistant, engine: createLocalEngine(files), clock: () => performance.now() })));
    const { assistant } = booted;
    for (let waited = 0; assistant.registry.scene !== 'gift' && waited < 100; waited++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(assistant.registry.scene, 'gift');
    const heard = [];
    speech.subscribe(event => { if (event.type === 'turn' || event.type === 'refused') heard.push(JSON.stringify(event).slice(0, 400)); });
    await speech.enable();
    // A sentence is said, then the words are read and the command runs a moment later: the result is waited for, not assumed.
    const say = async (name, what, done) => {
      await state.act(async () => { await speak(speech, clip(name)); });
      for (let waited = 0; !done() && waited < 15000; waited += 50) await state.act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
      assert.ok(done(), `${name}: ${what}\n${heard.slice(-2).join('\n')}`);
    };
    const scene = () => assistant.registry.scene;

    // 1 Gift, and 2 Customize
    await say('en-teddy-and-continue.wav', 'the gift is chosen and Customize is shown', () => scene() === 'customize');
    await say('pl-color-blue.wav', 'Blue is the third colour', () => titled(state, 'Color').index === 2);
    await say('uk-size-7.wav', 'the size is 7', () => titled(state, 'Size').step === 6);
    await say('de-decoration-off.wav', 'the decoration is off', () => titled(state, 'Decoration').isOn === false);
    await say('ru-continue.wav', 'Card is shown', () => scene() === 'card');

    // 3 Card: a field is opened by voice, the next sentence goes into it, and "done" gives the voice back to commands.
    await say('ru-open-message.wav', 'the message field has the voice', () => assistant.registry.focus === 'message');
    await say('pl-dictation.wav', 'the words are in the message', () => /Anna Nowak/.test(titled(state, 'Message').value));
    await say('pl-done.wav', 'the field is left', () => assistant.registry.focus === undefined);
    type(state, 'To', 'Anna');
    type(state, 'From', 'Ben');
    await say('en-continue.wav', 'Delivery is shown', () => scene() === 'delivery');

    // 4 Delivery
    for (const [title, text] of [['Recipient name', 'Anna Smith'], ['Street address', '12 Oak Street'], ['City', 'Warsaw'], ['Postal code', '00-001'], ['Country', 'Poland']]) type(state, title, text);
    await say('pl-continue.wav', 'Review is shown', () => scene() === 'review');

    // 5 Review: the order asks first, then it is placed. A short sentence takes another language only when it is clearly
    // that one, so Russian comes in on the clearer of its two sentences and the other keeps it.
    await say('ru-confirm-order.wav', 'the order is asked for', () => scene() === 'review-dialog');
    await say('ru-place-order.wav', 'the order is placed', () => scene() === 'done');

    // 6 Done: the completion plays, and Start again begins a new gift.
    let time = 1000;
    await state.act(async () => { for (let frame = 0; frame < 240; frame++) { time += 1000 / 60; state.tick(time); } });
    assert.ok(said(state, 'The gift is on its way'));
    await say('de-start-again.wav', 'a new gift begins', () => scene() === 'gift');
  } finally { speech?.dispose(); await state.dispose(); }
});
