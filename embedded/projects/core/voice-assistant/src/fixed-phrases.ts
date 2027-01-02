import type { ControlOption, RawCall, VoiceControl } from './types.ts';
import type { VoiceRegistry } from './registry.ts';
import { normalize } from './validator.ts';
import { RECENT_WORD } from './vocabulary.ts';
import { matchFieldPhrase } from './field-phrases.ts';

/**
 * Common commands matched by rules before the commands model is asked. The model alone understood too few sentences, and a
 * rule is exact and instant. The words that mean "on", "bigger" or "undo" are the same in every app; the names of controls,
 * options and actions come from what the app declared (its labels and aliases), so an app teaches the path by naming things.
 * A sentence the rules do not fully understand returns `undefined` and goes to the model, so the path never guesses.
 */

/** Verb stems in English, Russian, Ukrainian, Polish and German. A stem matches the start of a word. */
const WORDS = {
  on: 'turn on|switch on|enable|add|include|put|want|включ|увімкн|добав|додай|хочу|włącz|dodaj|chcę|schalt|füge|ein',
  off: 'aus|turn off|switch off|disable|remove|hide|выключ|вимкн|убер|прибер|usuń|wyłącz|entferne|blende|без|bez',
  open: 'show|open|покаж|откро|відкр|pokaż|otwórz|zeig|öffne',
  close: 'close|hide|закро|закрий|скро|сховай|zamknij|ukryj|schließ|blende',
  up: 'bigger|larger|more|brighter|higher|больше|більше|выше|вище|ярче|яскрав|większ|jaśniej|größer|heller|höher',
  down: 'smaller|less|dim|darker|lower|меньше|менш|поменьше|ниже|нижче|приглуш|mniejsz|przyciemn|kleiner|dunkler|niedriger',
  max: 'max|максим|maksim',
  undo: 'undo|отмен|скас|cofnij to|rückgängig|mach das rück',
  /** While a window is open: close it without doing anything. Undo closes it too, since opening it was the last thing done. */
  cancel: 'cancel|close|never mind|not now|back|undo|отмен|закр|назад|не надо|не нужно|скас|не треба|відмін|anul|zamkn|wróć|cofnij|nie teraz|abbrech|schließ|schliess|zurück|rückgängig|nicht jetzt',
  /** The word for a step of a numbered row, as the step bar's. */
  step: 'step|шаг|этап|крок|етап|krok|etap|schritt',
  /** Verbs a command may start with, so "поставь количество 10" is a command and not text with a word left over. */
  verb: 'set|make|put|choose|pick|select|change|turn|switch|press|click|tap|go|move|use|give|open|поставь|постав|сдела|выбер|измен|смен|нажм|перейд|установ|дай|откро|зроб|вибер|змін|натисн|відкр|ustaw|zrób|wybierz|zmień|naciśnij|kliknij|przejdź|otwórz|stell|setz|mach|wähl|änder|drück|klick|geh|öffne',
} as const;

/** Number words from two to ten, so "three of them" says 3. "One" is left out: it also means "this one" and, in German, "a bit". */
const NUMBERS: Record<string, string> = {
  two: '2|два|две|дві|dwa|dwie|zwei', three: '3|три|trzy|drei', four: '4|четыре|чотири|cztery|vier',
  five: '5|пять|п\'ять|pięć|fünf', six: '6|шесть|шість|sześć|sechs', seven: '7|семь|сім|siedem|sieben', eight: '8|восемь|вісім|osiem|acht',
  nine: '9|девять|дев\'ять|dziewięć|neun', ten: '10|десять|dziesięć|zehn',
};

/** The place in a row that "the third step" or "step three" says, from one to nine: number words and order words. */
const STEP_NUMBERS: readonly string[] = [
  'one|first|один|одна|перв|перш|jeden|pierwsz|eins|erst',
  'two|second|два|две|дві|втор|друг|dwa|drug|zwei|zweit', 'three|third|три|трет|trzy|trzec|drei|dritt',
  'four|fourth|четыре|чотири|четверт|cztery|czwart|vier|viert', 'five|fifth|пять|п\'ять|пят|п\'ят|pięć|piąt|fünf|fünft',
  'six|sixth|шесть|шість|шест|шост|sześć|szóst|sechs|sechst', 'seven|seventh|семь|сім|седьм|сьом|siedem|siódm|sieben|siebt',
  'eight|eighth|восемь|вісім|восьм|osiem|ósm|acht', 'nine|ninth|девять|дев\'ять|девят|дев\'ят|dziewięć|dziewiąt|neun|neunt',
];

/** A sentence that says no: while a window is open it closes the window, and it never presses the window's guarded control. Whole words. */
const NO_WORDS = new Set(['no', 'not', 'don t', 'dont', 'never', 'нет', 'не', 'ні', 'nie', 'nein', 'nicht', 'kein', 'keine']);

/** Words that carry no meaning of their own in a command: "set the size to 7", "стиль для карточки". */
const GLUE = new Set(['the', 'a', 'an', 'to', 'of', 'it', 'its', 'is', 'on', 'at', 'for', 'number', 'в', 'во', 'на', 'до', 'у', 'к', 'с', 'по', 'для', 'это', 'его', 'ее',
  'номер', 'w', 'na', 'do', 'z', 'ze', 'jej', 'jego', 'numer', 'auf', 'zu', 'zum', 'zur', 'den', 'die', 'das', 'der', 'dem', 'ein', 'eine', 'es', 'nummer']);

/** Where one command ends and the next begins; this runs on the sentence as said, before punctuation is dropped. */
const SPLIT = /,|;| and then | and | then | и | і | i | oraz | und | dann /i;

/** A clause that only says please is no command of its own. */
const POLITE = new Set(['please', 'пожалуйста', 'будь ласка', 'proszę', 'bitte']);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const stemmed = (names: readonly string[]) => {
  const stems = names.map(normalize).filter(Boolean).map(escape);
  return stems.length ? new RegExp(`(^| )(${stems.join('|')})`) : null;
};
const has = (sentence: string, stems: string) => stemmed(stems.split('|'))!.test(sentence);
/**
 * How well a sentence names something: the length of the longest name it holds, or 0. A name of six letters or more also counts
 * inside a word, as German compounds need, and a name of two words also counts written as one ("cardstyle" for "Card style").
 */
function mention(sentence: string, names: readonly string[]): number {
  let best = 0;
  for (const raw of names) {
    const name = normalize(raw), joined = name.replace(/ /g, '');
    if (name.length > best && (stemmed([name])!.test(sentence) || name.length >= 6 && sentence.includes(name) || joined !== name && stemmed([joined])!.test(sentence))) best = name.length;
  }
  return best;
}
const namesOf = (control: VoiceControl) => [control.label, control.id.replace(/-/g, ' '), ...(control.aliases ?? [])];

function numberIn(sentence: string): number | undefined {
  const digits = /(\d+(?:[.,]\d+)?)/.exec(sentence);
  if (digits) return Number(digits[1].replace(',', '.'));
  for (const [english, forms] of Object.entries(NUMBERS)) {
    const [digit, ...words] = forms.split('|');
    if ([english, ...words].some(word => new RegExp(`(^| )${normalize(word)}( |$)`).test(sentence))) return Number(digit);
  }
  return undefined;
}

/** The step a clause names by its number ("шаг номер три", "the third step", "krok 3"), when it says the word for a step. */
function stepNumberIn(clause: string): number | undefined {
  if (!has(clause, WORDS.step)) return undefined;
  const digits = /(^| )(\d)( |$)/.exec(clause);
  if (digits) return Number(digits[2]);
  const index = STEP_NUMBERS.findIndex(words => has(clause, words));
  return index >= 0 ? index + 1 : undefined;
}

/** Latin letters for Cyrillic ones, so "фестиваль" can be compared with "festive". */
const LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', є: 'e', ж: 'zh', з: 'z', и: 'i', і: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', ł: 'l', ß: 'ss',
};
const latin = (word: string) => [...word].map(letter => LATIN[letter] ?? letter).join('');
/** Whether a heard word is near a name: the same first five letters in Latin letters ("фестиваль" and "festive"), or all of a shorter one. */
function near(word: string, name: string): boolean {
  const a = latin(word), b = latin(name);
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  return same >= 5 || same >= 4 && same === Math.min(a.length, b.length);
}

/** The words of a clause that are neither a name of something on screen nor a word commands are made of. */
function unknownWords(clause: string, visible: VoiceControl[]): string[] {
  const stems = [...Object.values(WORDS), ...Object.values(NUMBERS), ...STEP_NUMBERS].flatMap(list => list.split('|'))
    .concat(visible.flatMap(control => [...namesOf(control), ...(control.options ?? []).flatMap(option => [option.value, option.label, ...(option.aliases ?? [])])]))
    .flatMap(name => normalize(name).split(' ')).filter(Boolean);
  const values = visible.filter(control => control.kind === 'choice').flatMap(control => (control.options ?? []).flatMap(option => [option.value, option.label, ...(option.aliases ?? [])])).map(normalize);
  const known = (word: string) => GLUE.has(word) || POLITE.has(word) || /^\d/.test(word) || stems.some(stem => stem.length > 2 ? word.startsWith(stem) : word === stem)
    || word.length >= 4 && values.some(value => near(word, value));
  return clause.split(' ').filter(word => word && !known(word));
}

/**
 * How a sentence is read. `strict` is for a sentence said while a text field takes dictation: it is a command only when it
 * names a control that is not a text field and says little else, so "Мне нравится стиль этой карточки" stays text while
 * "Стиль карточки, фестиваль" changes the card style. Guarded controls and app actions are not read then.
 */
export interface PhraseOptions { strict?: boolean }

interface Reading { registry: VoiceRegistry; window: boolean; strict: boolean; steps: VoiceControl[] }

/** The calls one sentence says, or `undefined` when any part of it is not a command the rules know. */
export function matchFixedPhrase(text: string, registry: VoiceRegistry, options: PhraseOptions = {}): RawCall[] | undefined {
  const window = registry.openWindow();
  const live = (control: VoiceControl) => { const state = control.read(); return state.visible && state.enabled; };
  // While a window is open only its controls are heard, and a sentence that says no or cancel only closes it.
  if (window) {
    const sentence = normalize(text);
    if (sentence && (NO_WORDS.has(sentence) || sentence.split(' ').some(word => NO_WORDS.has(word)) || /(^| )don t( |$)/.test(sentence) || has(sentence, WORDS.cancel))) {
      const dismiss = window.find(control => control.dismiss && live(control)) ?? window.find(control => control.kind === 'dialog');
      if (dismiss) return [dismiss.kind === 'dialog' ? { name: 'close', args: { control: dismiss.id } } : { name: 'press', args: { control: dismiss.id } }];
    }
  }
  const visible = (window ?? registry.allControls()).filter(live).filter(control => !options.strict || control.kind !== 'text' && !control.guarded);
  const reading: Reading = { registry, window: Boolean(window), strict: options.strict === true,
    steps: window ? [] : registry.allControls().filter(control => control.step !== undefined && control.read().visible && !(options.strict && control.guarded)) };
  // Said into a field, the whole sentence is read first, so "Стиль карточки, фестиваль" is one command with its value.
  if (options.strict) {
    const whole = clauseCall(normalize(text), visible, reading);
    if (whole) return [whole];
  }
  const calls: RawCall[] = [];
  for (const part of text.split(SPLIT)) {
    const clause = normalize(part);
    if (!clause || POLITE.has(clause)) continue;
    const fieldCalls = window || options.strict ? undefined : matchFieldPhrase(part, registry);
    if (fieldCalls) { calls.push(...fieldCalls); continue; }
    const call = clauseCall(clause, visible, reading);
    if (!call) return undefined;
    calls.push(call);
  }
  return calls.length ? calls : undefined;
}

/** An option's own value and label must be said as whole words ("z" is not the start of "zrób"); its aliases may be stems. */
const saysOption = (clause: string, option: ControlOption) =>
  [option.value, option.label].some(name => new RegExp(`(^| )${escape(normalize(name))}( |$)`).test(clause)) || mention(clause, option.aliases ?? []) > 0;

function clauseCall(clause: string, visible: VoiceControl[], { registry, window, strict, steps }: Reading): RawCall | undefined {
  if (!clause) return undefined;
  // Said into a field, a command names what it is for and says little else; anything longer is the field's text. One word more
  // is let through only beside a value ("стиль карточки, фестиваль"): a button's name in a sentence ("Назад в детство") is text.
  const spare = strict ? unknownWords(clause, visible).length : 0;
  if (spare > 1) return undefined;
  const bare = spare === 0;
  if (!window && !strict) {
    if (has(clause, WORDS.undo)) return { name: 'undo', args: {} };
    const action = registry.allActions().find(candidate => !candidate.parameters && mention(clause, candidate.aliases ?? []) > 0);
    if (action) return { name: action.id, args: {} };
  }
  // "Шаг номер три", "the third step": the step of that number, also when it cannot be opened yet, so the check says why.
  const number = stepNumberIn(clause);
  const numbered = number !== undefined ? steps.find(control => control.step === number) : undefined;
  if (numbered) return { name: 'press', args: { control: numbered.id } };

  const score = new Map(visible.map(control => [control, mention(clause, namesOf(control))]));
  const named = visible.filter(control => score.get(control)).sort((a, b) => score.get(b)! - score.get(a)!);
  // A button is pressed only when no other control is named: "the next color" is about the color.
  const buttons = named.filter(control => control.kind === 'button'), others = named.filter(control => control.kind !== 'button');
  // Several buttons named: the one the sentence names best, when it names one better than the rest ("back to the gift" over "back").
  if (!others.length && buttons.length && (buttons.length === 1 || score.get(buttons[0])! > score.get(buttons[1])!)) return bare ? { name: 'press', args: { control: buttons[0].id } } : undefined;
  // A step named that cannot be opened now ("открой карточку" before the card is reached): pressed, so the check says why.
  if (!named.length && bare) {
    const [step] = steps.map(control => ({ control, score: mention(clause, namesOf(control)) })).filter(item => item.score).sort((a, b) => b.score - a.score);
    if (step) return { name: 'press', args: { control: step.control.id } };
  }

  const target = others[0];
  // Said into a field, only a named control is a command: a value or "bigger" on its own is text.
  if (strict && !target) return undefined;
  if (target?.kind === 'slider' && target.range) {
    const number = numberIn(clause);
    if (number !== undefined) return { name: 'set_value', args: { control: target.id, value: number } };
    if (has(clause, WORDS.max)) return { name: 'set_value', args: { control: target.id, value: target.range.max } };
    if (has(clause, WORDS.up)) return { name: 'change_value', args: { control: target.id, direction: 'up' } };
    if (has(clause, WORDS.down)) return { name: 'change_value', args: { control: target.id, direction: 'down' } };
    if (strict) return bare ? { name: 'set_value', args: { control: target.id } } : undefined;
  }
  if (target?.kind === 'toggle') {
    if (has(clause, WORDS.off)) return { name: 'switch', args: { control: target.id, state: 'off' } };
    if (has(clause, WORDS.on)) return { name: 'switch', args: { control: target.id, state: 'on' } };
    if (strict) return bare ? { name: 'switch', args: { control: target.id, state: 'toggle' } } : undefined;
  }
  if (target?.kind === 'dialog') {
    if (has(clause, WORDS.close)) return { name: 'close', args: { control: target.id } };
    if (has(clause, WORDS.open)) return { name: 'open', args: { control: target.id } };
  }

  // A value said on its own, or with the choice it belongs to: "make it blue", "no ribbon".
  const choices = visible.filter(control => control.kind === 'choice');
  const offered = choices.flatMap(control => (control.options ?? []).filter(option => saysOption(clause, option)).map(option => ({ control, option })));
  if (offered.length) {
    const own = target?.kind === 'choice' ? offered.find(item => item.control === target) : undefined;
    if (own) return { name: 'choose', args: { control: own.control.id, option: own.option.value } };
    const owners = new Set(offered.map(item => item.control)), values = new Set(offered.map(item => item.option.value));
    if (values.size !== 1) return undefined;
    // Several controls offer the value: the check asks which one, instead of the rules picking.
    return owners.size === 1 ? { name: 'choose', args: { control: offered[0].control.id, option: offered[0].option.value } } : { name: 'choose', args: { option: offered[0].option.value } };
  }
  // A choice named with a word near one of its own values only ("стиль карточки, фестиваль" for Festive). Named with no value
  // it can use, in a field or in a sentence that says nothing else, the check asks which value.
  if (target?.kind === 'choice') {
    const words = clause.split(' ').filter(word => word.length >= 4 && !mention(word, namesOf(target)));
    const close = (target.options ?? []).filter(option => words.some(word => [option.value, option.label, ...(option.aliases ?? [])].some(name => near(word, normalize(name)))));
    if (close.length === 1) return { name: 'choose', args: { control: target.id, option: close[0].value } };
    if (strict) return { name: 'choose', args: { control: target.id } };
  }

  // "Bigger", "a bit more": it is the control the last command changed.
  const recent = registry.recent ? visible.find(control => control.id === registry.recent && control.kind === 'slider') : undefined;
  if (recent && !target && !strict) {
    if (has(clause, WORDS.up)) return { name: 'change_value', args: { control: RECENT_WORD, direction: 'up' } };
    if (has(clause, WORDS.down)) return { name: 'change_value', args: { control: RECENT_WORD, direction: 'down' } };
  }
  return undefined;
}
