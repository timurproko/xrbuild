import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VoiceAssistant } from '../src/assistant.ts';
import { VoiceRegistry } from '../src/registry.ts';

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
