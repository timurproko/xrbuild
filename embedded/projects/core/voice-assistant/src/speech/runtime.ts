import { TinyAsr, TinyLid, type Accuracy, type AsrEvent, type AsrSession } from './core.ts';
import { packFor } from './assets.ts';
import type { SpeechEngine } from './controller.ts';
import type { SpeechLanguage } from '../types.ts';

/** The one recognition a worker (or a test) holds, started per language and ended at the end of a turn. */
export class AsrRuntime {
  private session: AsrSession | null = null;
  constructor(readonly asr: TinyAsr) {}
  begin(language: SpeechLanguage, accuracy: Accuracy): void {
    this.session?.free();
    this.session = this.asr.session(packFor(language).id, language, accuracy);
  }
  push(pcm: Float32Array): AsrEvent[] { return this.session?.push(pcm) ?? []; }
  finish(): AsrEvent[] { const events = this.session?.finish() ?? []; this.session = null; return events; }
}

export interface SpeechFiles {
  /** The unpacked WebAssembly build. */
  wasm: ArrayBuffer;
  /** The unpacked voice detector and language identification model. */
  vad: ArrayBuffer; lid: ArrayBuffer;
  /** Unpacked packs by id, for the languages that will be spoken. */
  packs: Record<string, ArrayBuffer>;
}

/** The speech engine in this thread, from files already in memory. The worker engine runs the same objects in two workers. */
export function createLocalEngine(files: SpeechFiles): SpeechEngine {
  const asr = new AsrRuntime(TinyAsr.create(files.wasm, files.vad));
  for (const [id, bytes] of Object.entries(files.packs)) asr.asr.load(id, bytes);
  const lid = TinyLid.create(files.wasm, files.lid, files.vad);
  return {
    codes: lid.languages,
    async load() {},
    async begin(language, accuracy) { asr.begin(language, accuracy); },
    async push(pcm) { return asr.push(pcm); },
    async finish() { return asr.finish(); },
    async identify(pcm, candidates, minSeconds, maxSeconds) { return lid.identify(pcm, candidates, minSeconds, maxSeconds); },
  };
}
