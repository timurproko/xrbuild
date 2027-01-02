// The recorded speech the speech tests play, as data: which phrases of the test app (src/test-app/phrases.ts) are spoken,
// and the invented sentences that go into a text field. generate.py renders each line to a 16 kHz mono WAV with a neural
// voice per language; the WAV files are committed, so a test needs no network or voice.
import { PHRASES, LANGUAGES } from '../../src/test-app/phrases.ts';

// One or more for each of the six steps, so a spoken pass goes from the gift to the order and starts again.
export const SPOKEN_IDS = ['teddy-and-continue', 'color-blue', 'size-7', 'decoration-off', 'gold-and-next', 'continue', 'go-back', 'open-message', 'confirm-order', 'place-order', 'start-again'];

/** The sentence said into a focused text field, then the word that gives the voice back to commands. Names are invented. */
export const DICTATION = {
  en: { fill: 'My name is Anna Brown.', done: 'Done.' },
  ru: { fill: 'Меня зовут Анна Иванова.', done: 'Готово.' },
  uk: { fill: 'Мене звати Анна Коваль.', done: 'Готово.' },
  pl: { fill: 'Nazywam się Anna Nowak.', done: 'Gotowe.' },
  de: { fill: 'Ich heiße Anna Schmidt.', done: 'Fertig.' },
};

/**
 * Sentences that were heard right and did nothing, or were written into a field instead of acting: a window's Cancel, a number
 * for the stepper, a step by its number, and commands said while a field takes dictation, with a sentence that only sounds like one.
 */
export const FAULTS = {
  'window-cancel': { en: 'Cancel, please.', ru: 'Отменить.', uk: 'Скасувати, будь ласка.', pl: 'Anuluj, proszę.', de: 'Abbrechen, bitte.' },
  'quantity-10': { en: 'Quantity 10.', ru: 'Количество 10.', uk: 'Кількість 10.', pl: 'Ilość dziesięć.', de: 'Anzahl zehn.' },
  'step-3': { en: 'Step number three.', ru: 'Шаг номер три.', uk: 'Крок номер три.', pl: 'Krok numer trzy.', de: 'Schritt Nummer drei.' },
  'field-name': { en: 'Santa Claus.', ru: 'Санта Клаус.', uk: 'Санта Клаус.', pl: 'Święty Mikołaj.', de: 'Weihnachtsmann.' },
  'field-next': { en: 'Next.', ru: 'Дальше.', uk: 'Далі.', pl: 'Dalej.', de: 'Weiter.' },
  'field-style': { en: 'Card style, festive.', ru: 'Стиль карточки, фестиваль.', uk: 'Стиль листівки, святковий.', pl: 'Styl kartki, świąteczny.', de: 'Stil der Karte, festlich.' },
  'field-text': { en: 'Next year we meet again.', ru: 'Дальше будет лучше.', uk: 'Далі буде краще.', pl: 'Dalej będzie lepiej.', de: 'Weiter geht es morgen.' },
  'delete-word': { en: 'Delete the last word.', ru: 'Удали последнее слово.', uk: 'Зітри останнє слово.', pl: 'Usuń ostatnie słowo.', de: 'Lösche das letzte Wort.' },
};

export const VOICES = { en: 'en-US-AriaNeural', ru: 'ru-RU-SvetlanaNeural', uk: 'uk-UA-PolinaNeural', pl: 'pl-PL-ZofiaNeural', de: 'de-DE-KatjaNeural' };

/** Every clip: `file` is relative to test/speech/clips. */
export const CLIPS = LANGUAGES.flatMap(language => [
  ...SPOKEN_IDS.map(id => ({ language, id, kind: 'command', text: PHRASES.find(p => p.language === language && p.id === id).text, file: `${language}-${id}.wav` })),
  { language, id: 'dictation', kind: 'dictation', text: DICTATION[language].fill, file: `${language}-dictation.wav` },
  { language, id: 'done', kind: 'done', text: DICTATION[language].done, file: `${language}-done.wav` },
  ...Object.entries(FAULTS).map(([id, text]) => ({ language, id, kind: 'fault', text: text[language], file: `${language}-${id}.wav` })),
]);
