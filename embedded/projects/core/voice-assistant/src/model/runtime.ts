/**
 * The model runtime (transformers.js and ONNX Runtime Web) is fetched when the commands model loads, not installed as npm
 * packages: their deepest files sit 208 and 245 characters below a package folder, which no Windows workspace path can hold.
 * Each file is checked against the SHA-256 of the exact release the app was built and tested with, so a changed or swapped
 * file is refused, never run.
 */
export const RUNTIME_HOST = 'https://cdn.jsdelivr.net/npm/';
/** The commands model: Google's FunctionGemma 270M, converted for ONNX Runtime. */
export const MODEL_ID = 'onnx-community/functiongemma-270m-it-ONNX';

export interface RuntimeFile { path: string; sha256: string }

export const RUNTIME_FILES = {
  transformers: { path: '@huggingface/transformers@4.4.0/dist/transformers.web.min.js', sha256: '7e3daf9b01dc987c4470fb3809d1553601a20c55b1c555dca0640f1dccd42fd1' },
  ort: { path: 'onnxruntime-web@1.31.1/dist/ort.webgpu.bundle.min.mjs', sha256: 'c90275ffcd0e74e8929f527840ce9339399bfd45f11a74887e4b81a893907b70' },
  wasmFactory: { path: 'onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.mjs', sha256: '59cf781530e1a16df2a291d78798e3ec1152467edaec402d6f9599d85047c302' },
  wasm: { path: 'onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.wasm', sha256: 'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec' },
} as const satisfies Record<string, RuntimeFile>;

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');

/** Fetches one runtime file and returns its bytes, or throws when they are not the pinned release. */
export async function fetchVerified(host: string, file: RuntimeFile, fetcher: typeof fetch = fetch): Promise<ArrayBuffer> {
  const response = await fetcher(new URL(file.path, host).href);
  if (!response.ok) throw new Error(`The model runtime file ${file.path} could not be fetched (${response.status})`);
  const bytes = await response.arrayBuffer();
  const actual = hex(await crypto.subtle.digest('SHA-256', bytes));
  if (actual !== file.sha256) throw new Error(`The model runtime file ${file.path} is not the release this app was tested with`);
  return bytes;
}

const blobUrl = (bytes: ArrayBuffer | string, type: string) => URL.createObjectURL(new Blob([bytes], { type }));

/** What the app uses of transformers.js. */
export interface Transformers {
  env: { backends: { onnx: { wasm?: { wasmPaths: unknown } } }; cacheDir?: string; localModelPath?: string; allowLocalModels?: boolean; allowRemoteModels?: boolean; remoteHost?: string; useBrowserCache?: boolean };
  AutoTokenizer: { from_pretrained(id: string): Promise<{
    apply_chat_template(messages: unknown, options: unknown): unknown;
    batch_decode(tokens: unknown, options: unknown): string[];
  }> };
  AutoModelForCausalLM: { from_pretrained(id: string, options: unknown): Promise<{ generate(inputs: unknown): Promise<unknown>; dispose?(): Promise<void> }> };
}

export function configureGemmaEnvironment(env: Transformers['env'], options: { cacheDir?: string; localModelPath?: string; modelHost?: string; useBrowserCache?: boolean }, wasm: { mjs: string; wasm: string }): void {
  if (env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = wasm;
  if (options.cacheDir) env.cacheDir = options.cacheDir;
  if (options.localModelPath) { env.localModelPath = options.localModelPath; env.allowLocalModels = true; env.allowRemoteModels = false; }
  if (options.modelHost) env.remoteHost = options.modelHost;
  if (options.useBrowserCache !== undefined) env.useBrowserCache = options.useBrowserCache;
}

/** Fetches, checks and loads the runtime; its WebAssembly files are handed to it as checked local copies. */
export async function loadRuntime(host = RUNTIME_HOST): Promise<{ transformers: Transformers; wasm: { mjs: string; wasm: string } }> {
  const [library, ort, factory, wasm] = await Promise.all([
    fetchVerified(host, RUNTIME_FILES.transformers), fetchVerified(host, RUNTIME_FILES.ort),
    fetchVerified(host, RUNTIME_FILES.wasmFactory), fetchVerified(host, RUNTIME_FILES.wasm),
  ]);
  const bare = 'from"onnxruntime-web/webgpu"';
  const source = new TextDecoder().decode(library);
  if (!source.includes(bare)) throw new Error('The model runtime does not import ONNX Runtime the way this app expects');
  const ortUrl = blobUrl(ort, 'text/javascript');
  const transformers = await import(/* @vite-ignore */ blobUrl(source.replace(bare, `from"${ortUrl}"`), 'text/javascript')) as Transformers;
  return { transformers, wasm: { mjs: blobUrl(factory, 'text/javascript'), wasm: blobUrl(wasm, 'application/wasm') } };
}
