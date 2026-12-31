import type { CommandsModel, VoiceContext, ToolDeclaration } from '../types.ts';
import { SYSTEM_PROMPT } from '../assistant.ts';

/** The commands model: Google's FunctionGemma 270M, converted for ONNX Runtime. */
export const MODEL_ID = 'onnx-community/functiongemma-270m-it-ONNX';

export interface GemmaOptions {
  /** Every device runs the half-precision weights (570 MB): the 4-bit files (446 and 821 MB) answer with garbage calls. */
  device: 'webgpu' | 'wasm' | 'cpu' | 'dml';
  dtype?: 'q4f16' | 'q4' | 'fp16';
  progress?(event: { file?: string; loaded?: number; total?: number; status: string }): void;
  /** Where the ONNX Runtime WebAssembly files are served from; without it the library fetches them from a public CDN. */
  wasm?: { mjs: string; wasm: string };
  cacheDir?: string;
  /** A folder (or URL prefix) holding `onnx-community/functiongemma-270m-it-ONNX/`; without it the files come from the public model host. */
  localModelPath?: string;
  /** A server holding the model files under `<model id>/resolve/main/`; a test or a mirror uses it in place of the public model host. */
  modelHost?: string;
  maxNewTokens?: number;
}

const DEVICE_DTYPE = { webgpu: 'fp16', wasm: 'fp16', cpu: 'fp16', dml: 'fp16' } as const;

/** Loads the model in this thread (a worker, or Node for the accuracy run) and answers sentences. */
export async function loadGemma(options: GemmaOptions): Promise<CommandsModel & { device: string }> {
  const transformers = await import('@huggingface/transformers');
  const { env, AutoTokenizer, AutoModelForCausalLM } = transformers;
  if (options.wasm && env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = options.wasm;
  if (options.cacheDir) env.cacheDir = options.cacheDir;
  if (options.localModelPath) { env.localModelPath = options.localModelPath; env.allowLocalModels = true; env.allowRemoteModels = false; }
  if (options.modelHost) env.remoteHost = options.modelHost;
  const dtype = options.dtype ?? DEVICE_DTYPE[options.device];
  const tokenizer = await AutoTokenizer.from_pretrained(MODEL_ID);
  const model = await AutoModelForCausalLM.from_pretrained(MODEL_ID, { dtype, device: options.device, progress_callback: options.progress });
  return {
    device: options.device,
    async infer({ text, tools }: { text: string; context: VoiceContext; tools: ToolDeclaration[] }) {
      const messages = [{ role: 'developer', content: SYSTEM_PROMPT }, { role: 'user', content: text }];
      const inputs = tokenizer.apply_chat_template(messages, { tools, add_generation_prompt: true, return_dict: true, tokenize: true }) as { input_ids: { dims: number[] } };
      const started = performance.now();
      const generated = await model.generate({ ...inputs, max_new_tokens: options.maxNewTokens ?? 160, do_sample: false });
      const ms = performance.now() - started;
      const promptLength = inputs.input_ids.dims[1];
      const output = tokenizer.batch_decode((generated as { slice(...args: unknown[]): unknown }).slice(null, [promptLength, null]), { skip_special_tokens: false })[0];
      return { output, ms };
    },
    dispose() { void (model as { dispose?(): Promise<void> }).dispose?.(); },
  };
}
