import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { assertWritablePath } from './project-access.ts';
import { HttpError } from './http.ts';

export interface VoiceFile {
  id: string;
  url: string;
  path: string;
  sha256: string;
  size: number;
  license: string;
  languages?: string[];
}

const languages = ['en', 'ru', 'uk', 'pl', 'de'];

/** Select each shared file and only the speech packs needed by the chosen languages. */
export function selectVoiceFiles(files: readonly VoiceFile[], selected: readonly string[]): VoiceFile[] {
  return files.filter(file => !file.languages || file.languages.some(language => selected.includes(language)));
}

/** Read the catalogue from the installed Voice Assistant library, without importing or starting it. */
export async function voiceFiles(core: string): Promise<VoiceFile[]> {
  const file = path.join(core, 'embedded', 'projects', 'core', 'voice-assistant', 'voice-files.json');
  const data = JSON.parse(await fs.readFile(file, 'utf8')) as { version: number; files: VoiceFile[] };
  if (data.version !== 1 || !Array.isArray(data.files)) throw new Error('Invalid voice file catalogue');
  const ids = new Set<string>(), paths = new Set<string>();
  for (const entry of data.files) {
    if (!entry || !/^[a-z0-9-]+$/.test(entry.id) || ids.has(entry.id) || paths.has(entry.path)
      || !/^(?:[a-zA-Z0-9@._-]+\/)*[a-zA-Z0-9@._-]+$/.test(entry.path) || entry.path.split('/').some(part => part === '.' || part === '..')
      || !/^https:\/\/(?:huggingface\.co|cdn\.jsdelivr\.net|dkaraush\.github\.io)\//.test(entry.url)
      || !/^[a-f0-9]{64}$/.test(entry.sha256) || !Number.isSafeInteger(entry.size) || entry.size <= 0
      || typeof entry.license !== 'string' || !entry.license
      || entry.languages && (!Array.isArray(entry.languages) || entry.languages.some(language => !languages.includes(language)))) {
      throw new Error('Invalid voice file catalogue entry');
    }
    ids.add(entry.id); paths.add(entry.path);
  }
  return data.files;
}

export const voiceStoreRoot = (workspace: string) => path.join(workspace, 'models', 'voice-assistant');

/** Transformers requests the Hugging Face model id and revision before its file name. */
export const voiceServedPath = (file: VoiceFile) => file.path.startsWith('commands/')
  ? `commands-model/onnx-community/functiongemma-270m-it-ONNX/resolve/main/${file.path.slice('commands/'.length)}`
  : file.path;

async function sha256Of(file: string, signal?: AbortSignal): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash, { signal });
  return hash.digest('hex');
}

async function validFile(file: string, entry: VoiceFile, signal?: AbortSignal): Promise<boolean> {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size !== entry.size) return false;
    return await sha256Of(file, signal) === entry.sha256;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

/** Check actual bytes, not a receipt, so changed or damaged files never become run inputs. */
export async function missingVoiceFiles(core: string, workspace: string, files: readonly VoiceFile[]): Promise<VoiceFile[]> {
  const root = voiceStoreRoot(workspace), missing: VoiceFile[] = [];
  for (const entry of files) {
    const target = path.join(root, ...entry.path.split('/'));
    assertWritablePath(core, workspace, target);
    if (!await validFile(target, entry)) missing.push(entry);
  }
  return missing;
}

/** A partial or damaged store names its files; a first download needs only the destination. */
export async function requireVoiceFiles(core: string, workspace: string, files: readonly VoiceFile[], appName: string): Promise<void> {
  const missing = await missingVoiceFiles(core, workspace, files);
  if (!missing.length) return;
  const existing = await Promise.all(missing.map(async file => {
    try { await fs.lstat(path.join(voiceStoreRoot(workspace), ...file.path.split('/'))); return true; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; }
  }));
  const message = `Voice models for ${appName} are not on this PC. Download them in the App card's Models row.`;
  throw new HttpError(409, missing.length === files.length && !existing.some(Boolean) ? message : `Download voice models in the App card's Models row before continuing. Missing or damaged: ${missing.map(file => file.path).join(', ')}`);
}

export interface VoiceDownloadOptions {
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  progress?: (event: { file: string; loaded: number; total: number }) => void;
  /** Milliseconds before each retry of one file; their count bounds the retries. */
  retryDelays?: readonly number[];
  log?: (line: string) => void;
}

/** Large files often lose their connection: retry a few times, each retry continuing from the bytes received. */
export const VOICE_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000, 8000];

/** A download that could not finish: `message` is the diagnostic, `reason` the few words the Models row keeps. */
export class VoiceDownloadError extends Error {
  readonly reason: string;
  constructor(message: string, reason: string, options?: ErrorOptions) { super(message, options); this.reason = reason; }
}

/** The Models row's short reason for a failed download. */
export function voiceFailureReason(error: unknown): string {
  if (error instanceof VoiceDownloadError) return error.reason;
  const line = (error instanceof Error ? error.message : String(error)).split(/\r?\n/)[0]!.trim();
  return (line.length > 120 ? `${line.slice(0, 119)}…` : line) || 'Download failed';
}

type StopKind = 'connection' | 'http' | 'range' | 'size' | 'checksum' | 'disk';

/** Why one request for a file stopped, whether another may follow, and whether the bytes it wrote stay. */
class RequestStop extends Error {
  readonly kind: StopKind; readonly detail: string; readonly retry: boolean; readonly keep: boolean;
  constructor(kind: StopKind, detail: string, retry: boolean, keep: boolean, options?: ErrorOptions) {
    super(detail, options); this.kind = kind; this.detail = detail; this.retry = retry; this.keep = keep;
  }
}

interface KeptPart { version: 1; url: string; size: number; sha256: string; received: number; prefix: string }

const absent = (error: unknown): null => { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; return null; };
const discard = async (part: string, record: string) => { await fs.rm(part, { force: true }); await fs.rm(record, { force: true }); };

/** The bytes an earlier request kept for this exact pinned file; a damaged or outdated partial file is removed and starts again. */
async function keptBytes(part: string, record: string, entry: VoiceFile, signal?: AbortSignal): Promise<number> {
  let kept: Partial<KeptPart> | null = null;
  try { kept = JSON.parse(await fs.readFile(record, 'utf8')) as Partial<KeptPart>; }
  catch (error) { if (!(error instanceof SyntaxError)) absent(error); }
  const stat = kept ? await fs.lstat(part).catch(absent) : null;
  if (kept?.version === 1 && kept.url === entry.url && kept.size === entry.size && kept.sha256 === entry.sha256
    && Number.isSafeInteger(kept.received) && kept.received! > 0 && kept.received! < entry.size
    && stat?.isFile() && stat.nlink === 1 && stat.size === kept.received && await sha256Of(part, signal) === kept.prefix) return kept.received!;
  await discard(part, record);
  return 0;
}

/** Records what a stopped request wrote, so the next request or press continues from it. */
async function keepBytes(part: string, record: string, entry: VoiceFile, signal?: AbortSignal): Promise<number> {
  const stat = await fs.lstat(part).catch(absent);
  if (!stat?.isFile() || stat.size === 0 || stat.size >= entry.size) { await discard(part, record); return 0; }
  const kept: KeptPart = { version: 1, url: entry.url, size: entry.size, sha256: entry.sha256, received: stat.size, prefix: await sha256Of(part, signal) };
  await fs.writeFile(record, JSON.stringify(kept));
  return stat.size;
}

function connectionCause(error: unknown): string {
  const detail = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  const inner = detail instanceof AggregateError ? detail.errors.find(item => item instanceof Error && (item.message || (item as NodeJS.ErrnoException).code)) as NodeJS.ErrnoException | undefined : undefined;
  return detail instanceof Error ? detail.message || (detail as NodeJS.ErrnoException).code || inner?.message || inner?.code || (error instanceof Error && error.message) || 'Unknown error' : String(detail) || 'Unknown error';
}

const CONNECTION_WORDS: readonly (readonly [RegExp, string])[] = [
  [/^(ECONNRESET|ECONNABORTED|EPIPE|UND_ERR_SOCKET)$/, 'The connection was reset'],
  [/^(ETIMEDOUT|UND_ERR_\w*TIMEOUT)$/, 'The connection timed out'],
  [/^(ENOTFOUND|EAI_AGAIN)$/, 'The download host was not found'],
  [/^ECONNREFUSED$/, 'The download host refused the connection'],
  [/^(ENETUNREACH|EHOSTUNREACH|ENETDOWN)$/, 'The network is unreachable'],
];

/** The Models row's words for a lost connection; the job's message keeps the system's own code. */
function connectionWords(stop: RequestStop): string {
  const codes: string[] = [];
  const visit = (item: unknown, depth: number) => {
    if (!(item instanceof Error) || depth > 4) return;
    const code = (item as NodeJS.ErrnoException).code;
    if (typeof code === 'string') codes.push(code);
    codes.push(...item.message.match(/\b(?:E[A-Z_]{3,}|UND_ERR_\w+)\b/g) ?? []);
    if (item instanceof AggregateError) for (const inner of item.errors) visit(inner, depth + 1);
    visit(item.cause, depth + 1);
  };
  visit(stop.cause, 0);
  for (const code of codes) for (const [pattern, words] of CONNECTION_WORDS) if (pattern.test(code)) return words;
  return stop.cause ? 'The connection failed' : 'The connection closed early';
}

/**
 * Requests the rest of a file into its partial file: from `received` when the host answers exactly that range, or
 * from the start when it sends the whole file. Resolves with the bytes the partial file then holds.
 */
async function requestRest(entry: VoiceFile, part: string, received: number, options: VoiceDownloadOptions, report: (loaded: number) => void): Promise<number> {
  const { signal } = options;
  const response = await (options.fetcher ?? fetch)(entry.url, { signal, redirect: 'follow', ...(received ? { headers: { range: `bytes=${received}-` } } : {}) });
  const range = response.headers.get('content-range');
  const answered = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range ?? '');
  const start = response.status === 200 ? 0
    : response.status === 206 && received > 0 && answered && Number(answered[1]) === received && Number(answered[2]) === entry.size - 1 && Number(answered[3]) === entry.size ? received : -1;
  if (start < 0 || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    if (response.status === 206 || response.status === 416) throw new RequestStop('range', `the host answered ${range ?? `HTTP ${response.status}`} for bytes ${received}-`, true, false);
    throw new RequestStop('http', `HTTP ${response.status}`, [408, 425, 429].includes(response.status) || response.status >= 500, true);
  }
  let loaded = start;
  const reader = response.body.getReader();
  const diskStop = (error: unknown) => new RequestStop('disk', (error as NodeJS.ErrnoException).code ?? (error as Error).message, false, false, { cause: error });
  const file = await fs.open(part, start ? 'a' : 'w').catch(async error => { await reader.cancel().catch(() => undefined); throw diskStop(error); });
  try {
    // Each chunk is written before the next is read, so a dropped connection keeps every byte it delivered.
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      signal?.throwIfAborted();
      loaded += chunk.value.length;
      if (loaded > entry.size) throw new RequestStop('size', `${entry.id} exceeds its pinned size`, false, false);
      try { await file.write(chunk.value); }
      catch (error) { throw diskStop(error); }
      report(loaded);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    await file.close();
  }
  if (loaded < entry.size) throw new RequestStop('connection', `the connection closed after ${loaded} of ${entry.size} bytes`, true, true);
  return loaded;
}

/** Downloads one file with a bounded number of retries, each continuing from the bytes kept. */
async function downloadFile(core: string, workspace: string, entry: VoiceFile, target: string, options: VoiceDownloadOptions, report: (loaded: number) => void): Promise<void> {
  const { signal } = options, delays = options.retryDelays ?? VOICE_RETRY_DELAYS_MS, part = `${target}.part`, record = `${part}.json`;
  let received = await keptBytes(part, record, entry, signal);
  for (let attempt = 1; ; attempt++) {
    let stop: RequestStop;
    const from = received;
    try {
      received = await requestRest(entry, part, received, options, report);
      if (await validFile(part, entry, signal)) {
        assertWritablePath(core, workspace, target);
        await fs.rename(part, target);
        await fs.rm(record, { force: true });
        return;
      }
      // Bytes added to a kept partial file may not belong to it; a whole file that does not match would not match again.
      stop = new RequestStop('checksum', `${entry.id} does not match its pinned size and SHA-256`, from > 0, false);
    } catch (error) {
      signal?.throwIfAborted();
      stop = error instanceof RequestStop ? error : new RequestStop('connection', connectionCause(error), true, true, { cause: error });
    }
    received = stop.keep ? await keepBytes(part, record, entry, signal) : (await discard(part, record), 0);
    if (!stop.retry || attempt > delays.length) {
      const tries = attempt > 1 ? ` after ${attempt} tries` : '', count = attempt > 1 ? ` (${attempt} tries)` : '', name = path.posix.basename(entry.path);
      const reason = { connection: connectionWords(stop), http: `The server answered ${stop.detail}`, range: 'The server sent the wrong byte range',
        size: `${name} is larger than its pinned size`, checksum: `${name} did not match its SHA-256`,
        disk: stop.detail === 'ENOSPC' ? `Not enough disk space for ${name}` : `Could not save ${name}` }[stop.kind];
      const advice = ['connection', 'http', 'range'].includes(stop.kind) ? 'Check the connection and press Download again; finished files and received bytes are kept.' : 'Press Download again; finished files are kept.';
      throw new VoiceDownloadError(`Could not download ${entry.path}${tries}: ${stop.detail}. ${advice}`, `${reason}${count}`, { cause: stop.cause ?? stop });
    }
    const delay = delays[attempt - 1]!;
    options.log?.(`Retrying ${entry.path} in ${delay / 1000} s from byte ${received} (try ${attempt + 1} of ${delays.length + 1}): ${stop.detail}`);
    await wait(delay, undefined, { signal });
  }
}

/** Download into partial files, verify them, then publish each complete file atomically. Cancel keeps no partial bytes. */
export async function downloadVoiceFiles(core: string, workspace: string, files: readonly VoiceFile[], options: VoiceDownloadOptions = {}): Promise<void> {
  const root = voiceStoreRoot(workspace), missing = await missingVoiceFiles(core, workspace, files);
  const total = missing.reduce((sum, entry) => sum + entry.size, 0);
  let done = 0;
  for (const entry of missing) {
    options.signal?.throwIfAborted();
    const target = path.join(root, ...entry.path.split('/'));
    for (const file of [target, `${target}.part`, `${target}.part.json`]) assertWritablePath(core, workspace, file);
    await fs.mkdir(path.dirname(target), { recursive: true });
    try {
      await downloadFile(core, workspace, entry, target, options, loaded => options.progress?.({ file: entry.id, loaded: done + loaded, total }));
    } catch (error) {
      if (options.signal?.aborted) await discard(`${target}.part`, `${target}.part.json`);
      throw error;
    }
    done += entry.size;
  }
}
