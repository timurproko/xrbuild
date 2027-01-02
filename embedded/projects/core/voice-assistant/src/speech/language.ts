import { SPEECH_LANGUAGE_NAMES, type SpeechLanguage } from '../types.ts';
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
 * How sure TinyLID must be, on all the speech of a finished sentence, to move it away from the language of the sentences
 * before it. The language the speaker has been using weighs strongly: a short sentence needs more, and a move between
 * close languages more again. Below the bar the sentence stays in that language.
 */
export function moveBar(speechSeconds: number, from: string, to: string): number {
  const short = speechSeconds < SHORT_SPEECH;
  return close(from, to) ? (short ? 0.95 : 0.85) : (short ? 0.85 : 0.6);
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
  /** The language heard when the speech is in none of the chosen ones, by the bar above. */
  outside?: { code: string; p: number };
}

/** Picks the chosen language TinyLID hears. `restricted` has already given each unlisted close language's share to its nearest listed one. */
export function judge(reading: LidReading, codes: readonly string[], chosen: readonly SpeechLanguage[]): Verdict | null {
  const { raw, restricted, speechSeconds } = reading;
  if (!raw || !restricted) return null;
  let held = 0, shared = 0, best: SpeechLanguage | null = null, bestP = 0, outside: { code: string; p: number } | undefined;
  codes.forEach((code, i) => {
    if ((chosen as readonly string[]).includes(code)) {
      held += raw[i] ?? 0;
      shared += restricted[i] ?? 0;
      if ((restricted[i] ?? 0) > bestP) { best = code as SpeechLanguage; bestP = restricted[i]; }
    } else if (code !== 'other' && code !== 'nospeech' && (!outside || raw[i] > outside.p)) outside = { code, p: raw[i] };
  });
  if (!best) return null;
  const verdict: Verdict = { language: best, p: shared > 0 ? bestP / shared : 0 };
  if (outside && speechSeconds >= OUTSIDE_SPEECH && held < OUTSIDE_HELD && outside.p >= OUTSIDE_SURE) verdict.outside = outside;
  return verdict;
}

/** The language's name for a caption: the five the app knows, else the browser's own name for the code. */
export function languageName(code: string): string {
  if (code in SPEECH_LANGUAGE_NAMES) return SPEECH_LANGUAGE_NAMES[code as SpeechLanguage];
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code; } catch { return code; }
}
