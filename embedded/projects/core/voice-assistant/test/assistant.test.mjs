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
  const app = new SimulatedApp('design');
  const assistant = assistantOn(app, { 'gold, then next': call('choose_color', { option: 'Gold' }) + call('press_next') });
  const outcome = await assistant.handle('gold, then next');
  assert.deepEqual(outcome, { status: 'ran', descriptions: ['Color: Gold', 'Press Next'], refused: [] });
  assert.equal(app.value('color'), 'gold');
  assert.equal(app.current, 'review');
  assert.equal(assistant.executor.depth, 1);
  const undone = assistant.executor.undo();
  assert.equal(undone.description, 'Undid Color: Gold and Press Next; Press Next cannot be taken back');
  assert.equal(app.value('color'), 'red');
});

test('what the model is sent is the sentence and the functions of the screen it is said on', async () => {
  const seen = [];
  const app = new SimulatedApp('review');
  await new VoiceAssistant({ registry: app.registry, model: scripted({}, seen), fixedPhrases: false }).handle('Three of them');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].text, 'Three of them');
  assert.deepEqual(seen[0].tools.map(t => t.function.name), ['set_quantity', 'increase_quantity', 'decrease_quantity', 'switch_gift_card', 'press_back', 'press_order', 'open_confirmation', 'close_confirmation', 'start_over', 'undo']);
});

test('text the model wrote that is no call declines and changes nothing', async () => {
  const app = new SimulatedApp('design');
  const assistant = assistantOn(app, { hi: 'I can certainly help with that.' });
  assert.deepEqual(await assistant.handle('hi'), { status: 'declined', reason: 'That did not match anything on this screen' });
  assert.equal(app.value('color'), 'red');
});

test('Several actions off keeps only the first call of a sentence', async () => {
  const app = new SimulatedApp('design');
  const assistant = assistantOn(app, { both: call('choose_color', { option: 'Blue' }) + call('switch_gift_wrap', { state: 'on' }) }, { multi: false });
  await assistant.handle('both');
  assert.deepEqual([app.value('color'), app.value('gift-wrap')], ['blue', false]);
});

const gold = { 'make it gold': call('choose_option', { option: 'gold' }) };

test('When unsure: Ask which one asks, then the answer runs the choice', async () => {
  const app = new SimulatedApp('design');
  const assistant = assistantOn(app, gold, { unsure: 'ask' });
  const outcome = await assistant.handle('make it gold');
  assert.equal(outcome.status, 'clarify');
  assert.deepEqual(outcome.candidates.map(c => c.id), ['color', 'ribbon']);
  assert.equal(app.value('ribbon'), 'silk');
  assert.equal((await assistant.handle('ribbon')).status, 'ran');
  assert.equal(app.value('ribbon'), 'gold');
  assert.equal(app.value('color'), 'red');
});

test('When unsure: Show what it would do proposes the first fit and runs it only on a yes', async () => {
  const app = new SimulatedApp('design');
  const assistant = assistantOn(app, gold, { unsure: 'show' });
  const outcome = await assistant.handle('make it gold');
  assert.deepEqual(outcome, { status: 'proposal', descriptions: ['Color: Gold'] });
  assert.equal(app.value('color'), 'red');
  await assistant.handle('yes');
  assert.equal(app.value('color'), 'gold');
});

test('When unsure: Do nothing leaves the app as it was', async () => {
  const app = new SimulatedApp('design');
  const assistant = assistantOn(app, gold, { unsure: 'nothing' });
  assert.equal((await assistant.handle('make it gold')).status, 'declined');
  assert.deepEqual([app.value('color'), app.value('ribbon')], ['red', 'silk']);
});

test('a failing model is an error event and a declined sentence, never a throw', async () => {
  const app = new SimulatedApp('design');
  const assistant = new VoiceAssistant({ registry: app.registry, model: { async infer() { throw new Error('No device is available for the commands model'); } } });
  const events = [];
  assistant.subscribe(event => events.push(event.type));
  assert.deepEqual(await assistant.handle('go'), { status: 'declined', reason: 'No device is available for the commands model' });
  assert.deepEqual(events, ['heard', 'context', 'error']);
});

test('words said into a focused text field are its text and skip the model, until "done"', async () => {
  const written = [];
  const app = new SimulatedApp('design');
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
      case 'undo': return call('undo');
      case 'custom': return call(id);
      case 'ambiguous': return call('choose_option', { option: 'gold' });
    }
    throw new Error(`Unknown expectation ${item}`);
  }).join('');
}

test('the 120 phrases are five languages of 24 commands, and a model that writes each expected call passes them all', async () => {
  assert.equal(PHRASES.length, 120);
  assert.deepEqual(LANGUAGES, ['en', 'ru', 'uk', 'pl', 'de']);
  assert.deepEqual(COMMAND_KINDS.map(kind => PHRASES.filter(p => p.language === 'en' && p.kind === kind).length), [3, 3, 1, 4, 3, 3, 2, 2, 3]);
  assert.ok(PHRASES.every(p => p.text.trim().length > 0));
  const model = { async infer({ text }) { return { output: oracle(PHRASES.find(p => p.text === text)), ms: 7 }; } };
  const failed = [];
  const results = await runReplay(model, PHRASES, { fixedPhrases: false });
  for (const result of results) if (!result.ok) failed.push(`${result.phrase.key}: want ${result.phrase.expect} got ${result.observed}`);
  assert.deepEqual(failed, []);
  const summary = summarize(results);
  assert.deepEqual(LANGUAGES.map(l => percent(summary.byLanguage[l])), [100, 100, 100, 100, 100]);
  assert.equal(summary.latency.meanMs, 7);
});

test('a model that always writes the same wrong call is scored wrong per language and per kind', async () => {
  const model = { async infer() { return { output: call('press_next'), ms: 3 }; } };
  const results = await runReplay(model, PHRASES.filter(p => p.language === 'de'), { fixedPhrases: false });
  const summary = summarize(results);
  assert.equal(summary.byLanguage.de.total, 24);
  assert.equal(summary.byLanguage.de.correct, 1, 'only "next" is right');
  assert.equal(summary.byLanguage.en.total, 0);
  assert.equal(percent(summary.byKind.press), 33);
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
  const failed = (await runReplay(model, UNSEEN_PHRASES, { fixedPhrases: false })).filter(r => !r.ok).map(r => `${r.phrase.key}: want ${r.phrase.expect} got ${r.observed}`);
  assert.deepEqual(failed, []);
});

// The captain chose to add common commands matched by rules before the model, after the model alone understood a third of the replay phrases.
const NO_MODEL = { async infer() { throw new Error('The model must not be asked'); } };

test('common commands in five languages run from fixed phrases without asking the model', async () => {
  const says = [
    ['design', 'Make it blue.', 'color', 'blue'], ['design', 'Сделай синий.', 'color', 'blue'], ['design', 'Зроби синій.', 'color', 'blue'],
    ['design', 'Zrób niebieski.', 'color', 'blue'], ['design', 'Mach es blau.', 'color', 'blue'],
    ['design', 'Turn on the gift wrap.', 'gift-wrap', true], ['design', 'Schalte das Geschenkpapier ein.', 'gift-wrap', true],
    ['design', 'Set the size to 70 percent.', 'size', 70], ['design', 'Свечение на 20.', 'glow', 20],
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
  const app = new SimulatedApp('design');
  const assistant = new VoiceAssistant({ registry: app.registry, model: scripted({}, seen) });
  for (const sentence of ['Make it a bit nicer.', 'Make it blue and sing a song.', 'Zrób to bardziej świąteczne.']) await assistant.handle(sentence);
  assert.deepEqual(seen.map(request => request.text), ['Make it a bit nicer.', 'Make it blue and sing a song.', 'Zrób to bardziej świąteczne.']);
  assert.equal(app.value('color'), 'red', 'a sentence the rules only half understand changes nothing before the model answers');
});

test('a value two controls offer, said alone, asks which control instead of the rules picking one', async () => {
  const app = new SimulatedApp('design');
  const assistant = new VoiceAssistant({ registry: app.registry, model: NO_MODEL });
  const outcome = await assistant.handle('Make it gold.');
  assert.equal(outcome.status, 'clarify');
  assert.deepEqual(outcome.candidates.map(c => c.id).sort(), ['color', 'ribbon']);
});

test('on the replay and unseen phrases the fixed phrases never act wrongly and understand most of what they are given', async () => {
  const asks = { async infer() { return { output: '', ms: 1 }; } };
  for (const [name, phrases, least] of [['replay', PHRASES, 18], ['unseen', UNSEEN_PHRASES, 8]]) {
    const results = await runReplay(asks, phrases);
    const wrong = results.filter(r => r.source === 'rules' && !r.ok).map(r => `${r.phrase.key}: want ${r.phrase.expect} got ${r.observed}`);
    assert.deepEqual(wrong, [], `${name}: no wrong answers`);
    for (const language of LANGUAGES) {
      const right = results.filter(r => r.phrase.language === language && r.ok).length;
      assert.ok(right >= least, `${name} ${language}: ${right} understood, at least ${least} expected`);
    }
  }
});
