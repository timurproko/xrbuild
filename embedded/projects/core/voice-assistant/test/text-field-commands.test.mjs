import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VoiceAssistant } from '../src/assistant.ts';
import { VoiceRegistry } from '../src/registry.ts';
import { SimulatedApp } from '../src/test-app/simulation.ts';

// A text field as an adapter declares it: open and close move the focus, fill sets the text, and the kit's own state is what `read` says.
class Field {
  value = ''; focused = false; error = null;
  constructor(registry, id, label, aliases, required = false) {
    this.id = id;
    registry.registerControl({ id, kind: 'text', label, aliases, required, read: () => ({ enabled: true, visible: true, value: this.value, focus: this.focused }),
      invalid: message => { this.error = message; },
      perform: action => {
        if (action.type === 'open') { for (const other of registry.allControls()) if (other.kind === 'text') other.perform({ type: 'close' }); this.focused = true; registry.setFocus(id); }
        else if (action.type === 'close') { this.focused = false; if (registry.focus === id) registry.setFocus(undefined); }
        else if (action.type === 'fill') { this.value = action.text; this.error = null; }
      } });
  }
}

const SAYINGS = {
  en: { open: 'open the city field', done: 'done', next: 'next field', clear: 'clear the city field', replace: 'replace it with Paris', text: 'Berlin', city: 'city' },
  ru: { open: 'открой поле город', done: 'готово', next: 'следующее поле', clear: 'очисти поле город', replace: 'замени на Париж', text: 'Берлин', city: 'город' },
  uk: { open: 'відкрий поле місто', done: 'готово', next: 'наступне поле', clear: 'очисти поле місто', replace: 'заміни на Париж', text: 'Берлін', city: 'місто' },
  pl: { open: 'otwórz pole miasto', done: 'gotowe', next: 'następne pole', clear: 'wyczyść pole miasto', replace: 'zamień na Paryż', text: 'Berlin', city: 'miasto' },
  de: { open: 'öffne das Feld Stadt', done: 'fertig', next: 'nächstes Feld', clear: 'leere das Feld Stadt', replace: 'ersetze es durch Paris', text: 'Berlin', city: 'Stadt' },
};
const REPLACEMENT = { en: 'Paris', ru: 'Париж', uk: 'Париж', pl: 'Paryż', de: 'Paris' };

function form() {
  const registry = new VoiceRegistry();
  const name = new Field(registry, 'recipient-name', 'Recipient name', ['name', 'имя', 'імя', 'imię', 'name']);
  const city = new Field(registry, 'city', 'City', ['city', 'город', 'місто', 'miasto', 'stadt'], true);
  const message = new Field(registry, 'card-message', 'Card message', ['message', 'сообщение', 'повідомлення', 'wiadomość', 'nachricht']);
  const pressed = [];
  registry.registerControl({ id: 'continue', kind: 'button', label: 'Continue', submit: true, read: () => ({ enabled: true, visible: true }), perform: action => { if (action.type === 'activate') pressed.push('continue'); } });
  // Every sentence is read by rules; a call to the commands model would be a missing phrase.
  const assistant = new VoiceAssistant({ registry, model: { async infer() { throw new Error('the model was asked'); } } });
  return { registry, assistant, name, city, message, pressed };
}

for (const source of ['typed', 'speech']) for (const [language, say] of Object.entries(SAYINGS)) {
  test(`${source} ${language}: a field is opened by name, dictated into, left, emptied and replaced`, async () => {
    const { assistant, city, name } = form();
    assert.equal((await assistant.handle(say.open, source)).status, 'ran', 'open');
    assert.equal(city.focused, true);
    // Each sentence is added to what the field holds.
    await assistant.handle(say.text, source);
    await assistant.handle(say.text, source);
    assert.equal(city.value, `${say.text} ${say.text}`);
    assert.equal((await assistant.handle(say.replace, source)).status, 'ran', 'replace');
    assert.equal(city.value, REPLACEMENT[language]);
    assert.equal((await assistant.handle(say.clear, source)).status, 'ran', 'clear');
    assert.equal(city.value, '');
    assert.equal(city.focused, true, 'clearing keeps the field open');
    // Undo reverts the last fill: the text the clear removed.
    await assistant.handle(say.text, source);
    assistant.executor.undo();
    assert.equal(city.value, '');
    await assistant.handle(say.text, source);
    assert.deepEqual(await assistant.handle(say.done, source), { status: 'declined', reason: 'Finished writing' });
    assert.equal(city.focused, false);
    assert.equal(city.value, say.text);
    assert.equal(name.value, '');
  });
}

for (const [language, say] of Object.entries(SAYINGS)) {
  test(`${language}: "next field" leaves this field and opens the following one`, async () => {
    const { assistant, name, city, message } = form();
    await assistant.handle(say.open.replace(say.city, { en: 'recipient name', ru: 'имя', uk: 'імя', pl: 'imię', de: 'name' }[language]), 'speech');
    assert.equal(name.focused, true);
    await assistant.handle(say.next, 'speech');
    assert.deepEqual([name.focused, city.focused, message.focused], [false, true, false]);
  });
}

test('words that only sound like a field phrase are still the field\'s text', async () => {
  const { assistant, city } = form();
  await assistant.handle('open the city field');
  await assistant.handle('Clear skies over the city');
  await assistant.handle('We replace the bulb with a new one');
  assert.equal(city.value, 'Clear skies over the city We replace the bulb with a new one');
});

test('Continue reports what a required field is missing, marks it and does not move on', async () => {
  const { assistant, city, pressed } = form();
  const outcome = await assistant.handle('continue');
  assert.deepEqual(outcome, { status: 'declined', reason: 'City is needed' });
  assert.deepEqual(pressed, []);
  assert.equal(city.error, 'City is needed');
  await assistant.handle('open the city field');
  await assistant.handle('Paris');
  await assistant.handle('done');
  assert.equal(city.error, null, 'filling the field takes the note away');
  assert.equal((await assistant.handle('continue')).status, 'ran');
  assert.deepEqual(pressed, ['continue']);
});

test('the model may fill, open and close a field it is asked about, outside dictation', async () => {
  const registry = new VoiceRegistry();
  const city = new Field(registry, 'city', 'City', []);
  const call = (name, args = {}) => `<start_function_call>call:${name}{${Object.entries(args).map(([k, v]) => `${k}:<escape>${v}<escape>`).join(',')}}<end_function_call>`;
  const answers = { 'go to the town box': call('open_city'), 'the town is Rome': call('fill_city', { text: 'Rome' }), 'leave the town box': call('close_city') };
  const assistant = new VoiceAssistant({ registry, model: { async infer({ text, tools }) { assert.ok(['open_city', 'close_city', 'fill_city'].every(name => tools.some(tool => tool.function.name === name))); return { output: answers[text], ms: 1 }; } }, fixedPhrases: false });
  assert.equal((await assistant.handle('the town is Rome')).status, 'ran');
  assert.equal(city.value, 'Rome');
  assert.equal((await assistant.handle('go to the town box')).status, 'ran');
  assert.equal(city.focused, true);
  // From here the words are the field's text, so the model is not asked; "done" is the way out.
  assert.deepEqual(await assistant.handle('done'), { status: 'declined', reason: 'Finished writing' });
  assert.equal(city.focused, false);
  assert.equal((await assistant.handle('leave the town box')).status, 'ran');
});

// Commands said while a field of the Gift Workshop's Card step takes dictation, and sentences that only sound like them.
const CARD = {
  en: { to: 'Open the To field.', from: 'Open the From field.', message: 'Message.', next: 'Next.', back: 'Back.', done: 'Done.', undo: 'Undo.', word: 'Delete the last word.',
    sentence: 'Delete the last sentence.', clear: 'Clear everything.', write: 'Write next.', written: 'next.', style: 'Card style, festive.', unclear: 'Card style.', answer: 'Minimal',
    text: ['Next time bring a cake.', 'I like the style of this card.', 'Back home we sing.'] },
  ru: { to: 'Кому.', from: 'От кого.', message: 'Сообщение.', next: 'Дальше.', back: 'Назад.', done: 'Готово.', undo: 'Отмени.', word: 'Удали последнее слово.',
    sentence: 'Удали последнее предложение.', clear: 'Удали всё.', write: 'Напиши дальше.', written: 'дальше.', style: 'Стиль карточки, фестиваль.', unclear: 'Стиль карточки.', answer: 'Минимальный',
    text: ['Дальше будет лучше.', 'Мне нравится стиль этой карточки.', 'Назад в детство.'] },
  uk: { to: 'Кому.', from: 'Від кого.', message: 'Повідомлення.', next: 'Далі.', back: 'Назад.', done: 'Готово.', undo: 'Скасуй.', word: 'Видали останнє слово.',
    sentence: 'Видали останнє речення.', clear: 'Очисти все.', write: 'Напиши далі.', written: 'далі.', style: 'Стиль листівки, святковий.', unclear: 'Стиль листівки.', answer: 'Мінімальний',
    text: ['Далі буде краще.', 'Мені подобається стиль цієї листівки.', 'Назад у дитинство.'] },
  pl: { to: 'Dla kogo.', from: 'Od kogo.', message: 'Wiadomość.', next: 'Dalej.', back: 'Wstecz.', done: 'Gotowe.', undo: 'Cofnij.', word: 'Usuń ostatnie słowo.',
    sentence: 'Usuń ostatnie zdanie.', clear: 'Wyczyść wszystko.', write: 'Napisz dalej.', written: 'dalej.', style: 'Styl kartki, świąteczny.', unclear: 'Styl kartki.', answer: 'Minimalny',
    text: ['Dalej będzie lepiej.', 'Podoba mi się styl tej kartki.', 'Wstecz patrzeć nie warto.'] },
  de: { to: 'Für wen.', from: 'Von wem.', message: 'Nachricht.', next: 'Weiter.', back: 'Zurück.', done: 'Fertig.', undo: 'Rückgängig.', word: 'Lösche das letzte Wort.',
    sentence: 'Lösche den letzten Satz.', clear: 'Lösche alles.', write: 'Schreib weiter.', written: 'weiter.', style: 'Stil der Karte, festlich.', unclear: 'Stil der Karte.', answer: 'Schlicht',
    text: ['Weiter geht es morgen.', 'Mir gefällt der Stil dieser Karte.', 'Zurück in die Kindheit.'] },
};

const cardStep = () => {
  const app = new SimulatedApp('card');
  const assistant = new VoiceAssistant({ registry: app.registry, model: { async infer() { throw new Error('the model was asked'); } } });
  return { app, assistant };
};

for (const [language, say] of Object.entries(CARD)) {
  test(`${language}: a sentence that is only a command acts in a field, one undo step each, and any other sentence is written whole`, async () => {
    const { app, assistant } = cardStep();
    const to = () => app.value('to'), focus = () => app.registry.focus;
    await assistant.handle(say.to, 'speech');
    assert.equal(focus(), 'to');
    await assistant.handle('Santa Claus.', 'speech');
    await assistant.handle('Anna Maria Brown.', 'speech');
    await assistant.handle(say.word, 'speech');
    assert.equal(to(), 'Santa Claus. Anna Maria', 'the last whole word goes, with its full stop');
    await assistant.handle(say.undo, 'speech');
    assert.equal(to(), 'Santa Claus. Anna Maria Brown.');
    await assistant.handle(say.sentence, 'speech');
    assert.equal(to(), 'Santa Claus.');
    // Losing text is the worse fault: each ordinary sentence is added whole, and nothing before it is taken.
    let wrongDeletions = 0;
    for (const sentence of say.text) {
      await assistant.handle(sentence, 'speech');
      if (to() !== `Santa Claus. ${sentence}`) wrongDeletions++;
      assert.equal(focus(), 'to', `${sentence} stays in the field`);
      await assistant.handle(say.undo, 'speech');
    }
    assert.equal(wrongDeletions, 0);
    await assistant.handle(say.write, 'speech');
    assert.equal(to(), `Santa Claus. ${say.written}`, 'a command word is written on purpose');
    await assistant.handle(say.undo, 'speech');
    await assistant.handle(say.clear, 'speech');
    assert.equal(to(), '');
    await assistant.handle(say.undo, 'speech');
    assert.equal(to(), 'Santa Claus.');
    await assistant.handle(say.next, 'speech');
    assert.deepEqual([focus(), to()], ['from', 'Santa Claus.'], 'next goes to the next field');
    await assistant.handle(say.back, 'speech');
    assert.equal(focus(), 'to', 'back goes to the field before');
    await assistant.handle(say.done, 'speech');
    assert.equal(focus(), undefined);
    // Another control named while a field takes dictation: the field is left and the control acts; with no clear value, the person is asked.
    await assistant.handle(say.from, 'speech');
    const asked = await assistant.handle(say.unclear, 'speech');
    assert.deepEqual([asked.status, focus(), app.value('from')], ['clarify', undefined, '']);
    await assistant.handle(say.answer, 'speech');
    assert.equal(app.value('card-style'), 'minimal');
    await assistant.handle(say.from, 'speech');
    await assistant.handle(say.style, 'speech');
    assert.deepEqual([app.value('card-style'), focus(), app.value('from'), to()], ['festive', undefined, '', 'Santa Claus.']);
    // "Next" in the last field of the step is Continue.
    await assistant.handle(say.from, 'speech');
    await assistant.handle('Bob.', 'speech');
    await assistant.handle(say.message, 'speech');
    await assistant.handle('Merry Christmas.', 'speech');
    await assistant.handle(say.next, 'speech');
    assert.equal(app.current, 'delivery');
    assert.deepEqual([app.value('to'), app.value('from'), app.value('message')], ['Santa Claus.', 'Bob.', 'Merry Christmas.']);
  });
}

test('"Santa Claus", "Дальше", "Стиль карточки, фестиваль": the card style changes and nothing said as a command is written', async () => {
  const { app, assistant } = cardStep();
  await assistant.handle('Кому.', 'speech');
  for (const said of ['Santa Claus', 'Дальше', 'Стиль карточки, фестиваль']) await assistant.handle(said, 'speech');
  assert.deepEqual([app.value('to'), app.value('from'), app.value('card-style'), app.registry.focus], ['Santa Claus', '', 'festive', undefined]);
});

test('the whole path: fill To, leave it, change the card style, go to From by name, leave it and continue', async () => {
  const { app, assistant } = cardStep();
  for (const said of ['Кому.', 'Анна.', 'Готово.', 'Стиль карточки праздничный.', 'От кого.', 'Борис.', 'Готово.', 'Продолжить.']) await assistant.handle(said, 'speech');
  assert.equal(app.current, 'delivery');
  assert.deepEqual([app.value('to'), app.value('from'), app.value('message'), app.value('card-style')], ['Анна.', 'Борис.', '', 'festive']);
  // No field chose itself after a field was left.
  assert.equal(app.registry.focus, undefined);
});
