import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VoiceAssistant } from '../src/assistant.ts';
import { SimulatedApp } from '../src/test-app/simulation.ts';
import { PHRASES, UNSEEN_PHRASES, LANGUAGES, COMMAND_KINDS } from '../src/test-app/phrases.ts';
import { runPhrase, runReplay, summarize, percent } from '../src/test-app/replay.ts';

const call = (name, args = {}) => `<start_function_call>call:${name}{${Object.entries(args).map(([k, v]) => `${k}:${typeof v === 'string' ? `<escape>${v}<escape>` : v}`).join(',')}}<end_function_call>`;
/** A commands model that answers each sentence with the text written for it, and sees what it was sent. */
const scripted = (answers, seen = []) => ({ async infer(request) { seen.push(request); return { output: answers[request.text] ?? '', ms: 1 }; } });
// These tests are about the model's path; the fixed phrases have their own tests, so they are off here.
const assistantOn = (app, answers, settings) => new VoiceAssistant({ registry: app.registry, model: scripted(answers), settings, fixedPhrases: false });

test('a sentence runs on the app and one undo takes the whole sentence back, except what cannot be taken back', async () => {
  const app = new SimulatedApp('customize');
  const assistant = assistantOn(app, { 'blue, then next': call('choose_color', { option: 'Blue' }) + call('press_continue') });
  const outcome = await assistant.handle('blue, then next');
  assert.deepEqual(outcome, { status: 'ran', descriptions: ['Color: Blue', 'Press Continue'], refused: [] });
  assert.equal(app.value('color'), 'blue');
  assert.equal(app.current, 'card');
  assert.equal(assistant.executor.depth, 1);
  const undone = assistant.executor.undo();
  assert.equal(undone.description, 'Undid Color: Blue and Press Continue; Press Continue cannot be taken back');
  assert.equal(app.value('color'), 'gold');
});

test('what the model is sent is the sentence and the functions of the screen it is said on', async () => {
  const seen = [];
  const app = new SimulatedApp('review');
  await new VoiceAssistant({ registry: app.registry, model: scripted({}, seen), fixedPhrases: false }).handle('Three of them');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].text, 'Three of them');
  assert.deepEqual(seen[0].tools.map(t => t.function.name), ['press_edit_gift', 'press_edit_customize', 'press_edit_card', 'press_edit_delivery', 'set_quantity', 'increase_quantity', 'decrease_quantity', 'press_back', 'press_confirm_order',
    'press_steps_gift', 'press_steps_customize', 'press_steps_card', 'press_steps_delivery', 'start_over', 'undo']);
});

test('text the model wrote that is no call declines and changes nothing', async () => {
  const app = new SimulatedApp('customize');
  const assistant = assistantOn(app, { hi: 'I can certainly help with that.' });
  assert.deepEqual(await assistant.handle('hi'), { status: 'declined', reason: 'That did not match anything on this screen' });
  assert.equal(app.value('color'), 'gold');
});

test('Several actions off keeps only the first call of a sentence', async () => {
  const app = new SimulatedApp('customize');
  const assistant = assistantOn(app, { both: call('choose_color', { option: 'Blue' }) + call('switch_decoration', { state: 'off' }) }, { multi: false });
  await assistant.handle('both');
  assert.deepEqual([app.value('color'), app.value('decoration')], ['blue', true]);
});

const gold = { 'make it gold': call('choose_option', { option: 'gold' }) };

test('When unsure: Ask which one asks, then the answer runs the choice', async () => {
  const app = new SimulatedApp('customize');
  const assistant = assistantOn(app, gold, { unsure: 'ask' });
  const outcome = await assistant.handle('make it gold');
  assert.equal(outcome.status, 'clarify');
  assert.deepEqual(outcome.candidates.map(c => c.id), ['color', 'ribbon']);
  assert.equal(app.value('ribbon'), 'silk');
  assert.equal((await assistant.handle('ribbon')).status, 'ran');
  assert.equal(app.value('ribbon'), 'gold');
  assert.equal(app.value('color'), 'gold');
});

test('When unsure: Show what it would do proposes the first fit and runs it only on a yes', async () => {
  const app = new SimulatedApp('customize', { color: 'red' });
  const assistant = assistantOn(app, gold, { unsure: 'show' });
  const outcome = await assistant.handle('make it gold');
  assert.deepEqual(outcome, { status: 'proposal', descriptions: ['Color: Gold'] });
  assert.equal(app.value('color'), 'red');
  await assistant.handle('yes');
  assert.equal(app.value('color'), 'gold');
});

test('When unsure: Do nothing leaves the app as it was', async () => {
  const app = new SimulatedApp('customize');
  const assistant = assistantOn(app, gold, { unsure: 'nothing' });
  assert.equal((await assistant.handle('make it gold')).status, 'declined');
  assert.deepEqual([app.value('color'), app.value('ribbon')], ['gold', 'silk']);
});

test('a failing model is an error event and a declined sentence, never a throw', async () => {
  const app = new SimulatedApp('customize');
  const assistant = new VoiceAssistant({ registry: app.registry, model: { async infer() { throw new Error('No device is available for the commands model'); } } });
  const events = [];
  assistant.subscribe(event => events.push(event.type));
  assert.deepEqual(await assistant.handle('go'), { status: 'declined', reason: 'No device is available for the commands model' });
  assert.deepEqual(events, ['heard', 'context', 'error']);
});

test('words said into a focused text field are its text and skip the model, until "done"', async () => {
  const written = [];
  const app = new SimulatedApp('customize');
  app.registry.registerControl({ id: 'note', kind: 'text', label: 'Note', read: () => ({ enabled: true, visible: true }), perform: action => written.push(action) });
  app.registry.setFocus('note');
  const seen = [];
  const assistant = new VoiceAssistant({ registry: app.registry, model: scripted({}, seen) });
  await assistant.handle('Happy birthday');
  assert.deepEqual(written, [{ type: 'fill', text: 'Happy birthday' }]);
  assert.deepEqual(seen, []);
  assert.deepEqual(await assistant.handle('done'), { status: 'declined', reason: 'Finished writing' });
  assert.equal(app.registry.focus, undefined);
});

// The phrase table is the test's own data: each expectation, turned into the call a perfect model would write, must pass.
function oracle(phrase) {
  return phrase.expect.map(item => {
    const [verb, rest = ''] = item.split(/:(.*)/s);
    const [id, value] = rest.split('=');
    const fn = id.replace(/-/g, '_');
    switch (verb) {
      case 'activate': return call(`press_${fn}`);
      case 'choose': return call(`choose_${fn}`, { option: value });
      case 'toggle': return call(`switch_${fn}`, { state: value });
      case 'set': return call(`set_${fn}`, { value: Number(value) });
      case 'up': return call(`increase_${fn}`);
      case 'down': return call(`decrease_${fn}`);
      case 'open': return call(`open_${fn}`);
      case 'close': return call(`close_${fn}`);
      case 'fill': return call(`fill_${fn}`, { text: 'Timur' });
      case 'undo': return call('undo');
      case 'custom': return call(id);
      case 'ambiguous': return call('choose_option', { option: 'gold' });
    }
    throw new Error(`Unknown expectation ${item}`);
  }).join('');
}

/** Placing the order and starting over cannot be taken back, so they run only on their own words, never on the model's call. */
const GUARDED = new Set(['activate:order-place-order', 'custom:start_over']);
const guardedPhrase = phrase => phrase.expect.some(item => GUARDED.has(item));

test('the 150 phrases are five languages of 30 commands, and a model that writes each expected call passes them all but the guarded ones', async () => {
  assert.equal(PHRASES.length, 150);
  assert.deepEqual(LANGUAGES, ['en', 'ru', 'uk', 'pl', 'de']);
  assert.deepEqual(COMMAND_KINDS.map(kind => PHRASES.filter(p => p.language === 'en' && p.kind === kind).length), [7, 6, 1, 3, 2, 2, 3, 2, 4]);
  assert.ok(PHRASES.every(p => p.text.trim().length > 0));
  const model = { async infer({ text }) { return { output: oracle(PHRASES.find(p => p.text === text)), ms: 7 }; } };
  const failed = [];
  const results = await runReplay(model, PHRASES, { fixedPhrases: false });
  for (const result of results) if (!result.ok && !guardedPhrase(result.phrase)) failed.push(`${result.phrase.key}: want ${result.phrase.expect} got ${result.observed}`);
  assert.deepEqual(failed, []);
  assert.deepEqual(results.filter(result => guardedPhrase(result.phrase)).map(result => result.observed), Array(10).fill(['guarded']));
  const summary = summarize(results);
  assert.deepEqual(LANGUAGES.map(l => percent(summary.byLanguage[l])), [93, 93, 93, 93, 93]);
  assert.equal(summary.latency.meanMs, 7);
});

test('a model that always writes the same wrong call is scored wrong per language and per kind', async () => {
  const model = { async infer() { return { output: call('press_continue'), ms: 3 }; } };
  const results = await runReplay(model, PHRASES.filter(p => p.language === 'de'), { fixedPhrases: false });
  const summary = summarize(results);
  assert.equal(summary.byLanguage.de.total, 30);
  assert.equal(summary.byLanguage.de.correct, 1, 'only "continue" is right');
  assert.equal(summary.byLanguage.en.total, 0);
  assert.equal(percent(summary.byKind.press), 14);
});

test('a phrase that asks for an undo is scored on a screen where there is something to undo', async () => {
  const phrase = PHRASES.find(p => p.key === 'en:undo');
  const result = await runPhrase({ async infer() { return { output: call('undo'), ms: 1 }; } }, phrase);
  assert.equal(result.ok, true);
  assert.deepEqual(result.observed, ['undo']);
});

test('the unseen phrases are 12 commands in five languages and are not in the replay set', async () => {
  assert.equal(UNSEEN_PHRASES.length, 60);
  assert.deepEqual(UNSEEN_PHRASES.filter(p => PHRASES.some(q => q.language === p.language && q.text === p.text)), []);
  const model = { async infer({ text }) { return { output: oracle(UNSEEN_PHRASES.find(p => p.text === text)), ms: 7 }; } };
  const failed = (await runReplay(model, UNSEEN_PHRASES, { fixedPhrases: false })).filter(r => !r.ok && !guardedPhrase(r.phrase)).map(r => `${r.phrase.key}: want ${r.phrase.expect} got ${r.observed}`);
  assert.deepEqual(failed, []);
});

// The captain chose to add common commands matched by rules before the model, after the model alone understood a third of the replay phrases.
const NO_MODEL = { async infer() { throw new Error('The model must not be asked'); } };

test('common commands in five languages run from fixed phrases without asking the model', async () => {
  const says = [
    ['customize', 'Make it blue.', 'color', 'blue'], ['customize', 'Сделай синий.', 'color', 'blue'], ['customize', 'Зроби синій.', 'color', 'blue'],
    ['customize', 'Zrób niebieski.', 'color', 'blue'], ['customize', 'Mach es blau.', 'color', 'blue'],
    ['customize', 'Turn off the decoration.', 'decoration', false], ['customize', 'Schalte die Dekoration aus.', 'decoration', false],
    ['customize', 'Set the size to 7.', 'size', 7], ['gift', 'I\'d like the teddy bear.', 'gift', 'bear'],
  ];
  for (const [scene, sentence, id, expected] of says) {
    const app = new SimulatedApp(scene);
    const assistant = new VoiceAssistant({ registry: app.registry, model: NO_MODEL });
    const outcome = await assistant.handle(sentence);
    assert.equal(outcome.status, 'ran', sentence);
    assert.equal(app.value(id), expected, sentence);
  }
});

test('a sentence the fixed phrases do not fully understand is left to the model', async () => {
  const seen = [];
  const app = new SimulatedApp('customize');
  const assistant = new VoiceAssistant({ registry: app.registry, model: scripted({}, seen) });
  for (const sentence of ['Make it a bit nicer.', 'Make it blue and sing a song.', 'Zrób to bardziej świąteczne.']) await assistant.handle(sentence);
  assert.deepEqual(seen.map(request => request.text), ['Make it a bit nicer.', 'Make it blue and sing a song.', 'Zrób to bardziej świąteczne.']);
  assert.equal(app.value('color'), 'gold', 'a sentence the rules only half understand changes nothing before the model answers');
});

test('a value two controls offer, said alone, asks which control instead of the rules picking one', async () => {
  const app = new SimulatedApp('customize');
  const assistant = new VoiceAssistant({ registry: app.registry, model: NO_MODEL });
  const outcome = await assistant.handle('Make it gold.');
  assert.equal(outcome.status, 'clarify');
  assert.deepEqual(outcome.candidates.map(c => c.id).sort(), ['color', 'ribbon']);
});

test('on the replay and unseen phrases the fixed phrases never act wrongly and understand most of what they are given', async () => {
  const asks = { async infer() { return { output: '', ms: 1 }; } };
  for (const [name, phrases, least] of [['replay', PHRASES, 24], ['unseen', UNSEEN_PHRASES, 8]]) {
    const results = await runReplay(asks, phrases);
    const wrong = results.filter(r => r.source === 'rules' && !r.ok).map(r => `${r.phrase.key}: want ${r.phrase.expect} got ${r.observed}`);
    assert.deepEqual(wrong, [], `${name}: no wrong answers`);
    for (const language of LANGUAGES) {
      const right = results.filter(r => r.phrase.language === language && r.ok).length;
      assert.ok(right >= least, `${name} ${language}: ${right} understood, at least ${least} expected`);
    }
  }
});
