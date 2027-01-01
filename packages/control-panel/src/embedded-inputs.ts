// Shared source-only snapshots and frozen installation for trusted embedded package code.
import { pluginApiPath } from './plugin-api-location.ts';
import { createHash, randomUUID } from 'node:crypto';
import { constants, lstatSync, readFileSync, type Stats } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { canonicalFuturePath, nativeDirectory } from './plugin-artifacts.ts';
import { containedPath, withinRoot } from './extension-catalog.ts';
import { assertWritablePath } from './project-access.ts';
import { JobIssue, type JobContext } from './jobs.ts';
import { readOwnedLock, takeOwnedLock } from './owned-lock.ts';
import { setTimeout as delay } from 'node:timers/promises';
import { assertAppRuntime, copyAppRuntime, RUNTIME_PACKAGE } from './app-runtime.ts';
import { isCoreCopyBackup } from './core-copy-backup.ts';
import { inFileBatches } from './file-batches.ts';

const OMIT = new Set(['.app-runtime', '.git', '.gitmodules', '.xrbuild', '.artifacts', '.xrb', 'node_modules', 'dist', 'build', 'builds', 'coverage', '.cache', '.vite', 'recordings', 'screenshots', 'logs', 'third_party']);
const omit = (name: string) => OMIT.has(name.toLowerCase()) || isCoreCopyBackup(name) || /^\.xrb-manifest-.*\.tmp$/i.test(name) || /^\.env(?:\.|$)/i.test(name) || /\.(?:pem|key|pfx|p12|jks|keystore|log)$/i.test(name);
export const inputHash = (value: string) => createHash('sha256').update(value).digest('hex');
export const scriptName = (value: unknown): value is string => typeof value === 'string' && /^\w[\w:.-]*$/.test(value);
export function outputDirectory(entry: unknown): asserts entry is string {
  if (typeof entry !== 'string' || !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(entry) || entry.split('/').some(name => ['node_modules', 'config', 'projects', 'plugins'].includes(name.toLowerCase())))
    throw new Error('Cached builds require a dedicated relative output directory');
}
export async function metadataText(file: string, maximum = 65536): Promise<string> {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > maximum) throw new Error('Unsafe or oversized build metadata');
  const handle = await fs.open(file, 'r');
  try {
    const opened = await handle.stat();
    if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== 1) throw new JobIssue('Build metadata changed while opening', 'inputs-changed');
    const bytes = Buffer.alloc(maximum + 1); let size = 0;
    while (size < bytes.length) {
      const next = await handle.read(bytes, size, bytes.length - size, null);
      if (!next.bytesRead) break;
      size += next.bytesRead;
    }
    if (size > maximum) throw new Error('Oversized build metadata');
    return bytes.subarray(0, size).toString('utf8');
  } finally { await handle.close(); }
}
export async function buildJson(file: string): Promise<any> {
  const text = await metadataText(file);
  try { return JSON.parse(text); } catch { throw new Error('Invalid build metadata JSON'); }
}
export async function embeddedDeclaration(core: string, workspaceRoot?: string) {
  const root = workspaceRoot ?? await containedPath(canonicalFuturePath(core), 'embedded');
  const declaration = await buildJson(await containedPath(root, 'package.json'));
  if (declaration?.private !== true || typeof declaration.packageManager !== 'string' || !/^pnpm@\d+\.\d+\.\d+(?:\+sha\d+\.[a-zA-Z0-9]+)?$/.test(declaration.packageManager)) throw new Error('Embedded root requires private: true and an exact pinned pnpm manager');
  const lock = await containedPath(root, 'pnpm-lock.yaml'), lockStat = await fs.lstat(lock);
  if (!lockStat.isFile() || lockStat.nlink !== 1) throw new Error('Embedded lockfile must be a plain file');
  const yaml = await metadataText(await containedPath(root, 'pnpm-workspace.yaml'));
  const lines = yaml.split(/\r?\n/).map(line => line.replace(/\s+#.*$/, '').trim()).filter(line => line && !line.startsWith('#'));
  const allowedPatterns = new Set(['projects/*', 'projects/*/*', 'plugins/*', 'plugins/*/*', 'plugins/*/samples/*', RUNTIME_PACKAGE]);
  const patterns = lines.slice(1).map(line => /^-\s+(?:'([^']+)'|"([^"]+)"|([^\s]+))$/.exec(line)?.slice(1).find(Boolean));
  if (lines[0] !== 'packages:' || patterns.some(value => !value || !allowedPatterns.has(value)) || !patterns.includes('projects/*/*') || new Set(patterns).size !== patterns.length) throw new Error('Canonical packages-only embedded workspace required');
  return { root, declaration, packageManager: declaration.packageManager as string, patterns: patterns as string[] };
}

type ObserveInput = (file: string, stat: Stats | null) => void;

/** Length-delimited digest. No symlinks; hardlinks require an explicit closed-link auditor (source export only). */
export async function buildInventory(root: string, filtered = false, excluded: string | string[] = [], validateLinkedFile?: (file: string) => Promise<void>, includePath?: (relative: string) => boolean, observe?: ObserveInput) {
  const exclusions = typeof excluded === 'string' ? [excluded] : excluded;
  const rootStat = await fs.lstat(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('Build tree root must be a plain directory');
  observe?.(root, rootStat);
  const files: string[] = [], directories: string[] = [], hashes: Record<string, string> = Object.create(null), digest = createHash('sha256');
  const locate = async (next: string) => {
    const file = await containedPath(root, next), stat = await fs.lstat(file);
    if (stat.isSymbolicLink() || (stat.isFile() && stat.nlink !== 1 && !validateLinkedFile) || (!stat.isFile() && !stat.isDirectory())) throw new Error('Build tree contains a link or unsupported entry');
    observe?.(file, stat);
    return { next, file, stat };
  };
  type Entry = Awaited<ReturnType<typeof locate>>;
  const header = ({ next, stat }: Entry) => digest.update(`${next}\0${stat.isDirectory() ? 'd' : 'f'}\0${stat.isFile() ? stat.size : 0}\0`);
  const read = async ({ file, stat }: Entry, output: (bytes: Buffer) => void) => {
    if (stat.nlink !== 1) await validateLinkedFile!(file);
    const handle = await fs.open(file, 'r');
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== stat.nlink || opened.size !== stat.size) throw new JobIssue('Build input changed while opening', 'inputs-changed');
      let size = 0; const content = createHash('sha256');
      for await (const bytes of handle.createReadStream({ autoClose: false })) {
        size += bytes.length;
        if (size > stat.size) throw new JobIssue('Build input changed while reading', 'inputs-changed');
        output(bytes); content.update(bytes);
      }
      const after = await handle.stat();
      if (size !== stat.size || after.ino !== stat.ino || after.dev !== stat.dev || after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.nlink !== stat.nlink) throw new JobIssue('Build input changed while reading', 'inputs-changed');
      if (after.nlink !== 1) await validateLinkedFile!(file);
      return content.digest('hex');
    } finally { await handle.close(); }
  };
  const visit = async (relative = '') => {
    const dir = await containedPath(root, relative || '.'), names: string[] = [];
    for (const name of (await fs.readdir(dir)).sort()) {
      const next = relative ? `${relative}/${name}` : name;
      if (filtered && ((includePath ? !includePath(next) : omit(name)) || exclusions.some(value => value && (next === value || next.startsWith(`${value}/`))))) continue;
      if (filtered && ['.npmrc', '.pnpmfile.cjs', 'pnpmfile.cjs'].includes(name.toLowerCase())) throw new Error('Custom package-manager configuration requires an editable copy');
      names.push(next);
    }
    const one = async (entry: Entry) => {
      header(entry);
      if (entry.stat.isDirectory()) { hashes[entry.next] = 'directory'; directories.push(entry.next); await visit(entry.next); }
      else { files.push(entry.next); hashes[entry.next] = await read(entry, bytes => digest.update(bytes)); }
    };
    // External hardlink auditing keeps its original serial ordering. Other walks preflight sibling paths in batches,
    // then read at most 4 MiB of adjacent small files at once; commit raw bytes in the original depth-first order.
    if (validateLinkedFile) { for (const next of names) await one(await locate(next)); return; }
    const entries = await inFileBatches(names, locate);
    for (let at = 0; at < entries.length;) {
      const entry = entries[at], small = (value: Entry) => value.stat.isFile() && value.stat.size <= 256 * 1024;
      if (!small(entry)) { await one(entry); at++; continue; }
      const batch = [entry]; at++;
      while (at < entries.length && batch.length < 16 && small(entries[at])) batch.push(entries[at++]);
      const buffered = await Promise.allSettled(batch.map(async value => {
        const chunks: Buffer[] = [];
        const content = await read(value, bytes => chunks.push(bytes));
        return { value, chunks, content };
      }));
      for (const result of buffered) {
        if (result.status === 'rejected') throw result.reason;
        const { value, chunks, content } = result.value;
        header(value); for (const bytes of chunks) digest.update(bytes);
        files.push(value.next); hashes[value.next] = content;
      }
    }
  };
  await visit(); return { files, directories, hashes, fingerprint: digest.digest('hex') };
}
/**
 * The panel's own build source files. The whole fingerprint hashes them, as before; per-package fingerprints carry
 * COMPONENT_RECIPE instead. A guard test (embedded-recipe.test.ts) records their hash and fails when one changes:
 * raise COMPONENT_RECIPE when built output could differ, otherwise record the new hash.
 */
export const COMPONENT_RECIPE = 1;
export const COMPONENT_RECIPE_FILES: readonly string[] = ['packages/control-panel/src/browser-build.ts', 'packages/control-panel/src/project-build.ts', 'packages/control-panel/src/embedded-inputs.ts', 'packages/control-panel/src/embedded-workspace.ts', 'packages/control-panel/src/embedded-project-state.ts', 'packages/control-panel/src/embedded-source-refresh.ts', 'packages/control-panel/src/embedded-project-output.ts', 'packages/control-panel/src/service-artifacts.ts', 'packages/control-panel/src/file-batches.ts', 'packages/control-panel/src/component-resolver.ts', 'packages/control-panel/src/plugin-manager.ts'];
/** Core inputs that belong to the managed runtime package (`.app-runtime`) rather than to the shared part. */
const RUNTIME_INPUTS = new Set(['packages/runtime/src', 'packages/runtime/package.json', 'packages/control-panel/src/app-runtime.ts']);
const CORE_TREES = ['packages/runtime/src', 'packages/sdk/src', 'packages/ui-kit/src', 'packages/app-icon/src', 'packages/react/src'];
const CORE_FILES = ['packages/runtime/package.json', 'packages/control-panel/src/app-runtime.ts', 'package.json', 'pnpm-lock.yaml', 'tools/fetch-deps/deps.lock.json', 'packages/sdk/package.json', 'packages/ui-kit/package.json', 'packages/react/package.json', 'packages/control-panel/package.json', ...COMPONENT_RECIPE_FILES];
/**
 * `units`: each workspace package has its own fingerprint, made of its own files, the shared part and its dependencies'
 * fingerprints. `whole`: one fingerprint for everything, as before. `XRB_REBUILD_SCOPE` selects one; without it the
 * development panel (`XRB_DEV_SNAPSHOT`) uses `units` and the user panel `whole`.
 */
export type RebuildScope = 'units' | 'whole';
export function rebuildScope(env: NodeJS.ProcessEnv = process.env): RebuildScope {
  const value = env.XRB_REBUILD_SCOPE?.trim().toLowerCase();
  if (value === 'units' || value === 'whole') return value;
  return env.XRB_DEV_SNAPSHOT ? 'units' : 'whole';
}
/** A workspace package as `embeddedWorkspacePlan` lists it (relative to `embedded/`). */
export interface InputPackage { name: string; relative: string; dependencies: readonly string[] }
/**
 * `fingerprint` covers everything (`embedded/`, core package sources, pins and the panel's build sources); a snapshot is
 * checked against it while it is copied. With `packages`, `shared` covers what belongs to no package and `units` holds
 * one fingerprint per package (see RebuildScope); in `whole` scope both equal `fingerprint`.
 */
export async function embeddedInputs(core: string, excluded: string | string[] = [], packages: readonly InputPackage[] = [], scope: RebuildScope = rebuildScope(), observe?: ObserveInput) {
  const root = await containedPath(canonicalFuturePath(core), 'embedded');
  const tree = await buildInventory(root, true, excluded, undefined, undefined, observe), sdk: string[] = [], digests = new Map<string, string>();
  for (const relative of CORE_TREES) {
    const source = await containedPath(canonicalFuturePath(core), relative).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    if (!source) observe?.(path.join(core, relative), null);
    sdk.push(source ? (await buildInventory(source, false, [], undefined, undefined, observe)).fingerprint : 'missing'); digests.set(relative, sdk.at(-1)!);
  }
  for (const relative of CORE_FILES) {
    const file = await containedPath(canonicalFuturePath(core), relative).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    const stat = file ? await fs.lstat(file) : null;
    if (stat && stat.nlink !== 1) throw new Error('Core build input uses a hard link');
    observe?.(file ?? path.join(core, relative), stat);
    sdk.push(file ? inputHash(await fs.readFile(file, 'utf8')) : 'missing'); digests.set(relative, sdk.at(-1)!);
  }
  const fingerprint = inputHash([tree.fingerprint, ...sdk].join('\0'));
  const split = scope === 'whole' ? { shared: fingerprint, units: Object.fromEntries(packages.map(pkg => [pkg.name, fingerprint])) as Record<string, string> } : splitInputs(tree, digests, packages);
  return { ...tree, root, sourceFingerprint: tree.fingerprint, fingerprint, scope, ...split };
}
/**
 * Sizes, modification and change times and inode numbers of every file `embeddedInputs` reads, without reading any: equal stamps mean the same
 * fingerprint. The change time moves on any write, even one that restores the modification time. A directory that cannot be read
 * contributes its error code, so a change there still moves the stamp.
 */
export async function embeddedInputsStamp(core: string): Promise<string> {
  const base = canonicalFuturePath(core), parts: string[] = [];
  const walk = async (dir: string, label: string): Promise<void> => {
    const names = await fs.readdir(dir).catch((error: NodeJS.ErrnoException) => { parts.push(`${label}\0${error.code}`); return [] as string[]; });
    const stats = await inFileBatches(names.sort().filter(name => !label.startsWith('embedded') || !omit(name)), async name => ({ name, stat: await fs.lstat(path.join(dir, name)).catch(() => null) }));
    for (const { name, stat } of stats) {
      const next = `${label}/${name}`;
      if (!stat) parts.push(`${next}\0gone`);
      else if (stat.isDirectory()) await walk(path.join(dir, name), next);
      else parts.push(`${next}\0${stat.size}\0${stat.mtimeMs}\0${stat.ctimeMs}\0${stat.ino}`);
    }
  };
  await walk(path.join(base, 'embedded'), 'embedded');
  for (const relative of CORE_TREES) await walk(path.join(base, relative), relative);
  const files = await inFileBatches(CORE_FILES, async relative => ({ relative, stat: await fs.lstat(path.join(base, relative)).catch(() => null) }));
  for (const { relative, stat } of files) parts.push(stat ? `${relative}\0${stat.size}\0${stat.mtimeMs}\0${stat.ctimeMs}\0${stat.ino}` : `${relative}\0missing`);
  return inputHash(parts.join('\n'));
}
/** The package an `embedded/` entry belongs to: the deepest package directory that holds it, or none (shared). */
export function packageOwner<T extends InputPackage>(packages: readonly T[]): (name: string) => T | undefined {
  const deepest = [...packages].sort((a, b) => b.relative.length - a.relative.length);
  return name => deepest.find(pkg => name === pkg.relative || name.startsWith(`${pkg.relative}/`));
}
/**
 * Whether an `embedded/` entry is an input of the package in `relative`: its own, a dependency's or a shared entry. For
 * a folder that is no package, shared entries only; in `whole` scope every entry.
 */
export function packageFollows(packages: readonly InputPackage[], relative: string, scope: RebuildScope): (name: string) => boolean {
  if (scope === 'whole') return () => true;
  const byName = new Map(packages.map(pkg => [pkg.name, pkg])), closure = new Set<string>(), owner = packageOwner(packages);
  const visit = (pkg: InputPackage | undefined) => { if (!pkg || closure.has(pkg.name)) return; closure.add(pkg.name); for (const name of pkg.dependencies) visit(byName.get(name)); };
  visit(packages.find(pkg => pkg.relative === relative));
  return name => { const pkg = owner(name); return !pkg || closure.has(pkg.name); };
}
/** Assigns every entry to the deepest package directory that holds it; an entry that fits no package is shared. */
function splitInputs(tree: { hashes: Record<string, string> }, digests: Map<string, string>, packages: readonly InputPackage[]) {
  const ownerOf = packageOwner(packages);
  const own = new Map<string, string[]>(packages.map(pkg => [pkg.name, []])), shared: string[] = [`recipe\0${COMPONENT_RECIPE}`];
  for (const name of Object.keys(tree.hashes).sort()) {
    const owner = ownerOf(name);
    (owner ? own.get(owner.name)! : shared).push(`${name}\0${tree.hashes[name]}`);
  }
  const runtime = packages.find(pkg => pkg.relative === RUNTIME_PACKAGE);
  for (const [relative, digest] of digests) {
    if (COMPONENT_RECIPE_FILES.includes(relative)) continue;
    (runtime && RUNTIME_INPUTS.has(relative) ? own.get(runtime.name)! : shared).push(`core:${relative}\0${digest}`);
  }
  const sharedFingerprint = inputHash(['shared', ...shared].join('\0')), units: Record<string, string> = Object.create(null);
  const byName = new Map(packages.map(pkg => [pkg.name, pkg])), active = new Set<string>();
  const unit = (pkg: InputPackage): string => {
    if (units[pkg.name]) return units[pkg.name];
    if (active.has(pkg.name)) throw new Error('Embedded workspace dependency graph contains a cycle');
    active.add(pkg.name);
    const dependencies = [...pkg.dependencies].sort().map(name => {
      const dependency = byName.get(name);
      if (!dependency) throw new Error(`Missing embedded workspace dependency: ${name}`);
      return `${name}\0${unit(dependency)}`;
    });
    active.delete(pkg.name);
    return units[pkg.name] = inputHash(['unit', pkg.name, pkg.relative, ...own.get(pkg.name)!, sharedFingerprint, ...dependencies].join('\0'));
  };
  for (const pkg of packages) unit(pkg);
  return { shared: sharedFingerprint, units };
}
/** Plugin packages (under `plugins/`) and the packages they depend on, in the given (build) order. */
export function componentPackages<T extends InputPackage>(packages: readonly T[]): T[] {
  const byName = new Map(packages.map(pkg => [pkg.name, pkg])), needed = new Set<string>();
  const visit = (pkg: T) => { if (needed.has(pkg.name)) return; needed.add(pkg.name); for (const name of pkg.dependencies) visit(byName.get(name)!); };
  for (const pkg of packages) if (pkg.relative.startsWith('plugins/')) visit(pkg);
  return packages.filter(pkg => needed.has(pkg.name));
}
type SplitInputs = { fingerprint: string; scope: RebuildScope; shared: string; units: Record<string, string> };
/** Said in the job log when a receipt holds the one fingerprint of an earlier version, so it is rebuilt once. */
export const UPGRADE_NOTE = 'prepared by an earlier version, with one fingerprint for every embedded input: this happens once after the upgrade.';
/** What application components are built from: the shared part and the plugin packages with their dependencies. */
export function componentFingerprint(inputs: SplitInputs, packages: readonly InputPackage[]): string {
  if (inputs.scope === 'whole') return inputs.fingerprint;
  return inputHash(['components', inputs.shared, ...componentPackages(packages).map(pkg => pkg.name).sort().map(name => `${name}\0${inputs.units[name]}`)].join('\0'));
}
/** The fingerprint of the package in `relative` (its files, the shared part and its dependencies), or the shared part. */
export function packageFingerprint(inputs: SplitInputs, packages: readonly InputPackage[], relative: string): string {
  if (inputs.scope === 'whole') return inputs.fingerprint;
  const pkg = packages.find(candidate => candidate.relative === relative);
  return pkg ? inputs.units[pkg.name] : inputs.shared;
}
/** The user-owned state of the core's embedded workspace: operations, generations and package stores. */
export function embeddedStateRoot(core: string, workspace: string) {
  const canonical = canonicalFuturePath(core), key = inputHash(process.platform === 'win32' ? canonical.toLowerCase() : canonical).slice(0, 20);
  return path.join(canonicalFuturePath(workspace), 'build', 'embedded', `e-${key}`);
}
/** Written into a shared package store after an install from it succeeded and passed inspection. */
export const PACKAGE_STORE_COMPLETE = '.xrb-store-complete.json';
export const PACKAGE_STORE_NAME = /^store-[a-f0-9]{20}$/;
/** One package store per lock file and pinned package manager: the first 20 hex digits of SHA-256 over both. */
export function packageStoreKey(lock: Buffer, packageManager: string): string {
  return createHash('sha256').update(lock).update('\0').update(packageManager).digest('hex').slice(0, 20);
}
/** The store key of an embedded workspace folder (its pnpm-lock.yaml and package.json), or null without both. */
export function workspacePackageStoreKey(root: string): string | null {
  try {
    const packageManager = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))?.packageManager;
    return typeof packageManager === 'string' ? packageStoreKey(readFileSync(path.join(root, 'pnpm-lock.yaml')), packageManager) : null;
  } catch { return null; }
}
export async function buildStateDirectory(core: string, workspace: string, root: string, create = false) {
  assertWritablePath(core, workspace, root);
  const relative = path.relative(canonicalFuturePath(core), canonicalFuturePath(workspace));
  if (!relative || /^(native|embedded|packages|templates|tools|third_party|\.cache)(?:[\\/]|$)/i.test(relative)) throw new Error('Build workspace must be outside product sources');
  await nativeDirectory(workspace, root, create);
  return root;
}
export async function writeBuildReceipt(root: string, file: string, value: unknown, core: string, workspace: string, beforeCommit?: () => void) {
  const target = path.join(root, file), temp = `${target}.${randomUUID()}.tmp`, text = JSON.stringify(value);
  if (Buffer.byteLength(text) > 65536) throw new Error('Oversized build metadata');
  assertWritablePath(core, workspace, target);
  try {
    const handle = await fs.open(temp, 'wx', 0o600);
    try { await handle.writeFile(text); await handle.sync(); } finally { await handle.close(); }
    assertWritablePath(core, workspace, target);
    beforeCommit?.();
    await fs.rename(temp, target);
  } finally { await fs.unlink(temp).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; }); }
}
function lstatQuiet(file: string) {
  try { return lstatSync(file); } catch { return null; }
}
/**
 * Why a pnpm package store is not intact, or null. Stored files are content-addressed: each file under `v*\/files/<2 hex>/`
 * is named by the SHA-512 of its content (an `-exec` suffix marks an executable; `-index.json` files are the indexes).
 * A file the store lacks is not found here: the offline install then fails and the store is renewed.
 */
/** pnpm's in-progress files in a store: `<content address><pid><thread>` (`x` before the pid for executables) and `_tmp_*`. */
const pnpmTemporary = (name: string) => name.includes('_tmp_') || name.length > 126 && /^[a-f0-9]{126}x?\d+$/.test(name);
/** The lock beside a shared package store (`store-<key>.lock`), so renewing the store never removes it. */
export const packageStoreLock = (store: string) => `${store}.lock`;
/**
 * Holds a shared package store for one install (its damage scan, install, renewal and complete marker) or for its
 * cleanup. Installs of other jobs and panels, which hold other operation locks, wait for it instead of failing; cleanup
 * passes `wait: false`. A lock left by a process that is no longer running is replaced, an unreadable one fails.
 */
export async function lockPackageStore(store: string, ctx: Pick<JobContext, 'line' | 'signal'>, { wait = true, timeoutMs = 15 * 60_000 } = {}): Promise<() => Promise<void>> {
  const file = packageStoreLock(store), name = path.basename(store), started = Date.now();
  let told = false;
  for (;;) {
    ctx.signal?.throwIfAborted();
    const held = await readOwnedLock(file);
    if (held.kind === 'unknown') throw new Error(`An unreadable lock blocks package store ${name}: close other XR Build panels, delete ${file}, then retry`);
    if (held.kind === 'active') {
      if (!wait) throw new Error(`Package store ${name} is in use by an install`);
      if (Date.now() - started > timeoutMs) throw new Error(`Package store ${name} stayed in use by process ${held.pid}; retry later`);
      if (!told) { ctx.line(`Waiting for package store ${name}, in use by another install…`); told = true; }
      await delay(200, undefined, { signal: ctx.signal });
      continue;
    }
    try {
      const handle = await takeOwnedLock(file, 'package install', ctx.line);
      return async () => { await handle.close(); await fs.unlink(file); };
    } catch (error) {
      // Another install took it between the read and the open: wait for that one.
      if ((await readOwnedLock(file)).kind !== 'active') throw error;
    }
  }
}
export async function packageStoreDamage(store: string, signal?: AbortSignal): Promise<string | null> {
  for (const version of (await fs.readdir(store)).filter(name => /^v\d+$/.test(name))) {
    const files = path.join(store, version, 'files');
    const prefixes = await fs.readdir(files).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    if (!prefixes) continue;
    for (const prefix of prefixes) {
      if (!/^[a-f0-9]{2}$/.test(prefix)) return `unexpected entry ${version}/files/${prefix}`;
      for (const name of await fs.readdir(path.join(files, prefix))) {
        if (name.endsWith('-index.json') || pnpmTemporary(name)) continue;
        signal?.throwIfAborted();
        const file = path.join(files, prefix, name), stat = await fs.lstat(file);
        if (!stat.isFile() || stat.nlink !== 1) return `${version}/files/${prefix}/${name} is not a plain file`;
        if (`${prefix}${name.replace(/-exec$/, '')}` !== createHash('sha512').update(await fs.readFile(file)).digest('hex')) return `${version}/files/${prefix}/${name} does not match its content address`;
      }
    }
  }
  return null;
}
async function completeStore(store: string, key: string): Promise<boolean> {
  try { const marker = await buildJson(path.join(store, PACKAGE_STORE_COMPLETE)); return marker?.version === 1 && marker.key === key && marker.status === 'complete'; }
  catch { return false; }
}
/** `inputs` is what the generation's `.xrb-working.json` records (a working copy records its app's fingerprint). */
/**
 * Test-only layout controls for fixtures that must fit a short path budget (the public-build fixture). Production
 * callers pass none: the shared `store-<key>` below the embedded state root and pnpm's own defaults stay unchanged.
 * `packageStoreRoot` is one store folder inside the fixture's workspace; `virtualStoreDirMaxLength` caps the
 * `node_modules/.pnpm/<package>` component pnpm generates.
 */
export interface EmbeddedLayoutOptions { packageStoreRoot?: string; virtualStoreDirMaxLength?: number }

function layoutEnvironment(core: string, workspace: string, options: EmbeddedLayoutOptions) {
  const env: Record<string, string> = {};
  if (options.packageStoreRoot !== undefined) {
    const root = path.resolve(options.packageStoreRoot);
    if (!path.isAbsolute(options.packageStoreRoot) || !withinRoot(workspace, root) || path.resolve(workspace) === root) throw new Error('A fixture package store must be a folder inside its test workspace');
    assertWritablePath(core, workspace, root);
  }
  if (options.virtualStoreDirMaxLength !== undefined) {
    if (!Number.isInteger(options.virtualStoreDirMaxLength) || options.virtualStoreDirMaxLength < 40 || options.virtualStoreDirMaxLength > 120) throw new Error('virtualStoreDirMaxLength must be an integer from 40 to 120');
    env.npm_config_virtual_store_dir_max_length = String(options.virtualStoreDirMaxLength);
  }
  return env;
}

export async function prepareEmbeddedSnapshot(core: string, workspace: string, root: string, before: Awaited<ReturnType<typeof embeddedInputs>>, excluded: string | string[] = [], inputs = before.fingerprint, layout: EmbeddedLayoutOptions = {}) {
  layoutEnvironment(core, workspace, layout);
  await buildStateDirectory(core, workspace, root);
  const work = await fs.mkdtemp(path.join(root, 'w-')), snapshot = path.join(work, 'workspace'); await fs.mkdir(snapshot);
  const markWorking = (status: 'working' | 'complete' | 'failed') => writeBuildReceipt(work, '.xrb-working.json', { version: 1, core: canonicalFuturePath(core), workspace: canonicalFuturePath(workspace), cacheRoot: canonicalFuturePath(root), source: before.root, generation: path.basename(work), inputs, status }, core, workspace);
  await markWorking('working');
  for (const name of before.directories) { assertWritablePath(core, workspace, path.join(snapshot, name)); await fs.mkdir(path.join(snapshot, name), { recursive: true }); }
  for (const name of before.files) {
    const from = await containedPath(before.root, name), to = path.join(snapshot, name);
    assertWritablePath(core, workspace, to); await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(from, to, constants.COPYFILE_EXCL); await fs.chmod(to, (await fs.stat(from)).mode | 0o200);
  }
  if (before.fingerprint !== (await embeddedInputs(core, excluded)).fingerprint || (await buildInventory(snapshot, true, excluded)).fingerprint !== before.sourceFingerprint) throw new JobIssue('Bundled inputs changed while copying; rebuild again', 'inputs-changed');
  const config = path.join(work, 'user.npmrc'), globalConfig = path.join(work, 'global.npmrc');
  await fs.writeFile(config, '', { flag: 'wx' }); await fs.writeFile(globalConfig, '', { flag: 'wx' });
  if (before.files.includes('pnpm-workspace.yaml')) {
    const declaration = await embeddedDeclaration(core, snapshot);
    if (declaration.patterns.includes(RUNTIME_PACKAGE)) await copyAppRuntime(core, workspace, path.join(snapshot, RUNTIME_PACKAGE));
  }
  return { ...embeddedSnapshotRunner(core, workspace, work, snapshot, layout), markWorking };
}

/**
 * Resume a durable user-owned snapshot with the same isolated package-manager environment. Packages come from the shared
 * store of its lock file (`store-<key>` in the embedded state root); a generation that already has its own `store`
 * (made before stores were shared) keeps using it.
 */
/**
 * The managed test run this process inherited from `@xr-build/test-runner` (`pnpm test:focus` and the wrapped test
 * scripts), or null. Only a run whose private marker carries the inherited token counts; anything else keeps the
 * durable per-generation test root.
 */
export function inheritedTestRun(env: NodeJS.ProcessEnv = process.env): { root: string; token: string } | null {
  const root = env.XRB_TEST_ROOT, token = env.XRB_TEST_RUN;
  if (!root || !token || !path.isAbsolute(root)) return null;
  try {
    const marker = path.join(root, '.xrb-run.json'), stat = lstatSync(marker);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096) return null;
    const value = JSON.parse(readFileSync(marker, 'utf8'));
    return value?.purpose === 'xr-build-test-run' && value.version === 1 && value.token === token ? { root: path.resolve(root), token } : null;
  } catch { return null; }
}

/** Test-root variables for an embedded child: the inherited managed run, else the generation's durable test root. */
export function embeddedTestEnvironment(workspace: string, work: string, env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const run = inheritedTestRun(env);
  if (run) return { XRB_TEST_ROOT: run.root, APP_TEST_ROOT: run.root, XRB_TEST_RUN: run.token, TEMP: run.root, TMP: run.root, TMPDIR: run.root };
  const root = path.join(workspace, 'build', 'tests', inputHash(work).slice(0, 16));
  return { XRB_TEST_ROOT: root, APP_TEST_ROOT: root };
}

export function embeddedSnapshotRunner(core: string, workspace: string, work: string, snapshot: string, layout: EmbeddedLayoutOptions = {}) {
  const config = path.join(work, 'user.npmrc'), globalConfig = path.join(work, 'global.npmrc');
  const own = path.join(work, 'store'), key = workspacePackageStoreKey(snapshot);
  const layoutEnv = layoutEnvironment(core, workspace, layout);
  // A fixture store keeps the shared store's key marker, lock and offline reuse, only at a shorter fixture path.
  const fixtureStore = layout.packageStoreRoot !== undefined && !!key;
  const shared = fixtureStore || !!key && !lstatQuiet(own);
  const store = fixtureStore ? path.resolve(layout.packageStoreRoot!) : shared ? path.join(embeddedStateRoot(core, workspace), `store-${key}`) : own;
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:npm_|pnpm_|git_|node_(?:options|path|auth_token)$|ssh_(?:auth_sock|askpass)$|corepack_npm_)/i.test(key)));
  const env = { ...inherited, GIT_CEILING_DIRECTORIES: snapshot, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1', COREPACK_ENABLE_PROJECT_SPEC: '1', COREPACK_ENABLE_STRICT: '1', XRB_CORE: canonicalFuturePath(core), XRB_PLUGIN_API: pluginApiPath(core), XRB_HOME: snapshot, XRB_PROJECTS_HOME: snapshot,
    APP_TEST_SUPPORT: canonicalFuturePath(core), ...embeddedTestEnvironment(workspace, work),
    npm_config_userconfig: config, npm_config_globalconfig: globalConfig, npm_config_store_dir: store, npm_config_enable_pre_post_scripts: 'false', ...layoutEnv };
  const pnpm = async (ctx: JobContext, args: string[], cwd: string) => {
    assertWritablePath(core, workspace, cwd);
    if (process.platform === 'win32') await ctx.run('cmd.exe', ['/d', '/s', '/c', `corepack pnpm ${args.join(' ')}`], { cwd, env });
    else await ctx.run('corepack', ['pnpm', ...args], { cwd, env });
  };
  const verifyRuntime = async () => {
    const declaration = await embeddedDeclaration(core, snapshot);
    if (declaration.patterns.includes(RUNTIME_PACKAGE)) await assertAppRuntime(core, await containedPath(snapshot, RUNTIME_PACKAGE));
  };
  return { work, snapshot, env,
    /**
     * `only` names workspace packages: from a complete store, only they, the workspace packages they depend on, the
     * workspace root and their dependencies are installed (`--filter=<name>...`, `--include-workspace-root`; pnpm still
     * checks every importer against the frozen lock file). An incomplete or damaged store, or a failed narrowed install,
     * installs everything.
     */
    async install(ctx: JobContext, only: readonly string[] = []) {
      if (only.some(name => !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name))) throw new Error('Invalid embedded package name');
      await verifyRuntime();
      ctx.line('Installing the frozen public embedded workspace in a writable snapshot (dependency lifecycle scripts disabled).');
      const install = ['install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile', '--config.package-import-method=copy'];
      if (shared) { assertWritablePath(core, workspace, store); assertWritablePath(core, workspace, packageStoreLock(store)); await fs.mkdir(store, { recursive: true }); }
      // Another job may install from the same store under another operation lock: the store's own lock covers the
      // scan, install, renewal and marker, so no store is removed under a running install.
      const release = shared ? await lockPackageStore(store, ctx) : async () => {};
      try {
        // A store an earlier install of the same lock file completed holds every package: install without the network.
        // pnpm copies a stored file it does not re-hash, so every stored file is checked against its content address first.
        const renew = async (reason: string) => {
          // A missing or damaged package: start that store again and install online once; a second failure fails the job.
          ctx.line(`${reason}; removing package store ${path.basename(store)} and installing online once.`);
          assertWritablePath(core, workspace, store);
          await fs.rm(store, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
          await fs.mkdir(store, { recursive: true });
          await pnpm(ctx, install, snapshot);
        };
        const complete = shared && await completeStore(store, key!);
        const damage = complete ? await packageStoreDamage(store, ctx.signal) : null;
        const offline = complete && !damage;
        // The root's own dependencies (shared tools a package script may call) are kept with the named packages.
        const narrowed = offline && only.length ? [...only.map(name => `--filter=${name}...`), '--include-workspace-root'] : [];
        if (damage) await renew(`The shared package store is damaged (${damage})`);
        else {
          if (offline) ctx.line(`Installing offline from the shared package store ${path.basename(store)}.`);
          if (narrowed.length) ctx.line(`Installing only ${only.join(', ')} and their dependencies.`);
          try { await pnpm(ctx, offline ? [...install, '--offline', ...narrowed] : install, snapshot); }
          catch (error) {
            if (!offline || ctx.signal?.aborted) throw error;
            await renew(`The ${narrowed.length ? 'narrowed ' : ''}offline install failed (${(error as Error).message})`);
          }
        }
        const inspect = async (dir: string) => {
          assertWritablePath(core, workspace, dir);
          for (const name of await fs.readdir(dir)) {
            const file = path.join(dir, name), stat = await fs.lstat(file);
            if (stat.isSymbolicLink()) {
              if (!withinRoot(work, await fs.realpath(file))) throw new Error('Installed dependency link escapes the build generation');
            } else if (stat.isDirectory()) await inspect(file);
            else if (!stat.isFile() || stat.nlink !== 1) throw new Error('Installed dependency contains a hard link or unsupported entry');
          }
        };
        await inspect(snapshot);
        await verifyRuntime();
        if (shared) await writeBuildReceipt(store, PACKAGE_STORE_COMPLETE, { version: 1, key, status: 'complete' }, core, workspace);
      } finally { await release(); }
    },
    async run(ctx: JobContext, relative: string, script: string) {
      if (!scriptName(script)) throw new Error('Invalid embedded package script');
      await verifyRuntime();
      const cwd = await containedPath(snapshot, relative);
      assertWritablePath(core, workspace, cwd);
      await pnpm(ctx, ['run', script], cwd);
      await verifyRuntime();
      assertWritablePath(core, workspace, path.join(snapshot, relative));
    },
  };
}
