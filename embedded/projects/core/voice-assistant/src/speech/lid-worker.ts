/// <reference lib="webworker" />
import { TinyLid, type LidReading } from './core.ts';
import { LID, VAD, fetchSpeechModel, fetchWasm, gunzip, type SpeechHosts } from './assets.ts';

export type LidRequest =
  | { type: 'init'; id: number; hosts: SpeechHosts }
  | { type: 'identify'; id: number; pcm: Float32Array; candidates: string[]; minSeconds: number; maxSeconds: number };
export type LidReply =
  | { type: 'ready'; id: number; codes: string[] }
  | { type: 'reading'; id: number; reading: LidReading }
  | { type: 'error'; id: number; message: string };

let lid: TinyLid | null = null;
const reply = (message: LidReply) => (self as unknown as Worker).postMessage(message);

self.onmessage = async (event: MessageEvent<LidRequest>) => {
  const message = event.data;
  try {
    if (message.type === 'init') {
      const [wasm, model, vad] = await Promise.all([fetchWasm(message.hosts), fetchSpeechModel(LID, message.hosts).then(gunzip), fetchSpeechModel(VAD, message.hosts).then(gunzip)]);
      lid = TinyLid.create(wasm, model, vad);
      reply({ type: 'ready', id: message.id, codes: lid.languages });
    } else if (!lid) throw new Error('Language identification is not loaded');
    else reply({ type: 'reading', id: message.id, reading: lid.identify(message.pcm, message.candidates, message.minSeconds, message.maxSeconds) });
  } catch (error) { reply({ type: 'error', id: message.id, message: error instanceof Error ? error.message : String(error) }); }
};
