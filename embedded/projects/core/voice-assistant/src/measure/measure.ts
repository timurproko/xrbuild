import type { Microphone, SpeechEvent } from '../speech/controller.ts';
import type { ModelStatus } from '../model/client.ts';
import type { Outcome } from '../assistant.ts';
import type { SpeechLanguage } from '../types.ts';
import { FrameClock, percentile, round } from './stats.ts';

export interface Reading { name: string; value: string | number; unit?: string }

/** The three sentences the wearer is asked to say, in the order they are shown. */
export const SPOKEN_PHRASES = ['Select the teddy bear.', "Let's continue.", 'Go back.'] as const;

/** The languages of the recorded clips, in the order they are measured. */
export const CLIP_ORDER: readonly SpeechLanguage[] = ['en', 'ru', 'uk', 'pl', 'de'];

const RATE = 16000, CHUNK = 1600;
const MODEL_WAIT_MS = 120_000, FRAME_WINDOW_MS = 8000, NO_FRAMES_WAIT_MS = 3000, REPLY_WAIT_MS = 16_000, PHRASE_WAIT_MS = 15_000, RELEASE_WAIT_MS = 90_000;

/**
 * The microphone of the measurement: scripted chunks for the automatic part, so nobody has to answer a permission prompt, and
 * the headset's own microphone for the spoken part.
 */
export class MeasureMicrophone implements Microphone {
  private sink: ((pcm: Float32Array) => void) | null = null;
  private real = false;
  private readonly actual: Microphone;
  constructor(actual: Microphone) { this.actual = actual; }
  get fellBack() { return this.real ? this.actual.fellBack : false; }
  async start(onChunk: (pcm: Float32Array) => void, device?: string): Promise<void> {
    this.sink = onChunk;
    if (this.real) await this.actual.start(onChunk, device);
  }
  stop(): void { this.sink = null; if (this.real) this.actual.stop(); }
  /** Switches to the headset's microphone; the next `start` opens it. */
  useReal(): void { this.real = true; }
  push(pcm: Float32Array): void { if (!this.real) this.sink?.(pcm); }
}

export interface MeasureDeps {
  report(readings: Reading[]): void;
  /** True once the test says the wearer has the headset on. */
  released(): Promise<boolean>;
  loadModel(): Promise<ModelStatus>;
  speech: { load(): Promise<void>; enable(): Promise<void>; disable(): Promise<void>; subscribe(listener: (event: SpeechEvent) => void): () => void };
  assistant: { handle(text: string, source: 'typed' | 'replay' | 'speech'): Promise<Outcome> };
  microphone: MeasureMicrophone;
  clips: Record<SpeechLanguage, Float32Array>;
  frames: FrameClock;
  prompt(text: string | null): void;
  memoryMb(): number | null;
  now(): number;
  sleep(ms: number): Promise<void>;
}

const ran = (outcome: Outcome | null | undefined) => !outcome ? 'nothing'
  : outcome.status === 'ran' ? outcome.descriptions.join('; ') || 'ran'
  : outcome.status === 'declined' ? `declined: ${outcome.reason}` : outcome.status;

/** What `work` answers, or null when it did not end within `limitMs`. */
async function within<T>(deps: MeasureDeps, work: Promise<T>, limitMs: number): Promise<T | null> {
  const none = Symbol('none');
  const winner = await Promise.race([work, deps.sleep(limitMs).then(() => none)]);
  return winner === none ? null : winner as T;
}

/** Reports the frame times of one window, while `during` (if any) keeps the page busy the way the label says. */
async function frames(deps: MeasureDeps, label: string, drawn: boolean, during?: () => Promise<void>): Promise<void> {
  const work = during?.();
  if (!drawn) { await work; return; }
  const times = await deps.frames.sample(FRAME_WINDOW_MS, deps.sleep);
  await work;
  deps.report([{ name: `Frames ${label}`, value: times.length },
    ...times.length ? [{ name: `Frame time ${label} median`, value: round(percentile(times, 0.5)!), unit: 'ms' }, { name: `Frame time ${label} p95`, value: round(percentile(times, 0.95)!), unit: 'ms' }] : []]);
}

/** Feeds a recording to the scripted microphone at the pace of speech and returns the time its last sample was due. */
async function play(deps: MeasureDeps, pcm: Float32Array, lead: number, tail: number): Promise<number> {
  const audio = new Float32Array(Math.round((lead + tail) * RATE) + pcm.length);
  audio.set(pcm, Math.round(lead * RATE));
  const start = deps.now(), clipEnd = start + (Math.round(lead * RATE) + pcm.length) / RATE * 1000;
  for (let at = 0; at < audio.length; at += CHUNK) {
    const wait = start + at / RATE * 1000 - deps.now();
    if (wait > 0) await deps.sleep(wait);
    deps.microphone.push(audio.subarray(at, Math.min(audio.length, at + CHUNK)));
  }
  return clipEnd;
}

type Turn = Extract<SpeechEvent, { type: 'turn' }>['turn'];
/** Starts listening for the next finished sentence; `result(limitMs)` is it and when it came, or null when none came in that long. */
function nextTurn(deps: MeasureDeps) {
  let off = () => {};
  const turn = new Promise<{ turn: Turn; at: number }>(resolve => { off = deps.speech.subscribe(event => { if (event.type === 'turn') resolve({ turn: event.turn, at: deps.now() }); }); });
  return { result: (limitMs: number) => within(deps, turn, limitMs).finally(() => off()) };
}

/**
 * The Quest 2 measurement of the Gift Workshop, in the order the Debug Test reads it: what loading costs, the frame time idle,
 * while listening and while the model reads a sentence, the time from the end of a recorded clip to its result in each
 * language, then the three sentences the wearer says. The automatic part needs nobody in the headset.
 */
export async function measureQuest(deps: MeasureDeps): Promise<void> {
  const { report } = deps;
  const started = deps.now();
  // An unworn Quest can draw nothing: say so at once, skip the frame numbers and still read the rest.
  const drawn = (await deps.frames.sample(NO_FRAMES_WAIT_MS, deps.sleep)).length > 0;
  if (!drawn) report([{ name: 'Frames', value: 'none drawn, frame times skipped' }]);
  // ---- loading ----
  const model = await within(deps, deps.loadModel(), MODEL_WAIT_MS);
  report(model?.state === 'ready'
    ? [{ name: 'Commands model load', value: round(model.loadMs ?? deps.now() - started, 0), unit: 'ms' }, { name: 'Model device', value: model.device === 'webgpu' ? 'WebGPU' : model.device === 'cpu' || model.device === 'wasm' ? 'CPU' : model.device ?? 'unknown' }]
    : [{ name: 'Commands model', value: model ? `failed: ${model.message ?? 'not ready'}` : 'did not load in 120 s' }]);
  const speechStart = deps.now();
  const speech = await within(deps, deps.speech.load().then(() => true, () => false), MODEL_WAIT_MS);
  report([speech ? { name: 'Speech models load', value: round(deps.now() - speechStart, 0), unit: 'ms' } : { name: 'Speech models load', value: 'failed' }]);
  const memory = deps.memoryMb();
  if (memory !== null) report([{ name: 'Page memory after load', value: round(memory, 0), unit: 'MB' }]);

  // ---- frames ----
  await deps.sleep(1000);
  if (!drawn) await deps.sleep(FRAME_WINDOW_MS);
  await frames(deps, 'idle', drawn);
  await deps.speech.enable();
  await frames(deps, 'listening', drawn, async () => { for (let end = deps.now() + FRAME_WINDOW_MS; deps.now() < end;) { deps.microphone.push(new Float32Array(CHUNK)); await deps.sleep(100); } });
  let sentences = 0;
  await frames(deps, 'reading', drawn, async () => { for (let end = deps.now() + FRAME_WINDOW_MS; deps.now() < end;) { await deps.assistant.handle('go back', 'typed'); sentences++; } });
  if (sentences) report([{ name: 'Sentence read', value: round(FRAME_WINDOW_MS / sentences, 0), unit: 'ms' }]);

  // ---- reply times ----
  for (const language of CLIP_ORDER) {
    const next = nextTurn(deps);
    const end = await play(deps, deps.clips[language], 0.5, 2.5);
    const heard = await next.result(REPLY_WAIT_MS);
    report(heard ? [{ name: `Reply time ${language}`, value: round(heard.at - end, 0), unit: 'ms' }, { name: `Heard ${language}`, value: heard.turn.text || 'nothing' }, { name: `Ran ${language}`, value: ran(heard.turn.outcome) }]
      : [{ name: `Reply time ${language}`, value: 'no result' }]);
    await deps.sleep(800);
  }

  // ---- the wearer ----
  await deps.speech.disable();
  report([{ name: 'Automatic part', value: 'done' }]);
  let waiting = true;
  const on = await within(deps, (async () => { while (waiting && !await deps.released()) await deps.sleep(1000); return waiting; })(), RELEASE_WAIT_MS);
  waiting = false;
  if (!on) { report([{ name: 'Spoken part', value: 'not started' }]); return; }
  deps.microphone.useReal();
  await deps.speech.enable();
  for (const [index, phrase] of SPOKEN_PHRASES.entries()) {
    deps.prompt(`Say ${index + 1} of ${SPOKEN_PHRASES.length}: ${phrase}`);
    const heard = await nextTurn(deps).result(PHRASE_WAIT_MS);
    report([{ name: `Phrase ${index + 1}`, value: phrase }, { name: `Phrase ${index + 1} heard`, value: heard?.turn.text || 'nothing heard' }, { name: `Phrase ${index + 1} ran`, value: heard ? ran(heard.turn.outcome) : 'nothing' }]);
  }
  deps.prompt(null);
  await deps.speech.disable();
  report([{ name: 'Spoken part', value: 'done' }]);
}
