// Explicitly activated public Node dependencies. Discovery never installs into product sources.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { canonicalFuturePath } from './plugin-artifacts.ts';
import { containedPath, withinRoot, type ResolvedPlugin } from './extension-catalog.ts';
import { embeddedWorkspacePlan, runEmbeddedWorkspace } from './embedded-workspace.ts';
import { buildJson, buildStateDirectory, componentFingerprint, embeddedInputs, embeddedInputsStamp, inputHash, UPGRADE_NOTE, writeBuildReceipt } from './embedded-inputs.ts';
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
/**
 * Readiness is asked many times a minute (plugin discovery, the host notice, the keeper pass), and each ask used to hash
 * every component input. The answers are shared instead: the source fingerprint is hashed again only when a walk of file
 * sizes and modification times (embeddedInputsStamp) moved, and a generation's installed fingerprint is kept until the
 * components are rebuilt, since a generation is written once. Concurrent callers share one run; a failure is not kept.
 */
const sourceReads = new Map<string, { stamp: string; value: Promise<string> }>();
const installedReads = new Map<string, Promise<string>>();
const readKey = (core: string) => canonicalFuturePath(core);
export function dropServiceReadiness(core: string): void {
  sourceReads.delete(readKey(core));
  const prefix = `${readKey(core)}\0`;
  for (const key of installedReads.keys()) if (key.startsWith(prefix)) installedReads.delete(key);
}
async function sourceFingerprint(core: string): Promise<string> {
  const key = readKey(core), stamp = await embeddedInputsStamp(core), held = sourceReads.get(key);
  if (held?.stamp === stamp) return held.value;
  const value = componentInputs(core).then(inputs => inputs.fingerprint);
  const entry = { stamp, value };
  sourceReads.set(key, entry);
  value.catch(() => { if (sourceReads.get(key) === entry) sourceReads.delete(key); });
  return value;
}
function installedOutput(core: string, runtime: string): Promise<string> {
  const key = `${readKey(core)}\0${runtime}`, held = installedReads.get(key);
  if (held) return held;
  const value = installedFingerprint(runtime);
  installedReads.set(key, value);
  value.catch(() => { if (installedReads.get(key) === value) installedReads.delete(key); });
  return value;
}
/** Whether a receipt holds the one fingerprint of before per-package fingerprints, so this rebuild happens once. */
export async function preparedWithOneFingerprint(file: string, current: { fingerprint: string; whole: string }): Promise<boolean> {
  if (current.fingerprint === current.whole) return false;
  return (await buildJson(file).catch(() => null))?.inputs === current.whole;
}
export async function setupEmbeddedServices(core: string, workspace: string, ctx: JobContext) {
  throwIfJobCancelled(ctx);
  const line = (text: string) => ctx.line(text);
  const current = await timed(line, 'component inputs', () => componentInputs(core)), inputs = current.fingerprint, root = await buildStateDirectory(core, workspace, serviceStateRoot(core, workspace), true);
  const lockFile = path.join(root, SERVICE_LOCK), lock = await takeOwnedLock(lockFile, COMPONENT_WORK, text => ctx.line(text));
  const identity = { version: 1, core: canonicalFuturePath(core), source: canonicalFuturePath(path.join(core, 'embedded')), inputs };
  let started = false, committed = false;
  try {
    if (await preparedWithOneFingerprint(path.join(root, SERVICE_RECEIPT), current)) ctx.line(`Application components were ${UPGRADE_NOTE}`);
    throwIfJobCancelled(ctx);
    // The setup lock already excludes readers. Keep the last published runtime intact until its replacement commits.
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
    if (started && !ctx.signal?.aborted) await writeBuildReceipt(root, SERVICE_RECEIPT, { ...identity, status: 'failed' }, core, workspace, () => throwIfJobCancelled(ctx));
    throw error;
  } finally {
    await lock.close(); await fs.unlink(lockFile);
    // Dropped whether or not it committed: a failed rebuild leaves a receipt the next read must see.
    dropServiceReadiness(core);
    if (committed) notifyOutputCommitted(core, workspace);
  }
}
export interface ServiceReadiness { root: string | null; installed: boolean; needsBuild: boolean }
export class ServiceRebuildRequired extends Error {
  readonly code = 'rebuild-required';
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
  if ((await readOwnedLock(path.join(state, SERVICE_LOCK))).kind !== 'none' && !await isRetentionLock(path.join(state, SERVICE_LOCK))) return { root: null, installed: true, needsBuild: true };
  const receipt = await containedPath(state, SERVICE_RECEIPT).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!receipt) return { root: null, installed: false, needsBuild: false };
  const saved = await buildJson(receipt);
  if (saved?.version !== 1 || saved.core !== canonicalFuturePath(core) || saved.source !== canonicalFuturePath(path.join(core, 'embedded'))
    || typeof saved.inputs !== 'string' || !/^[a-f0-9]{64}$/.test(saved.inputs)) throw new Error('Application component state is invalid or belongs to another source; preserve it for recovery before retrying Rebuild');
  if (saved.status === 'failed' || saved.status === 'building') return { root: null, installed: true, needsBuild: true };
  if (saved.status !== 'complete' || typeof saved.runtime !== 'string' || !/^build\/embedded\/e-[a-f0-9]{20}\/w-[a-zA-Z0-9]{6}\/workspace$/.test(saved.runtime)
    || typeof saved.output !== 'string' || !/^[a-f0-9]{64}$/.test(saved.output)) throw new Error('Application component state is incomplete or belongs to another source; inspect preserved state before retrying Rebuild');
  const expected = canonicalFuturePath(path.join(workspace, 'build', 'embedded', path.basename(state)));
  // A recorded runtime that was deleted afterwards is a stale record, not unsafe state: Rebuild replaces it.
  const runtime = await containedPath(canonicalFuturePath(workspace), saved.runtime).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!runtime) return { root: null, installed: true, needsBuild: true };
  const unsafe = () => new Error('Installed application component output changed or is unsafe; inspect preserved files before retrying Rebuild');
  if (!withinRoot(expected, runtime)) throw unsafe();
  const [output, inputs] = await Promise.allSettled([
    measure('installed component inventory', () => installedOutput(core, runtime)),
    measure('component inputs and plan', () => sourceFingerprint(core)),
  ]);
  if (output.status === 'rejected') throw output.reason;
  if (output.value !== saved.output) throw unsafe();
  if (inputs.status === 'rejected') throw inputs.reason;
  return { root: runtime, installed: true, needsBuild: saved.inputs !== inputs.value };
}
export async function embeddedServiceRuntime(core: string, workspace: string, reading = embeddedServiceReadiness(core, workspace)): Promise<{ root: string | null; installed: boolean }> {
  const state = await reading;
  if (state.needsBuild) throw new ServiceRebuildRequired('Application components changed or their rebuild failed or is unfinished; choose Rebuild to prepare them');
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
  const runtime = await embeddedServiceRuntime(core, workspace);
  if (!runtime.root) return { file: sourceFile, runtimeRoot: null };
  // Loaded modules stay in use for this process's life: its lease lapses when the process ends.
  const generation = path.dirname(runtime.root);
  await holdOutputLease(path.dirname(generation), path.basename(generation), 'service-runtime');
  const relative = path.relative(canonicalFuturePath(path.join(core, 'embedded')), sourceFile).split(path.sep).join('/');
  return { file: await containedPath(runtime.root, relative), runtimeRoot: runtime.root };
}
