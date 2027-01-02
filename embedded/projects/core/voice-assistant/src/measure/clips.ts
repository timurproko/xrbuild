import type { SpeechLanguage } from '../types.ts';
import { CLIP_ORDER } from './measure.ts';
import en from './clips/en-continue.wav?url';
import ru from './clips/ru-continue.wav?url';
import uk from './clips/uk-continue.wav?url';
import pl from './clips/pl-continue.wav?url';
import de from './clips/de-continue.wav?url';

/** One recorded sentence per language, the same command ("Let's continue") said by a neural voice. */
export const CLIP_URLS: Record<SpeechLanguage, string> = { en, ru, uk, pl, de };

/** The samples of a 16 kHz, mono, 16-bit WAV file as floats in -1 to 1. */
export function parseWav(bytes: ArrayBuffer): Float32Array {
  const view = new DataView(bytes);
  if (view.getUint32(0, false) !== 0x52494646 || view.getUint32(8, false) !== 0x57415645) throw new Error('Not a WAV file');
  for (let at = 12; at + 8 <= view.byteLength;) {
    const id = view.getUint32(at, false), size = view.getUint32(at + 4, true);
    if (id === 0x64617461) {
      const count = Math.min(size, view.byteLength - at - 8) >> 1, out = new Float32Array(count);
      for (let i = 0; i < count; i++) out[i] = view.getInt16(at + 8 + i * 2, true) / 32768;
      return out;
    }
    at += 8 + size + (size & 1);
  }
  throw new Error('The WAV file has no audio');
}

export async function loadClips(fetcher: typeof fetch = fetch): Promise<Record<SpeechLanguage, Float32Array>> {
  const out = {} as Record<SpeechLanguage, Float32Array>;
  for (const language of CLIP_ORDER) out[language] = parseWav(await (await fetcher(CLIP_URLS[language])).arrayBuffer());
  return out;
}
