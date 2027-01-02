// Sentences that were understood and did nothing, or did the wrong thing: Cancel in an open window, a number for the Quantity
// stepper, and a step by its number. Typed into the Gift Workshop held in memory, in five languages, with the rules only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VoiceAssistant } from '../src/assistant.ts';
import { SimulatedApp } from '../src/test-app/simulation.ts';
import { QUANTITY_MAX } from '../src/test-app/spec.ts';

const call = (name, args = {}) => `<start_function_call>call:${name}{${Object.entries(args).map(([k, v]) => `${k}:<escape>${v}<escape>`).join(',')}}<end_function_call>`;
/** The commands model stands in with one answer for every sentence: the one that would do the most harm here. */
function workshop(scene, values = {}, answer = '') {
  const app = new SimulatedApp(scene, values);
  const assistant = new VoiceAssistant({ registry: app.registry, model: { async infer() { return { output: answer, ms: 0 }; } } });
  return { app, assistant };
}

const CANCEL = {
  en: ['Cancel.', 'Close.', 'No.', 'Back.', 'Undo.'], ru: ['Отменить.', 'Отмена.', 'Закрыть.', 'Закрой.', 'Назад.', 'Нет.'],
  uk: ['Скасувати.', 'Закрий.', 'Назад.', 'Ні.'], pl: ['Anuluj.', 'Zamknij.', 'Wróć.', 'Nie.'], de: ['Abbrechen.', 'Schließen.', 'Zurück.', 'Nein.'],
};

for (const [language, sayings] of Object.entries(CANCEL)) {
  test(`${language}: cancel words close the open window, never undo, and nothing behind it changes`, async () => {
    for (const said of sayings) {
      const { app, assistant } = workshop('review');
      await assistant.handle('Quantity 3.');
      await assistant.handle('Confirm the order.');
      assert.equal(app.current, 'review-dialog');
      const outcome = await assistant.handle(said);
      assert.deepEqual([said, outcome.status, outcome.descriptions], [said, 'ran', ['Press Cancel']]);
      assert.equal(app.current, 'review', `${said} closes the window`);
      assert.equal(app.value('quantity'), 3, `${said} does not undo the quantity behind the window`);
    }
  });
}

test('Place order needs its own words: a sentence that says no, an unclear one or the model\'s guess never places it', async () => {
  for (const said of ['Оформить заказ.', 'Подтвердить.', 'Place the order.', 'Złóż zamówienie.', 'Bestätigen.']) {
    const { app, assistant } = workshop('review-dialog');
    await assistant.handle(said);
    assert.equal(app.current, 'done', said);
  }
  for (const said of ['Не оформляй заказ.', 'Don\'t place the order.', 'Nie składaj zamówienia.']) {
    const { app, assistant } = workshop('review-dialog');
    await assistant.handle(said);
    assert.equal(app.current, 'review', `${said} closes the window and places nothing`);
  }
  const { app, assistant } = workshop('review-dialog', {}, call('press_order_place_order'));
  assert.deepEqual(await assistant.handle('Sure, go ahead with it.'), { status: 'declined', reason: 'Say "Place order" to do that' });
  assert.equal(app.current, 'review-dialog');
  // What stands behind the window does not react, the app's own actions neither.
  const behind = workshop('review-dialog', {}, call('start_over'));
  assert.deepEqual(await behind.assistant.handle('Start over.'), { status: 'declined', reason: 'Close the open window first' });
  assert.equal(behind.app.current, 'review-dialog');
});

const QUANTITY = {
  en: ['Quantity 10.', 'Set the quantity to ten.', 'Ten of them.'], ru: ['Количество 10.', 'Количество десять.', 'Десять штук.', 'Поставь количество десять.'],
  uk: ['Кількість 10.', 'Кількість десять.', 'Десять штук.'], pl: ['Ilość 10.', 'Dziesięć sztuk.'], de: ['Anzahl 10.', 'Zehn Stück.'],
};

test('the Quantity stepper takes its name with a number in five languages, up to its highest, and says its limit plainly', async () => {
  assert.equal(QUANTITY_MAX, 99);
  for (const said of Object.values(QUANTITY).flat()) {
    const { app, assistant } = workshop('review');
    const outcome = await assistant.handle(said);
    assert.deepEqual([said, outcome.status, app.value('quantity')], [said, 'ran', 10]);
    await assistant.handle(said.startsWith('Колич') ? 'Количество больше.' : 'Quantity more.');
    assert.equal(app.value('quantity'), 11, 'more is one more');
  }
  const { app, assistant } = workshop('review', { quantity: 4 });
  assert.deepEqual(await assistant.handle('Количество 100.'), { status: 'declined', reason: 'Quantity goes up to 99' });
  assert.deepEqual(await assistant.handle('Quantity 0.'), { status: 'declined', reason: 'Quantity goes down to 1' });
  assert.equal(app.value('quantity'), 4);
});

const STEP_THREE = {
  en: ['Step number 3.', 'Go to step three.', 'The third step.'], ru: ['Шаг номер три.', 'Шаг три.', 'Третий шаг.'], uk: ['Крок номер три.', 'Третій крок.'],
  pl: ['Krok numer trzy.', 'Krok trzeci.'], de: ['Schritt Nummer drei.', 'Dritter Schritt.'],
};

test('a step is opened by its number or name in five languages; one not open yet says what to do first and nothing is reset', async () => {
  for (const said of [...Object.values(STEP_THREE).flat(), 'Открой карточку.']) {
    const { app, assistant } = workshop('review', { quantity: 3 }, call('start_over'));
    const outcome = await assistant.handle(said);
    assert.deepEqual([said, outcome.status, app.current], [said, 'ran', 'card']);
    assert.equal(app.value('quantity'), 3);
  }
  // Step 1 with no gift: the step bar's reason, and the gift step stays as it was.
  const first = workshop('gift', {}, call('start_over'));
  assert.deepEqual(await first.assistant.handle('Шаг номер три.'), { status: 'declined', reason: 'Choose a gift first' });
  assert.equal(first.app.current, 'gift');
  const chosen = workshop('gift', { gift: 'bear' }, call('start_over'));
  assert.deepEqual(await chosen.assistant.handle('Step three.'), { status: 'declined', reason: 'Card opens after Customize' });
  assert.deepEqual(await chosen.assistant.handle('Шаг один.'), { status: 'declined', reason: 'You are on Gift already' });
  assert.equal(chosen.app.value('gift'), 'bear');
});

test('starting over runs on its own words, and never on the commands model\'s guess', async () => {
  const { app, assistant } = workshop('review', { quantity: 3, gift: 'bear' }, call('start_over'));
  assert.deepEqual(await assistant.handle('Let us see the first page of it.'), { status: 'declined', reason: 'Say "start over" to do that' });
  assert.deepEqual([app.current, app.value('quantity')], ['review', 3]);
  assert.equal((await assistant.handle('Start over.')).status, 'ran');
  assert.equal(app.current, 'gift');
});
