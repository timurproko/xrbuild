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
} as const;

/** Number words from two to ten, so "three of them" says 3. "One" is left out: it also means "this one" and, in German, "a bit". */
const NUMBERS: Record<string, string> = {
  two: '2|два|две|дві|dwa|dwie|zwei', three: '3|три|trzy|drei', four: '4|четыре|чотири|cztery|vier',
  five: '5|пять|п\'ять|pięć|fünf', six: '6|шесть|шість|sześć|sechs', seven: '7|семь|сім|siedem|sieben', eight: '8|восемь|вісім|osiem|acht',
  nine: '9|девять|дев\'ять|dziewięć|neun', ten: '10|десять|dziesięć|zehn',
};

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
/** How well a sentence names something: the length of the longest name it holds, or 0. A name of six letters or more also counts inside a word, as German compounds need. */
function mention(sentence: string, names: readonly string[]): number {
  let best = 0;
  for (const raw of names) {
    const name = normalize(raw);
    if (name.length > best && (stemmed([name])!.test(sentence) || name.length >= 6 && sentence.includes(name))) best = name.length;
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

/** The calls one sentence says, or `undefined` when any part of it is not a command the rules know. */
export function matchFixedPhrase(text: string, registry: VoiceRegistry): RawCall[] | undefined {
  const visible = registry.allControls().filter(control => { const state = control.read(); return state.visible && state.enabled; });
  const calls: RawCall[] = [];
  for (const part of text.split(SPLIT)) {
    const clause = normalize(part);
    if (!clause || POLITE.has(clause)) continue;
    const fieldCalls = matchFieldPhrase(part, registry);
    if (fieldCalls) { calls.push(...fieldCalls); continue; }
    const call = clauseCall(clause, visible, registry);
    if (!call) return undefined;
    calls.push(call);
  }
  return calls.length ? calls : undefined;
}

/** An option's own value and label must be said as whole words ("z" is not the start of "zrób"); its aliases may be stems. */
const saysOption = (clause: string, option: ControlOption) =>
  [option.value, option.label].some(name => new RegExp(`(^| )${escape(normalize(name))}( |$)`).test(clause)) || mention(clause, option.aliases ?? []) > 0;

function clauseCall(clause: string, visible: VoiceControl[], registry: VoiceRegistry): RawCall | undefined {
  if (has(clause, WORDS.undo)) return { name: 'undo', args: {} };
  const action = registry.allActions().find(candidate => !candidate.parameters && mention(clause, candidate.aliases ?? []) > 0);
  if (action) return { name: action.id, args: {} };

  const score = new Map(visible.map(control => [control, mention(clause, namesOf(control))]));
  const named = visible.filter(control => score.get(control)).sort((a, b) => score.get(b)! - score.get(a)!);
  // A button is pressed only when no other control is named: "the next color" is about the color.
  const buttons = named.filter(control => control.kind === 'button'), others = named.filter(control => control.kind !== 'button');
  // Several buttons named: the one the sentence names best, when it names one better than the rest ("back to the gift" over "back").
  if (!others.length && buttons.length && (buttons.length === 1 || score.get(buttons[0])! > score.get(buttons[1])!)) return { name: 'press', args: { control: buttons[0].id } };

  const target = others[0];
  if (target?.kind === 'slider' && target.range) {
    const number = numberIn(clause);
    if (number !== undefined) return { name: 'set_value', args: { control: target.id, value: number } };
    if (has(clause, WORDS.max)) return { name: 'set_value', args: { control: target.id, value: target.range.max } };
    if (has(clause, WORDS.up)) return { name: 'change_value', args: { control: target.id, direction: 'up' } };
    if (has(clause, WORDS.down)) return { name: 'change_value', args: { control: target.id, direction: 'down' } };
  }
  if (target?.kind === 'toggle') {
    if (has(clause, WORDS.off)) return { name: 'switch', args: { control: target.id, state: 'off' } };
    if (has(clause, WORDS.on)) return { name: 'switch', args: { control: target.id, state: 'on' } };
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

  // "Bigger", "a bit more": it is the control the last command changed.
  const recent = registry.recent ? visible.find(control => control.id === registry.recent && control.kind === 'slider') : undefined;
  if (recent && !target) {
    if (has(clause, WORDS.up)) return { name: 'change_value', args: { control: RECENT_WORD, direction: 'up' } };
    if (has(clause, WORDS.down)) return { name: 'change_value', args: { control: RECENT_WORD, direction: 'down' } };
  }
  return undefined;
}
