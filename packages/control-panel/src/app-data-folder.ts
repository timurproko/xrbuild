// The folder packaged apps keep their saved data in: %LOCALAPPDATA%\<folder>\<package ID>. One workspace-wide name,
// frozen into each package's host configuration at Build; the host reads it before it opens its log.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const DEFAULT_APP_DATA_FOLDER = 'Apps';
export const APP_DATA_FILE = 'xrb-app-data.json';
const MAX_LENGTH = 64;
const RESERVED = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;

/**
 * A blank name is the default. A name is one plain folder name: it cannot climb out of %LOCALAPPDATA%, name a Windows
 * device, or be the panel's own folder, whose cache and logs a package must never share.
 */
export function checkedAppDataFolder(value: unknown): string {
  if (value === undefined || value === null) return DEFAULT_APP_DATA_FOLDER;
  if (typeof value !== 'string') throw new Error('The shared folder name must be text');
  const name = value.trim();
  if (!name) return DEFAULT_APP_DATA_FOLDER;
  if (name.length > MAX_LENGTH) throw new Error(`The shared folder name can be at most ${MAX_LENGTH} characters`);
  if (/[\\/:*?"<>|\x00-\x1f]/.test(name)) throw new Error('The shared folder name cannot contain \\ / : * ? " < > | or control characters');
  if (/^\.+$/.test(name) || /[. ]$/.test(name)) throw new Error('The shared folder name cannot be dots or end with a dot or space');
  if (RESERVED.test(name)) throw new Error('The shared folder name is a reserved Windows name');
  if (/xr[\s_-]*build/i.test(name)) throw new Error('The shared folder name cannot be the build tool\'s own folder');
  return name;
}

/** The saved name; none saved, or a file that no longer checks, is the default. */
export async function readAppDataFolder(workspace: string): Promise<string> {
  try {
    const saved = JSON.parse(await fs.readFile(path.join(workspace, APP_DATA_FILE), 'utf8')) as { folder?: unknown };
    return checkedAppDataFolder(saved.folder);
  } catch { return DEFAULT_APP_DATA_FOLDER; }
}

/** Saves the checked name (blank saves the default as nothing set) and returns it. Throws before writing for a name that does not check. */
export async function writeAppDataFolder(workspace: string, value: unknown): Promise<string> {
  const folder = checkedAppDataFolder(value);
  const file = path.join(workspace, APP_DATA_FILE), temporary = `${file}.${randomUUID()}.tmp`;
  await fs.mkdir(workspace, { recursive: true });
  await fs.writeFile(temporary, JSON.stringify({ folder }, null, 2) + '\n', { flag: 'wx' });
  await fs.rename(temporary, file);
  return folder;
}
