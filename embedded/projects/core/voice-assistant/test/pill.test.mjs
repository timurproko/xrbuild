import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VoiceAssistant } from '../src/assistant.ts';
import { answersFor, pillView } from '../src/pill/model.ts';
import { SimulatedApp } from '../src/test-app/simulation.ts';

const call = (name, args = {}) => `<start_function_call>call:${name}{${Object.entries(args).map(([k, v]) => `${k}:<escape>${v}<escape>`).join(',')}}<end_function_call>`;
const gold = { async infer() { return { output: call('choose_option', { option: 'Gold' }), ms: 1 }; } };
const QUIET = { state: 'listening', mic: 'open', micFallback: false, models: { state: 'ready' }, language: 'en', languageSource: 'detected', partial: '', final: '', result: null, timing: null };
const settings = { voice: true, captions: 'live', feedback: true, listening: 'continuous', unsure: 'ask' };
const later = () => new Promise(resolve => setTimeout(resolve, 10));

/** What the pill shows when the assistant is unsure about "make it gold", and the buttons it draws for it. */
async function unsure(mode) {
  const app = new SimulatedApp('customize', { color: 'red' });
  const assistant = new VoiceAssistant({ registry: app.registry, model: gold, settings: { unsure: mode }, fixedPhrases: false });
  let result = null;
  assistant.subscribe(event => {
    if (event.type === 'clarify') result = { kind: 'clarify', text: event.question, candidates: event.candidates };
    if (event.type === 'proposal') result = { kind: 'proposal', text: 'Would', descriptions: event.descriptions };
  });
  await assistant.handle('make it gold');
  const speech = { ...QUIET, final: 'make it gold', result };
  const view = pillView({ speech, settings: { ...settings, unsure: mode }, awaiting: assistant.awaiting, resultAge: 0, choices: () => answersFor(assistant, result) });
  return { app, assistant, view };
}

test('the voice pill\'s buttons run the choice they name, Cancel drops the question, and Yes answers a proposal (intent: When unsure)', async () => {
  const asked = await unsure('ask');
  assert.equal(asked.view.mode, 'clarify');
  assert.equal(asked.view.heard, 'You said “make it gold”');
  assert.deepEqual(asked.view.choices.map(choice => choice.label), ['Color', 'Ribbon', 'Cancel']);
  asked.view.choices[1].run();
  await later();
  assert.equal(asked.app.value('ribbon'), 'gold');
  assert.equal(asked.app.value('color'), 'red');

  const cancelled = await unsure('ask');
  cancelled.view.choices[2].run();
  assert.equal(cancelled.assistant.awaiting, null);
  assert.deepEqual([cancelled.app.value('color'), cancelled.app.value('ribbon')], ['red', 'silk']);

  const shown = await unsure('show');
  assert.equal(shown.view.mode, 'proposal');
  assert.equal(shown.view.text, 'Do this? Color: Gold');
  assert.deepEqual(shown.view.choices.map(choice => choice.label), ['Yes', 'No']);
  shown.view.choices[0].run();
  await later();
  assert.equal(shown.app.value('color'), 'gold');

  const nothing = await unsure('nothing');
  assert.equal(nothing.view.mode, 'listening');
  assert.equal(nothing.view.choices, undefined);
});

test('the voice pill shows each state of the speech and follows Captions and Action feedback (intent: pill states)', () => {
  const view = (speech, more = {}, input = {}) => pillView({ speech: { ...QUIET, ...speech }, settings: { ...settings, ...more }, awaiting: null, resultAge: 0, ...input });
  assert.equal(view({ state: 'hearing', partial: 'make it' }).text, 'make it');
  assert.equal(view({ state: 'hearing', partial: 'make it' }, { captions: 'final' }).text, '…');
  assert.equal(view({ state: 'hearing', partial: 'make it' }, { captions: 'off' }).text, '');
  const writing = view({ state: 'hearing' }, {}, { field: 'To' });
  assert.deepEqual([writing.mode, writing.field], ['dictating', 'To']);
  assert.equal(view({ state: 'working', final: 'make it gold' }).text, '', 'Live keeps the working dots');
  assert.equal(view({ state: 'working', final: 'make it gold' }, { captions: 'final' }).text, 'make it gold', 'Final shows the finished sentence');
  assert.equal(view({ state: 'waiting' }, { listening: 'push' }).mode, 'push-idle');
  assert.equal(view({ state: 'off' }).mode, 'paused');
  assert.equal(view({ state: 'blocked', mic: 'denied' }).mode, 'blocked');
  assert.equal(view({ state: 'loading', models: { state: 'loading', loaded: 25, total: 100 } }).progress, 0.25);
  const ran = view({ result: { kind: 'ran', text: 'Color: Gold' } });
  assert.deepEqual([ran.mode, ran.text], ['result', 'Color: Gold']);
  assert.equal(view({ result: { kind: 'ran', text: 'Color: Gold' } }, {}, { resultAge: 5 }).mode, 'listening', 'a result leaves after a moment');
  assert.equal(view({ result: { kind: 'ran', text: 'Color: Gold' } }, { feedback: false }).mode, 'listening');
  assert.equal(view({ result: { kind: 'declined', text: 'Not a command' } }).mode, 'declined');
  const undone = view({ result: { kind: 'undone', text: 'Undid Color: Gold' } });
  assert.deepEqual([undone.mode, undone.text], ['undone', 'Color: Gold']);
});

test('the writing hint names Done and Next in the language spoken, and a refusal stays long enough to read it (intent: pill states)', () => {
  const view = (speech, input = {}) => pillView({ speech: { ...QUIET, ...speech }, settings, awaiting: null, resultAge: 0, ...input });
  assert.equal(view({}, { field: 'To' }).text, 'Writing in To · say "Done" or "Next"');
  assert.equal(view({ language: 'ru' }, { field: 'Кому' }).text, 'Пишу в Кому · скажите «Готово» или «Дальше»');
  assert.equal(view({ language: 'de' }, { field: 'An' }).text, 'Schreibe in An · sag „Fertig“ oder „Weiter“');
  const short = { result: { kind: 'declined', text: 'Not a command' } };
  const long = { result: { kind: 'declined', text: 'Say a number for Quantity, 1 to 99' } };
  assert.equal(view(short, { resultAge: 4 }).mode, 'declined', 'a refusal stays longer than a result');
  assert.equal(view(short, { resultAge: 5 }).mode, 'listening');
  assert.equal(view(long, { resultAge: 5 }).mode, 'declined', 'more words stay longer');
  assert.equal(view(long, { resultAge: 6 }).mode, 'listening');
});
