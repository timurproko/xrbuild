// Intent: recorded speech drives the mounted test app in both of its states (the ask: "a browser test where recorded speech
// drives the test app in both states"). The scene is the one main.tsx mounts, the words come from the recordings through the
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

test('speech in several languages changes the controls of the design state, moves to the review state and orders there', async () => {
  const files = await speechFiles();
  const state = await componentApp(root, { entry: '../test/spoken-commands-entry.tsx' });
  let speech;
  try {
    const booted = state.exports.boot(assistant => (speech = new SpeechController({ assistant, engine: createLocalEngine(files), clock: () => performance.now() })));
    for (let waited = 0; booted.assistant.registry.scene !== 'design' && waited < 100; waited++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(booted.assistant.registry.scene, 'design');
    await speech.enable();
    const say = async name => { await state.act(async () => { await speak(speech, clip(name)); }); };

    await say('en-color-blue.wav');
    assert.equal(titled(state, 'Color').index, 2, 'Blue is the third colour');
    await say('pl-size-70.wav');
    assert.equal(Math.round(titled(state, 'Size').value * 100), 70);
    await say('de-wrap-on.wav');
    assert.equal(titled(state, 'Gift wrap').isOn, true);
    await say('en-continue.wav');
    assert.equal(titled(state, 'Color'), undefined, 'the design controls are gone');
    assert.ok(titled(state, 'Order'), 'the review state is shown');
    await say('ru-place-order.wav');
    assert.equal(titled(state, 'Order placed').isOpen, true);
  } finally { speech?.dispose(); await state.dispose(); }
});
