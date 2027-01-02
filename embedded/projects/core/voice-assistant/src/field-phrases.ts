import type { RawCall, VoiceControl } from './types.ts';
import type { VoiceRegistry } from './registry.ts';
import { normalize } from './validator.ts';

/**
 * Fixed phrases for text fields, in English, Russian, Ukrainian, Polish and German: a field's name or "open the X field",
 * "done", "next field", "clear the X field" and "replace it with ...". They are read before dictation appends a sentence,
 * so a person writing into a field can still leave it, move on, empty it or redo it by voice. Names come from what the app
 * declared (label and aliases); the words around them are the same in every app.
 */

/** Words that end dictation into a text field and give the voice back to commands. */
export const DONE = new Set(['done', 'finished', 'i am done', 'i m done', 'that s it', 'that is it', 'stop writing', 'готово', 'все', 'всё', 'готов', 'готова', 'я закончил', 'я закончила',
  'закончил', 'закончила', 'хватит', 'достаточно', 'я закінчив', 'я закінчила', 'закінчив', 'закінчила', 'усе', 'досить', 'zrobione', 'gotowe', 'gotowy', 'gotowa', 'koniec', 'skończyłem',
  'skończyłam', 'wystarczy', 'fertig', 'ich bin fertig', 'erledigt', 'das war s', 'das wars'].map(normalize));

/** Words that move on: to the next field of the step, and from the last one to the step's submit button (Continue). */
const NEXT = new Set(['next', 'next field', 'next box', 'next one', 'дальше', 'далее', 'следующее поле', 'следующее', 'далі', 'наступне поле', 'наступне', 'dalej', 'następne pole',
  'kolejne pole', 'następne', 'weiter', 'nächstes feld', 'nächste feld', 'nächstes'].map(normalize));
/** Words that go back: to the field before, and from the first one to the step's Back button. */
const BACK = new Set(['back', 'go back', 'previous field', 'previous', 'назад', 'предыдущее поле', 'вернись', 'попереднє поле', 'повернись', 'wstecz', 'poprzednie pole', 'wróć',
  'zurück', 'vorheriges feld', 'geh zurück'].map(normalize));
/** Besides the field's name, what "clear everything" may say. */
const EVERYTHING = new Set(['all', 'everything', 'text', 'все', 'всё', 'весь', 'текст', 'усе', 'wszystko', 'tekst', 'alles'].map(normalize));
const CLEAR = 'clear|erase|empty|wipe|delete|очист|сотри|удали|стер|видали|зітри|очисти|wyczyść|skasuj|usuń|wymaż|leere|lösche|loesche|entferne';
const OPEN = 'open|go to|focus|select|edit|fill|type in|enter|откро|перейд|выбер|заполн|редакт|введи|відкр|вибер|заповн|редаг|otwórz|przejdź|wybierz|wypełnij|edytuj|wpisz|öffne|geh zu|gehe zu|wähle|fülle|bearbeite|trage';
const FILLER = new Set(['the', 'a', 'an', 'my', 'field', 'box', 'поле', 'в', 'во', 'до', 'pole', 'do', 'w', 'feld', 'das', 'der', 'die', 'den', 'dem', 'im', 'in', 'ins', 'zum', 'zu', 'please', 'пожалуйста', 'будь', 'ласка', 'proszę', 'bitte', 'to', 'it']);
const REPLACE = /^\s*(?:(?:please|пожалуйста|будь ласка|proszę|bitte)\s+)?(replace|замени\p{L}*|заміни\p{L}*|zamie[ńn]\p{L}*|ersetze\p{L}*)(?![\p{L}\p{N}])(.*?)(?<![\p{L}\p{N}])(with|на|na|durch|mit)(?![\p{L}\p{N}])[\s:,]*(.*)$/isu;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const startsWith = (list: string) => new RegExp(`^(${list.split('|').map(normalize).filter(Boolean).map(escape).join('|')})\\p{L}*( |$)`, 'u');
const CLEAR_RE = startsWith(CLEAR), OPEN_RE = startsWith(OPEN);
const namesOf = (control: VoiceControl) => [control.label, control.id.replace(/-/g, ' '), ...(control.aliases ?? [])].map(normalize).filter(Boolean);
/** The length of the longest of the control's names the sentence says as whole words, or 0. */
const says = (sentence: string, control: VoiceControl) =>
  Math.max(0, ...namesOf(control).filter(name => new RegExp(`(^| )${escape(name)}( |$)`).test(sentence)).map(name => name.length));

const live = (control: VoiceControl) => { const state = control.read(); return state.visible && state.enabled; };
const fields = (registry: VoiceRegistry) => registry.allControls().filter(control => control.kind === 'text' && live(control));
/** The text field that takes dictation, when one does. */
export const focusedOf = (registry: VoiceRegistry) => fields(registry).find(control => control.read().focus || registry.focus === control.id);
/** The field a sentence names, else (with `fallback`) the one given; undefined when it names none or cannot tell two apart. */
function target(sentence: string, list: VoiceControl[], fallback?: VoiceControl): VoiceControl | undefined {
  const named = list.map(control => ({ control, score: says(sentence, control) })).filter(item => item.score).sort((a, b) => b.score - a.score);
  if (!named.length) return fallback;
  return named.length === 1 || named[0].score > named[1].score ? named[0].control : undefined;
}

/** The calls one sentence says about text fields, or `undefined` when it says nothing about them. */
export function matchFieldPhrase(text: string, registry: VoiceRegistry): RawCall[] | undefined {
  const list = fields(registry);
  if (!list.length) return undefined;
  const focused = focusedOf(registry);
  const sentence = normalize(text);
  if (!sentence) return undefined;

  const replace = REPLACE.exec(text.trim());
  if (replace) {
    const field = target(normalize(replace[2]), list, focused);
    const replacement = replace[4].trim().replace(/[.!?]+$/, '').trim();
    if (field && replacement) return [{ name: 'fill', args: { control: field.id, text: replacement } }];
  }
  if (focused && DONE.has(sentence)) return [{ name: 'close', args: { control: focused.id } }];
  // "Дальше" in a field: the next field while one is left on the step, then the step's submit button, as Continue.
  if (focused && NEXT.has(sentence)) {
    const following = list[list.indexOf(focused) + 1];
    const submit = following ? undefined : registry.allControls().find(control => control.kind === 'button' && control.submit && live(control));
    return [{ name: 'close', args: { control: focused.id } }, ...(following ? [{ name: 'open', args: { control: following.id } }] : submit ? [{ name: 'press', args: { control: submit.id } }] : [])];
  }
  // "Назад" in a field: the field before, else the button the word names, as Back.
  if (focused && BACK.has(sentence)) {
    const before = list[list.indexOf(focused) - 1];
    const button = before ? undefined : registry.allControls().find(control => control.kind === 'button' && live(control) && says(sentence, control));
    return [{ name: 'close', args: { control: focused.id } }, ...(before ? [{ name: 'open', args: { control: before.id } }] : button ? [{ name: 'press', args: { control: button.id } }] : [])];
  }
  // A verb then only the field's name or filler: "clear the name field", "clear it", "удали всё". Any other words are dictation.
  const bare = (verb: RegExp, field: VoiceControl, extra?: Set<string>) => verb.test(sentence) && sentence.replace(verb, '').split(' ').every(word => !word || FILLER.has(word) || extra?.has(word) || namesOf(field).some(name => name.split(' ').includes(word)));
  if (CLEAR_RE.test(sentence)) {
    const field = target(sentence, list, focused);
    if (field && bare(CLEAR_RE, field, EVERYTHING)) return [{ name: 'fill', args: { control: field.id, text: '', clear: true } }];
  }
  // "Open the name field", or only its name.
  const field = target(sentence, list);
  if (field && field !== focused && (bare(OPEN_RE, field) || sentence.split(' ').every(word => FILLER.has(word) || namesOf(field).some(name => name.split(' ').includes(word))))) return [{ name: 'open', args: { control: field.id } }];
  return undefined;
}
