import type { SpeechLanguage } from '../types.ts';
import type { AsrEvent } from './core.ts';
import { LID, VAD, packsFor } from './assets.ts';
import type { SpeechEngine } from './controller.ts';
import type { AsrReply, AsrRequest } from './asr-worker.ts';
import type { LidReply, LidRequest } from './lid-worker.ts';
import { voiceAssetHosts } from '../asset-hosts.ts';

export interface WorkerEngineOptions {
  /** Servers holding the WebAssembly build and the model files; without them the public hosts. A test serves its own. */
  hosts?: { runtime?: string; models?: string };
  /** The workers to talk to; a test passes its own. */
  workers?: { asr: Worker; lid: Worker };
}

/** Sends a request to a worker and resolves with its reply; progress replies go to `onProgress`. */
function rpc<Req extends { id: number }, Rep extends { id: number; type: string }>(worker: Worker) {
  let serial = 0;
  const waiting = new Map<number, { resolve(reply: Rep): void; reject(error: Error): void; onProgress?(reply: Rep): void }>();
  worker.onmessage = (event: MessageEvent<Rep>) => {
    const entry = waiting.get(event.data.id);
    if (!entry) return;
    if (event.data.type === 'progress') { entry.onProgress?.(event.data); return; }
    waiting.delete(event.data.id);
    if (event.data.type === 'error') entry.reject(new Error((event.data as unknown as { message: string }).message)); else entry.resolve(event.data);
  };
  worker.onerror = event => { const error = new Error(event.message || 'The speech worker failed'); for (const entry of waiting.values()) entry.reject(error); waiting.clear(); };
  return (message: Omit<Req, 'id'>, transfer: Transferable[] = [], onProgress?: (reply: Rep) => void) =>
    new Promise<Rep>((resolve, reject) => {
      const id = ++serial;
      waiting.set(id, { resolve, reject, onProgress });
      worker.postMessage({ ...message, id }, transfer);
    });
}

/**
 * TinyASR and TinyLID each in a Web Worker of their own, so recognition, language identification and the page's drawing never
 * wait for one another. Audio is copied to each worker, since the controller keeps its own for a replay.
 */
export function createWorkerEngine(options: WorkerEngineOptions = {}): SpeechEngine {
  const local = voiceAssetHosts();
  const hosts = { runtime: options.hosts?.runtime ?? local?.speechRuntime, models: options.hosts?.models ?? local?.speechModels };
  const asrWorker = options.workers?.asr ?? new Worker(new URL('./asr-worker.ts', import.meta.url), { type: 'module' });
  const lidWorker = options.workers?.lid ?? new Worker(new URL('./lid-worker.ts', import.meta.url), { type: 'module' });
  const asr = rpc<AsrRequest, AsrReply>(asrWorker), lid = rpc<LidRequest, LidReply>(lidWorker);
  let codes: string[] = [];
  return {
    get codes() { return codes; },
    async load(languages: readonly SpeechLanguage[], onProgress) {
      const packs = packsFor(languages);
      const total = packs.reduce((sum, pack) => sum + pack.mb, 0) * 1e6 + (LID.mb + VAD.mb) * 1e6;
      const done = new Map<string, number>();
      const report = (key: string, loaded: number) => { done.set(key, loaded); onProgress?.([...done.values()].reduce((a, b) => a + b, 0), total); };
      const ready = lid({ type: 'init', hosts }).then(reply => { if (reply.type === 'ready') codes = reply.codes; });
      await asr({ type: 'init', hosts });
      for (const pack of packs) await asr({ type: 'pack', pack: pack.id, hosts }, [], reply => { if (reply.type === 'progress') report(pack.id, reply.loaded); });
      await ready;
    },
    async begin(language, accuracy) { await asr({ type: 'begin', language, accuracy }); },
    async push(pcm) { return eventsOf(await asr({ type: 'push', pcm })); },
    async finish() { return eventsOf(await asr({ type: 'finish' })); },
    async identify(pcm, candidates, minSeconds, maxSeconds) {
      const reply = await lid({ type: 'identify', pcm, candidates: [...candidates], minSeconds, maxSeconds });
      if (reply.type !== 'reading') throw new Error('Unexpected reply from language identification');
      return reply.reading;
    },
    dispose() { asrWorker.terminate(); lidWorker.terminate(); },
  };
}

const eventsOf = (reply: AsrReply): AsrEvent[] => reply.type === 'events' ? reply.events : [];
