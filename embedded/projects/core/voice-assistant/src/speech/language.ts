import { SPEECH_LANGUAGE_NAMES, type SpeechLanguage } from '../types.ts';
import type { LidReading } from './core.ts';

/**
 * When TinyLID is asked, and how sure it must be, by the seconds of speech heard in the turn so far. A short window is often
 * unsure or wrong, so the bar is high at first and later checks may still correct an earlier verdict. These are the values
 * TinyASR's own web demo uses.
 */
export const LID_AT: ReadonlyArray<readonly [seconds: number, sure: number]> = [[1, 0.85], [2, 0.75], [5, 0.6], [10, 0.6], [20, 0.6]];
/** A verdict below its bar still moves the language when it is at least this likely: of unsure clips of 0.7 to 2.5 s, the top language was right about half the time above it. */
export const LID_MOVE = 0.4;
/** When the chosen languages together hold less than this of TinyLID's probability, the speech is in another language. */
const OUTSIDE_BELOW = 0.35;
const OUTSIDE_SURE = 0.5;
/** Short speech in an unlisted language is often split among its relatives, none above `OUTSIDE_SURE`; together they are still clear when the chosen languages hold almost nothing. */
const OUTSIDE_TOGETHER = 0.6, OUTSIDE_HELD = 0.2;
/** Languages TinyLID names for short speech in a chosen language it cannot tell from its relatives (Russian is often heard as Kyrgyz): not a different language. */
const CYRILLIC = ['ru', 'uk', 'be', 'bg', 'mk', 'sr', 'ky', 'kk', 'mn', 'tt', 'ba', 'tg', 'cv', 'ce', 'os', 'sah', 'ab', 'mhr'];
const RELATIVES: Readonly<Record<string, readonly string[]>> = {
  ru: CYRILLIC, uk: CYRILLIC, pl: ['cs', 'sk', 'sl', 'hr', 'bs'], de: ['nl', 'lb', 'da', 'sv', 'no'], en: [],
};

export interface Verdict {
  /** The likeliest of the chosen languages, with its probability among them only. */
  language: SpeechLanguage; p: number;
  /** The language heard when it is not one of the chosen ones and TinyLID is fairly sure of it. */
  outside?: { code: string; p: number };
}

/** Picks the chosen language TinyLID hears. `restricted` has already given each unlisted close language's share to its nearest listed one. */
export function judge(reading: LidReading, codes: readonly string[], chosen: readonly SpeechLanguage[]): Verdict | null {
  const { raw, restricted } = reading;
  if (!raw || !restricted) return null;
  const kin = new Set(chosen.flatMap(code => RELATIVES[code] ?? []));
  let held = 0, shared = 0, elsewhere = 0, best: SpeechLanguage | null = null, bestP = 0, outside: { code: string; p: number } | undefined;
  codes.forEach((code, i) => {
    if ((chosen as readonly string[]).includes(code)) {
      held += raw[i] ?? 0;
      shared += restricted[i] ?? 0;
      if ((restricted[i] ?? 0) > bestP) { best = code as SpeechLanguage; bestP = restricted[i]; }
    } else if (code !== 'other' && code !== 'nospeech' && !kin.has(code)) {
      elsewhere += raw[i] ?? 0;
      if (!outside || raw[i] > outside.p) outside = { code, p: raw[i] };
    }
  });
  if (!best) return null;
  const verdict: Verdict = { language: best, p: shared > 0 ? bestP / shared : 0 };
  const top = outside as { code: string; p: number } | undefined;
  if (top && held < OUTSIDE_BELOW && (top.p >= OUTSIDE_SURE || (held < OUTSIDE_HELD && elsewhere >= OUTSIDE_TOGETHER))) verdict.outside = top;
  return verdict;
}

/** The language's name for a caption: the five the app knows, else the browser's own name for the code. */
export function languageName(code: string): string {
  if (code in SPEECH_LANGUAGE_NAMES) return SPEECH_LANGUAGE_NAMES[code as SpeechLanguage];
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code; } catch { return code; }
}
