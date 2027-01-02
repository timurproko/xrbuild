import type { RawCall } from './types.ts';
import type { VoiceRegistry } from './registry.ts';
import { normalize } from './validator.ts';
import { focusedOf, matchFieldPhrase } from './field-phrases.ts';
import { matchFixedPhrase } from './fixed-phrases.ts';

/**
 * A sentence said while a text field takes dictation is either a command or the field's text. A sentence that is only a
 * command acts: next or back, undo, delete the last word or sentence, clear the field, go to another field, or name another
 * control on the step ("Стиль карточки, фестиваль"). The same words inside a longer sentence are text ("Дальше будет лучше"),
 * and "напиши дальше" writes a command word on purpose. English, Russian, Ukrainian, Polish and German.
 */
export type DictationReading = { calls: RawCall[]; /** The field is left at once, also when what follows waits for an answer. */ leave?: boolean } | { write: string } | { decline: string };

/** Take back the last thing done in the field, whole sentence only. */
const UNDO = new Set(['undo', 'undo that', 'отмени', 'отменить', 'отмена', 'отмени это', 'скасуй', 'скасувати', 'відміни', 'cofnij', 'cofnij to', 'rückgängig', 'mach das rückgängig',
  'mach rückgängig'].map(normalize));
const DELETE = /^(delete|remove|erase|удали|удалить|сотри|стереть|убери|видали|видалити|зітри|прибери|usun|skasuj|wymaz|losch|entfern)\p{L}*$/u;
const LAST = /^(the|a|one|my|last|это|последн\p{L}*|одно|останн\p{L}*|одне|ostatni\p{L}*|jedno|das|den|die|der|letzt\p{L}*|ein|eins)$/u;
const COUNT: Record<string, number> = Object.fromEntries([
  ['2', 'two', 'два', 'две', 'дві', 'dwa', 'dwie', 'zwei'], ['3', 'three', 'три', 'trzy', 'drei'], ['4', 'four', 'четыре', 'чотири', 'cztery', 'vier'], ['5', 'five', 'пять', 'pięć', 'fünf'],
].flatMap(([digit, ...words]) => [digit, ...words].map(word => [normalize(word), Number(digit)])));
const WORD = /^(word|words|слово|слова|слов|słowo|słowa|słow|wort|worter)$/u;
const SENTENCE = /^(sentence|sentences|предложение|предложения|речення|zdanie|zdania|satz|satze)$/u;
/** "Write", then the words to write even when they are a command: "напиши дальше". */
const WRITE = /^\s*(?:write|type|напиши|напишите|пиши|запиши|впиши|napisz|wpisz|zapisz|schreib|schreibe)(?:\s+(?:the word|слово|słowo|das wort))?[\s,:]+(.+)$/isu;

/** "Delete the last word", "удали два слова", "usuń ostatnie zdanie": how many words or sentences to take off the end. */
function deletion(sentence: string): { unit: 'word' | 'sentence'; count: number } | undefined {
  const words = normalize(sentence).split(' ');
  if (words.length < 2 || !DELETE.test(words[0])) return undefined;
  const noun = words[words.length - 1], unit = WORD.test(noun) ? 'word' : SENTENCE.test(noun) ? 'sentence' : undefined;
  if (!unit) return undefined;
  let count = 1;
  for (const word of words.slice(1, -1)) {
    if (COUNT[word]) count = COUNT[word];
    else if (!LAST.test(word)) return undefined;
  }
  return { unit, count };
}

/** The text with its last whole words or sentences taken off, and no space left at the end. */
export function withoutLast(text: string, unit: 'word' | 'sentence', count: number): string {
  let rest = text.trimEnd();
  for (let i = 0; i < count && rest; i++) {
    if (unit === 'word') rest = rest.replace(/\s*\S+$/u, '');
    else { const kept = /^(.*[.!?…])\s+\S.*$/su.exec(rest); rest = kept ? kept[1] : ''; }
  }
  return rest.trimEnd();
}

/** What a sentence said into the focused field does. `Done` is read before, by the assistant. */
export function readDictation(sentence: string, registry: VoiceRegistry): DictationReading {
  const field = focusedOf(registry);
  if (!field) return { write: sentence };
  const command = (text: string) => UNDO.has(normalize(text)) || deletion(text) || matchFieldPhrase(text, registry) || matchFixedPhrase(text, registry, { strict: true });
  // "Напиши дальше" writes "дальше"; "Напиши маме" is text as it was said.
  const write = WRITE.exec(sentence);
  if (write && command(write[1])) return { write: write[1].trim() };
  if (UNDO.has(normalize(sentence))) return { calls: [{ name: 'undo', args: {} }] };
  const cut = deletion(sentence);
  if (cut) {
    const held = String(field.read().value ?? '');
    if (!held.trim()) return { decline: `${field.label} is empty` };
    const rest = withoutLast(held, cut.unit, cut.count);
    return { calls: [{ name: 'fill', args: rest ? { control: field.id, text: rest } : { control: field.id, text: '', clear: true } }] };
  }
  const fieldCalls = matchFieldPhrase(sentence, registry);
  if (fieldCalls) return { calls: fieldCalls };
  // A sentence that names another control on the step leaves the field and acts on that control.
  const other = matchFixedPhrase(sentence, registry, { strict: true });
  if (other) return { calls: other, leave: true };
  return { write: sentence };
}
