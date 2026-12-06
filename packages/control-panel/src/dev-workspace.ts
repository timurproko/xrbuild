// Opt-in development snapshots. Never executes workspace code or installers while preparing.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { canonicalFuturePath, nativeArtifacts, writeNativeReceipt } from './plugin-artifacts.ts';
import { resolvePluginCatalog } from './extension-catalog.ts';
import { MESH_RUNTIME_RECEIPT, meshUserRoot } from './hand-mesh-runtime.ts';
export { defaultDevSnapshotRoot } from '../../../tools/dev-panel/selection.mjs';

const RECEIPT = 'snapshot.json';
const skipped = new Set(['.git', 'build', 'builds', '.xrb', '__pycache__', '.cache', '.vite']);
const packageContent = new Set(['build', 'builds']);
// Dependency lockfiles are authored inputs; process leases and partial setup output are not installed content.
const dependencyLocks = new Set(['yarn.lock', 'bun.lock', 'Cargo.lock', 'Gemfile.lock', 'Pipfile.lock', 'poetry.lock', 'uv.lock', 'composer.lock']);
const transientSnapshotEntry = (name: string) => name.endsWith('.lock') && !dependencyLocks.has(name)
  || /\.(?:tmp|part)$|\.(?:preparing|importing|recover)-/i.test(name);
const inside = (root: string, file: string) => {
  const relative = path.relative(root, file);
  return !relative || relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};
const overlaps = (a: string, b: string) => inside(a, b) || inside(b, a);
async function plainParents(file: string): Promise<void> {
  let current = path.parse(path.resolve(file)).root;
  for (const part of path.resolve(file).slice(current.length).split(path.sep)) {
    current = path.join(current, part);
    const stat = await fs.lstat(current).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!stat) return;
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Snapshot storage must have plain directory parents: ${current}`);
  }
}

/** A short-lived exclusive preparation/launch lease. Never removes a possibly live owner's lock. */
export async function lockDevSnapshot(root: string): Promise<() => Promise<void>> {
  await plainParents(path.dirname(root));
  await fs.mkdir(path.dirname(root), { recursive: true });
  const file = `${root}.lock`;
  const handle = await fs.open(file, 'wx').catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'EEXIST') throw new Error(`Snapshot is in use (or a previous launch stopped unexpectedly): ${file}. Stop its panel first; remove the lock only after checking its owner.`);
    throw e;
  });
  await handle.writeFile(JSON.stringify({ pid: process.pid, started: new Date().toISOString() }));
  return async () => { await handle.close(); await fs.unlink(file); };
}

/** Metadata scan only: normal relaunch never copies or hashes large binary/runtime payloads. */
export async function devPluginStamp(source: string): Promise<string> {
  const hash = createHash('sha256');
  const visit = async (file: string, relative: string): Promise<void> => {
    const stat = await fs.lstat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!stat) { hash.update(`${relative}:missing\n`); return; }
    if (stat.isSymbolicLink()) { hash.update(`${relative}:link:${await fs.readlink(file)}\n`); return; }
    if (stat.isDirectory()) {
      for (const name of (await fs.readdir(file)).sort()) {
        if (!skipped.has(name) && !transientSnapshotEntry(name) && name !== 'node_modules') await visit(path.join(file, name), `${relative}/${name}`);
      }
    } else hash.update(`${relative}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}\n`);
  };
  await visit(path.join(source, 'plugins'), 'plugins');
  await visit(path.join(source, 'xrb-plugins.json'), 'xrb-plugins.json');
  return hash.digest('hex');
}

/** Materialize internal package-manager links as independent files; no writable links survive copying. */
async function copyTree(source: string, destination: string, boundary: string, excludeCaches = true, ancestors = new Set<string>(), log: (line: string) => void = () => {}, copied: () => void = () => {}): Promise<void> {
  const real = await fs.realpath(source).catch(async (error: NodeJS.ErrnoException) => {
    // pnpm can retain dangling aliases for packages no longer installed. Do not repair the live workspace.
    if (error.code === 'ENOENT' && path.relative(boundary, source).split(path.sep).includes('node_modules') && (await fs.lstat(source)).isSymbolicLink()) {
      const target = path.resolve(path.dirname(source), await fs.readlink(source));
      if (!inside(boundary, target)) throw new Error(`Snapshot refuses a link outside its source: ${source}`);
      log(`[dev-panel] WARNING: omitted dangling package-manager link: ${source}`);
      return null;
    }
    throw error;
  });
  if (!real) return;
  if (!inside(boundary, real)) throw new Error(`Snapshot refuses a link outside its source: ${source}`);
  const stat = await fs.stat(real);
  if (stat.isDirectory()) {
    if (ancestors.has(real)) throw new Error(`Snapshot refuses a cyclic link: ${source}`);
    const next = new Set(ancestors).add(real);
    await fs.mkdir(destination, { recursive: true });
    // Inside an installed package, `build` is published content (three ships its entry there), not a build cache.
    const installed = path.relative(boundary, real).split(path.sep).includes('node_modules');
    for (const name of await fs.readdir(real)) {
      if (name === '.git' || transientSnapshotEntry(name) || excludeCaches && skipped.has(name) && !(installed && packageContent.has(name))) continue;
      await copyTree(path.join(real, name), path.join(destination, name), boundary, excludeCaches, next, log, copied);
    }
    // After the package itself exists, so mutually dependent packages find each other already copied.
    if (real !== source) await copyStoreSiblings(real, destination, boundary, excludeCaches, next, log, copied);
  } else {
    if (!stat.isFile()) throw new Error(`Snapshot refuses a special file: ${source}`);
    await fs.copyFile(real, destination, constants.COPYFILE_EXCL);
    const after = await fs.stat(real);
    if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.ino !== stat.ino) throw new Error(`Source changed during copy: ${source}`);
    await fs.utimes(destination, stat.atime, stat.mtime);
    copied();
  }
}

/**
 * A pnpm package resolves its dependencies from its virtual-store folder (`.pnpm/<pkg>@<v>/node_modules/*`), next to itself.
 * Materializing a linked package elsewhere drops them (`Cannot find module`), so they go into the copy's own `node_modules`,
 * which Node searches first; copies inside `.pnpm` already keep the store layout and need nothing extra.
 */
async function copyStoreSiblings(real: string, destination: string, boundary: string, excludeCaches: boolean, ancestors: Set<string>, log: (line: string) => void, copied: () => void): Promise<void> {
  const parts = real.split(path.sep), at = parts.lastIndexOf('node_modules');
  if (at < 0 || !parts.slice(0, at).includes('.pnpm') || destination.split(path.sep).includes('.pnpm')) return;
  const store = parts.slice(0, at + 1).join(path.sep), own = parts[at + 1], nested = path.join(destination, 'node_modules');
  for (const name of await fs.readdir(store)) {
    if (name === own || name === '.bin') continue;
    const into = path.join(nested, name);
    if (await fs.lstat(into).then(() => true, () => false)) continue;
    await copyTree(path.join(store, name), into, boundary, excludeCaches, ancestors, log, copied);
  }
}

// Rebase only saved JSON state/manifests, never plugin source or arbitrary executable code.
async function rebaseSavedPaths(workspace: string, mappings: Array<[string, string]>): Promise<void> {
  const rebase = (value: unknown): unknown => {
    if (typeof value === 'string' && path.isAbsolute(value)) {
      for (const [from, to] of mappings) if (inside(from, value)) return path.join(to, path.relative(from, value));
    }
    if (Array.isArray(value)) return value.map(rebase);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rebase(item)]));
    return value;
  };
  const visit = async (file: string): Promise<void> => {
    const stat = await fs.stat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!stat) return;
    if (stat.isDirectory()) {
      for (const name of await fs.readdir(file)) if (!['node_modules', 'dist', 'runtime'].includes(name)) await visit(path.join(file, name));
    } else if (file.endsWith('.json')) {
      const raw = await fs.readFile(file, 'utf8');
      let value: unknown;
      try { value = JSON.parse(raw); } catch { return; } // Leave malformed user data for its normal reader to diagnose.
      const rebased = rebase(value);
      if (JSON.stringify(value) !== JSON.stringify(rebased)) await fs.writeFile(file, JSON.stringify(rebased, null, 2) + '\n');
    }
  };
  for (const name of ['xrb-plugins.json', 'xrb-panel.json', 'config', 'projects']) await visit(path.join(workspace, name));
}

// pnpm records absolute virtual-store paths even when all package links are relative.
// Leaving those in a copy can make a later install target the original workspace.
async function rebasePackageMetadata(physical: string, final: string, source: string, home: string): Promise<void> {
  for (const relative of await fs.readdir(physical, { recursive: true })) {
    if (path.basename(relative) !== '.modules.yaml' || !relative.split(path.sep).includes('node_modules')) continue;
    const file = path.join(physical, relative), raw = await fs.readFile(file, 'utf8');
    const content = raw.replace(/^(virtualStoreDir|storeDir):\s*(.+)$/gm, (_line, key: string, scalar: string) => {
      let value = scalar.trim();
      if (value.startsWith('"')) value = JSON.parse(value);
      else if (value.startsWith("'")) value = value.slice(1, -1).replaceAll("''", "'");
      const target = key === 'storeDir' ? path.join(home, '.pnpm-store', 'v3')
        : path.isAbsolute(value) && inside(source, value) ? path.join(final, path.relative(source, value))
        : path.isAbsolute(value) && inside(final, value) ? value
        : path.join(final, path.dirname(relative), '.pnpm');
      return `${key}: ${JSON.stringify(target)}`;
    });
    if (content !== raw) await fs.writeFile(file, content);
  }
}

const RUNTIME_NOT_PREPARED = new Set(['cache', '.cache', 'downloads', '.downloads', 'build', 'builds', 'setup-inputs']);
const absent = (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; };
/** A generation's receipt as the snapshot needs it: bound to the copied plugin source instead of the original one. */
async function reboundReceipt(generation: string, source: string, workspace: string): Promise<string | null> {
  const raw = await fs.readFile(path.join(generation, MESH_RUNTIME_RECEIPT), 'utf8').catch(absent);
  if (raw === null) return null;
  let receipt: { source?: unknown };
  try { receipt = JSON.parse(raw); } catch { return raw; }  // its normal reader reports a malformed receipt
  // Only the source binding changes; owner, fingerprints and file hashes stay exactly as prepared.
  if (typeof receipt.source === 'string' && path.isAbsolute(receipt.source) && inside(source, receipt.source))
    receipt.source = path.join(workspace, path.relative(source, receipt.source));
  return JSON.stringify(receipt);
}
/**
 * Mirrors every prepared runtime generation of the regular user root (`plugins/<runtime>/<generation>`), whatever
 * plugin or prerequisite declares it, so Run and Build find in the snapshot exactly what they find in a regular
 * launch. Nothing is verified or repaired here: the consumer verifies a copy as it would the original, so a stale or
 * incomplete generation fails the same way in both. Caches and downloads are not prepared output and stay behind.
 * A generation whose receipt changed is replaced; an unchanged one is kept.
 */
async function mirrorPreparedRuntimes(o: { from: string; to: string; source: string; workspace: string; log: (line: string) => void; copied: () => void }): Promise<void> {
  const plugins = path.join(o.from, 'plugins');
  for (const runtime of await fs.readdir(plugins, { withFileTypes: true }).catch(absent) ?? []) {
    if (!runtime.isDirectory()) continue;
    for (const generation of await fs.readdir(path.join(plugins, runtime.name), { withFileTypes: true })) {
      const name = generation.name;
      if (!generation.isDirectory() || RUNTIME_NOT_PREPARED.has(name.toLowerCase()) || name.endsWith('.lock') || /\.(?:preparing|importing)-/.test(name)) continue;
      const from = path.join(plugins, runtime.name, name), to = path.join(o.to, 'plugins', runtime.name, name);
      const wanted = await reboundReceipt(from, o.source, o.workspace);
      const present = await fs.lstat(to).catch(absent);
      if (present && (wanted === null || wanted === await fs.readFile(path.join(to, MESH_RUNTIME_RECEIPT), 'utf8').catch(absent))) continue;
      o.log(`[dev-panel] Copying prepared runtime ${runtime.name}/${name}…`);
      const temp = `${to}.importing-${randomUUID()}`;
      try {
        await copyTree(from, temp, o.from, false, new Set(), undefined, o.copied);
        if (wanted !== null) await fs.writeFile(path.join(temp, MESH_RUNTIME_RECEIPT), wanted);
        if (present) await fs.rm(to, { recursive: true, force: true });
        await fs.rename(temp, to);
      } finally { await fs.rm(temp, { recursive: true, force: true }); }
    }
  }
}

export interface DevSnapshotOptions {
  core: string;
  source: string;
  root: string;
  sourceUserRoot?: string;
  refresh?: boolean;
  log?: (line: string) => void;
  /** Called after each copied file with the number of files copied so far. */
  progress?: (files: number) => void;
  /** Actual startup phase: validation, workspace copy/reuse, then prepared runtimes. */
  phase?: (at: number) => void;
}
export interface DevSnapshot {
  root: string; workspace: string; home: string; stale: boolean; reused: boolean; backup?: string;
}
interface SnapshotReceipt { version: 1; source: string; sourceUserRoot: string; plugins: string; created: string; packageMetadata?: 1 }
const locations = (root: string) => ({ root, workspace: path.join(root, 'workspace'), home: path.join(root, 'home') });

export async function devSnapshotPaths(options: DevSnapshotOptions) {
  const source = await fs.realpath(options.source), root = canonicalFuturePath(options.root);
  const sourceUserRoot = canonicalFuturePath(options.sourceUserRoot ?? meshUserRoot());
  const core = await fs.realpath(options.core);
  await plainParents(options.root);
  // Never replace a source root, its containing checkout, the developer's home, or this core.
  if (overlaps(source, root) || overlaps(sourceUserRoot, root) || inside(root, core) || inside(root, os.homedir()))
    throw new Error('Snapshot destination must not overlap source workspace, runtime storage, home or core');
  if (!(await fs.stat(source)).isDirectory()) throw new Error('Source workspace must be a directory');
  // A repository-local workspace also has a containing core checkout that must remain untouched.
  const sourceCore = path.dirname(source);
  if (sourceCore !== core && inside(sourceCore, root) && await fs.lstat(path.join(sourceCore, '.git')).catch(() => null))
    throw new Error('Snapshot destination must not overlap the source core checkout');
  return { source, root, sourceUserRoot, core };
}

export async function prepareDevSnapshot(options: DevSnapshotOptions): Promise<DevSnapshot> {
  options.phase?.(1);
  const { source, root, sourceUserRoot, core } = await devSnapshotPaths(options);
  const log = options.log ?? (() => {});
  let files = 0;
  const copied = () => { options.progress?.(++files); };
  const plugins = await devPluginStamp(source);
  const receiptFile = path.join(root, RECEIPT);
  const existing = await fs.lstat(root).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (existing) {
    const receiptStat = await fs.lstat(receiptFile);
    if (!receiptStat.isFile() || receiptStat.isSymbolicLink() || receiptStat.nlink !== 1) throw new Error('Unsafe development snapshot receipt');
    const receipt = JSON.parse(await fs.readFile(receiptFile, 'utf8')) as SnapshotReceipt;
    if (receipt.version !== 1 || receipt.source !== source || receipt.sourceUserRoot !== sourceUserRoot) throw new Error('Snapshot belongs to another source; use a different --workspace destination');
    if (!options.refresh) {
      options.phase?.(2);
      await plainParents(path.join(root, 'workspace'));
      await plainParents(path.join(root, 'home'));
      if (receipt.packageMetadata !== 1) {
        log('[dev-panel] Isolating copied package-manager metadata (no asset copies).');
        await rebasePackageMetadata(path.join(root, 'workspace'), path.join(root, 'workspace'), source, path.join(root, 'home'));
        await fs.writeFile(receiptFile, JSON.stringify({ ...receipt, packageMetadata: 1 }, null, 2));
      }
      const stale = receipt.plugins !== plugins;
      log(stale ? '[dev-panel] WARNING: snapshot is older than/different from the source plugins; rerun with --refresh to adopt them.' : '[dev-panel] Source plugins unchanged.');
      log(`[dev-panel] Reusing ${root}; no asset copies. Development settings kept.`);
      // Prepared runtimes are not development state: they follow the regular user root on every start.
      options.phase?.(3);
      await mirrorPreparedRuntimes({ from: sourceUserRoot, to: path.join(root, 'home', '.xrbuild'), source, workspace: path.join(root, 'workspace'), log, copied });
      return { ...locations(root), stale, reused: true };
    }
  }
  const stage = `${root}.preparing-${randomUUID()}`, staged = locations(stage), final = locations(root);
  let backup: string | undefined;
  try {
    options.phase?.(2);
    log(`[dev-panel] Copying workspace to ${stage} (Git and build caches excluded)…`);
    await copyTree(source, staged.workspace, source, true, new Set(), log, copied);
    await fs.mkdir(staged.home, { recursive: true });
    // Metadata only; selecting/importing modules would execute private workspace code during preparation.
    const catalog = await resolvePluginCatalog(source, core, true);
    if (catalog.problems.length) throw new Error(`Source plugin catalog needs attention: ${catalog.problems.join('; ')}`);
    for (const plugin of catalog.plugins.filter(p => p.origin === 'workspace')) {
      const relative = path.relative(source, plugin.sourceRoot), copiedSource = path.join(staged.workspace, relative);
      const declaration = plugin.meta.handMesh;
      if (!declaration) {
        const native = await nativeArtifacts(core, source, plugin.sourceRoot, 'workspace');
        // A source build this core cannot use (another SDK, failed or incomplete) is not copied as built: the snapshot
        // shows the plugin as not built, to build in the panel, instead of failing the whole preparation.
        if (native.nativeProblem) {
          log(`[dev-panel] WARNING: ${plugin.id} needs a native build in the panel (${native.nativeProblem}).`);
          await fs.rm(path.join(copiedSource, 'bin'), { recursive: true, force: true });
          continue;
        }
        if (native.nativeRebuilt) {
          const copied = await nativeArtifacts(core, staged.workspace, copiedSource, 'workspace');
          await writeNativeReceipt(core, staged.workspace, copiedSource, copied.nativeStateRoot, 'complete');
          // Paths and state keys must bind to the final published location, not the staging tree.
          const target = await nativeArtifacts(core, final.workspace, path.join(final.workspace, relative), 'workspace');
          const receipt = JSON.parse(await fs.readFile(path.join(copied.nativeStateRoot, '.xrb-native-build.json'), 'utf8'));
          receipt.source = path.join(final.workspace, relative);
          const finalState = path.join(staged.workspace, path.relative(final.workspace, target.nativeStateRoot));
          await fs.mkdir(finalState, { recursive: true });
          await fs.writeFile(path.join(finalState, '.xrb-native-build.json'), JSON.stringify(receipt));
          await fs.rm(copied.nativeStateRoot, { recursive: true });
        }
      }
    }
    options.phase?.(3);
    await mirrorPreparedRuntimes({ from: sourceUserRoot, to: path.join(staged.home, '.xrbuild'), source, workspace: final.workspace, log, copied });
    await rebaseSavedPaths(staged.workspace, [[source, final.workspace], [sourceUserRoot, path.join(final.home, '.xrbuild')]]);
    await rebasePackageMetadata(staged.workspace, final.workspace, source, final.home);
    if (plugins !== await devPluginStamp(source)) throw new Error('Source plugins changed during snapshot preparation; retry when source work is idle');
    const receipt: SnapshotReceipt = { version: 1, source, sourceUserRoot, plugins, created: new Date().toISOString(), packageMetadata: 1 };
    await fs.writeFile(path.join(stage, RECEIPT), JSON.stringify(receipt, null, 2));
    if (existing) { backup = `${root}.backup-${Date.now()}-${randomUUID().slice(0, 8)}`; await fs.rename(root, backup); }
    try { await fs.rename(stage, root); }
    catch (error) { if (backup) await fs.rename(backup, root); throw error; }
    log(`[dev-panel] Snapshot ready: ${root}. Settings are isolated; nothing syncs back.`);
    if (backup) log(`[dev-panel] Previous development settings/files retained at ${backup}`);
    return { ...final, stale: false, reused: false, ...(backup ? { backup } : {}) };
  } finally { await fs.rm(stage, { recursive: true, force: true }); }
}

/** The nearest folder at or above `dir` holding `.git` (a checkout or linked worktree), or null outside Git. */
export async function containingGitCheckout(dir: string): Promise<string | null> {
  for (let current = path.resolve(dir); ; current = path.dirname(current)) {
    if (await fs.lstat(path.join(current, '.git')).then(() => true, () => false)) return current;
    if (path.dirname(current) === current) return null;
  }
}

/** New process required: plugins also use os.homedir(), not just core's runtime resolver. */
export function devSnapshotEnv(snapshot: Pick<DevSnapshot, 'root' | 'workspace' | 'home'>, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const inherited = { ...env };
  for (const key of Object.keys(inherited)) if (['npm_config_store_dir', 'npm_config_cache', 'npm_config_virtual_store_dir'].includes(key.toLowerCase())) delete inherited[key];
  return { ...inherited, HOME: snapshot.home, USERPROFILE: snapshot.home, LOCALAPPDATA: path.join(snapshot.home, 'AppData', 'Local'),
    XRB_HOME: snapshot.workspace, XRB_PROJECTS_HOME: snapshot.workspace, XRB_CORE: undefined,
    XRB_DEV_SNAPSHOT: snapshot.root, COREPACK_HOME: path.join(snapshot.home, '.cache', 'corepack'),
    PNPM_HOME: path.join(snapshot.home, '.local', 'pnpm'), npm_config_store_dir: path.join(snapshot.home, '.pnpm-store'),
    npm_config_cache: path.join(snapshot.home, '.cache', 'npm') };
}
