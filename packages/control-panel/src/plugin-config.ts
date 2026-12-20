// Safe first-run defaults never replace existing bytes; only an explicit revision-checked Settings save rewrites the file.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { effectiveSettings, validateSettings, type PluginSetting, type SettingValue } from './plugin-manager.ts';

async function configDirectory(workspace: string, id: string, create: boolean, allowMissing = false): Promise<string> {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id)) throw new Error('Invalid plugin config ID');
  let dir = path.resolve(workspace);
  if (create) await fs.mkdir(dir, { recursive: true });
  for (const part of ['', 'config', 'plugins', id]) {
    if (part) dir = path.join(dir, part);
    if (create && part) await fs.mkdir(dir, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'EEXIST') throw error; });
    const stat = await fs.lstat(dir).catch((error: NodeJS.ErrnoException) => { if (allowMissing && error.code === 'ENOENT') return null; throw error; });
    if (!stat) continue;
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Plugin config path must be a plain directory: ${dir}`);
  }
  return dir;
}
const MAX_BYTES = 64 * 1024;
async function readConfig(file: string): Promise<Record<string, unknown>> {
  // An atomic first creator briefly owns a second hard link. Wait for its staging cleanup.
  for (let attempt = 0; attempt < 100; attempt++) {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`Plugin config must be a regular file: ${file}`);
    if (stat.nlink !== 1) {
      if (attempt === 99) throw new Error(`Plugin config is multiply linked or busy: ${file}`);
      await new Promise(resolve => setTimeout(resolve, 10));
      continue;
    }
    if (stat.size > MAX_BYTES) throw new Error(`Plugin config exceeds 64 KiB: ${file}`);
    const handle = await fs.open(file, 'r');
    try {
      const opened = await handle.stat();
      if (opened.dev !== stat.dev || opened.ino !== stat.ino) throw new Error(`Plugin config changed while opening: ${file}`);
      const buffer = Buffer.alloc(MAX_BYTES + 1);
      let size = 0;
      while (size < buffer.length) {
        const { bytesRead } = await handle.read(buffer, size, buffer.length - size, null);
        if (!bytesRead) break;
        size += bytesRead;
      }
      if (size > MAX_BYTES) throw new Error(`Plugin config exceeds 64 KiB: ${file}`);
      let saved: unknown;
      try { saved = JSON.parse(buffer.subarray(0, size).toString('utf8').replace(/^\uFEFF/, '')); }
      catch { throw new Error(`Invalid JSON in plugin config: ${file}`); }
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error(`Plugin config must contain an object: ${file}`);
      return saved as Record<string, unknown>;
    } finally { await handle.close(); }
  }
  throw new Error(`Plugin config is busy: ${file}`);
}

export interface UserPluginConfig { file: string; created: boolean; values: Record<string, SettingValue> }
/** Discovery can use defaults in memory; explicit initialization publishes them exclusively without replacement. */
export async function readUserPluginConfig(workspace: string, id: string, fields: PluginSetting[], options: { create?: boolean } = {}): Promise<UserPluginConfig> {
  const defaults = Object.fromEntries(fields.filter(field => field.default !== undefined).map(field => [field.key, field.default!]));
  validateSettings(fields, defaults);
  const create = options.create !== false;
  const dir = await configDirectory(workspace, id, create, !create), file = path.join(dir, 'config.json');
  let created = false;
  const present = await fs.lstat(file).then(() => true, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return false; throw error; });
  if (!present && !create) return { file, created: false, values: effectiveSettings(fields, {}) };
  if (!present) {
    const staging = await fs.mkdtemp(path.join(dir, '.defaults-')), temporary = path.join(staging, 'config.json');
    try {
      const handle = await fs.open(temporary, 'wx', 0o600);
      try { await handle.writeFile(`${JSON.stringify(defaults, null, 2)}\n`); await handle.sync(); }
      finally { await handle.close(); }
      await configDirectory(workspace, id, false);
      try { await fs.link(temporary, file); created = true; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    } finally {
      await fs.unlink(temporary).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
      await fs.rmdir(staging);
    }
  }
  const saved = await readConfig(file);
  await configDirectory(workspace, id, false);
  const known = Object.fromEntries(Object.entries(saved).filter(([key]) => fields.some(field => field.key === key)));
  try { validateSettings(fields, known); }
  catch { throw new Error(`Plugin config values do not match their schema: ${file}`); }
  return { file, created, values: effectiveSettings(fields, known as Record<string, SettingValue>) };
}

/** Revision of the user's config file content; `absent` before the first explicit save. */
async function configRevision(file: string): Promise<{ revision: string; saved: Record<string, unknown> }> {
  const present = await fs.lstat(file).then(() => true, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return false; throw error; });
  if (!present) return { revision: 'absent', saved: {} };
  const saved = await readConfig(file);
  return { revision: createHash('sha256').update(await fs.readFile(file)).digest('hex'), saved };
}

export interface UserPluginConfigState { values: Record<string, SettingValue>; revision: string }
/** Effective values plus the revision an explicit Settings save must present. Never creates anything. */
export async function readUserPluginConfigState(workspace: string, id: string, fields: PluginSetting[]): Promise<UserPluginConfigState> {
  const dir = await configDirectory(workspace, id, false, true), file = path.join(dir, 'config.json');
  const { revision, saved } = await configRevision(file);
  const known = Object.fromEntries(Object.entries(saved).filter(([key]) => fields.some(field => field.key === key)));
  return { revision, values: effectiveSettings(fields, known as Record<string, SettingValue>) };
}

export class PluginConfigConflict extends Error {}
export class PluginConfigInvalid extends Error {
  readonly field: string;
  constructor(field: string, message: string) { super(message); this.field = field; }
}

/**
 * An explicit user save. Requires the revision the editor loaded, validates only declared fields, keeps unknown
 * fields and replaces the user's own file atomically. Configuration never holds credentials.
 */
export async function writeUserPluginConfig(workspace: string, id: string, fields: PluginSetting[], changes: unknown, expectedRevision: unknown): Promise<UserPluginConfigState> {
  return writeUserPluginConfigAtCommit(workspace, id, fields, changes, expectedRevision);
}

export async function writeUserPluginConfigAtCommit(workspace: string, id: string, fields: PluginSetting[], changes: unknown, expectedRevision: unknown, beforeCommit?: () => void): Promise<UserPluginConfigState> {
  if (typeof expectedRevision !== 'string' || !/^(absent|[a-f0-9]{64})$/.test(expectedRevision)) throw new PluginConfigConflict('The current configuration revision is required');
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new PluginConfigInvalid('', 'configuration must be an object');
  for (const [key, value] of Object.entries(changes)) {
    try { validateSettings(fields, { [key]: value }); }
    catch { throw new PluginConfigInvalid(key, fields.some(field => field.key === key) ? `Invalid value for ${fields.find(field => field.key === key)!.label}` : `Unknown configuration field ${key}`); }
  }
  const dir = await configDirectory(workspace, id, true), file = path.join(dir, 'config.json');
  const current = await configRevision(file);
  if (current.revision !== expectedRevision) throw new PluginConfigConflict('The configuration changed on disk; reload it before saving');
  const defaults = Object.fromEntries(fields.filter(field => field.default !== undefined).map(field => [field.key, field.default!]));
  const next = { ...defaults, ...current.saved, ...(changes as Record<string, SettingValue>) };
  const staging = await fs.mkdtemp(path.join(dir, '.save-')), temporary = path.join(staging, 'config.json');
  try {
    const handle = await fs.open(temporary, 'wx', 0o600);
    try { await handle.writeFile(`${JSON.stringify(next, null, 2)}\n`); await handle.sync(); }
    finally { await handle.close(); }
    await configDirectory(workspace, id, false);
    if ((await configRevision(file)).revision !== expectedRevision) throw new PluginConfigConflict('The configuration changed on disk; reload it before saving');
    beforeCommit?.();
    await fs.rename(temporary, file);
  } finally {
    await fs.unlink(temporary).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
    await fs.rmdir(staging);
  }
  return readUserPluginConfigState(workspace, id, fields);
}

export interface ConfigChoice { value: string; label: string; detail?: string }
export const MAX_CONFIG_CHOICES = 200;
/**
 * Options a plugin returned for a `choice` field, validated before they reach a page: at most 200 distinct options of
 * bounded single-line text, or a bounded problem. A malformed answer shows no options at all, only the problem.
 */
export function normalizeConfigChoices(value: unknown): { options: ConfigChoice[]; problem?: string } {
  const text = (item: unknown, max: number): item is string => typeof item === 'string' && !!item.trim() && item.length <= max && !/[ -]/.test(item);
  const invalid = { options: [], problem: 'The plugin returned invalid options.' };
  const raw = value as { options?: unknown; problem?: unknown } | null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid;
  if (raw.problem !== undefined && !text(raw.problem, 300)) return invalid;
  const list = raw.options ?? [];
  if (!Array.isArray(list) || list.length > MAX_CONFIG_CHOICES) return invalid;
  const options: ConfigChoice[] = [];
  for (const item of list) {
    const option = item as Partial<ConfigChoice> | null;
    if (!option || typeof option !== 'object' || Object.keys(option).some(key => !['value', 'label', 'detail'].includes(key))
      || !text(option.value, 1024) || !text(option.label, 120) || option.detail !== undefined && !text(option.detail, 160)) return invalid;
    options.push({ value: option.value, label: option.label.trim(), ...(option.detail ? { detail: option.detail.trim() } : {}) });
  }
  if (new Set(options.map(option => option.value)).size !== options.length) return invalid;
  return { options, ...(typeof raw.problem === 'string' ? { problem: raw.problem.trim() } : {}) };
}
