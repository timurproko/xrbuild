// What an app's browser build is made from. A build receipt records this fingerprint, so a build counts as current by its
// inputs instead of by the saved time of app.json, which every settings save rewrites.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isCoreCopyBackup } from './core-copy-backup.ts';
import { hashFile } from './file-hash-cache.ts';

export interface BuildInputs {
  /** One hash over every part below. */
  digest: string;
  /** App file (posix, relative to the app) -> content hash; null past FILE_LIST_LIMIT, which leaves only the digest. */
  files: Record<string, string> | null;
  /** Manifest field -> hash of its value, for every field that is not launch-only. */
  manifest: Record<string, string>;
  /** The workspace's package.json and pnpm-workspace.yaml, which decide how every app installs. */
  packages: string;
}

/**
 * Manifest fields that reach the app only at launch, packaging or publication, never the bundler. Each was checked against
 * the code that reads it: the panel's run, package and host-argument code (panel.ts, package-content.ts, host-runner.ts,
 * source-start.ts), and the Platform tab's saved choices in the UI. The build reads only `entry`, `scripts`, `icon`,
 * `iconColor`, `iconShape` and `description` (finalizeBrowserBuild); the core apps' vite configs read `componentLibraries`,
 * `componentSettings` and `publication`; the template's icon-theme.js imports `iconColor`. All of those stay inputs.
 * A field not listed here is an input: wrongly leaving one out would hide a needed rebuild, a wrong input only repeats one.
 * An app's own code that imports app.json and reads a listed field is not seen; Dev server reloads such code live.
 */
export const LAUNCH_ONLY_FIELDS: readonly string[] = ['display', 'inputs', 'input', 'handPreset', 'platform', 'platformSettings', 'plugins', 'host',
  'cursor', 'cursorScale', 'closeButton', 'rendering', 'controllerMapping', 'appSettingValues'];

const FILE_LIST_LIMIT = 4000;
const WALK_LIMIT = 50_000;
/** Files read at once. Each holds one of the process's file handles while it is read, and an app can have thousands of files. */
const READ_LIMIT = 32;
const SKIPPED_FOLDERS = new Set(['node_modules', '.git']);
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const stable = (value: unknown): string => Array.isArray(value) ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object' ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(',')}}`
  : JSON.stringify(value) ?? 'null';

/**
 * A read that failed for the moment, not for what the file holds: the process is out of file handles (EMFILE, ENFILE) or
 * another program holds the file (EBUSY, EAGAIN). Counted as the file's content, it would give unchanged files another
 * fingerprint on each check and ask for Rebuild after every Rebuild, so the check fails instead and is asked again later.
 */
export function unreadableNow(error: unknown): boolean {
  return ['EMFILE', 'ENFILE', 'EBUSY', 'EAGAIN'].includes((error as NodeJS.ErrnoException | null)?.code ?? '');
}
/** What a failed read contributes when the failure lasts (a missing or forbidden file): `value`, the same on every check. */
const lasting = <T>(value: T) => (error: unknown): T => { if (unreadableNow(error)) throw error; return value; };

/** `map` over `items` with at most `limit` running at once, in the items' order; the first failure stops the rest. */
async function mapLimited<T, R>(items: readonly T[], limit: number, map: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try { out[index] = await map(items[index]); }
      catch (error) { next = items.length; throw error; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

interface IgnoreRule { base: string; regex: RegExp; negate: boolean; directoryOnly: boolean }
function ignoreRules(base: string, text: string): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/(?<!\\)\s+$/, '');
    if (!line || line.startsWith('#')) continue;
    const negate = line.startsWith('!'); if (negate) line = line.slice(1);
    const directoryOnly = line.endsWith('/'); if (directoryOnly) line = line.slice(0, -1);
    const anchored = line.includes('/'); line = line.replace(/^\//, '');
    if (!line) continue;
    let source = '';
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '*' && line[i + 1] === '*') { const slash = line[i + 2] === '/'; source += slash ? '(?:.*/)?' : '.*'; i += slash ? 2 : 1; }
      else if (c === '*') source += '[^/]*';
      else if (c === '?') source += '[^/]';
      else source += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    rules.push({ base, regex: new RegExp(`^${anchored ? '' : '(?:.*/)?'}${source}$`), negate, directoryOnly });
  }
  return rules;
}
function isIgnored(rules: IgnoreRule[], file: string, directory: boolean): boolean {
  let result = false;
  for (const rule of rules) {
    if (rule.directoryOnly && !directory) continue;
    const relative = path.relative(rule.base, file).split(path.sep).join('/');
    if (!relative || relative.startsWith('..')) continue;
    if (rule.regex.test(relative)) result = !rule.negate;
  }
  return result;
}

export interface BuildInputsRequest {
  /** The app's folder. */
  dir: string;
  manifest: Record<string, unknown>;
  /** The manifest file's name in `dir`; it is read as the manifest, not as a file. */
  manifestFile: string;
  /** The build output the receipt records separately. */
  entry: string;
  /** Folders whose .gitignore applies, outermost first; `dir` last. */
  ignoreFrom: string[];
  /** Files of the workspace's package graph (package.json, pnpm-workspace.yaml). */
  packageFiles: string[];
}

export async function collectBuildInputs(request: BuildInputsRequest): Promise<BuildInputs> {
  const dir = path.resolve(request.dir), entry = path.resolve(request.entry);
  const rules: IgnoreRule[] = [];
  for (const folder of request.ignoreFrom) rules.push(...ignoreRules(path.resolve(folder), await fs.readFile(path.join(folder, '.gitignore'), 'utf8').catch(lasting(''))));
  const found: Array<[string, string]> = [];
  const walk = async (folder: string): Promise<void> => {
    for (const item of await fs.readdir(folder, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return []; throw error; })) {
      const file = path.join(folder, item.name);
      if (item.isSymbolicLink()) continue;
      if (item.isDirectory()) {
        if (SKIPPED_FOLDERS.has(item.name) || isCoreCopyBackup(item.name) || (entry !== dir && file === entry) || isIgnored(rules, file, true)) continue;
        await walk(file);
      } else if (item.isFile()) {
        if ((folder === dir && item.name === request.manifestFile) || isCoreCopyBackup(item.name) || /^\.xrb-manifest-.*\.tmp$/i.test(item.name) || isIgnored(rules, file, false)) continue;
        if (found.length >= WALK_LIMIT) throw new Error('the app has too many files to fingerprint');
        found.push([path.relative(dir, file).split(path.sep).join('/'), file]);
      }
    }
  };
  await walk(dir);
  found.sort((a, b) => a[0] < b[0] ? -1 : 1);
  const hashes = await mapLimited(found, READ_LIMIT, async ([rel, file]) => [rel, await hashFile(file).catch(lasting('unreadable'))] as const);
  const manifest: Record<string, string> = {};
  for (const key of Object.keys(request.manifest).sort()) if (!LAUNCH_ONLY_FIELDS.includes(key)) manifest[key] = sha(stable(request.manifest[key]));
  const packageHash = createHash('sha256');
  for (const file of request.packageFiles) packageHash.update(path.basename(file)).update('\0').update(await fs.readFile(file).catch(lasting(''))).update('\0');
  const packages = packageHash.digest('hex');
  const filesHash = createHash('sha256');
  for (const [rel, hash] of hashes) filesHash.update(rel).update('\0').update(hash).update('\0');
  const digest = sha(`${filesHash.digest('hex')}\0${stable(manifest)}\0${packages}`);
  return { digest, files: hashes.length <= FILE_LIST_LIMIT ? Object.fromEntries(hashes) : null, manifest, packages };
}

const names = (items: string[]) => items.length > 3 ? `${items.slice(0, 3).join(', ')} and ${items.length - 3} more` : items.join(', ');
/** What differs between a receipt's inputs and the current ones, in words a person can act on. */
export function describeInputChange(was: BuildInputs, now: BuildInputs): string {
  const parts: string[] = [];
  const differing = (a: Record<string, string>, b: Record<string, string>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().filter(key => a[key] !== b[key]);
  if (was.files && now.files) {
    const changed = differing(was.files, now.files);
    if (changed.length) parts.push(`${changed.length === 1 ? 'file' : 'files'} changed: ${names(changed)}`);
  }
  const settings = differing(was.manifest, now.manifest);
  if (settings.length) parts.push(`${settings.length === 1 ? 'setting' : 'settings'} changed: ${names(settings)}`);
  if (was.packages !== now.packages) parts.push('workspace package files changed');
  if (!parts.length && (!was.files || !now.files)) parts.push('app files changed');
  return parts.join('; ') || 'inputs changed';
}

/** A hash of the folders an app's package.json takes with `file:` (its runtime and component library copies), which pnpm copies at install time. */
export async function localDependencyFingerprint(dir: string): Promise<string> {
  const pkg: Record<string, Record<string, unknown> | undefined> = await fs.readFile(path.join(dir, 'package.json'), 'utf8').then(text => JSON.parse(text), lasting({}));
  const folders = new Set<string>();
  for (const group of ['dependencies', 'devDependencies', 'optionalDependencies'] as const)
    for (const locator of Object.values(pkg[group] ?? {})) if (typeof locator === 'string' && locator.startsWith('file:')) folders.add(path.resolve(dir, locator.slice(5)));
  const hash = createHash('sha256');
  const walk = async (folder: string): Promise<void> => {
    for (const item of (await fs.readdir(folder, { withFileTypes: true }).catch(lasting([]))).sort((a, b) => a.name < b.name ? -1 : 1)) {
      const file = path.join(folder, item.name);
      if (item.isSymbolicLink() || item.name === 'node_modules') continue;
      if (item.isDirectory()) await walk(file);
      else if (item.isFile()) hash.update(file).update('\0').update(await hashFile(file).catch(lasting('unreadable'))).update('\0');
    }
  };
  for (const folder of [...folders].sort()) await walk(folder);
  return hash.digest('hex');
}
