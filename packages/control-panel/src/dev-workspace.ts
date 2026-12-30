// Opt-in development snapshots. Copy/rebase is metadata-only; the launcher runs readiness in the isolated candidate.
import fs from 'node:fs/promises';
import { pluginEnvironment } from './plugin-api-location.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { canonicalFuturePath, nativeArtifacts, writeNativeReceipt } from './plugin-artifacts.ts';
import { containedPath, discoverProjectCatalog, resolvePluginCatalog } from './extension-catalog.ts';
import { embeddedProjectRoot } from './embedded-project-state.ts';
import { buildJson, inputHash, metadataText } from './embedded-inputs.ts';
import { projectManifest } from './projects.ts';
import { projectStateKey } from './project-run-settings.ts';
import { privateSigningPath } from './private-signing-path.ts';
import { signingFileIndex, combineSigningIndexes, copyCheckedInput, type SigningFileIndex } from './private-signing-files.ts';
import { MESH_RUNTIME_RECEIPT, meshUserRoot } from './hand-mesh-runtime.ts';
import { developmentIdentityNamespace, developmentIdentityRoot, developmentLineage } from './dev-identity-store.ts';
import { preserveLegacyDevIdentities } from './dev-identity-migration.ts';
import { removeOwnedTree } from '@xr-build/panel-bootstrap/owned-storage';
import { CURRENT_SUFFIX, GENERATION, LEGACY_BACKUP, OWNER_SUFFIX, SNAPSHOT_RECEIPT as RECEIPT, readSnapshotSelection, readSnapshotMemberOwner, recordSnapshotMember, recoveryCopy, sameName, snapshotMember, writeLayoutRecord } from './dev-snapshot-layout.ts';
export { defaultDevSnapshotRoot } from '@xr-build/dev-panel';

const snapshotIndexes = new AsyncLocalStorage<Map<string, Promise<SigningFileIndex>>>();
/** The metadata index of one owner tree only; never use it alone to audit or copy. */
function ownIndex(root: string): Promise<SigningFileIndex> {
  const key = path.resolve(root), indexes = snapshotIndexes.getStore();
  let index = indexes?.get(key);
  if (!index) { index = signingFileIndex([key]); indexes?.set(key, index); }
  return index;
}
/** Every audit and copy checks one combined protected-identity set: source, runtime, snapshot and any other owner indexed in this pass. */
async function inputIndex(root: string): Promise<SigningFileIndex> {
  await ownIndex(root);
  const indexes = snapshotIndexes.getStore();
  return indexes ? combineSigningIndexes(await Promise.all([...new Set(indexes.values())])) : ownIndex(root);
}
async function readSnapshotMetadata(file: string, boundary: string): Promise<string> {
  const before = await fs.lstat(file, { bigint: true });
  await (await inputIndex(boundary)).assertFile(file, before);
  const handle = await fs.open(file, 'r');
  try {
    const opened = await handle.stat({ bigint: true });
    if (opened.dev !== before.dev || opened.ino !== before.ino || opened.nlink !== before.nlink) throw new Error('Snapshot metadata changed while opening');
    await (await inputIndex(boundary)).assertFile(file, opened);
    const text = await handle.readFile('utf8'), after = await handle.stat({ bigint: true }), named = await fs.lstat(file, { bigint: true });
    if (after.dev !== opened.dev || after.ino !== opened.ino || after.nlink !== 1n || after.size !== opened.size || after.mtimeNs !== opened.mtimeNs || named.isSymbolicLink() || named.dev !== opened.dev || named.ino !== opened.ino || named.nlink !== 1n) throw new Error('Snapshot metadata changed while reading');
    return text;
  } finally { await handle.close(); }
}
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
const sameFile = (a: string, b: string) => process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);
async function plainParents(file: string): Promise<void> {
  let current = path.parse(path.resolve(file)).root;
  for (const part of path.resolve(file).slice(current.length).split(path.sep)) {
    current = path.join(current, part);
    const stat = await fs.lstat(current).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!stat) return;
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Snapshot storage must have plain directory parents: ${current}`);
  }
}

export { lockDevSnapshot } from './dev-snapshot-lock.ts';

/** Metadata scan only: normal relaunch never copies or hashes large binary/runtime payloads. */
export async function devPluginStamp(source: string, part: 'all' | 'code' | 'settings' = 'all'): Promise<string> {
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
  // Plugin code (sources and built binaries) and plugin preferences are stamped apart: code follows the source on
  // every launch, while preferences stay development edits.
  if (part !== 'settings') await visit(path.join(source, 'plugins'), 'plugins');
  if (part !== 'code') await visit(path.join(source, 'xrb-plugins.json'), 'xrb-plugins.json');
  return hash.digest('hex');
}

/** Materialize internal package-manager links as independent files; no writable links survive copying. */
async function copyTree(source: string, destination: string, boundary: string, excludeCaches = true, ancestors = new Set<string>(), log: (line: string) => void = () => {}, copied: () => void = () => {}, omit: (directory: string, name: string) => boolean = () => false): Promise<void> {
  if (privateSigningPath(source)) return; // Before realpath/stat/readdir: never open signing storage.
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
  if (!real || privateSigningPath(real)) return; // Internal aliases cannot reintroduce the private tree.
  if (!inside(boundary, real)) throw new Error(`Snapshot refuses a link outside its source: ${source}`);
  const stat = await fs.stat(real);
  if (stat.isDirectory()) {
    if (ancestors.has(real)) throw new Error(`Snapshot refuses a cyclic link: ${source}`);
    const next = new Set(ancestors).add(real);
    await fs.mkdir(destination, { recursive: true });
    // Inside an installed package, `build` is published content (three ships its entry there), not a build cache.
    const installed = path.relative(boundary, real).split(path.sep).includes('node_modules');
    for (const name of await fs.readdir(real)) {
      // A prepared runtime is copied exactly (excludeCaches off): its own files can be named like locks, for example the
      // empty `.lock` markers a Python install ships, and its receipt lists them.
      if (privateSigningPath(path.join(real, name)) || name === '.git' || excludeCaches && transientSnapshotEntry(name) || omit(real, name) || excludeCaches && skipped.has(name) && !(installed && packageContent.has(name))) continue;
      await copyTree(path.join(real, name), path.join(destination, name), boundary, excludeCaches, next, log, copied, omit);
    }
    // After the package itself exists, so mutually dependent packages find each other already copied.
    if (real !== source) await copyStoreSiblings(real, destination, boundary, excludeCaches, next, log, copied, omit);
  } else {
    if (!stat.isFile()) throw new Error(`Snapshot refuses a special file: ${source}`);
    const index = await inputIndex(boundary);
    await copyCheckedInput(real, destination, opened => index.assertFile(real, opened, true));
    const after = await fs.stat(real);
    if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.ino !== stat.ino || after.dev !== stat.dev || after.nlink !== stat.nlink) throw new Error(`Source changed during copy: ${source}`);
    await fs.utimes(destination, stat.atime, stat.mtime);
    copied();
  }
}

/**
 * A pnpm package resolves its dependencies from its virtual-store folder (`.pnpm/<pkg>@<v>/node_modules/*`), next to itself.
 * Materializing a linked package elsewhere drops them (`Cannot find module`), so they go into the copy's own `node_modules`,
 * which Node searches first; copies inside `.pnpm` already keep the store layout and need nothing extra.
 */
async function copyStoreSiblings(real: string, destination: string, boundary: string, excludeCaches: boolean, ancestors: Set<string>, log: (line: string) => void, copied: () => void, omit: (directory: string, name: string) => boolean): Promise<void> {
  const parts = real.split(path.sep), at = parts.lastIndexOf('node_modules');
  if (at < 0 || !parts.slice(0, at).includes('.pnpm') || destination.split(path.sep).includes('.pnpm')) return;
  const store = parts.slice(0, at + 1).join(path.sep), own = parts[at + 1], nested = path.join(destination, 'node_modules');
  for (const name of await fs.readdir(store)) {
    if (name === own || name === '.bin') continue;
    const into = path.join(nested, name);
    if (await fs.lstat(into).then(() => true, () => false)) continue;
    await copyTree(path.join(store, name), into, boundary, excludeCaches, ancestors, log, copied, omit);
  }
}

// Rebase only saved JSON state/manifests, never plugin source or arbitrary executable code.
async function rebaseSavedPaths(workspace: string, mappings: Array<[string, string]>, entries = ['xrb-plugins.json', 'xrb-panel.json', 'config', 'projects']): Promise<void> {
  const rebase = (value: unknown): unknown => {
    if (typeof value === 'string' && path.isAbsolute(value)) {
      for (const [from, to] of mappings) if (inside(from, value)) return path.join(to, path.relative(from, value));
    }
    if (Array.isArray(value)) return value.map(rebase);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rebase(item)]));
    return value;
  };
  const visit = async (file: string): Promise<void> => {
    if (privateSigningPath(file)) return;
    const canonical = await fs.realpath(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!canonical || privateSigningPath(canonical)) return;
    const stat = await fs.stat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!stat) return;
    if (stat.isDirectory()) {
      for (const name of await fs.readdir(file)) if (!['node_modules', 'dist', 'runtime'].includes(name)) await visit(path.join(file, name));
    } else if (file.endsWith('.json')) {
      const raw = await readSnapshotMetadata(file, workspace);
      let value: unknown;
      try { value = JSON.parse(raw); } catch { return; } // Leave malformed user data for its normal reader to diagnose.
      const rebased = rebase(value);
      if (JSON.stringify(value) !== JSON.stringify(rebased)) await fs.writeFile(file, JSON.stringify(rebased, null, 2) + '\n');
    }
  };
  for (const name of entries) await visit(path.join(workspace, name));
}

// pnpm records absolute virtual-store paths even when all package links are relative.
// Leaving those in a copy can make a later install target the original workspace.
async function rebasePackageMetadata(physical: string, final: string, source: string, home: string): Promise<void> {
  const files: string[] = [];
  const collect = async (directory: string, prefix = ''): Promise<void> => {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name), relative = path.join(prefix, entry.name);
      if (privateSigningPath(file) || entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) await collect(file, relative); else files.push(relative);
    }
  };
  await collect(physical);
  for (const relative of files) {
    if (path.basename(relative) !== '.modules.yaml' || !relative.split(path.sep).includes('node_modules')) continue;
    const file = path.join(physical, relative);
    const raw = await readSnapshotMetadata(file, physical);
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
async function reboundReceipt(generation: string, source: string, workspace: string, boundary: string): Promise<string | null> {
  const raw = await readSnapshotMetadata(path.join(generation, MESH_RUNTIME_RECEIPT), boundary).catch(absent);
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
async function mirrorPreparedRuntimes(o: { from: string; to: string; source: string; workspace: string; log: (line: string) => void; copied: () => void; fresh?: boolean }): Promise<void> {
  const plugins = path.join(o.from, 'plugins');
  for (const runtime of await fs.readdir(plugins, { withFileTypes: true }).catch(absent) ?? []) {
    if (!runtime.isDirectory()) continue;
    for (const generation of await fs.readdir(path.join(plugins, runtime.name), { withFileTypes: true })) {
      const name = generation.name;
      if (!generation.isDirectory() || RUNTIME_NOT_PREPARED.has(name.toLowerCase()) || name.endsWith('.lock') || /\.(?:preparing|importing)-/.test(name)) continue;
      const from = path.join(plugins, runtime.name, name), to = path.join(o.to, 'plugins', runtime.name, name);
      const wanted = await reboundReceipt(from, o.source, o.workspace, o.from);
      const present = await fs.lstat(to).catch(absent);
      if (present && (wanted === null || wanted === await readSnapshotMetadata(path.join(to, MESH_RUNTIME_RECEIPT), o.to).catch(absent))) continue;
      o.log(`[dev-panel] Copying prepared runtime ${runtime.name}/${name}…`);
      if (o.fresh) {
        // This generation is not yet selected. Copy directly; the outer transaction handles any failed preparation.
        await copyTree(from, to, o.from, false, new Set(), undefined, o.copied);
        if (wanted !== null) await fs.writeFile(path.join(to, MESH_RUNTIME_RECEIPT), wanted);
        continue;
      }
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

/** .xrb also owns durable edits: copy only this source core's validated current projects, not its caches/leases. */
async function copyEmbeddedWorkingProjects(o: { source: string; core: string; physical: string; workspace: string; sourceUserRoot: string; home: string; log: (line: string) => void; copied: () => void }): Promise<void> {
  const sourceCore = path.dirname(o.source);
  if (!await fs.lstat(path.join(sourceCore, 'embedded')).catch(absent)) return;
  const [normal, development] = await Promise.all([
    discoverProjectCatalog(sourceCore, o.source), discoverProjectCatalog(o.core, o.physical),
  ]);
  const problems = [...normal.problems, ...development.problems].filter(problem => problem.startsWith('bundled:'));
  if (problems.length) throw new Error(`Embedded project catalog needs attention: ${problems.join('; ')}`);
  for (const item of normal.projects.filter(item => item.origin === 'bundled')) {
    const p = item.project;
    if (p.stateProblem) throw new Error(p.stateProblem);
    if (!p.workingRoot) continue;
    const target = development.projects.find(candidate => candidate.origin === 'bundled' && candidate.key === item.key)?.project;
    if (!target) continue;
    const sourceWork = path.dirname(p.workingRoot), sourceRoot = path.dirname(sourceWork);
    const stateFile = await containedPath(o.source, path.relative(o.source, path.join(sourceRoot, 'state.json')).split(path.sep).join('/'));
    const original = await metadataText(stateFile), state = await buildJson(stateFile);
    const manifestFile = path.join(p.dir, projectManifest(p)), originalManifest = await metadataText(manifestFile);
    const root = embeddedProjectRoot(o.core, o.workspace, o.workspace, target);
    const physicalRoot = path.join(o.physical, path.relative(o.workspace, root));
    const work = path.join(physicalRoot, state.working), finalWork = path.join(root, state.working);
    o.log(`[dev-panel] Copying saved embedded project ${item.key} (no dependency/build caches or leases)…`);
    await copyTree(sourceWork, work, o.source, true, new Set(), o.log, o.copied,
      (directory, name) => name === 'node_modules' || directory === sourceWork && name === 'store');
    // Editable JSON may move; the immutable source baseline keeps its digest for normal three-way merges.
    await rebaseSavedPaths(work, [[sourceRoot, root], [o.source, o.workspace], [sourceCore, o.core], [o.sourceUserRoot, path.join(o.home, '.xrbuild')]], ['workspace']);
    const markerFile = path.join(work, '.xrb-working.json'), marker = await buildJson(markerFile);
    await fs.writeFile(markerFile, JSON.stringify({ ...marker, core: o.core, workspace: o.workspace, cacheRoot: root, source: path.join(o.core, 'embedded') }));
    state.scope = { ...state.scope, core: o.core, workspace: o.workspace, projects: o.workspace, source: path.join(o.core, 'embedded', state.scope.relative) };
    state.previous = [];
    state.outputKey = projectStateKey(o.core, { ...target, dir: path.join(finalWork, 'workspace', state.scope.relative), workingRoot: path.join(finalWork, 'workspace') });
    state.initialManifest = inputHash(JSON.stringify(JSON.parse(await metadataText(path.join(work, 'workspace', state.scope.relative, projectManifest(p))))));
    await fs.writeFile(path.join(physicalRoot, 'state.json'), JSON.stringify(state));
    if (original !== await metadataText(stateFile) || originalManifest !== await metadataText(manifestFile)) throw new Error(`Saved embedded project changed while copying: ${item.key}; retry when source work is idle`);
  }
}

/**
 * Binds copied workspace plugin builds to the snapshot. `staged` holds the copied plugins, published later at `final`.
 * Metadata only; selecting/importing modules would execute private workspace code during preparation.
 */
async function adoptSourcePluginBuilds(o: { source: string; core: string; staged: string; final: string; log: (line: string) => void }): Promise<string[]> {
  const catalog = await resolvePluginCatalog(o.source, o.core, true);
  if (catalog.problems.length) throw new Error(`Source plugin catalog needs attention: ${catalog.problems.join('; ')}`);
  const states: string[] = [];
  for (const plugin of catalog.plugins.filter(p => p.origin === 'workspace')) {
    const relative = path.relative(o.source, plugin.sourceRoot), copiedSource = path.join(o.staged, relative);
    if (plugin.meta.handMesh) continue;
    const target = await nativeArtifacts(o.core, o.final, path.join(o.final, relative), 'workspace');
    states.push(path.relative(o.final, target.nativeStateRoot));
    const native = await nativeArtifacts(o.core, o.source, plugin.sourceRoot, 'workspace');
    // A source build this core cannot use (another SDK, failed or incomplete) is not copied as built: the snapshot
    // shows the plugin as not built, to build in the panel, instead of failing the whole preparation.
    if (native.nativeProblem) {
      o.log(`[dev-panel] WARNING: ${plugin.id} needs a native build in the panel (${native.nativeProblem}).`);
      await fs.rm(path.join(copiedSource, 'bin'), { recursive: true, force: true });
      continue;
    }
    if (native.nativeRebuilt) {
      const copied = await nativeArtifacts(o.core, o.staged, copiedSource, 'workspace');
      await writeNativeReceipt(o.core, o.staged, copiedSource, copied.nativeStateRoot, 'complete');
      if (sameFile(o.staged, o.final)) continue; // Fresh generations already use their permanent paths.
      // Paths and state keys must bind to the final published location, not the staging tree.
      const receipt = JSON.parse(await readSnapshotMetadata(path.join(copied.nativeStateRoot, '.xrb-native-build.json'), o.staged));
      receipt.source = path.join(o.final, relative);
      const finalState = path.join(o.staged, path.relative(o.final, target.nativeStateRoot));
      await fs.mkdir(finalState, { recursive: true });
      await fs.writeFile(path.join(finalState, '.xrb-native-build.json'), JSON.stringify(receipt));
      await fs.rm(copied.nativeStateRoot, { recursive: true });
    }
  }
  return states;
}

/**
 * Replaces the snapshot's plugin code with the source's current plugins, prepared exactly as a fresh snapshot
 * prepares them, and leaves every other snapshot file (settings, projects, dependencies) as it is.
 */
async function syncPluginCode(o: { source: string; core: string; root: string; sourceUserRoot: string; code: string; log: (line: string) => void; copied: () => void }): Promise<void> {
  const { workspace, home } = locations(o.root), stage = `${o.root}.plugins-${randomUUID()}`, retired = `${o.root}.plugins-old-${randomUUID()}`;
  o.log('[dev-panel] Source plugin code changed; copying the current plugins (development settings kept)…');
  try {
    await copyTree(path.join(o.source, 'plugins'), path.join(stage, 'plugins'), o.source, true, new Set(), o.log, o.copied);
    const states = await adoptSourcePluginBuilds({ source: o.source, core: o.core, staged: stage, final: workspace, log: o.log });
    await rebasePackageMetadata(stage, workspace, o.source, home);
    if (o.code !== await devPluginStamp(o.source, 'code')) throw new Error('Source plugins changed while copying them; retry when source work is idle');
    // Build state recorded for the replaced plugin code no longer describes the copied binaries.
    for (const state of states) {
      await fs.rm(path.join(workspace, state), { recursive: true, force: true });
      const fresh = path.join(stage, state);
      if (await fs.lstat(fresh).catch(absent)) { await fs.mkdir(path.dirname(path.join(workspace, state)), { recursive: true }); await fs.rename(fresh, path.join(workspace, state)); }
    }
    const current = path.join(workspace, 'plugins'), had = await fs.lstat(current).catch(absent);
    if (had) await fs.rename(current, retired);
    try { await fs.rename(path.join(stage, 'plugins'), current); }
    catch (error) { if (had) await fs.rename(retired, current); throw error; }
  } finally {
    await fs.rm(stage, { recursive: true, force: true });
    await fs.rm(retired, { recursive: true, force: true });
  }
}

export interface DevSnapshotOptions {
  core: string;
  source: string;
  root: string;
  sourceUserRoot?: string;
  /** The captured original home whose `keys/dev` store is protected (indexed, never read or copied). */
  identityHome?: string;
  /** The checkout launching this sandbox; adopted as its recorded owner only under the launch lease. */
  worktree?: string;
  /** This launcher invocation. A backup it creates survives it and expires at the next distinct successful start. */
  invocation?: string;
  refresh?: boolean;
  log?: (line: string) => void;
  /** Called after each copied file with the number of files copied so far. */
  progress?: (files: number) => void;
  /** Actual startup phase: validation, workspace copy/reuse, then prepared runtimes. */
  /** The preparing page's step (1 to 4, see PREPARATION_STEPS); `step` renames it where the default text would be wrong. */
  phase?: (at: number, step?: string) => void;
  /** Required runtime preparation for a launch, in the chosen workspace/home before publishing any new selection. */
  prepareRuntime?: (snapshot: DevSnapshot) => Promise<void>;
}
export interface DevSnapshot {
  root: string; workspace: string; home: string; stale: boolean; reused: boolean; backup?: string;
}
interface SnapshotReceipt {
  version: 1; source: string; sourceUserRoot: string; plugins: string; created: string; packageMetadata?: 1; embeddedProjects?: 1;
  /** Older independent copies have lost hardlink provenance and must be refreshed, never silently certified. */
  signingFileIsolation?: 1;
  /** Stamps of the source plugin code and preferences this snapshot holds; absent in snapshots made before the split. */
  pluginCode?: string; pluginSettings?: string;
  /** The development signing store this sandbox lineage uses, bound by the wrapper under its lease. */
  identityStore?: { root: string; lineage: string };
  /** Canonical owning checkout. Collectors treat only a positively absent recorded owner as an orphan. */
  worktree?: string;
  /** Stable group name for a physical generation (absent in legacy plain snapshots). */
  group?: string;
  /** Legacy records used to store the recovery selection inside the tree. */
  backup?: { name: string; invocation: string };
}
const locations = (root: string) => ({ root, workspace: path.join(root, 'workspace'), home: path.join(root, 'home') });

export async function devSnapshotPaths(options: DevSnapshotOptions) {
  const source = await fs.realpath(options.source), root = canonicalFuturePath(options.root);
  const sourceUserRoot = canonicalFuturePath(options.sourceUserRoot ?? meshUserRoot());
  const core = await fs.realpath(options.core);
  const identityStore = options.identityHome ? canonicalFuturePath(developmentIdentityNamespace(options.identityHome)) : undefined;
  await plainParents(options.root);
  const name = path.basename(root), boundary = path.dirname(root);
  if (GENERATION.test(name) || LEGACY_BACKUP.test(name)) throw new Error('Use the stable snapshot storage path, not a generation or backup directory');
  const inGroup = (file: string) => inside(boundary, file) && snapshotMember(name, path.relative(boundary, file).split(path.sep)[0]) !== null;
  // Never replace a source root, its containing checkout, the developer's home, or this core.
  if (overlaps(source, root) || overlaps(sourceUserRoot, root) || inGroup(source) || inGroup(sourceUserRoot) || inside(root, core) || inGroup(core) || inside(root, os.homedir()))
    throw new Error('Snapshot destination must not overlap source workspace, runtime storage, home or core');
  if (identityStore && (overlaps(identityStore, root) || inGroup(identityStore))) throw new Error('Snapshot destination must not overlap the development identity store');
  if (!(await fs.stat(source)).isDirectory()) throw new Error('Source workspace must be a directory');
  // A repository-local workspace also has a containing core checkout that must remain untouched.
  const sourceCore = path.dirname(source);
  if (sourceCore !== core && inside(sourceCore, root) && await fs.lstat(path.join(sourceCore, '.git')).catch(() => null))
    throw new Error('Snapshot destination must not overlap the source core checkout');
  return { source, root, sourceUserRoot, core, identityStore };
}

/** Preserve only an explicit pairing from a verified legacy primary, not sibling names found by scanning. */
async function carryLegacyBackupOwnership(groupRoot: string, value: unknown, worktree?: string): Promise<void> {
  const group = path.basename(groupRoot), backup = recoveryCopy(value, group, group);
  if (!backup || snapshotMember(group, backup.name) !== 'backup') return;
  const dir = path.join(path.dirname(groupRoot), backup.name), stat = await fs.lstat(dir).catch(absent);
  if (!stat?.isDirectory() || stat.isSymbolicLink()) return;
  // Already-receipted backups need no sidecar. Don't overwrite a sidecar or bless a damaged receipt.
  if (await readSnapshotMemberOwner(groupRoot, backup.name) || await fs.lstat(path.join(dir, RECEIPT)).catch(absent)) return;
  await recordSnapshotMember(groupRoot, backup.name, worktree);
}

export async function prepareDevSnapshot(options: DevSnapshotOptions): Promise<DevSnapshot> {
  return snapshotIndexes.run(new Map(), () => prepareDevSnapshotPass(options));
}
async function prepareDevSnapshotPass(options: DevSnapshotOptions): Promise<DevSnapshot> {
  const { source, root: groupRoot, sourceUserRoot, core, identityStore } = await devSnapshotPaths(options);
  const boundary = path.dirname(groupRoot), group = path.basename(groupRoot);
  const selection = readSnapshotSelection(groupRoot);
  const root = selection ? path.join(boundary, selection.current) : groupRoot;
  await plainParents(root);
  const generated = snapshotMember(group, path.basename(root)) === 'generation';
  if (generated && !(await readSnapshotMemberOwner(groupRoot, path.basename(root)))?.present)
    throw new Error(`Selected development generation has no matching owner record: ${root}`);
  // Index both explicit source owners, and the development identity store, before any copying; metadata only,
  // never signing contents. An alias of a store identity in any owner is then refused.
  const sources = signingFileIndex([source, sourceUserRoot]);
  snapshotIndexes.getStore()!.set(path.resolve(source), sources);
  snapshotIndexes.getStore()!.set(path.resolve(sourceUserRoot), sources);
  if (identityStore) snapshotIndexes.getStore()!.set(identityStore, signingFileIndex([identityStore]));
  await Promise.all(snapshotIndexes.getStore()!.values());
  const log = options.log ?? (() => {});
  let files = 0;
  const copied = () => { options.progress?.(++files); };
  const plugins = await devPluginStamp(source);
  const receiptFile = path.join(root, RECEIPT);
  const identityBinding = options.identityHome ? { root: canonicalFuturePath(developmentIdentityRoot(options.identityHome)), lineage: developmentLineage(groupRoot) } : undefined;
  let worktree = options.worktree ? await fs.realpath(options.worktree) : undefined;
  const existing = await fs.lstat(root).catch(absent);
  let legacyBackup: unknown;
  if (selection && !existing) throw new Error(`Selected development snapshot is missing: ${root}`);
  // An existing snapshot is an owner too: index it before any audit or copy, so its identities join the combined set.
  if (existing) await ownIndex(root);
  if (existing) {
    // Reuse audits the snapshot's own names against the combined set, so an alias of the source's identity is refused.
    if (!options.refresh) await (await ownIndex(root)).assertTree(await inputIndex(root));
    const receiptStat = await fs.lstat(receiptFile);
    if (!receiptStat.isFile() || receiptStat.isSymbolicLink() || receiptStat.nlink !== 1 || receiptStat.size > 64 * 1024) throw new Error('Unsafe development snapshot receipt');
    const receipt = JSON.parse(await readSnapshotMetadata(receiptFile, root)) as SnapshotReceipt;
    if (generated && (typeof receipt?.group !== 'string' || !sameName(receipt.group, group))) throw new Error(`Development generation does not bind to its snapshot group: ${root}`);
    if (receipt?.version !== 1 || typeof receipt.source !== 'string' || !sameFile(receipt.source, source) || typeof receipt.sourceUserRoot !== 'string' || !sameFile(receipt.sourceUserRoot, sourceUserRoot)) throw new Error('Snapshot belongs to another source; use a different --workspace destination');
    if (receipt.worktree !== undefined && (typeof receipt.worktree !== 'string' || !path.isAbsolute(receipt.worktree))) throw new Error('Invalid development snapshot owner');
    if (worktree && receipt.worktree && !sameFile(receipt.worktree, worktree)) throw new Error(`Snapshot is owned by another checkout (${receipt.worktree}); use a different --workspace destination`);
    worktree ??= receipt.worktree;
    if (identityBinding && receipt.identityStore && (typeof receipt.identityStore.root !== 'string' || !sameFile(receipt.identityStore.root, identityBinding.root) || receipt.identityStore.lineage !== identityBinding.lineage))
      throw new Error('Snapshot is bound to another development identity home; its development keys stay there. Use that XRB_HOME or a different --workspace destination.');
    if (!options.refresh) {
      const backup = !selection ? recoveryCopy(receipt.backup, group, group) : undefined;
      if (receipt.signingFileIsolation !== 1) throw new Error('Snapshot predates signing-file identity isolation. Preserve its identities and use --refresh or a new --workspace destination.');
      // Reusing copies nothing: the first step only checks the snapshot.
      options.phase?.(1, 'Checking workspace.');
      await plainParents(path.join(root, 'workspace'));
      await plainParents(path.join(root, 'home'));
      if (receipt.packageMetadata !== 1) {
        log('[dev-panel] Isolating copied package-manager metadata (no asset copies).');
        await rebasePackageMetadata(path.join(root, 'workspace'), path.join(root, 'workspace'), source, path.join(root, 'home'));
        await fs.writeFile(receiptFile, JSON.stringify({ ...receipt, packageMetadata: 1 }, null, 2));
      }
      if (receipt.embeddedProjects !== 1) log('[dev-panel] WARNING: this snapshot predates saved embedded project copying; use --refresh to adopt source project settings. Existing development edits are kept until then.');
      // Plugin code always follows the source: a snapshot running old plugin code against this core fails in ways a
      // fresh workspace never would. Plugin preferences stay development edits until an explicit refresh.
      const code = await devPluginStamp(source, 'code'), settings = await devPluginStamp(source, 'settings');
      let next: SnapshotReceipt = receipt;
      if (receipt.pluginCode !== code) {
        options.phase?.(1, 'Updating plugin code.');
        await syncPluginCode({ source, core, root, sourceUserRoot, code, log, copied });
        next = { ...next, pluginCode: code };
      } else log('[dev-panel] Source plugin code unchanged.');
      // A receipt from before the split cannot tell preference changes from code changes; it starts tracking now.
      const stale = receipt.pluginSettings !== undefined && receipt.pluginSettings !== settings;
      if (stale) log('[dev-panel] WARNING: source plugin preferences (xrb-plugins.json) changed since this snapshot was made; rerun with --refresh to adopt them.');
      next = { ...next, plugins, pluginSettings: receipt.pluginSettings ?? settings, ...(identityBinding ? { identityStore: identityBinding } : {}), ...(worktree && !receipt.worktree ? { worktree } : {}) };
      if (JSON.stringify(next) !== JSON.stringify(receipt)) await writeLayoutRecord(receiptFile, next);
      log(`[dev-panel] Reusing ${root}; development settings kept.`);
      // Prepared runtimes are not development state: they follow the regular user root on every start.
      options.phase?.(2);
      await mirrorPreparedRuntimes({ from: sourceUserRoot, to: path.join(root, 'home', '.xrbuild'), source, workspace: path.join(root, 'workspace'), log, copied });
      const reused = { ...locations(root), stale, reused: true };
      await options.prepareRuntime?.(reused);
      if (!selection) await writeLayoutRecord(`${groupRoot}${CURRENT_SUFFIX}`, { version: 1, current: group, ...(backup ? { backup } : {}) });
      return reused;
    }
    if (!generated) legacyBackup = selection ? selection.backup : receipt.backup;
  }
  const name = `${group}.g-${randomUUID()}`, final = locations(path.join(boundary, name));
  const backup = existing ? { name: path.basename(root), invocation: options.invocation ?? 'unrecorded' } : undefined;
  const snapshot = { ...final, stale: false, reused: false, ...(backup ? { backup: root } : {}) };
  await fs.mkdir(boundary, { recursive: true });
  await fs.mkdir(final.root); // Claim only this new name; never replace or rename a snapshot tree.
  let recorded = false;
  try {
    await recordSnapshotMember(groupRoot, name, worktree);
    recorded = true;
    options.phase?.(1);
    log(`[dev-panel] Copying workspace to ${final.root} (Git and build caches excluded)…`);
    await copyTree(source, final.workspace, source, true, new Set(), log, copied);
    await fs.mkdir(final.home, { recursive: true });
    await copyEmbeddedWorkingProjects({ source, core, physical: final.workspace, workspace: final.workspace, sourceUserRoot, home: final.home, log, copied });
    await adoptSourcePluginBuilds({ source, core, staged: final.workspace, final: final.workspace, log });
    options.phase?.(2);
    await mirrorPreparedRuntimes({ from: sourceUserRoot, to: path.join(final.home, '.xrbuild'), source, workspace: final.workspace, log, copied, fresh: true });
    await rebaseSavedPaths(final.workspace, [[source, final.workspace], [sourceUserRoot, path.join(final.home, '.xrbuild')]]);
    await rebasePackageMetadata(final.workspace, final.workspace, source, final.home);
    if (plugins !== await devPluginStamp(source)) throw new Error('Source plugins changed during snapshot preparation; retry when source work is idle');
    const receipt: SnapshotReceipt = { version: 1, group, source, sourceUserRoot, plugins, created: new Date().toISOString(), packageMetadata: 1, embeddedProjects: 1, signingFileIsolation: 1,
      pluginCode: await devPluginStamp(source, 'code'), pluginSettings: await devPluginStamp(source, 'settings'), ...(identityBinding ? { identityStore: identityBinding } : {}),
      ...(worktree ? { worktree } : {}) };
    await options.prepareRuntime?.(snapshot);
    // Keep legacy signing continuity before switching, without changing the old snapshot's location.
    if (existing && options.identityHome && identityBinding) await preserveLegacyDevIdentities(root, options.identityHome, identityBinding.lineage, { writeReceipt: false });
    await writeLayoutRecord(path.join(final.root, RECEIPT), receipt);
    if (legacyBackup !== undefined) {
      try { await carryLegacyBackupOwnership(groupRoot, legacyBackup, worktree); }
      catch (error) { log(`[dev-panel] Could not record legacy backup ownership for ${groupRoot}: ${(error as Error).message}. Unverified copies are kept.`); }
    }
    await writeLayoutRecord(`${groupRoot}${CURRENT_SUFFIX}`, { version: 1, current: name, ...(backup ? { backup } : {}) });
  } catch (error) {
    try {
      if (!recorded) await fs.rmdir(final.root);
      else {
        if (!(await readSnapshotMemberOwner(groupRoot, name))?.present) throw new Error('Candidate ownership changed');
        const removal = await removeOwnedTree(boundary, name);
        if (removal.result !== 'removed') throw new Error(removal.errors[0]?.error ?? removal.reason);
        await fs.unlink(`${final.root}${OWNER_SUFFIX}`);
      }
    } catch (cleanupError) {
      log(`[dev-panel] Failed candidate ${final.root} was not removed: ${(cleanupError as Error).message}. Cleanup can retry it later.`);
    }
    throw error;
  }
  log(`[dev-panel] Snapshot ready: ${final.root}. Settings are isolated; nothing syncs back.`);
  if (backup) log(`[dev-panel] Previous development settings/files retained at ${root} until the next successful start.`);
  return snapshot;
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
  // A spread of process.env keeps each name's own case, and Windows names are case-insensitive.
  const original = (name: string) => inherited[Object.keys(inherited).find(key => key.toUpperCase() === name) ?? name] ?? null;
  // XRB_DEV_PROFILE keeps the launcher's own profile (null when unset). Windows resolves Local AppData from USERPROFILE,
  // so the installed-package check (tools/pc-checks/installed-package.mjs) gives these back to the installed app.
  const profile = JSON.stringify({ HOME: original('HOME'), USERPROFILE: original('USERPROFILE'), LOCALAPPDATA: original('LOCALAPPDATA') });
  return { ...pluginEnvironment(undefined, inherited), XRB_DEV_PROFILE: profile, HOME: snapshot.home, USERPROFILE: snapshot.home, LOCALAPPDATA: path.join(snapshot.home, 'AppData', 'Local'),
    XRB_HOME: snapshot.workspace, XRB_PROJECTS_HOME: snapshot.workspace,
    XRB_DEV_SNAPSHOT: snapshot.root, COREPACK_HOME: path.join(snapshot.home, '.cache', 'corepack'),
    PNPM_HOME: path.join(snapshot.home, '.local', 'pnpm'), npm_config_store_dir: path.join(snapshot.home, '.pnpm-store'),
    npm_config_cache: path.join(snapshot.home, '.cache', 'npm') };
}
