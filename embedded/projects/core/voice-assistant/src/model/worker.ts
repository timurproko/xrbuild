/// <reference lib="webworker" />
import { loadGemma, type GemmaOptions } from './gemma.ts';
import wasmFactory from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import wasmBinary from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import type { CommandsModel, ToolDeclaration, VoiceContext } from '../types.ts';

export type WorkerRequest =
  | { type: 'load'; id: number; options: Pick<GemmaOptions, 'device' | 'modelHost' | 'dtype'> }
  | { type: 'infer'; id: number; request: { text: string; context: VoiceContext; tools: ToolDeclaration[] } };
export type WorkerReply =
  | { type: 'progress'; id: number; file?: string; loaded?: number; total?: number; status: string }
  | { type: 'ready'; id: number; device: string; loadMs: number }
  | { type: 'result'; id: number; output: string; ms: number }
  | { type: 'error'; id: number; message: string };

let model: (CommandsModel & { device: string }) | null = null;
const reply = (message: WorkerReply) => (self as unknown as Worker).postMessage(message);

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  try {
    if (message.type === 'load') {
      const started = performance.now();
      // The runtime's WebAssembly files ship with the app, so the model needs no network beyond its own files.
      model = await loadGemma({ ...message.options, wasm: { mjs: new URL(wasmFactory, self.location.href).href, wasm: new URL(wasmBinary, self.location.href).href },
        progress: progress => reply({ type: 'progress', id: message.id, ...progress }) });
      reply({ type: 'ready', id: message.id, device: model.device, loadMs: performance.now() - started });
    } else if (model) {
      const { output, ms } = await model.infer(message.request);
      reply({ type: 'result', id: message.id, output, ms });
    } else reply({ type: 'error', id: message.id, message: 'The commands model is not loaded' });
  } catch (error) {
    reply({ type: 'error', id: message.id, message: error instanceof Error ? error.message : String(error) });
  }
};
