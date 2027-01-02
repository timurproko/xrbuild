import type { VoiceAssistant, Outcome } from '../assistant.ts';
import type { SpeechLanguage, VoiceEvent, VoiceSettings } from '../types.ts';
import { wordsText, type Accuracy, type AsrEvent, type LidReading, type Word } from './core.ts';
import { close, decide, judge, languageName, LID_AT, type Verdict } from './language.ts';
import type { MicrophoneFailure } from './capture.ts';

/** One recognition at a time. The controller serialises every call, so an implementation may be a worker or a plain object. */
export interface AsrPort {
  /** Starts a recognition in one language, dropping any that is running. */
  begin(language: SpeechLanguage, accuracy: Accuracy): Promise<void>;
  push(pcm: Float32Array): Promise<AsrEvent[]>;
  /** Flushes the open words as final ones and ends the recognition. */
  finish(): Promise<AsrEvent[]>;
}
export interface LidPort {
  /** The languages TinyLID names, in the order of its probabilities. */
  readonly codes: readonly string[];
  /** Reads the language of the speech in `pcm` among `candidates`, once it holds `minSeconds` of speech; see `TinyLid.identify`. */
  identify(pcm: Float32Array, candidates: readonly string[], minSeconds: number, maxSeconds: number): Promise<LidReading>;
}
export interface SpeechEngine extends AsrPort, LidPort {
  load(languages: readonly SpeechLanguage[], onProgress?: (loaded: number, total: number) => void): Promise<void>;
  dispose?(): void;
}
export interface Microphone {
  start(onChunk: (pcm: Float32Array) => void, device?: string): Promise<void>;
  stop(): void;
  /** True when the chosen microphone was missing and the system default was opened. */
  readonly fellBack?: boolean;
}

export type SpeechState = 'off' | 'loading' | 'listening' | 'hearing' | 'working' | 'waiting' | 'blocked';
export type ResultKind = 'ran' | 'clarify' | 'proposal' | 'declined' | 'undone' | 'refused' | 'error';
export interface Result { kind: ResultKind; text: string; controls?: string[]; candidates?: Array<{ id: string; label: string }>; /** What a proposal would do, one line for each action. */ descriptions?: string[] }

/** Where each turn spent its time. Audio positions are seconds of speech audio from the start of the turn; the others are milliseconds of work. */
export interface Timing {
  audioSeconds: number;
  /** When the first word was recognised, in audio seconds. */
  firstWordAt: number | null;
  /** When the end of the turn was recognised, in audio seconds: the pause after the last word is part of it. */
  endOfTurnAt: number | null;
  asrMs: number; lidMs: number;
  /** From the end of the turn to the action having run. */
  afterEndMs: number;
  commandMs: number;
}

export interface Turn { text: string; language: SpeechLanguage; languageSource: 'detected' | 'fixed' | 'kept'; outcome: Outcome | null; timing: Timing }

export interface SpeechSnapshot {
  state: SpeechState;
  mic: 'closed' | 'open' | MicrophoneFailure;
  /** The chosen microphone is not connected and the system default is in use. */
  micFallback: boolean;
  models: { state: 'idle' | 'loading' | 'ready' | 'failed'; loaded?: number; total?: number; message?: string };
  language: SpeechLanguage | null;
  languageSource: 'detected' | 'fixed' | 'kept' | null;
  /** The words heard so far in this turn, final and not final. */
  partial: string;
  /** The last finished sentence. */
  final: string;
  result: Result | null;
  timing: Timing | null;
}

export type SpeechEvent =
  | { type: 'turn'; turn: Turn }
  | { type: 'refused'; language: string; text: string }
  | { type: 'state'; snapshot: SpeechSnapshot };

const RATE = 16000;
const PRE_ROLL_SECONDS = 1.5;
const SHORT_PRE_ROLL_SECONDS = 0.3;
/**
 * Only the English, Russian and Ukrainian pack has an end-of-turn model (the German and Polish packs report no end), and it
 * may be unsure of a short sentence, so this much audio without a changed word or more speech ends a turn too.
 */
const QUIET_END_SECONDS = 1.6;

interface OpenTurn {
  /** The language the turn is recognised in, and the one it started in: the last language heard, or the fixed one. */
  language: SpeechLanguage; from: SpeechLanguage; source: 'detected' | 'fixed' | 'kept';
  /** The audio kept for a replay, and its length in samples: before anyone speaks only a short lead-in is kept. */
  chunks: Float32Array[]; samples: number;
  /** Samples heard since the turn opened. Every position below counts in these, so dropping the lead-in moves none of them. */
  at: number;
  words: Word[]; open: string;
  /**
   * The words heard so far without punctuation or case. The quiet restarts when the recogniser shows changed words as it
   * hears them, not when its final pass mends words already shown: a second and a half after German "Geh zurück!" it
   * commits "Geh zurück.", and "Noch einmal" may be committed as "Noch einmal einmal".
   */
  said: string;
  /** Some words were recognised. */
  spoken: boolean;
  /**
   * Seconds of speech the voice detector heard in the kept audio, and where it last heard more. A recogniser in another
   * language may write no word for a sentence, so speech is noticed here too.
   */
  speech: number; voicedAt: number;
  /** TinyLID was sure of the language at the bar of the speech heard so far. */
  sure: boolean; stage: number; checkedAt: number;
  refused?: string; refusedText?: string;
  changedAt: number; firstWordAt: number | null; endAt: number | null; asrMs: number; lidMs: number;
}

/**
 * Turns a stream of 16 kHz audio into sentences for the assistant. A turn ends at the recogniser's end-of-turn mark
 * (Continuous) or when the talk button is released (Push to talk). Only a finished sentence reaches the assistant: the words
 * of a turn still in progress are shown but never run, so a word that is corrected a moment later cannot act twice.
 *
 * With several languages the turn starts in the last language heard; TinyLID listens to the speech so far and, once it is sure
 * of another language, the turn is recognised again from its first sample in that language.
 */
export class SpeechController {
  private readonly listeners = new Set<(event: SpeechEvent) => void>();
  private queue: Promise<void> = Promise.resolve();
  private turn: OpenTurn | null = null;
  private last: SpeechLanguage;
  /** A sentence's language was detected since listening started, so `last` is the speaker's and not only a place to start. */
  private known = false;
  private holding = false;
  private running = false;
  private device = 'default';
  private snap: SpeechSnapshot = { state: 'off', mic: 'closed', micFallback: false, models: { state: 'idle' }, language: null, languageSource: null, partial: '', final: '', result: null, timing: null };
  private readonly languages: SpeechLanguage[];
  private readonly stopListening: () => void;
  private loaded: Promise<void> | null = null;

  constructor(private readonly options: { assistant: VoiceAssistant; engine: SpeechEngine; microphone?: Microphone; clock?: () => number }) {
    this.languages = [...options.assistant.settings.languages];
    this.last = this.languages.includes('en') ? 'en' : this.languages[0];
    this.stopListening = options.assistant.subscribe(event => this.onAssistant(event));
  }

  private get settings(): VoiceSettings { return this.options.assistant.settings; }
  private now() { return (this.options.clock ?? (() => performance.now()))(); }
  get snapshot(): SpeechSnapshot { return this.snap; }
  private rms = 0;
  /** How loud the microphone is now, 0 to 1: the waveform of the voice pill. It changes with every chunk, so it is read and never subscribed to. */
  get level(): number { return this.running ? this.rms : 0; }
  subscribe(listener: (event: SpeechEvent) => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }

  private set(patch: Partial<SpeechSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    for (const listener of this.listeners) listener({ type: 'state', snapshot: this.snap });
  }
  private emit(event: SpeechEvent) { for (const listener of this.listeners) listener(event); }

  /** Runs one step after the previous ones, so audio, language checks and the end of a turn never overlap. */
  private enqueue<T>(step: () => Promise<T>): Promise<T> {
    const result = this.queue.then(step);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }
  /** Resolves when every queued step has run. */
  idle(): Promise<void> { return this.queue; }

  // ---- lifecycle -------------------------------------------------------------------------------------------------------

  /** Loads the speech models (once), opens the microphone and starts listening. Never throws: a failure is the snapshot's state. */
  async enable(): Promise<void> {
    if (this.running || !this.settings.voice) return;
    this.running = true;
    this.set({ state: 'loading' });
    try { await this.load(); } catch (error) {
      this.running = false;
      this.set({ state: 'blocked', models: { state: 'failed', message: error instanceof Error ? error.message : String(error) } });
      return;
    }
    if (!this.running) return;
    const { microphone } = this.options;
    if (microphone) {
      this.device = this.settings.microphone;
      try { await microphone.start(pcm => { void this.feed(pcm); }, this.device); } catch (error) {
        this.running = false;
        const reason = (error as { reason?: MicrophoneFailure }).reason ?? 'failed';
        this.set({ state: 'blocked', mic: reason });
        return;
      }
      this.set({ mic: 'open', micFallback: microphone.fellBack ?? false });
    }
    await this.enqueue(async () => {
      if (this.running && this.settings.listening === 'continuous') await this.openTurn();
      this.set({ state: this.settings.listening === 'continuous' ? 'listening' : 'waiting' });
    });
  }

  /** Loads the models without listening, so the first sentence does not wait for them. */
  load(): Promise<void> {
    return this.loaded ??= (async () => {
      this.set({ models: { state: 'loading' } });
      try {
        await this.options.engine.load(this.languages, (loaded, total) => this.set({ models: { state: 'loading', loaded, total } }));
        this.set({ models: { state: 'ready' } });
      } catch (error) {
        this.loaded = null;
        this.set({ models: { state: 'failed', message: error instanceof Error ? error.message : String(error) } });
        throw error;
      }
    })();
  }

  /** Stops listening and closes the microphone. A sentence in progress is dropped. */
  async disable(): Promise<void> {
    this.running = false; this.holding = false;
    this.options.microphone?.stop();
    await this.enqueue(async () => { this.turn = null; });
    this.set({ state: 'off', mic: this.snap.mic === 'open' ? 'closed' : this.snap.mic, partial: '' });
  }

  /** Brings the listening in line with the settings after they changed. */
  async sync(): Promise<void> {
    if (!this.settings.voice) { if (this.running) await this.disable(); this.set({ state: 'off' }); return; }
    // Voice on again in Continuous starts listening, as at the start of the app; a microphone that was refused is not asked again until a press.
    if (!this.running) { if (this.settings.listening === 'continuous' && this.snap.state === 'off') await this.enable(); return; }
    if (this.options.microphone && this.settings.microphone !== this.device && this.snap.mic === 'open') await this.reopenMicrophone();
    await this.enqueue(async () => {
      this.holding = false;
      if (this.settings.listening === 'continuous') { if (!this.turn) await this.openTurn(); this.set({ state: 'listening' }); } else { this.turn = null; this.set({ state: 'waiting', partial: '' }); }
    });
  }

  /** Switches to the microphone chosen in the settings without restarting the app; a sentence in progress is dropped. */
  private async reopenMicrophone(): Promise<void> {
    const { microphone } = this.options;
    if (!microphone) return;
    microphone.stop();
    this.device = this.settings.microphone;
    try { await microphone.start(pcm => { void this.feed(pcm); }, this.device); } catch (error) {
      this.running = false;
      this.set({ state: 'blocked', mic: (error as { reason?: MicrophoneFailure }).reason ?? 'failed' });
      return;
    }
    this.set({ mic: 'open', micFallback: microphone.fellBack ?? false });
  }

  dispose(): void { this.stopListening(); this.running = false; this.options.microphone?.stop(); this.options.engine.dispose?.(); this.listeners.clear(); }

  /**
   * The one control behind the microphone button, the talk key and the controller action. Going down starts listening in
   * Push to talk (opening the microphone the first time) and switches listening on or off in Continuous.
   */
  async press(): Promise<void> {
    const on = this.running;
    if (this.settings.listening === 'continuous') { await (on ? this.disable() : this.enable()); return; }
    if (!on) await this.enable();
    await this.talkStart();
  }
  /** The control went up: ends a sentence held in Push to talk. */
  release(): Promise<void> { return this.settings.listening === 'push' ? this.talkEnd() : Promise.resolve(); }

  // ---- push to talk ----------------------------------------------------------------------------------------------------

  /** The talk button went down: listening starts, with the last third of a second before it so the first word is not lost. */
  talkStart(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.running || this.settings.listening !== 'push' || this.holding) return;
      this.holding = true;
      const earlier = this.turn?.chunks ?? [];
      this.turn = null;
      await this.openTurn();
      for (const chunk of earlier) await this.take(chunk);
      this.set({ state: 'listening', partial: '' });
    });
  }

  /** The talk button went up: the sentence ends here, however the speaker paused. */
  talkEnd(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.holding) return;
      this.holding = false;
      await this.endTurn(this.now());
      this.set({ state: this.running ? 'waiting' : 'off' });
    });
  }

  // ---- audio -----------------------------------------------------------------------------------------------------------

  /** One chunk of 16 kHz mono audio, from the microphone or, in a test, a recording. */
  feed(pcm: Float32Array): Promise<void> {
    let sum = 0;
    for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
    // Speech sits near 0.05 to 0.2 RMS; the square root of a gain of 6 keeps quiet voices visible and loud ones below 1.
    this.rms = pcm.length ? Math.min(1, Math.sqrt(6 * Math.sqrt(sum / pcm.length))) : 0;
    return this.enqueue(async () => {
      if (!this.running) return;
      if (this.settings.listening === 'push' && !this.holding) {
        // Not talking: keep only the moment before the button so a first word said as it goes down is not lost.
        const turn = this.turn ?? (this.turn = this.blank());
        turn.chunks.push(pcm); turn.samples += pcm.length;
        while (turn.samples - turn.chunks[0].length >= SHORT_PRE_ROLL_SECONDS * RATE) turn.samples -= turn.chunks.shift()!.length;
        return;
      }
      if (!this.turn) await this.openTurn();
      await this.take(pcm);
    });
  }

  private blank(): OpenTurn {
    const fixed = this.settings.spoken !== 'auto', language = fixed ? this.settings.spoken as SpeechLanguage : this.last;
    return { language, from: language, source: fixed ? 'fixed' : 'kept', chunks: [], samples: 0, at: 0, words: [], open: '', said: '', spoken: false, speech: 0, voicedAt: 0, sure: fixed, stage: 0, checkedAt: 0, changedAt: 0, firstWordAt: null, endAt: null, asrMs: 0, lidMs: 0 };
  }

  private async openTurn(): Promise<void> {
    const turn = this.turn ?? (this.turn = this.blank());
    await this.options.engine.begin(turn.language, this.settings.accuracy);
    this.set({ language: turn.language, languageSource: turn.source });
  }

  /** Takes the recogniser's events into the turn. A replay re-recognises speech already heard, so it does not restart the quiet. */
  private apply(turn: OpenTurn, events: AsrEvent[], replay = false): boolean {
    // The end of the turn, in the recognition's own seconds; a word that ends after it means the speaker went on.
    let endOfTurn: number | null = null, hearing = false;
    const spokeAfter = (words: readonly Word[]) => { if (endOfTurn !== null && words.some(word => word.end > endOfTurn!)) endOfTurn = null; };
    for (const event of events) {
      if (event.type === 'commit') { turn.words.push(...event.words); turn.open = ''; spokeAfter(event.words); } else if (event.type === 'replace') { turn.words = [...event.words]; turn.open = ''; spokeAfter(event.words); } else if (event.type === 'partial') {
        const words = [...event.open, ...event.tail];
        turn.open = wordsText(words); spokeAfter(words); hearing ||= words.length > 0;
      } else if (event.type === 'eou' && event.p > 0.5) endOfTurn = event.at;
    }
    if (endOfTurn !== null) turn.endAt = turn.at / RATE;
    const heard = [wordsText(turn.words), turn.open].filter(Boolean).join(' ');
    if (heard && turn.firstWordAt === null) turn.firstWordAt = turn.at / RATE;
    if (heard) turn.spoken = true;
    const said = heard.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (said !== turn.said) { if (!replay && (hearing || !turn.said)) turn.changedAt = turn.at; turn.said = said; }
    if (heard !== this.snap.partial) this.set({ partial: heard, state: heard ? 'hearing' : this.snap.state });
    return endOfTurn !== null;
  }

  /** Someone spoke in this turn: the recogniser wrote a word or the voice detector heard speech. From then on every chunk is kept, since a language change replays the turn. */
  private heard(turn: OpenTurn): boolean { return turn.spoken || turn.speech > 0; }

  private async take(pcm: Float32Array): Promise<void> {
    const turn = this.turn!;
    turn.chunks.push(pcm); turn.samples += pcm.length; turn.at += pcm.length;
    // Before anyone speaks only a short lead-in is kept, so a minute of silence is not a minute of audio to replay.
    if (!this.heard(turn)) while (turn.samples - turn.chunks[0].length >= PRE_ROLL_SECONDS * RATE) turn.samples -= turn.chunks.shift()!.length;
    const started = this.now();
    const events = await this.options.engine.push(pcm);
    turn.asrMs += this.now() - started;
    const ended = this.apply(turn, events);
    // A switch replays the turn, and the replay may be where the end of the turn is heard.
    const replayed = !this.holding || this.settings.listening === 'continuous' ? await this.checkLanguage(turn) : false;
    const quiet = this.heard(turn) && turn.at - Math.max(turn.changedAt, turn.voicedAt) >= QUIET_END_SECONDS * RATE;
    if ((ended || replayed || quiet) && this.settings.listening === 'continuous') await this.endTurn(this.now());
  }

  // ---- language --------------------------------------------------------------------------------------------------------

  /** Several languages can be heard: the speech is measured, so another language is noticed or refused. */
  private get measured(): boolean { return this.settings.spoken !== 'auto' || this.languages.length > 1; }

  /**
   * Each half second of new audio, asks the voice detector whether anyone speaks and, as the speech reaches each amount,
   * TinyLID which language it is; a sure verdict re-recognises the turn in that language. Returns true when that replay
   * heard the end of the turn. A move between close languages and a refusal wait for the end of the sentence, when all of
   * its speech is heard.
   */
  private async checkLanguage(turn: OpenTurn): Promise<boolean> {
    if (!this.measured) return false;
    const asking = this.settings.spoken === 'auto' && !turn.sure && turn.stage < LID_AT.length;
    // With the language settled, the recogniser's words show the speech; until it writes one, the voice detector listens.
    if (!asking && turn.spoken) return false;
    // Reading the speech costs a pass over the turn's audio, so it is done each half second of new audio only.
    if (turn.at - turn.checkedAt < RATE / 2) return false;
    turn.checkedAt = turn.at;
    const [seconds, bar] = LID_AT[Math.min(turn.stage, LID_AT.length - 1)];
    const verdict = await this.listen(turn, asking ? seconds : Infinity, seconds);
    if (!verdict || !asking) return false;
    turn.stage++;
    if (verdict.outside || verdict.p < bar) return false;
    const language = decide(verdict, this.known ? turn.from : null, turn.speech);
    if (language === turn.language || close(turn.language, language)) return false;
    turn.sure = true;
    return this.switchTo(turn, language, 'detected');
  }

  /** TinyLID's verdict on the turn so far, or null while there is less than `minSeconds` of speech in it. Notes how much speech the voice detector heard. */
  private async listen(turn: OpenTurn, minSeconds: number, maxSeconds: number): Promise<Verdict | null> {
    const started = this.now();
    // A fixed language is still measured against the others that are on, so another language is noticed.
    const among = this.settings.spoken === 'auto' ? this.languages : [...new Set([this.settings.spoken as SpeechLanguage, ...this.languages])];
    const reading = await this.options.engine.identify(this.join(turn), among, minSeconds, maxSeconds);
    turn.lidMs += this.now() - started;
    if (reading.speechSeconds > turn.speech) { turn.speech = reading.speechSeconds; turn.voicedAt = turn.at; }
    return judge(reading, this.options.engine.codes, among);
  }

  /** Speech that fits none of the chosen languages: the only speech refused for its language. */
  private refuse(turn: OpenTurn, outside: { code: string }) {
    turn.refused = outside.code;
    turn.refusedText = `Heard ${languageName(outside.code)}, which is not turned on`;
  }

  private join(turn: OpenTurn): Float32Array {
    const all = new Float32Array(turn.chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const chunk of turn.chunks) { all.set(chunk, at); at += chunk.length; }
    return all;
  }

  /** Starts the turn's recognition again in `language` over all its audio so far. The wrongly recognised words are dropped. */
  private async switchTo(turn: OpenTurn, language: SpeechLanguage, source: 'detected' | 'kept'): Promise<boolean> {
    turn.source = source;
    if (language === turn.language) { this.set({ language, languageSource: source }); return false; }
    turn.language = language; turn.words = []; turn.open = '';
    await this.options.engine.begin(language, this.settings.accuracy);
    // Applied together, so an end of turn heard early in the replay counts only when no words follow it.
    const events: AsrEvent[] = [];
    for (const chunk of turn.chunks) {
      const started = this.now();
      events.push(...await this.options.engine.push(chunk));
      turn.asrMs += this.now() - started;
    }
    const ended = this.apply(turn, events, true);
    this.set({ language, languageSource: source });
    return ended;
  }

  // ---- the end of a turn -----------------------------------------------------------------------------------------------

  private async endTurn(endedAt: number): Promise<void> {
    const turn = this.turn;
    if (!turn) return;
    this.turn = null;
    this.set({ state: 'working' });
    let text = '';
    try {
      // Words still open are final now.
      const flush = async () => { const t = this.now(); this.apply(turn, await this.options.engine.finish()); turn.asrMs += this.now() - t; };
      // The language of the whole sentence is read while the recogniser finishes: they run in separate workers.
      const [verdict] = await Promise.all([this.settleReading(turn), flush()]);
      if (verdict) await this.settle(turn, verdict, flush);
      text = wordsText(turn.words);
    } catch (error) {
      this.snapResult({ kind: 'error', text: error instanceof Error ? error.message : String(error) });
    }
    if (this.settings.spoken === 'auto' && turn.source === 'detected') { this.last = turn.language; this.known = true; }
    const timing = (outcome: Outcome | null, commandMs: number): Timing => ({
      audioSeconds: turn.at / RATE, firstWordAt: turn.firstWordAt, endOfTurnAt: turn.endAt, asrMs: turn.asrMs, lidMs: turn.lidMs,
      afterEndMs: this.now() - endedAt, commandMs,
    });
    // The next turn is open at once, so words said right after this one are not lost.
    if (this.running && this.settings.listening === 'continuous') await this.openTurn();
    if (turn.refused) {
      this.set({ partial: '', final: text, result: { kind: 'refused', text: turn.refusedText ?? `Heard ${languageName(turn.refused)}` }, timing: timing(null, 0), state: this.idleState() });
      this.emit({ type: 'refused', language: turn.refused, text });
      return;
    }
    if (!text) { this.set({ partial: '', state: this.idleState() }); return; }
    this.set({ partial: '', final: text, language: turn.language, languageSource: turn.source });
    const ran = this.now();
    const outcome = await this.options.assistant.handle(text, 'speech');
    const full = timing(outcome, this.now() - ran);
    this.set({ timing: full, state: this.idleState() });
    this.emit({ type: 'turn', turn: { text, language: turn.language, languageSource: turn.source, outcome, timing: full } });
  }

  /**
   * TinyLID's verdict on all the speech of a finished sentence, or null when none is needed: one language and no choice,
   * or no speech. A verdict during the sentence is never the last word: of 74 Russian sentences read by people, TinyLID
   * hears 26 as Ukrainian on their first second of speech, 11 on their first two seconds and none on the whole sentence.
   */
  private async settleReading(turn: OpenTurn): Promise<Verdict | null> {
    if (!this.measured || !this.heard(turn)) return null;
    return this.listen(turn, 0.3, 20);
  }

  /**
   * Decides the finished sentence's language from the verdict on all its speech. Speech that fits none of the chosen
   * languages is refused; a fixed Spoken language keeps its language. On automatic `decide` picks it, also when a check on
   * its first second had moved it elsewhere.
   */
  private async settle(turn: OpenTurn, verdict: Verdict, flush: () => Promise<void>): Promise<void> {
    if (verdict.outside) { this.refuse(turn, verdict.outside); return; }
    if (this.settings.spoken !== 'auto') return;
    const from = this.known ? turn.from : null, language = decide(verdict, from, turn.speech);
    // Kept: the sentence stays in the earlier language against TinyLID's pick.
    const source = language === from && verdict.language !== from ? 'kept' : 'detected';
    if (language !== turn.language) { await this.switchTo(turn, language, source); await flush(); } else turn.source = source;
  }

  private idleState(): SpeechState { return !this.running ? 'off' : this.settings.listening === 'continuous' ? 'listening' : 'waiting'; }
  private snapResult(result: Result) { this.set({ result }); }

  // ---- what the assistant did ------------------------------------------------------------------------------------------

  private onAssistant(event: VoiceEvent) {
    switch (event.type) {
      case 'ran': this.snapResult({ kind: 'ran', text: event.descriptions.join('; '), controls: event.controls }); break;
      case 'clarify': this.snapResult({ kind: 'clarify', text: event.question, candidates: event.candidates }); break;
      case 'proposal': this.snapResult({ kind: 'proposal', text: `Would ${event.descriptions.join('; ')}. Yes or no?`, descriptions: event.descriptions }); break;
      case 'declined': this.snapResult({ kind: 'declined', text: event.reason }); break;
      case 'undone': this.snapResult({ kind: 'undone', text: event.description }); break;
      case 'error': this.snapResult({ kind: 'error', text: event.message }); break;
    }
  }
}
