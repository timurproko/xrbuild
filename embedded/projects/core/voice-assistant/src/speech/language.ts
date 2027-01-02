import type { SpeechLanguage } from '../types.ts';
import type { LidReading } from './core.ts';

/**
 * When TinyLID is asked during a sentence, and how sure it must be, by the seconds of speech heard in the turn so far. A
 * short window is often unsure or wrong, so the bar is high at first. These are the values TinyASR's own web demo uses.
 */
export const LID_AT: ReadonlyArray<readonly [seconds: number, sure: number]> = [[1, 0.85], [2, 0.75], [5, 0.6], [10, 0.6], [20, 0.6]];
/**
 * Chosen languages so close that TinyLID often names one for a short sentence in the other: it hears Russian "Вернись назад"
 * and "Выключи украшения" as Ukrainian.
 */
const CLOSE: Readonly<Record<string, readonly string[]>> = { ru: ['uk'], uk: ['ru'] };
export const close = (a: string, b: string): boolean => CLOSE[a]?.includes(b) ?? false;
/** A sentence with less speech than this is short: moving it to another language needs the most. */
const SHORT_SPEECH = 2;

/**
 * How much of the two close languages' share each needs: with no earlier sentence in either, and after one in the other
 * (on a short sentence, and on a longer one). TinyLID gives a short Russian sentence to Ukrainian far more often than the
 * reverse: it gives Ukrainian 0.71 to 1.00 of the two for 4 of 21 recorded Russian commands, and Russian at most 0.14
 * for any of 21 Ukrainian ones; on whole sentences read by people it is clear either way. So Russian needs only to
 * lead, and Ukrainian needs a clear lead, more again after a Russian sentence.
 */
const WITHIN: Readonly<Record<string, { first: number; after: readonly [short: number, long: number] }>> = {
  ru: { first: 0.5, after: [0.5, 0.5] },
  uk: { first: 0.75, after: [0.95, 0.85] },
};

/**
 * How sure TinyLID must be, when it names a language for a short sentence, to move the sentence there; 0.85 for the
 * others. It hears short German words as Ukrainian at 0.83 to 0.97 ("Fertig", "Zurück", "Weiter"), while a short
 * Ukrainian sentence reaches 0.98 about half the time: a switch to Ukrainian may take one more sentence, and a German
 * speaker stays German.
 */
const SHORT_MOVE: Readonly<Partial<Record<SpeechLanguage, number>>> = { uk: 0.98 };

/**
 * The language a sentence is recognised in, from TinyLID's verdict on its speech and `from`, the language of the
 * sentences before it, or null while none is known. The earlier language weighs strongly: moving away needs 0.85 of the
 * chosen languages on a short sentence (`SHORT_MOVE` for some) and 0.6 on a longer one, and between close languages what
 * `WITHIN` says. The first sentence goes to the likeliest chosen language.
 */
export function decide(verdict: Verdict, from: SpeechLanguage | null, speechSeconds: number): SpeechLanguage {
  const short = speechSeconds < SHORT_SPEECH, to = verdict.language, shares = verdict.shares;
  const kin = (CLOSE[to] ?? []).find(code => code in shares) as SpeechLanguage | undefined;
  const bar = (language: SpeechLanguage) => short ? SHORT_MOVE[language] ?? 0.85 : 0.6;
  if (kin) {
    // TinyLID is sure of the pair sooner than of either language in it: the pair's share moves a sentence to it.
    const pair = shares[to]! + shares[kin]!, within = pair > 0 ? shares[to]! / pair : 0;
    const need = WITHIN[to]!;
    if (from === kin) return within >= need.after[short ? 0 : 1] ? to : kin;
    if (from === to) return to;
    const pick = within >= need.first ? to : kin;
    return from === null || pair >= bar(to) ? pick : from;
  }
  return from === null || to === from || verdict.p >= bar(to) ? to : from;
}

/**
 * Speech is turned away as in a language that is not chosen only when TinyLID is all but certain of it, on enough speech to
 * tell: at least `OUTSIDE_SPEECH` seconds, one other language at `OUTSIDE_SURE` or more, and the chosen languages together
 * under `OUTSIDE_HELD`. Anything less is recognised in the likeliest chosen language, since a short sentence in a chosen
 * language is often heard as a stranger (Russian as Kyrgyz, Uzbek or Slovak). On the recorded clips, under every choice of
 * the five languages, no sentence in a chosen language reaches it; the nearest was Russian heard as Ukrainian at 0.85.
 */
const OUTSIDE_SPEECH = 2, OUTSIDE_SURE = 0.95, OUTSIDE_HELD = 0.03;

export interface Verdict {
  /** The likeliest of the chosen languages, with its probability among them only. */
  language: SpeechLanguage; p: number;
  /** Each chosen language's probability among them only. */
  shares: Partial<Record<SpeechLanguage, number>>;
  /** The language heard when the speech is in none of the chosen ones, by the bar above. */
  outside?: { code: string; p: number };
}

/** Picks the chosen language TinyLID hears. `restricted` has already given each unlisted close language's share to its nearest listed one. */
export function judge(reading: LidReading, codes: readonly string[], chosen: readonly SpeechLanguage[]): Verdict | null {
  const { raw, restricted, speechSeconds } = reading;
  if (!raw || !restricted) return null;
  let held = 0, shared = 0, best: SpeechLanguage | null = null, bestP = 0, outside: { code: string; p: number } | undefined;
  const shares: Partial<Record<SpeechLanguage, number>> = {};
  codes.forEach((code, i) => {
    if ((chosen as readonly string[]).includes(code)) {
      held += raw[i] ?? 0;
      shared += restricted[i] ?? 0;
      shares[code as SpeechLanguage] = restricted[i] ?? 0;
      if ((restricted[i] ?? 0) > bestP) { best = code as SpeechLanguage; bestP = restricted[i]; }
    } else if (code !== 'other' && code !== 'nospeech' && (!outside || raw[i] > outside.p)) outside = { code, p: raw[i] };
  });
  if (!best) return null;
  for (const code of Object.keys(shares) as SpeechLanguage[]) shares[code] = shared > 0 ? shares[code]! / shared : 0;
  const verdict: Verdict = { language: best, p: shares[best as SpeechLanguage]!, shares };
  if (outside && speechSeconds >= OUTSIDE_SPEECH && held < OUTSIDE_HELD && outside.p >= OUTSIDE_SURE) verdict.outside = outside;
  return verdict;
}

/** What a sentence in none of the chosen languages is answered with, in the person's language: the language heard is never named. */
export const NOT_UNDERSTOOD: Readonly<Record<SpeechLanguage, string>> = {
  en: 'Not understood', ru: 'Не удалось понять', uk: 'Не вдалося зрозуміти', pl: 'Nie udało się zrozumieć', de: 'Nicht verstanden',
};
