/**
 * TinyASR and TinyLID as plain objects over their WebAssembly module. No DOM and no worker API, so the same code runs in the
 * workers the app uses and in Node, where the speech tests and the accuracy table feed it recorded speech.
 *
 * The module is single-threaded: its helper threads need a cross-origin-isolated page, which an app window does not
 * promise, and one thread already recognises speech many times faster than it is spoken.
 */

export interface Word { text: string; start: number; end: number; /** The word is joined to the one before it, with no space. */ join?: boolean }
export type AsrEvent =
  | { type: 'commit'; words: Word[] }
  | { type: 'replace'; words: Word[] }
  | { type: 'partial'; open: Word[]; tail: Word[] }
  | { type: 'eou'; at: number; p: number };

/** Words as the sentence they make: a space before each unless it is joined to the one before. */
export const wordsText = (words: readonly Word[]) => words.map((word, i) => (i && !word.join ? ' ' : '') + word.text).join('').trim();

/** TinyASR's exports the code calls; the rest of the module is its own. */
interface Exports {
  memory: WebAssembly.Memory;
  tinyasr_alloc(n: number): number; tinyasr_dealloc(p: number, n: number): void; tinyasr_clock(): number;
  tinyasr_load(asr: number, asrLen: number, vad: number, vadLen: number, err: number, errLen: number): number;
  tinyasr_session_new(models: number, lang: number, clock: number, beam: number, lowCpu: number, err: number, errLen: number): number;
  tinyasr_session_push(session: number, pcm: number, n: number): number;
  tinyasr_session_finish(session: number): number;
  tinyasr_session_free(session: number): void;
  tinyasr_free(models: number): void;
  tinylid_alloc(n: number): number; tinylid_dealloc(p: number, n: number): void;
  tinylid_load(p: number, n: number): number;
  tinylid_num_languages(model: number): number; tinylid_language(model: number, i: number): number;
  tinylid_predict(model: number, audio: number, n: number, rate: number, exact: number, out: number): number;
  tinylid_set_vad(model: number, vad: number, len: number): number;
  tinylid_speech(model: number, audio: number, n: number, out: number): bigint;
  tinylid_restrict(model: number, probs: number, langs: number, out: number): number;
}

class Wasm {
  readonly x: Exports;
  /** Seconds of audio pushed so far. The module's clock is this, not the wall clock, so what it hears never depends on how fast the machine is. */
  audioClock = 0;
  constructor(module: WebAssembly.Module) {
    // The module asks only for a clock, in seconds.
    this.x = new WebAssembly.Instance(module, { env: { now: () => this.audioClock } }).exports as unknown as Exports;
  }
  private bytes() { return new Uint8Array(this.x.memory.buffer); }
  /** Copies bytes into the module's memory. Memory can grow on any call, so views are never kept. */
  put(data: Uint8Array): [number, number] { const p = this.x.tinyasr_alloc(data.length); this.bytes().set(data, p); return [p, data.length]; }
  free([p, n]: [number, number]) { this.x.tinyasr_dealloc(p, n); }
  cstr(text: string) { return this.put(new TextEncoder().encode(`${text}\0`)); }
  str(p: number): string | null {
    if (!p) return null;
    const memory = this.bytes();
    let end = p;
    while (memory[end]) end++;
    return new TextDecoder().decode(memory.slice(p, end));
  }
  withPcm<T>(pcm: Float32Array, use: (p: number) => T): T {
    const p = this.x.tinyasr_alloc(pcm.length * 4);
    new Float32Array(this.x.memory.buffer, p, pcm.length).set(pcm);
    try { return use(p); } finally { this.x.tinyasr_dealloc(p, pcm.length * 4); }
  }
  /** Runs a call that reports a failure in an error buffer; returns its result or throws the reason. */
  withError<T>(call: (err: number, len: number) => T | 0, fallback: string): T {
    const len = 512, err = this.x.tinyasr_alloc(len);
    this.bytes()[err] = 0;
    const result = call(err, len);
    const reason = this.str(err);
    this.x.tinyasr_dealloc(err, len);
    if (!result) throw new Error(reason || fallback);
    return result;
  }
}

export type Accuracy = 'light' | 'standard' | 'best';
/** Light is the low-processor mode with a single search; Standard is the default single search; Best searches four candidates. */
const MODES: Record<Accuracy, { beam: number; lowCpu: number }> = { light: { beam: 1, lowCpu: 1 }, standard: { beam: 1, lowCpu: 0 }, best: { beam: 4, lowCpu: 0 } };

export class TinyAsr {
  private readonly models = new Map<string, number>();
  private constructor(private readonly wasm: Wasm, private readonly vad: Uint8Array) {}

  /** `vad` is the unpacked Silero voice detector the recogniser listens through. */
  static create(wasm: ArrayBuffer, vad: ArrayBuffer): TinyAsr {
    return new TinyAsr(new Wasm(new WebAssembly.Module(wasm)), new Uint8Array(vad));
  }

  has(pack: string): boolean { return this.models.has(pack); }

  /** Loads one unpacked language pack. Each pack takes about 120 MB of memory, so only the chosen languages' packs are loaded. */
  load(pack: string, bytes: ArrayBuffer): void {
    if (this.models.has(pack)) return;
    const { wasm } = this;
    const model = wasm.put(new Uint8Array(bytes)), vad = wasm.put(this.vad);
    try {
      this.models.set(pack, wasm.withError(((err: number, len: number) => wasm.x.tinyasr_load(model[0], model[1], vad[0], vad[1], err, len)), `The speech pack ${pack} could not be loaded`));
    } finally { wasm.free(model); wasm.free(vad); }
  }

  /** One recognition in one language. A different language is a new session. */
  session(pack: string, language: string, accuracy: Accuracy = 'standard'): AsrSession {
    const models = this.models.get(pack);
    if (!models) throw new Error(`The speech pack ${pack} is not loaded`);
    const { wasm } = this, mode = MODES[accuracy], lang = wasm.cstr(language);
    try {
      const handle = wasm.withError(((err: number, len: number) => wasm.x.tinyasr_session_new(models, lang[0], wasm.x.tinyasr_clock(), mode.beam, mode.lowCpu, err, len)), `Speech could not be started in ${language}`);
      return new AsrSession(wasm, handle);
    } finally { wasm.free(lang); }
  }
}

export class AsrSession {
  private open = true;
  constructor(private readonly wasm: Wasm, private readonly handle: number) {}

  push(pcm: Float32Array): AsrEvent[] {
    if (!this.open || !pcm.length) return [];
    const { wasm, handle } = this;
    wasm.audioClock += pcm.length / 16000;
    return JSON.parse(wasm.str(wasm.withPcm(pcm, p => wasm.x.tinyasr_session_push(handle, p, pcm.length))) ?? '[]') as AsrEvent[];
  }

  /** Flushes what is still open as final words and ends the session. */
  finish(): AsrEvent[] {
    if (!this.open) return [];
    const events = JSON.parse(this.wasm.str(this.wasm.x.tinyasr_session_finish(this.handle)) ?? '[]') as AsrEvent[];
    this.free();
    return events;
  }

  free(): void { if (this.open) { this.open = false; this.wasm.x.tinyasr_session_free(this.handle); } }
}

/** What TinyLID heard in a clip: how much of it was speech, and the language probabilities when there was enough. */
export interface LidReading {
  speechSeconds: number;
  /** Probabilities of every language TinyLID knows, or null while there was less speech than asked for. */
  raw: Float32Array | null;
  /** The same, limited to the candidate languages: a close language outside the list gives its share to its nearest candidate. */
  restricted: Float32Array | null;
}

export class TinyLid {
  readonly languages: string[] = [];
  private constructor(private readonly wasm: Wasm, private readonly model: number) {
    const count = wasm.x.tinylid_num_languages(model);
    for (let i = 0; i < count; i++) this.languages.push(wasm.str(wasm.x.tinylid_language(model, i)) ?? '');
  }

  /** `vad` is the unpacked Silero voice detector, so only the speech of a clip is heard: not silence, noise or music. */
  static create(wasm: ArrayBuffer, model: ArrayBuffer, vad: ArrayBuffer): TinyLid {
    const module = new Wasm(new WebAssembly.Module(wasm));
    const bytes = new Uint8Array(model), p = module.x.tinylid_alloc(bytes.length);
    new Uint8Array(module.x.memory.buffer).set(bytes, p);
    const handle = module.x.tinylid_load(p, bytes.length);
    module.x.tinylid_dealloc(p, bytes.length);
    if (!handle) throw new Error('The language identification model could not be loaded');
    const detector = new Uint8Array(vad), v = module.x.tinylid_alloc(detector.length);
    new Uint8Array(module.x.memory.buffer).set(detector, v);
    const status = module.x.tinylid_set_vad(handle, v, detector.length);
    module.x.tinylid_dealloc(v, detector.length);
    if (status !== 0) throw new Error('The voice detector could not be loaded for language identification');
    return new TinyLid(module, handle);
  }

  /**
   * Listens to the speech in `pcm` (16 kHz mono). With at least `minSeconds` of speech it reads the language of the first
   * `maxSeconds` of it, among `candidates`; with less it only reports how much speech there was.
   */
  identify(pcm: Float32Array, candidates: readonly string[], minSeconds: number, maxSeconds: number): LidReading {
    const { wasm, model, languages } = this, count = languages.length;
    const audio = wasm.x.tinylid_alloc(pcm.length * 4), speech = wasm.x.tinylid_alloc(pcm.length * 4);
    try {
      new Float32Array(wasm.x.memory.buffer, audio, pcm.length).set(pcm);
      const written = Number(wasm.x.tinylid_speech(model, audio, pcm.length, speech));
      const speechSeconds = Math.max(0, written) / 16000;
      if (written < Math.max(1, minSeconds * 16000)) return { speechSeconds, raw: null, restricted: null };
      const used = Math.min(written, Math.round(maxSeconds * 16000)), out = wasm.x.tinylid_alloc(count * 4), narrowed = wasm.x.tinylid_alloc(count * 4);
      const list = wasm.cstr(candidates.join(','));
      try {
        if (wasm.x.tinylid_predict(model, speech, used, 16000, 0, out) !== 0) return { speechSeconds, raw: null, restricted: null };
        const raw = new Float32Array(wasm.x.memory.buffer, out, count).slice();
        const restricted = wasm.x.tinylid_restrict(model, out, list[0], narrowed) === 0 ? new Float32Array(wasm.x.memory.buffer, narrowed, count).slice() : raw;
        return { speechSeconds, raw, restricted };
      } finally { wasm.free(list); wasm.x.tinylid_dealloc(out, count * 4); wasm.x.tinylid_dealloc(narrowed, count * 4); }
    } finally { wasm.x.tinylid_dealloc(audio, pcm.length * 4); wasm.x.tinylid_dealloc(speech, pcm.length * 4); }
  }
}
