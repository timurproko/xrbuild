import type { CommandsModel, VoiceSettings } from '../types.ts';
import type { WorkerReply, WorkerRequest } from './worker.ts';
import { voiceAssetHosts } from '../asset-hosts.ts';

export interface ModelStatus { state: 'idle' | 'loading' | 'ready' | 'failed'; device?: string; loadMs?: number; message?: string; loaded?: number; total?: number }

/** The commands model's status as it changes, for a view that shows it. */
export interface ModelStatusSource { readonly status: ModelStatus; subscribe(listener: (status: ModelStatus) => void): () => void }

export interface WorkerModelOptions {
  device: VoiceSettings['device'];
  /** Overrides the managed or packaged model host; public pages use the public host by default. */
  modelHost?: string;
  /** Overrides the managed or packaged runtime host; public pages use the public host by default. */
  runtimeHost?: string;
  /** The weights' precision; the default is the one the device runs best. */
  dtype?: 'q4f16' | 'q4' | 'fp16';
  onStatus?(status: ModelStatus): void;
  /** The worker to talk to; a test passes its own. */
  worker?: Worker;
}

const DEVICES = { gpu: ['webgpu'], cpu: ['wasm'], either: ['webgpu', 'wasm'] } as const;

/**
 * The commands model in a Web Worker, so loading and generating never block a frame. It loads on `load()`, or on the first
 * sentence when the app chose to load on first use. `Either` tries the graphics card and falls back to the processor.
 */
export function createWorkerModel(options: WorkerModelOptions): CommandsModel & ModelStatusSource & { load(): Promise<ModelStatus> } {
  const local = voiceAssetHosts();
  let worker: Worker | null = null, serial = 0, loading: Promise<ModelStatus> | null = null;
  let status: ModelStatus = { state: 'idle' };
  const waiting = new Map<number, { resolve(reply: WorkerReply): void; progress?(reply: WorkerReply): void }>();
  const listeners = new Set<(status: ModelStatus) => void>();
  const set = (next: ModelStatus) => { status = next; options.onStatus?.(next); for (const listener of listeners) listener(next); };
  const spawn = () => {
    if (!worker) {
      worker = options.worker ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<WorkerReply>) => {
        const entry = waiting.get(event.data.id);
        if (!entry) return;
        if (event.data.type === 'progress') { entry.progress?.(event.data); return; }
        waiting.delete(event.data.id);
        entry.resolve(event.data);
      };
      // A worker whose script cannot load, or that dies, answers nothing: each request waiting on it ends as an error.
      worker.onerror = (event: ErrorEvent) => {
        event.preventDefault();
        const message = event.message || 'The commands model worker could not start';
        for (const [id, entry] of waiting) entry.resolve({ type: 'error', id, message });
        waiting.clear();
        worker?.terminate(); worker = null;
      };
    }
    return worker;
  };
  const request = (message: WorkerRequest, progress?: (reply: WorkerReply) => void) => new Promise<WorkerReply>(resolve => {
    waiting.set(message.id, { resolve, progress });
    spawn().postMessage(message);
  });

  const load = () => loading ??= (async () => {
    set({ state: 'loading' });
    let failure = 'No device is available for the commands model';
    // A page with no Web Worker or a worker that cannot start is a failed model, shown as one, not an unhandled rejection.
    try {
      for (const device of DEVICES[options.device]) {
        // Managed run URLs change on each launch; caching them would duplicate the shared model on every run.
        const reply = await request({ type: 'load', id: ++serial, options: { device, modelHost: options.modelHost ?? local?.commands, runtimeHost: options.runtimeHost ?? local?.runtime, dtype: options.dtype, useBrowserCache: local && !options.modelHost ? false : undefined } },
          progress => { if (progress.type === 'progress' && progress.total) set({ state: 'loading', loaded: progress.loaded, total: progress.total }); });
        if (reply.type === 'ready') { set({ state: 'ready', device: reply.device, loadMs: reply.loadMs }); return status; }
        if (reply.type === 'error') failure = reply.message;
      }
    } catch (error) { failure = error instanceof Error ? error.message : String(error); }
    set({ state: 'failed', message: failure });
    return status;
  })();

  return {
    load,
    get status() { return status; },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async infer(input) {
      if ((await load()).state !== 'ready') throw new Error(status.message ?? 'The commands model is not ready');
      const reply = await request({ type: 'infer', id: ++serial, request: input });
      if (reply.type === 'error') throw new Error(reply.message);
      if (reply.type !== 'result') throw new Error('Unexpected reply from the commands model');
      return { output: reply.output, ms: reply.ms };
    },
    dispose() { worker?.terminate(); worker = null; loading = null; set({ state: 'idle' }); },
  };
}
