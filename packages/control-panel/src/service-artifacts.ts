// Explicitly activated public Node dependencies. Discovery never installs into product sources.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { canonicalFuturePath } from './plugin-artifacts.ts';
import { catalogFromGeneration, containedPath, resolvePluginCatalog, withinRoot, type PluginCatalog, type ResolvedPlugin } from './extension-catalog.ts';
import { embeddedWorkspacePlan, runEmbeddedWorkspace } from './embedded-workspace.ts';
import { buildJson, buildStateDirectory, componentFingerprint, embeddedInputs, inputHash, UPGRADE_NOTE, writeBuildReceipt } from './embedded-inputs.ts';
import { JobIssue, throwIfJobCancelled, type JobContext } from './jobs.ts';
import { isRetentionLock, readOwnedLock, takeOwnedLock } from './owned-lock.ts';
import { timed } from './step-timing.ts';
import { walkFileBatches } from './file-batches.ts';
import { holdOutputLease, notifyOutputCommitted } from './workspace-output-leases.ts';

export const SERVICE_RECEIPT = 'services.json';
export const SERVICE_LOCK = 'services.lock';
export function serviceStateRoot(core: string, workspace: string) {
  const canonical = canonicalFuturePath(core);
  return path.join(canonicalFuturePath(workspace), 'build', 'services', `e-${inputHash(process.platform === 'win32' ? canonical.toLowerCase() : canonical).slice(0, 20)}`);
}
/** Installed symlinks are allowed only when their real targets remain in this exact generation. */
export async function installedFingerprint(root: string): Promise<string> {
  type Entry = { relative: string; stamp?: string; children?: Entry[] };
  const tree: Entry = { relative: '' };
  await walkFileBatches(tree, async entry => {
    const { relative } = entry, file = path.join(root, relative), stat = await fs.lstat(file);
    if (!relative && (!stat.isDirectory() || stat.isSymbolicLink())) throw new Error('Installed service workspace must be a plain directory');
    entry.stamp = `${relative}\0${stat.size}:${stat.mtimeMs}:${stat.ino}\0`;
    if (stat.isSymbolicLink()) {
      const target = await fs.realpath(file);
      if (!withinRoot(root, target)) throw new Error('Installed service dependency escapes its generation');
      entry.stamp += `l:${path.relative(root, target)}\0`; return [];
    }
    if (stat.isFile()) { if (stat.nlink !== 1) throw new Error('Installed service file uses a hard link'); return []; }
    if (!stat.isDirectory()) throw new Error('Unsupported installed service entry');
    entry.children = (await fs.readdir(file)).sort().map(name => ({ relative: relative ? `${relative}/${name}` : name }));
    return entry.children;
  });
  // Read independent identities in batches; the on-disk receipt still hashes the exact previous byte order.
  const hash = createHash('sha256');
  const write = (value: Entry) => { hash.update(value.stamp!); value.children?.forEach(write); };
  write(tree); return hash.digest('hex');
}
const COMPONENT_WORK = 'application component rebuild';

/**
 * What application components are built from: in `units` scope the shared inputs and the plugin packages with the
 * packages they depend on (an embedded app is built per app, never read from the service runtime); in `whole` scope
 * every embedded input. `whole` is the one fingerprint over everything, for the upgrade note.
 */
async function componentInputs(core: string) {
  const plan = await embeddedWorkspacePlan(core), inputs = await embeddedInputs(core, plan.excluded, plan.packages);
  if (plan.sourceFingerprint !== inputs.sourceFingerprint) throw new JobIssue('Embedded service inputs changed during validation', 'inputs-changed');
  return { fingerprint: componentFingerprint(inputs, plan.packages), whole: inputs.fingerprint, scope: inputs.scope, plan, inputs };
}
const sourceFingerprint = async (core: string) => (await componentInputs(core)).fingerprint;
/** Whether a receipt holds the one fingerprint of before per-package fingerprints, so this rebuild happens once. */
export async function preparedWithOneFingerprint(file: string, current: { fingerprint: string; whole: string }): Promise<boolean> {
  if (current.fingerprint === current.whole) return false;
  return (await buildJson(file).catch(() => null))?.inputs === current.whole;
}
export async function setupEmbeddedServices(core: string, workspace: string, ctx: JobContext, options: { recovery?: 'missing-copy' | 'automatic' } = {}) {
  throwIfJobCancelled(ctx);
  const line = (text: string) => ctx.line(text);
  const current = await timed(line, 'component inputs', () => componentInputs(core)), inputs = current.fingerprint, root = await buildStateDirectory(core, workspace, serviceStateRoot(core, workspace), true);
  const lockFile = path.join(root, SERVICE_LOCK), lock = await takeOwnedLock(lockFile, COMPONENT_WORK, text => ctx.line(text));
  const identity = { version: 1, core: canonicalFuturePath(core), source: canonicalFuturePath(path.join(core, 'embedded')), inputs };
  let started = false, committed = false;
  try {
    // Automatic recovery was authorized from a reading taken before this lock: the receipt may have changed hands since.
    if (options.recovery && !await recoveryStillSafe(root, core, workspace, options.recovery)) throw new JobIssue('Application component record changed before automatic recovery; choose Rebuild to prepare them', 'inputs-changed');
    if (await preparedWithOneFingerprint(path.join(root, SERVICE_RECEIPT), current)) ctx.line(`Application components were ${UPGRADE_NOTE}`);
    throwIfJobCancelled(ctx);
    // The setup lock excludes readers that run or build code; the panel's listing reads the last published runtime, so keep it intact until its replacement commits.
    started = true;
    // The plan and inputs computed above are used for the whole rebuild. The output is fingerprinted twice (a change while
    // it is walked fails), then the whole input fingerprint, which covers every component input, is rechecked once.
    const built = await runEmbeddedWorkspace(core, workspace, 'build', ctx, { reserveRuntime: true, components: current.scope === 'units', prepared: { plan: current.plan, before: current.inputs },
      output: async snapshot => {
        // The path readiness checks use, so the fingerprints compare alike.
        const relative = path.relative(canonicalFuturePath(workspace), snapshot).split(path.sep).join('/');
        const runtime = await containedPath(canonicalFuturePath(workspace), relative), output = await installedFingerprint(runtime);
        if (output !== await installedFingerprint(runtime)) throw new JobIssue('Service inputs/output changed during setup; retry', 'inputs-changed');
        return { relative, runtime, output };
      } });
    const { relative, runtime, output } = built.output;
    await writeBuildReceipt(path.dirname(runtime), '.xrb-service-runtime.json', { ...identity, status: 'complete', runtime: 'workspace', output }, core, workspace);
    await writeBuildReceipt(root, SERVICE_RECEIPT, { ...identity, status: 'complete', runtime: relative, output }, core, workspace, () => throwIfJobCancelled(ctx)); committed = true;
    return { runtime, packages: built.packages };
  } catch (error) {
    // A failed rebuild keeps naming the last complete generation: it is still the copy the panel lists and loads.
    if (started && !ctx.signal?.aborted) await writeBuildReceipt(root, SERVICE_RECEIPT, { ...identity, status: 'failed', ...await previousGeneration(root, core) }, core, workspace, () => throwIfJobCancelled(ctx));
    throw error;
  } finally {
    await lock.close(); await fs.unlink(lockFile);
    if (committed) notifyOutputCommitted(core, workspace);
  }
}
/**
 * `root` is the generation the receipt records while it is intact, even when `needsBuild`. `usable` is the verified
 * generation the panel may list and load from while components are out of date, being rebuilt or failed to rebuild: that
 * one, else the last complete one still on disk. Build, Publish and Run read `needsBuild`, never `usable`.
 */
export interface ServiceReadiness { root: string | null; installed: boolean; needsBuild: boolean; usable?: string | null; /** an owned receipt with no lock: the one state automatic recovery may rebuild without replacing anything it does not own */ recoverable?: true; /** another producer holds the rebuild lock: recovery waits for it and looks again */ held?: true }
export class ServiceRebuildRequired extends Error {
  readonly code = 'rebuild-required';
}


const GENERATION_PATH = /^build\/embedded\/e-[a-f0-9]{20}\/w-[a-zA-Z0-9]{6}\/workspace$/;
const OUTPUT_HASH = /^[a-f0-9]{64}$/;
/** A receipt of this source and layout; anything else is another owner's or damaged state and is never followed. */
/** A complete receipt whose output is gone is a stale record Rebuild replaces; output that is there but did not verify is damaged and kept for inspection. */
async function outputMissing(saved: any, workspace: string): Promise<boolean> {
  return await containedPath(canonicalFuturePath(workspace), saved.runtime).then(() => false, (error: NodeJS.ErrnoException) => error.code === 'ENOENT');
}
/** Under the producer lock: the receipt is still one an automatic write may replace (owned and well-formed). Recovery of a missing copy also needs a complete receipt's output absent rather than damaged; the keeper also rebuilds where no receipt exists yet. */
async function recoveryStillSafe(root: string, core: string, workspace: string, mode: 'missing-copy' | 'automatic'): Promise<boolean> {
  const saved = await containedPath(root, SERVICE_RECEIPT).then(buildJson).catch(() => null);
  if (mode === 'automatic') {
    // The keeper rebuilds a stale copy, so an intact complete output is fine; output that is there but fails its recorded fingerprint is kept for inspection, as are unreadable records.
    if (saved === null) return await fs.lstat(path.join(root, SERVICE_RECEIPT)).then(() => false, (error: NodeJS.ErrnoException) => error.code === 'ENOENT');
    if (!recoverableReceipt(saved, core)) return false;
    return saved.status !== 'complete' || await outputMissing(saved, workspace) || await lastGoodGeneration(core, workspace, root, saved).catch(() => null) !== null;
  }
  return recoverableReceipt(saved, core) && (saved.status !== 'complete' || await outputMissing(saved, workspace));
}
/** A receipt that unlocked readiness would also accept: owned, a known status and, when complete, a well-formed pointer. */
function recoverableReceipt(saved: any, core: string): boolean {
  if (!ownedReceipt(saved, core)) return false;
  if (saved.status === 'failed' || saved.status === 'building') return true;
  return saved.status === 'complete' && typeof saved.runtime === 'string' && /^build\/embedded\/e-[a-f0-9]{20}\/w-[a-zA-Z0-9]{6}\/workspace$/.test(saved.runtime)
    && typeof saved.output === 'string' && /^[a-f0-9]{64}$/.test(saved.output);
}
function ownedReceipt(saved: any, core: string): any {
  return saved?.version === 1 && saved.core === canonicalFuturePath(core) && saved.source === canonicalFuturePath(path.join(core, 'embedded'))
    && typeof saved.inputs === 'string' && /^[a-f0-9]{64}$/.test(saved.inputs) ? saved : null;
}
/** What a failed receipt carries forward: the complete generation of the receipt it replaces, or the one that receipt carried. */
async function previousGeneration(root: string, core: string): Promise<{ lastGood?: { runtime: string; output: string } }> {
  const saved = ownedReceipt(await containedPath(root, SERVICE_RECEIPT).then(buildJson).catch(() => null), core);
  const named = saved?.status === 'complete' ? saved : saved?.status === 'failed' ? saved.lastGood : null;
  return named && GENERATION_PATH.test(String(named.runtime)) && OUTPUT_HASH.test(String(named.output)) ? { lastGood: { runtime: named.runtime, output: named.output } } : {};
}
/**
 * The generation that may be loaded while the current one is not ready, or null. It must be a complete generation of this
 * source whose files still hash to what its build recorded, named by a valid receipt; anything else is never used.
 */
async function lastGoodGeneration(core: string, workspace: string, state: string, named: { runtime?: unknown; output?: unknown } | null | undefined): Promise<string | null> {
  const expected = canonicalFuturePath(path.join(workspace, 'build', 'embedded', path.basename(state)));
  const verified = async (relative: string, output: string): Promise<string | null> => {
    const runtime = await containedPath(canonicalFuturePath(workspace), relative).catch(() => null);
    if (!runtime || !withinRoot(expected, runtime)) return null;
    return await installedFingerprint(runtime).then(value => value === output, () => false) ? runtime : null;
  };
  if (named && GENERATION_PATH.test(String(named.runtime)) && OUTPUT_HASH.test(String(named.output))) return verified(String(named.runtime), String(named.output));
  // Without a pointer in the receipt no generation is trusted: a marker alone is written before the receipt commits.
  return null;
}

/** Only owned, structurally valid stale/failed state is eligible for automatic rebuilding. */
type Measure = <T>(label: string, work: () => Promise<T>) => Promise<T>;
export async function embeddedServiceReadiness(core: string, workspace: string, measure: Measure = (_label, work) => work()): Promise<ServiceReadiness> {
  if (!await fs.lstat(path.join(core, 'embedded')).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; }))
    return { root: null, installed: false, needsBuild: false };
  const state = await buildStateDirectory(core, workspace, serviceStateRoot(core, workspace));
  if (!await fs.lstat(state).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; })) return { root: null, installed: false, needsBuild: false };
  // A held lock means the components are not ready: readers stay blocked and ask for Rebuild, which replaces a leftover
  // from an interrupted rebuild or explains in its output what holds it. Read-only here.
  const outdated = async (saved: any, lock: 'none' | 'stale' | 'active' | 'unknown' = 'none'): Promise<ServiceReadiness> => {
    // One inventory of the generation serves both the listing and the recovery decision.
    const usable = await lastGoodGeneration(core, workspace, state, ownedReceipt(saved, core) ? saved.status === 'complete' ? saved : saved.status === 'failed' || saved.status === 'building' ? saved.lastGood : null : null).catch(() => null);
    // Whether a complete receipt's missing output may be replaced is asked only where recovery could be authorized at all.
    const eligible = lock !== 'active' && lock !== 'unknown' && recoverableReceipt(saved, core);
    const intact = eligible && (saved.status !== 'complete' || !!usable || await outputMissing(saved, workspace));
    return { root: null, installed: true, needsBuild: true, usable,
      ...(lock === 'active' ? { held: true as const } : intact ? { recoverable: true as const } : {}) };
  };
  const lock = await readOwnedLock(path.join(state, SERVICE_LOCK));
  // A lock whose owner is gone is an interrupted rebuild: with a receipt of its own the product may rebuild it by itself.
  if (lock.kind !== 'none' && !await isRetentionLock(path.join(state, SERVICE_LOCK)))
    return outdated(await containedPath(state, SERVICE_RECEIPT).then(buildJson).catch(() => null), lock.kind);
  const receipt = await containedPath(state, SERVICE_RECEIPT).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!receipt) return { root: null, installed: false, needsBuild: false };
  const saved = await buildJson(receipt);
  if (saved?.version !== 1 || saved.core !== canonicalFuturePath(core) || saved.source !== canonicalFuturePath(path.join(core, 'embedded'))
    || typeof saved.inputs !== 'string' || !/^[a-f0-9]{64}$/.test(saved.inputs)) throw new Error('Application component state is invalid or belongs to another source; preserve it for recovery before retrying Rebuild');
  if (saved.status === 'failed' || saved.status === 'building') return outdated(saved);
  if (saved.status !== 'complete' || typeof saved.runtime !== 'string' || !/^build\/embedded\/e-[a-f0-9]{20}\/w-[a-zA-Z0-9]{6}\/workspace$/.test(saved.runtime)
    || typeof saved.output !== 'string' || !/^[a-f0-9]{64}$/.test(saved.output)) throw new Error('Application component state is incomplete or belongs to another source; inspect preserved state before retrying Rebuild');
  const expected = canonicalFuturePath(path.join(workspace, 'build', 'embedded', path.basename(state)));
  // A recorded runtime that was deleted afterwards is a stale record, not unsafe state: Rebuild replaces it.
  const runtime = await containedPath(canonicalFuturePath(workspace), saved.runtime).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!runtime) return outdated(saved);
  const unsafe = () => new Error('Installed application component output changed or is unsafe; inspect preserved files before retrying Rebuild');
  if (!withinRoot(expected, runtime)) throw unsafe();
  const [output, inputs] = await Promise.allSettled([
    measure('installed component inventory', () => installedFingerprint(runtime)),
    measure('component inputs and plan', () => sourceFingerprint(core)),
  ]);
  if (output.status === 'rejected') throw output.reason;
  if (output.value !== saved.output) throw unsafe();
  // Sources that cannot be fingerprinted (a plugin renamed or removed so the lockfile no longer matches) are out of date, not a fault of the copy: it stays usable and Rebuild reports the real problem.
  if (inputs.status === 'rejected') return { root: runtime, installed: true, needsBuild: true, usable: runtime };
  return { root: runtime, installed: true, needsBuild: saved.inputs !== inputs.value, usable: runtime };
}
/**
 * The generation to use, and whether components are installed. By default components that need a build throw
 * ServiceRebuildRequired. `stale: 'allow'` is for listing and loading what a panel already offers: it returns the verified
 * last good generation, and throws only when there is none. Never use it where outdated code would be run or built.
 */
export async function embeddedServiceRuntime(core: string, workspace: string, reading = embeddedServiceReadiness(core, workspace), options: { stale?: 'allow' } = {}): Promise<{ root: string | null; installed: boolean; outdated?: true }> {
  const state = await reading;
  if (state.needsBuild) {
    if (options.stale === 'allow' && state.usable) return { root: state.usable, installed: state.installed, outdated: true };
    throw new ServiceRebuildRequired('Application components changed or their rebuild failed or is unfinished; choose Rebuild to prepare them');
  }
  return { root: state.root, installed: state.installed };
}
export async function rebuildServiceInputs(core: string, workspace: string, ctx: JobContext): Promise<boolean> {
  if (!(await embeddedServiceReadiness(core, workspace)).needsBuild) return false;
  ctx.line('Rebuild: prepare application components…');
  await setupEmbeddedServices(core, workspace, ctx);
  ctx.line('Application components are ready.');
  return true;
}
export async function serviceModuleFile(plugin: ResolvedPlugin, sourceFile: string, workspace: string, core?: string) {
  if (plugin.origin !== 'bundled' || !core) return { file: sourceFile, runtimeRoot: null };
  // A plugin read from a built copy loads its code from that same copy; the receipt is not read again, so a newer one cannot pair new code with these declarations.
  const runtime = plugin.declarationRoot ? { root: path.dirname(path.dirname(plugin.declarationRoot)) } : await embeddedServiceRuntime(core, workspace, undefined, { stale: 'allow' });
  if (!runtime.root) return { file: sourceFile, runtimeRoot: null };
  // Loaded modules stay in use for this process's life: its lease lapses when the process ends.
  const generation = path.dirname(runtime.root);
  await holdOutputLease(path.dirname(generation), path.basename(generation), 'service-runtime');
  const relative = path.relative(canonicalFuturePath(path.join(core, 'embedded')), sourceFile).split(path.sep).join('/');
  return { file: await containedPath(runtime.root, relative), runtimeRoot: runtime.root };
}

/**
 * The plugin catalog for loading services without a discovery snapshot: bundled plugins from the one built copy that may be
 * used now, even while components are out of date, with the user's preferences live. Without such a copy it is the live one.
 */
export async function installedCatalog(workspace: string, core: string | undefined, includeDisabled = false): Promise<PluginCatalog> {
  const live = await resolvePluginCatalog(workspace, core, includeDisabled);
  if (!core) return live;
  const used = await embeddedServiceRuntime(core, workspace, undefined, { stale: 'allow' }).catch(() => null);
  return used?.root ? catalogFromGeneration(live, used.root, core, workspace, includeDisabled) : live;
}
