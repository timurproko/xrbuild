/// <reference lib="webworker" />
import { TinyAsr, type Accuracy, type AsrEvent } from './core.ts';
import { AsrRuntime } from './runtime.ts';
import { PACKS, VAD, fetchSpeechModel, fetchWasm, gunzip, type SpeechHosts } from './assets.ts';
import type { SpeechLanguage } from '../types.ts';

export type AsrRequest =
  | { type: 'init'; id: number; hosts: SpeechHosts }
  | { type: 'pack'; id: number; pack: string; hosts: SpeechHosts }
  | { type: 'begin'; id: number; language: SpeechLanguage; accuracy: Accuracy }
  | { type: 'push'; id: number; pcm: Float32Array }
  | { type: 'finish'; id: number };
export type AsrReply =
  | { type: 'done'; id: number }
  | { type: 'events'; id: number; events: AsrEvent[] }
  | { type: 'progress'; id: number; loaded: number; total: number }
  | { type: 'error'; id: number; message: string };

let runtime: AsrRuntime | null = null;
const reply = (message: AsrReply) => (self as unknown as Worker).postMessage(message);

self.onmessage = async (event: MessageEvent<AsrRequest>) => {
  const message = event.data;
  try {
    if (message.type === 'init') {
      const [wasm, vad] = await Promise.all([fetchWasm(message.hosts), fetchSpeechModel(VAD, message.hosts).then(gunzip)]);
      runtime = new AsrRuntime(TinyAsr.create(wasm, vad));
      reply({ type: 'done', id: message.id });
    } else if (!runtime) throw new Error('The speech recogniser is not loaded');
    else if (message.type === 'pack') {
      const pack = PACKS.find(candidate => candidate.id === message.pack);
      if (!pack) throw new Error(`Unknown speech pack ${message.pack}`);
      const bytes = await gunzip(await fetchSpeechModel(pack, message.hosts, (loaded, total) => reply({ type: 'progress', id: message.id, loaded, total })));
      runtime.asr.load(pack.id, bytes);
      reply({ type: 'done', id: message.id });
    } else if (message.type === 'begin') { runtime.begin(message.language, message.accuracy); reply({ type: 'done', id: message.id }); }
    else if (message.type === 'push') reply({ type: 'events', id: message.id, events: runtime.push(message.pcm) });
    else reply({ type: 'events', id: message.id, events: runtime.finish() });
  } catch (error) { reply({ type: 'error', id: message.id, message: error instanceof Error ? error.message : String(error) }); }
};
