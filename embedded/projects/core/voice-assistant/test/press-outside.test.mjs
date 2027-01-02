import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.XRB_CORE) throw new Error('Tests require XRB_CORE');
const core = createRequire(path.join(process.env.XRB_CORE, 'packages/react/package.json'));
const { componentApp } = await import(pathToFileURL(createRequire(path.join(process.env.XRB_CORE, 'packages/plugin-api/index.ts')).resolve('@xr-build/react/testing')));
const THREE = await import(pathToFileURL(core.resolve('three')));
const { Board } = await import(pathToFileURL(core.resolve('@xr-build/ui-kit')));

const call = (name, args = {}) => `<start_function_call>call:${name}{${Object.entries(args).map(([k, v]) => `${k}:${typeof v === 'string' ? `<escape>${v}<escape>` : v}`).join(',')}}<end_function_call>`;
const controls = state => { const found = []; state.app.scene.updateMatrixWorld(true); state.app.scene.traverse(o => { if (o.userData.control === o) found.push(o); }); return found; };
const titled = (state, title) => controls(state).find(c => c.title?.text === title);

// A press outside the text field being written in leaves it, on the Card step as a person meets it, and the text stays.
// The registry's focus is what the pill reads to say "Writing in …" (pill.test.mjs): once it is clear, the next words are commands.
test('Gift Workshop: a press on the empty panel, the card preview or beside the panel leaves the field; a control does its action, another field takes the focus, the pill keeps it', async () => {
  const state = await componentApp(root, { entry: '../test/typed-commands-entry.tsx' });
  try {
    const { assistant, script } = state.exports;
    for (let waited = 0; assistant.registry.scene !== 'gift' && waited < 100; waited++) await new Promise(resolve => setTimeout(resolve, 20));
    const say = async (sentence, output) => { script(sentence, output); await state.act(async () => { await assistant.handle(sentence, 'typed'); }); };
    await say('the teddy bear', call('choose_gift', { option: 'Teddy bear' }));
    await say('continue', call('press_continue'));
    await say('next', call('press_continue'));
    assert.equal(assistant.registry.scene, 'card');

    let time = 1000;
    const play = async (frames = 1) => { await state.act(async () => { for (let i = 0; i < frames; i++) { time += 1000 / 60; state.tick(time); } }); };
    const ix = state.app.runtime.interaction;
    const from = titled(state, 'From');
    let board; state.app.scene.traverse(o => { if (o instanceof Board) board = o; });
    const frame = board.parent;
    /** A ray straight at the board, at this point of the Card step's layout. */
    const at = (x, y) => {
      state.app.scene.updateMatrixWorld(true);
      const origin = frame.localToWorld(new THREE.Vector3(x, y, 0.5)), target = frame.localToWorld(new THREE.Vector3(x, y, 0));
      return new THREE.Ray(origin, target.sub(origin).normalize());
    };
    /** Where a control sits in the Card step's layout. */
    const place = control => { const p = frame.worldToLocal(control.getWorldPosition(new THREE.Vector3())); return [p.x, p.y]; };
    const click = async (x, y) => { ix.pointerMove(at(x, y)); await play(); ix.pointerDown(at(x, y)); await play(); ix.pointerUp(); await play(); };
    const FROM = place(from), TO = place(titled(state, 'To'));
    const writing = () => [assistant.registry.focus, from.focused];

    await click(...FROM);
    assert.deepEqual(writing(), ['from', true], 'a click selects From');
    await state.act(async () => { from.insert('Ben'); });

    await click(0.03, -0.12);
    assert.deepEqual(writing(), [undefined, false], 'the empty panel is outside');
    assert.equal(from.value, 'Ben', 'the text stays');
    await play(60);
    assert.deepEqual(writing(), [undefined, false], 'nothing selects the field again by itself');

    await click(...FROM);
    await click(0.155, 0.02);
    assert.deepEqual(writing(), [undefined, false], 'the card preview is outside');

    await click(...FROM);
    assert.equal(ix.rayDown(-2, at(0.45, 0), {}, 'controller'), false, 'beside the panel a controller ray takes nothing');
    ix.rayUp(-2); await play();
    assert.deepEqual(writing(), [undefined, false], 'the space beside the panel is outside');

    await click(...FROM);
    ix.rayDown(-3, at(0.03, -0.12), { kinds: ['poke', 'pinch'] }, 'hand-ray'); ix.rayUp(-3); await play();
    assert.deepEqual(writing(), [undefined, false], 'a hand\'s ray on the empty panel leaves too');

    await click(...FROM);
    await click(0.05, -0.192 - 0.022);
    assert.deepEqual(writing(), ['from', true], 'a press on the voice pill keeps the field');

    const style = titled(state, 'Card style');
    await click(...place(style));
    assert.deepEqual(writing(), [undefined, false], 'a press on another control leaves the field');
    assert.equal(style.index, 1, 'and the same press picks Festive');

    await click(...FROM);
    await click(...TO);
    assert.equal(assistant.registry.focus, 'to', 'a press on another field moves to it');
    assert.equal(from.focused, false);
  } finally {
    await state.dispose();
  }
});
