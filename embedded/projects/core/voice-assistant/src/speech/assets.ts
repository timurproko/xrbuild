import type { RuntimeFile } from '../model/runtime.ts';
import { SPEECH_LANGUAGES, type SpeechLanguage } from '../types.ts';

/**
 * The speech engine's files. TinyASR and TinyLID are Telegram's Apache-2.0 speech recognition and language identification:
 * the WebAssembly builds are the ones its web demo ran at one commit; the models are its published packs. Like the commands
 * model's runtime, every file is checked against the SHA-256 of the exact release the app was built and tested with, so a
 * changed or swapped file is refused, never run. Models are never committed.
 *
 * Every host address names one version: the demo's own page serves whatever was built last, so it would replace these
 * builds without warning and the pinned digests would then refuse every download.
 */
export const SPEECH_RUNTIME_HOST = 'https://cdn.jsdelivr.net/gh/dkaraush/tinyasr@39021c5372df3d311c9968583c60331e03ab097b/web/';
export const SPEECH_MODEL_HOST = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/';

export interface SpeechFile extends RuntimeFile { /** Download size in MB, as the plan states it. */ mb: number }

/** The relaxed-SIMD build is the same engine, faster, where the browser has it. */
export const WASM = {
  plain: { path: 'tinyasr.wasm', sha256: 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7', mb: 0.9 },
  relaxed: { path: 'tinyasr-relaxed.wasm', sha256: '02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d', mb: 0.9 },
} as const satisfies Record<string, SpeechFile>;
export const VAD: SpeechFile = { path: 'models/silero_vad.onnx.gz', sha256: '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13', mb: 1.9 };
export const LID: SpeechFile = { path: 'models/tinylid.bin.gz', sha256: '40237963d6012b31ac8a62a3efe887f0a1a1a07ed6dd99bf0b3e48b739029876', mb: 3.9 };

export interface SpeechPack extends SpeechFile { id: string; languages: readonly SpeechLanguage[] }
/** One pack per language group. TinyASR takes exactly one language per recognition; the pack only has to contain it. */
export const PACKS: readonly SpeechPack[] = [
  { id: 'en-ru-uk', path: 'models/en-ru-uk.tzf.gz', sha256: '5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53', mb: 33.4, languages: ['en', 'ru', 'uk'] },
  { id: 'pl-cs-sk', path: 'models/pl-cs-sk.tzf.gz', sha256: '66ecf9a7b787e9dc77e8b1eb56357e38f309101ea8c531825b34961f8da891fd', mb: 31.8, languages: ['pl'] },
  { id: 'fr-de', path: 'models/fr-de.tzf.gz', sha256: 'bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226', mb: 32.3, languages: ['de'] },
];

export const packFor = (language: SpeechLanguage): SpeechPack => PACKS.find(pack => pack.languages.includes(language))!;

/** The packs the chosen languages need, each once, in a stable order. */
export function packsFor(languages: readonly SpeechLanguage[]): SpeechPack[] {
  return PACKS.filter(pack => languages.some(language => pack.languages.includes(language)));
}

/** The download the Languages setting implies, in MB: the packs, TinyLID and the voice detector. */
export const speechDownloadMb = (languages: readonly SpeechLanguage[] = SPEECH_LANGUAGES) =>
  Math.round((packsFor(languages).reduce((sum, pack) => sum + pack.mb, 0) + LID.mb + VAD.mb) * 10) / 10;

export interface SpeechHosts { runtime?: string; models?: string; fetcher?: typeof fetch }

/** A downloaded file that was stored gzip-compressed is unpacked; anything else is returned as it is. */
export async function gunzip(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return bytes;
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');

/**
 * Fetches one file and returns its bytes, or throws when they are not the pinned release. `onProgress` reports bytes received,
 * so a 33 MB pack can show how far it is.
 */
export async function fetchChecked(host: string, file: SpeechFile, fetcher: typeof fetch = fetch, onProgress?: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  const response = await fetcher(new URL(file.path, host).href);
  if (!response.ok) throw new Error(`The speech file ${file.path} could not be fetched (${response.status})`);
  const total = Number(response.headers.get('content-length')) || Math.round(file.mb * 1e6);
  const parts: Uint8Array[] = [];
  let loaded = 0;
  if (response.body) {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); loaded += value.length; onProgress?.(loaded, total);
    }
  } else parts.push(new Uint8Array(await response.arrayBuffer()));
  const bytes = await new Blob(parts as BlobPart[]).arrayBuffer();
  if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== file.sha256) throw new Error(`The speech file ${file.path} is not the release this app was tested with`);
  return bytes;
}

export const fetchSpeechRuntime = (file: SpeechFile, hosts: SpeechHosts = {}) => fetchChecked(hosts.runtime ?? SPEECH_RUNTIME_HOST, file, hosts.fetcher);
export const fetchSpeechModel = (file: SpeechFile, hosts: SpeechHosts = {}, onProgress?: (loaded: number, total: number) => void) =>
  fetchChecked(hosts.models ?? SPEECH_MODEL_HOST, file, hosts.fetcher, onProgress);

/** The WebAssembly build this browser can run: the relaxed-SIMD one when it validates. */
export async function fetchWasm(hosts: SpeechHosts = {}): Promise<ArrayBuffer> {
  try {
    const relaxed = await fetchSpeechRuntime(WASM.relaxed, hosts);
    if (WebAssembly.validate(relaxed)) return relaxed;
  } catch { /* the plain build below is the same engine */ }
  return fetchSpeechRuntime(WASM.plain, hosts);
}
