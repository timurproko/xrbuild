import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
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

async function validFile(file: string, entry: VoiceFile): Promise<boolean> {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size !== entry.size) return false;
    const hash = createHash('sha256');
    await pipeline(createReadStream(file), hash);
    return hash.digest('hex') === entry.sha256;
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
}

/** Download into private temporary files, verify them, then publish each complete file atomically. */
export async function downloadVoiceFiles(core: string, workspace: string, files: readonly VoiceFile[], options: VoiceDownloadOptions = {}): Promise<void> {
  const root = voiceStoreRoot(workspace), missing = await missingVoiceFiles(core, workspace, files);
  const total = missing.reduce((sum, entry) => sum + entry.size, 0);
  let done = 0;
  for (const entry of missing) {
    options.signal?.throwIfAborted();
    const target = path.join(root, ...entry.path.split('/'));
    const part = `${target}.part-${randomBytes(8).toString('hex')}`;
    assertWritablePath(core, workspace, target); assertWritablePath(core, workspace, part);
    await fs.mkdir(path.dirname(target), { recursive: true });
    try {
      try {
        const response = await (options.fetcher ?? fetch)(entry.url, { signal: options.signal, redirect: 'follow' });
        if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
        let loaded = 0;
        await pipeline(Readable.fromWeb(response.body as import('node:stream/web').ReadableStream), new Transform({ transform(chunk: Buffer, _encoding, callback) {
          loaded += chunk.length;
          if (loaded > entry.size) return callback(new Error(`${entry.id} exceeds its pinned size`));
          options.progress?.({ file: entry.id, loaded: done + loaded, total });
          callback(null, chunk);
        } }), createWriteStream(part, { flags: 'wx' }), { signal: options.signal });
      } catch (error) {
        options.signal?.throwIfAborted();
        const detail = error instanceof Error && error.cause instanceof Error ? error.cause : error;
        const inner = detail instanceof AggregateError ? detail.errors.find(item => item instanceof Error && (item.message || (item as NodeJS.ErrnoException).code)) as NodeJS.ErrnoException | undefined : undefined;
        const cause = detail instanceof Error ? detail.message || (detail as NodeJS.ErrnoException).code || inner?.message || inner?.code || (error instanceof Error && error.message) || 'Unknown error' : String(detail) || 'Unknown error';
        throw new Error(`Could not download ${entry.path}: ${cause}. Check the connection and press Download again; finished files are kept.`, { cause: error });
      }
      if (!await validFile(part, entry)) throw new Error(`${entry.id} does not match its pinned size and SHA-256`);
      assertWritablePath(core, workspace, target);
      await fs.rename(part, target);
      done += entry.size;
    } finally {
      await fs.rm(part, { force: true });
    }
  }
}
