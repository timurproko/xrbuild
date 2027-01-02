// Intent: swatches, option tiles, a stepper and a step bar are understood by voice in English, Russian, Ukrainian, Polish and German,
// each through the handler a hand's press runs; and the ring a voice change draws shows for 1.5 seconds, and not with Action feedback off.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.XRB_CORE) throw new Error('Tests require XRB_CORE');
const { componentApp } = await import(pathToFileURL(createRequire(path.join(process.env.XRB_CORE, 'packages/plugin-api/index.ts')).resolve('@xr-build/react/testing')));

const controls = state => { const found = []; state.app.scene.updateMatrixWorld(true); state.app.scene.traverse(o => { if (o.userData.control === o) found.push(o); }); return found; };
const titled = (state, title) => controls(state).find(c => c.title?.text === title);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const SAY = {
  en: { color: 'make it gold', tile: 'I want the teddy bear', set: 'set the quantity to 4', up: 'quantity bigger', down: 'quantity lower', back: 'go back to customize' },
  ru: { color: 'сделай золотой', tile: 'хочу мишку', set: 'установи количество на 4', up: 'количество больше', down: 'количество меньше', back: 'вернись к настройке' },
  uk: { color: 'зроби золотий', tile: 'хочу ведмедика', set: 'постав кількість 4', up: 'кількість більше', down: 'кількість менше', back: 'повернись до налаштування' },
  pl: { color: 'zrób złoty', tile: 'wybieram misia', set: 'ustaw ilość na 4', up: 'ilość większa', down: 'ilość mniejsza', back: 'wróć do dostosowania' },
  de: { color: 'mach es gold', tile: 'nimm den Teddybär', set: 'stell die Menge auf 4', up: 'Menge höher', down: 'Menge niedriger', back: 'zurück zu Anpassen' },
};

async function mounted(settings) {
  const state = await componentApp(root, { entry: '../test/ui-kit-controls-entry.tsx' });
  const assistant = state.exports.boot(settings);
  for (let waited = 0; !titled(state, 'Color') && waited < 100; waited++) await wait(20);
  const say = async sentence => { let outcome; await state.act(async () => { outcome = await assistant.handle(sentence, 'typed'); }); return outcome; };
  return { state, assistant, say };
}

for (const [language, says] of Object.entries(SAY)) {
  test(`${language}: swatches, option tiles, the stepper and the step bar answer to what is said`, async () => {
    const { state, say } = await mounted();
    try {
      assert.equal((await say(says.color)).status, 'ran', 'swatches');
      assert.equal(titled(state, 'Color').index, 1);
      assert.equal((await say(says.tile)).status, 'ran', 'option tiles');
      assert.equal(titled(state, 'Present').index, 1);
      assert.equal((await say(says.set)).status, 'ran', 'stepper set');
      assert.equal(state.exports.shown.quantity, 4);
      assert.equal((await say(says.up)).status, 'ran', 'stepper up');
      assert.equal(state.exports.shown.quantity, 5, 'up is one more');
      assert.equal((await say(says.down)).status, 'ran', 'stepper down');
      assert.equal(state.exports.shown.quantity, 4);
      assert.equal(state.exports.shown.step, 2);
      assert.equal((await say(says.back)).status, 'ran', 'step bar');
      assert.equal(state.exports.shown.step, 1);
    } finally { await state.dispose(); }
  });
}

test('a step not reached, or the one shown now, is turned off for voice as it is for a hand', async () => {
  const { state, say } = await mounted();
  try {
    assert.equal((await say('go to done')).status, 'declined');
    assert.equal(state.exports.shown.step, 2);
    assert.equal((await say('go to card')).status, 'declined');
    assert.equal(state.exports.shown.step, 2);
  } finally { await state.dispose(); }
});

test('the ring around a control voice changed shows for 1.5 seconds, and never with Action feedback off', async () => {
  const on = await mounted({ feedback: true });
  try {
    const colour = titled(on.state, 'Color');
    assert.equal(colour.highlighted, false);
    await on.say('make it gold');
    assert.equal(colour.highlighted, true);
    assert.equal(colour.highlightRing.visible, true);
    // The app runs on the harness's own timers: the ring is taken off by the one timer set for 1.5 seconds.
    assert.deepEqual([...on.state.pending.values()].map(timer => timer.delay).filter(delay => delay === 1500), [1500], 'one timer for 1.5 seconds');
    await on.state.fire(1500);
    assert.equal(colour.highlighted, false, 'gone after 1.5 seconds');
    assert.equal(colour.highlightRing.visible, false);
  } finally { await on.state.dispose(); }
  const off = await mounted({ feedback: false });
  try {
    await off.say('make it gold');
    assert.equal(titled(off.state, 'Color').index, 1);
    assert.equal(titled(off.state, 'Color').highlighted, false);
    assert.equal(titled(off.state, 'Color').highlightRing, null);
    assert.equal([...off.state.pending.values()].some(timer => timer.delay === 1500), false, 'no timer for a ring');
  } finally { await off.state.dispose(); }
});
