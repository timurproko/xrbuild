// The recorded speech the speech tests play, as data: which phrases of the test app (src/test-app/phrases.ts) are spoken,
// and the invented sentences that go into a text field. generate.py renders each line to a 16 kHz mono WAV with a neural
// voice per language; the WAV files are committed, so a test needs no network or voice.
import { PHRASES, LANGUAGES } from '../../src/test-app/phrases.ts';

// One or more for each of the six steps, so a spoken pass goes from the gift to the order and starts again. The first five of each language
// are the ones the accuracy bar measures, so they come first: short sentences are the recogniser's weak spot.
export const SPOKEN_IDS = ['gold-and-next', 'continue', 'open-message', 'confirm-order', 'place-order', 'start-again', 'teddy-and-continue', 'color-blue', 'size-7', 'decoration-off', 'go-back'];

/** The sentence said into a focused text field, then the word that gives the voice back to commands. Names are invented. */
export const DICTATION = {
  en: { fill: 'My name is Anna Brown.', done: 'Done.' },
  ru: { fill: 'Меня зовут Анна Иванова.', done: 'Готово.' },
  uk: { fill: 'Мене звати Анна Коваль.', done: 'Готово.' },
  pl: { fill: 'Nazywam się Anna Nowak.', done: 'Gotowe.' },
  de: { fill: 'Ich heiße Anna Schmidt.', done: 'Fertig.' },
};

export const VOICES = { en: 'en-US-AriaNeural', ru: 'ru-RU-SvetlanaNeural', uk: 'uk-UA-PolinaNeural', pl: 'pl-PL-ZofiaNeural', de: 'de-DE-KatjaNeural' };

/** Every clip: `file` is relative to test/speech/clips. */
export const CLIPS = LANGUAGES.flatMap(language => [
  ...SPOKEN_IDS.map(id => ({ language, id, kind: 'command', text: PHRASES.find(p => p.language === language && p.id === id).text, file: `${language}-${id}.wav` })),
  { language, id: 'dictation', kind: 'dictation', text: DICTATION[language].fill, file: `${language}-dictation.wav` },
  { language, id: 'done', kind: 'done', text: DICTATION[language].done, file: `${language}-done.wav` },
]);
