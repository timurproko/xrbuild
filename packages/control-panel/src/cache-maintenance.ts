// Conservative, explicit reclamation: working generations and package stores of other lock files, never published
// runtime snapshots or the store of the current lock file. Below it, the automatic bounded retention of generated
// output (workspace-output-retention.ts) is scheduled: after a producer commits, on the last lease release and once
// after panel readiness, asynchronously and never as part of the producer's or the panel's own result.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { buildJson, buildStateDirectory, lockPackageStore, packageStoreLock, PACKAGE_STORE_NAME, workspacePackageStoreKey } from './embedded-inputs.ts';
import { embeddedStateRoot, EMBEDDED_LOCK, EMBEDDED_RECEIPT } from './embedded-workspace.ts';
import { projectBuildRoot, PROJECT_BUILD_LOCK, PROJECT_BUILD_RECEIPT } from './project-build.ts';
import { canonicalFuturePath } from './plugin-artifacts.ts';
import { containedPath, withinRoot } from './extension-catalog.ts';
import { assertWritablePath } from './project-access.ts';
import type { Project } from './projects.ts';
import { projectStorageKey } from './project-run-settings.ts';
import { HttpError } from './http.ts';
import { keepProtection, pruneWorkspaceOutputs, retentionRoots, retentionSummary, STARTUP_MAX_REMOVALS, type RetentionIo, type RetentionReport, type RetentionTarget } from './workspace-output-retention.ts';
import { onRetentionTrigger, type ProcessProbe, type RetentionTrigger } from './workspace-output-leases.ts';

export interface CacheScope { core: string; workspace: string; project?: Project }
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const GENERATION_NAME = /^w-[a-zA-Z0-9]{6}$/;
/** What cleanup may name: a working generation, or (in the core's embedded state) a package store. */
const reclaimable = (name: string) => GENERATION_NAME.test(name) || PACKAGE_STORE_NAME.test(name);
function location(scope: CacheScope) {
  const { core, workspace, project } = scope;
  if (project && project.origin !== 'bundled') throw new HttpError(409, 'Cache maintenance requires a bundled project');
  return project ? { root: projectBuildRoot(core, workspace, project), lock: PROJECT_BUILD_LOCK, receipt: PROJECT_BUILD_RECEIPT } : { root: embeddedStateRoot(core, workspace), lock: EMBEDDED_LOCK, receipt: EMBEDDED_RECEIPT };
}
async function exists(file: string) { return fs.lstat(file).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; }); }
async function tree(root: string, original = root) {
  const hash = createHash('sha256'); let bytes = 0, files = 0;
  const visit = async (file: string, relative = '') => {
    const stat = await fs.lstat(file);
    hash.update(`${relative}\0${stat.ino}:${stat.size}:${stat.mtimeMs}\0`);
    if (stat.isSymbolicLink()) {
      const link = await fs.readlink(file), target = path.resolve(path.dirname(path.join(original, relative)), link);
      if (!withinRoot(original, target)) throw new Error('Working cache contains a link outside its generation');
      hash.update(`link:${link}`); files++; return;
    }
    if (stat.isFile()) { if (stat.nlink !== 1) throw new Error('Working cache contains a hard link'); bytes += stat.size; files++; return; }
    if (!stat.isDirectory()) throw new Error('Working cache contains an unsupported entry');
    for (const name of (await fs.readdir(file)).sort()) {
      if (['.git', '.xrbuild', 'keep'].includes(name.toLowerCase())) throw new Error('Working cache contains protected Git/private/KEEP data');
      await visit(path.join(file, name), relative ? `${relative}/${name}` : name);
    }
  };
  await visit(root); return { fingerprint: hash.digest('hex'), bytes, files };
}
async function ancestorProtection(root: string, scope: CacheScope) {
  // The same KEEP rule automatic retention applies: from the cache up to the selected workspace, and the task's core.
  const refusal = await keepProtection(root, scope.workspace, scope.core);
  if (refusal === 'root-outside-selected-workspace') throw new Error('Cache escapes its selected workspace');
  if (refusal) throw new Error('Cache is covered by a KEEP preservation marker');
}
export interface CacheReview {
  revision: string; candidates: Array<{ name: string; bytes: number; files: number }>; retained: Array<{ name: string; reason: string }>; problem: string | null;
}
async function inspect(scope: CacheScope, ownLock = false): Promise<CacheReview & { fingerprints: Record<string, string> }> {
  const target = location(scope), candidates: CacheReview['candidates'] = [], retained: CacheReview['retained'] = [], fingerprints: Record<string, string> = {};
  const empty = { revision: digest('absent'), candidates, retained, problem: null, fingerprints };
  try {
    await buildStateDirectory(scope.core, scope.workspace, target.root); await ancestorProtection(target.root, scope);
    if (!await exists(target.root)) return empty;
    if (!ownLock && await exists(path.join(target.root, target.lock))) throw new Error('Cache builder/maintenance lock exists; verify the writer before recovery');
    const receipt = await buildJson(await containedPath(target.root, target.receipt));
    if (receipt.version !== 1 || receipt.core !== canonicalFuturePath(scope.core) || !['complete', 'failed'].includes(receipt.status)
      || typeof receipt.working !== 'string' || !/^w-[a-zA-Z0-9]{6}$/.test(receipt.working)) throw new Error('Cache has unknown/incomplete ownership or current-generation state; retained for review');
    if (scope.project && (receipt.source !== canonicalFuturePath(scope.project.dir) || receipt.key !== projectStorageKey(scope.project))) throw new Error('Cache belongs to another project');
    if (!scope.project && receipt.source !== canonicalFuturePath(path.join(scope.core, 'embedded'))) throw new Error('Cache belongs to another product workspace');
    // Package stores are shared by the installs of one lock file; the current lock file's store is kept.
    const currentStore = scope.project ? null : `store-${workspacePackageStoreKey(path.join(canonicalFuturePath(scope.core), 'embedded'))}`;
    for (const name of (await fs.readdir(target.root)).sort()) {
      if (!scope.project && PACKAGE_STORE_NAME.test(name)) {
        if (name === currentStore) { retained.push({ name, reason: 'package store of the current lock file' }); continue; }
        const candidate = await containedPath(target.root, name), stat = await fs.lstat(candidate);
        if (!stat.isDirectory() || stat.isSymbolicLink()) { retained.push({ name, reason: 'not a plain package store directory' }); continue; }
        if (await exists(packageStoreLock(candidate))) { retained.push({ name, reason: 'in use by an install' }); continue; }
        try { const state = await tree(candidate); fingerprints[name] = state.fingerprint; candidates.push({ name, bytes: state.bytes, files: state.files }); }
        catch (error) { retained.push({ name, reason: (error as Error).message }); }
        continue;
      }
      if (!GENERATION_NAME.test(name)) continue;
      if (name === receipt.working) { retained.push({ name, reason: 'current or diagnostic working generation' }); continue; }
      const candidate = await containedPath(target.root, name), stat = await fs.lstat(candidate);
      if (!stat.isDirectory() || stat.isSymbolicLink()) { retained.push({ name, reason: 'not a plain working directory' }); continue; }
      if (await exists(path.join(candidate, '.xrb-service-runtime.json'))) { retained.push({ name, reason: 'reserved or published service runtime; may still be in use' }); continue; }
      try {
        let ownership;
        try { ownership = await buildJson(await containedPath(candidate, '.xrb-working.json')); }
        catch { throw new Error('Working generation ownership is unknown or malformed'); }
        if (ownership.version !== 1 || ownership.core !== canonicalFuturePath(scope.core) || ownership.workspace !== canonicalFuturePath(scope.workspace) || ownership.cacheRoot !== canonicalFuturePath(target.root) || ownership.generation !== name || ownership.source !== canonicalFuturePath(path.join(scope.core, 'embedded')) || !['complete', 'failed'].includes(ownership.status)) throw new Error('Working generation ownership is unknown, foreign or incomplete');
        const state = await tree(candidate); fingerprints[name] = state.fingerprint; candidates.push({ name, bytes: state.bytes, files: state.files });
      } catch (error) { retained.push({ name, reason: (error as Error).message }); }
    }
    return { revision: digest(JSON.stringify({ core: canonicalFuturePath(scope.core), workspace: canonicalFuturePath(scope.workspace), target: target.root, receipt, fingerprints, retained })), candidates, retained, problem: null, fingerprints };
  } catch (error) { return { ...empty, problem: (error as Error).message }; }
}
export async function reviewWorkingCache(scope: CacheScope): Promise<CacheReview> {
  const { fingerprints: _private, ...review } = await inspect(scope); return review;
}
export async function cleanWorkingCache(scope: CacheScope, request: { revision?: unknown; generations?: unknown; confirm?: unknown }, signal?: AbortSignal) {
  if (!request || typeof request !== 'object' || Array.isArray(request) || Object.keys(request).some(key => !['revision', 'generations', 'confirm'].includes(key)) || request.confirm !== true || typeof request.revision !== 'string' || !Array.isArray(request.generations) || !request.generations.length || request.generations.some(name => typeof name !== 'string' || !reclaimable(name)) || new Set(request.generations).size !== request.generations.length)
    throw new HttpError(400, 'Confirm an explicit reviewed set of working generations and package stores');
  signal?.throwIfAborted();
  const target = location(scope), reviewed = await inspect(scope);
  if (reviewed.problem || reviewed.revision !== request.revision || request.generations.some(name => !Object.hasOwn(reviewed.fingerprints, name))) throw new HttpError(409, 'Cache review is stale or unsafe; review it again');
  await buildStateDirectory(scope.core, scope.workspace, target.root); await ancestorProtection(target.root, scope);
  const file = path.join(target.root, target.lock), lock = await fs.open(file, 'wx', 0o600).catch((error: NodeJS.ErrnoException) => { if (error.code === 'EEXIST') throw new HttpError(409, 'Cache builder/maintenance lock exists'); throw error; });
  const removed: string[] = [];
  try {
    await lock.writeFile(JSON.stringify({ pid: process.pid, maintenance: true, started: new Date().toISOString() }));
    const current = await inspect(scope, true);
    if (current.problem || current.revision !== request.revision) throw new HttpError(409, 'Cache changed after review; no deletion started');
    for (const name of request.generations) {
      signal?.throwIfAborted();
      const source = await containedPath(target.root, name), expected = reviewed.fingerprints[name];
      // An install from a package store holds the store's own lock: cleanup takes it too and never waits for one.
      const release = PACKAGE_STORE_NAME.test(name) ? await lockPackageStore(source, { line() {} }, { wait: false }).catch((error: Error) => { throw new HttpError(409, `${error.message}; cleanup stopped`); }) : null;
      const quarantine = path.join(target.root, `q-${randomUUID()}`);
      try {
        if ((await tree(source)).fingerprint !== expected) throw new HttpError(409, 'Working generation changed; cleanup stopped');
        assertWritablePath(scope.core, scope.workspace, quarantine);
        signal?.throwIfAborted();
        await fs.rename(source, quarantine);
      } finally { await release?.(); }
      // Never follow links: absolute pnpm junction targets still name the original generation after rename.
      if ((await tree(quarantine, source)).fingerprint !== expected) throw new HttpError(409, 'Quarantined generation changed; retained for manual review');
      await ancestorProtection(target.root, scope);
      await fs.rm(quarantine, { recursive: true, force: false }); removed.push(name);
    }
    return { removed };
  } finally { await lock.close(); await fs.unlink(file); }
}

// --- Automatic bounded retention -------------------------------------------------------------------------------------

export interface OutputRetentionConfig {
  /** Cleanup ledger file: the selected original home's (an injected sibling root in tests). */
  ledger: string;
  core: string;
  workspace: string;
  projects?: string;
  log?: (line: string) => void;
  probe?: ProcessProbe;
  bootTime?: number;
  now?: () => number;
  /** Delay after panel readiness before the startup pass (default 5 s), and after a commit (default 1 s, coalescing). */
  idleDelayMs?: number;
  commitDelayMs?: number;
  /** Removals per startup pass (default STARTUP_MAX_REMOVALS); post-commit and lease-release passes are unbounded. */
  maxRemovals?: number;
  io?: Partial<RetentionIo>;
}
/** What one pass covers: some roots or all (null), and whether the startup removal cap applies. */
interface RetentionScope { roots: string[] | null; capped: boolean }
const scopeOf = (trigger: RetentionTrigger): RetentionScope => trigger.kind === 'lease-release' ? { roots: [trigger.root], capped: false } : { roots: null, capped: trigger.kind === 'startup-idle' };
/** A trigger joining a queued pass widens it: roots are united, and an uncapped all-roots trigger (a commit) lifts the cap. */
function widenScope(scope: RetentionScope, next: RetentionScope): void {
  const lifts = (item: RetentionScope) => item.roots === null && !item.capped;
  scope.capped = !lifts(scope) && !lifts(next) && (scope.capped || next.capped);
  scope.roots = scope.roots === null || next.roots === null ? null : [...new Set([...scope.roots, ...next.roots])];
}
let retention: { config: OutputRetentionConfig; running: Promise<RetentionReport | null> | null; queued: { scope: RetentionScope; promise: Promise<RetentionReport | null> } | null } | null = null;
const within = (root: string, file: string) => { const relative = path.relative(path.resolve(root), path.resolve(file)); return !!relative && !relative.startsWith('..') && !path.isAbsolute(relative); };

/** Enables automatic retention for one selected core/workspace (the panel does this once it is ready); null disables. */
export function configureOutputRetention(config: OutputRetentionConfig | null): void {
  retention = config ? { config, running: null, queued: null } : null;
  onRetentionTrigger(config ? trigger => { void scheduleOutputRetention(trigger); } : null);
}

/** One pass. Every failure, including an unavailable ledger, is reported and logged; it never throws. */
export async function runOutputRetention(config: OutputRetentionConfig, trigger: RetentionTrigger): Promise<RetentionReport> {
  return runScopedRetention(config, scopeOf(trigger));
}
async function runScopedRetention(config: OutputRetentionConfig, scope: RetentionScope): Promise<RetentionReport> {
  let targets: RetentionTarget[];
  try {
    targets = await retentionRoots({ core: config.core, workspace: config.workspace, projects: config.projects });
    const same = (a: string, b: string) => path.relative(canonicalFuturePath(a), canonicalFuturePath(b)) === '';
    const roots = scope.roots;
    if (roots) targets = targets.filter(target => roots.some(root => same(target.root, root)));
  } catch (error) {
    const message = `Output retention could not list its roots: ${(error as Error).message}`;
    config.log?.(message);
    return { roots: [], outcomes: [], removedBytes: 0, retainedBytes: 0, unknownSizes: 0, ledgerError: message };
  }
  const report = await pruneWorkspaceOutputs({ targets, ledger: config.ledger, probe: config.probe, bootTime: config.bootTime, now: config.now, io: config.io,
    maxRemovals: scope.capped ? config.maxRemovals ?? STARTUP_MAX_REMOVALS : config.maxRemovals });
  config.log?.(`[panel] ${retentionSummary(report)}`);
  return report;
}

/**
 * Schedules a pass for a trigger and returns its report (null when retention is not configured or the trigger is not
 * this workspace's). Passes never overlap: triggers during a pass coalesce into one follow-up pass, widened to cover
 * every joined trigger's roots (a joining commit also lifts the startup removal cap). The startup pass
 * waits for an idle delay on an unreferenced timer, so it never holds up startup or process exit.
 */
export function scheduleOutputRetention(trigger: RetentionTrigger): Promise<RetentionReport | null> {
  const state = retention;
  if (!state) return Promise.resolve(null);
  const { config } = state;
  if (trigger.kind === 'commit' && (path.resolve(trigger.core) !== path.resolve(config.core) || path.resolve(trigger.workspace) !== path.resolve(config.workspace))) return Promise.resolve(null);
  if (trigger.kind === 'lease-release' && !within(config.workspace, trigger.root) && !(config.projects && within(config.projects, trigger.root))) return Promise.resolve(null);
  if (state.queued) { widenScope(state.queued.scope, scopeOf(trigger)); return state.queued.promise; }
  const delay = trigger.kind === 'startup-idle' ? config.idleDelayMs ?? 5000 : trigger.kind === 'commit' ? config.commitDelayMs ?? 1000 : 0;
  const scope = scopeOf(trigger);
  const start = (): Promise<RetentionReport | null> => new Promise(resolve => {
    const timer = setTimeout(() => {
      if (retention !== state) { resolve(null); return; }
      state.queued = null;
      const pass = runScopedRetention(config, scope).catch(error => { config.log?.(`[panel] Output retention failed: ${(error as Error).message}`); return null; });
      const tracked: Promise<RetentionReport | null> = pass.finally(() => { if (state.running === tracked) state.running = null; });
      state.running = tracked;
      resolve(pass);
    }, delay);
    timer.unref?.();
  });
  const promise = (state.running ? state.running.then(start) : start());
  state.queued = { scope, promise };
  return promise;
}
