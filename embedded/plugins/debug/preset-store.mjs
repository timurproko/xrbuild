// The workspace preset store: config/plugins/debug/presets.json, read with validation and written atomically
// (staged file, flush, rename) behind a revision check, so an interrupted save leaves the previous file readable
// and two browsers cannot overwrite each other unnoticed.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { defaultPresets, resetPresets, validatePresets } from './browser/presets.mjs';

export const PRESETS_FILE = 'presets.json';
const MAX_BYTES = 64 * 1024;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

export class PresetStoreError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/**
 * dir: the plugin's user configuration folder. fileSystem: replaceable for tests (rename, open).
 */
export function createPresetStore(dir, fileSystem = fs) {
  const file = path.join(dir, PRESETS_FILE);
  let queue = Promise.resolve();
  const serial = (work) => { const next = queue.then(work, work); queue = next.catch(() => {}); return next; };

  async function readRaw() {
    const stat = await fs.lstat(file).catch((error) => { if (error.code === 'ENOENT') return null; throw error; });
    if (!stat) return null;
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES) return { bytes: null, problem: 'The presets file is linked, not a file or too large; built-in presets are shown and the next save replaces it.' };
    return { bytes: await fs.readFile(file) };
  }

  /** { revision, document, problem? }: a missing file reads as the defaults; a corrupt one too, with a problem. */
  async function read() {
    const raw = await readRaw();
    if (!raw) return { revision: 'missing', document: defaultPresets() };
    if (!raw.bytes) return { revision: 'invalid', document: defaultPresets(), problem: raw.problem };
    try {
      return { revision: digest(raw.bytes), document: validatePresets(JSON.parse(raw.bytes.toString('utf8').replace(/^﻿/, ''))) };
    } catch (error) {
      return { revision: digest(raw.bytes), document: defaultPresets(), problem: `The presets file could not be read (${error.message}); built-in presets are shown and the next save replaces it.` };
    }
  }

  async function write(document, revision) {
    const valid = validatePresets(document);
    const current = await read();
    if (revision !== current.revision) throw new PresetStoreError(409, 'Debug presets changed elsewhere; reload and try again.');
    const text = `${JSON.stringify(valid, null, 2)}\n`;
    if (Buffer.byteLength(text) > MAX_BYTES) throw new PresetStoreError(400, 'Debug presets exceed 64 KiB.');
    await fs.mkdir(dir, { recursive: true });
    if (current.problem && current.revision !== 'invalid') await fs.copyFile(file, path.join(dir, 'presets.corrupt.json')).catch(() => {});
    const staged = path.join(dir, `presets-${randomUUID()}.tmp`);
    try {
      const handle = await fileSystem.open(staged, 'wx', 0o600);
      try { await handle.writeFile(text); await handle.sync(); } finally { await handle.close(); }
      await fileSystem.rename(staged, file);
    } finally {
      await fs.unlink(staged).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    }
    return read();
  }

  return {
    file,
    read: () => serial(read),
    write: (document, revision) => serial(() => write(document, revision)),
    reset: (revision) => serial(async () => {
      const current = await read();
      return write(resetPresets(current.problem ? null : current.document), revision);
    }),
  };
}
