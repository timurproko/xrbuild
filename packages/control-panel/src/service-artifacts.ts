// Explicitly activated public Node dependencies. Discovery never installs into product sources.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { canonicalFuturePath } from './plugin-artifacts.ts';
import { containedPath, withinRoot, type ResolvedPlugin } from './extension-catalog.ts';
import { embeddedWorkspacePlan, runEmbeddedWorkspace } from './embedded-workspace.ts';
import { buildJson, buildStateDirectory, embeddedInputs, inputHash, writeBuildReceipt } from './embedded-inputs.ts';
import type { JobContext } from './jobs.ts';

export const SERVICE_RECEIPT = 'services.json';
export const SERVICE_LOCK = 'services.lock';
export function serviceStateRoot(core: string, workspace: string) {
  const canonical = canonicalFuturePath(core);
  return path.join(canonicalFuturePath(workspace), 'build', 'services', `e-${inputHash(process.platform === 'win32' ? canonical.toLowerCase() : canonical).slice(0, 20)}`);
}
/** Installed symlinks are allowed only when their real targets remain in this exact generation. */
export async function installedFingerprint(root: string): Promise<string> {
  const hash = createHash('sha256');
  const visit = async (file: string, relative = '') => {
    const stat = await fs.lstat(file);
    hash.update(`${relative}\0${stat.size}:${stat.mtimeMs}:${stat.ino}\0`);
    if (stat.isSymbolicLink()) {
      const target = await fs.realpath(file);
      if (!withinRoot(root, target)) throw new Error('Installed service dependency escapes its generation');
      hash.update(`l:${path.relative(root, target)}\0`); return;
    }
    if (stat.isFile()) { if (stat.nlink !== 1) throw new Error('Installed service file uses a hard link'); return; }
    if (!stat.isDirectory()) throw new Error('Unsupported installed service entry');
    for (const name of (await fs.readdir(file)).sort()) await visit(path.join(file, name), relative ? `${relative}/${name}` : name);
  };
  const stat = await fs.lstat(root);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Installed service workspace must be a plain directory');
  await visit(root); return hash.digest('hex');
}
/**
 * Who holds the application component lock. The writer records its process; a lock whose process is no longer running
 * was left by an interrupted rebuild (a closed or restarted panel) and is safe to replace. Anything else stays untouched.
 */
type ServiceLock = { kind: 'none' } | { kind: 'stale' | 'active'; pid: number; text: string } | { kind: 'unknown' };
async function serviceLock(file: string): Promise<ServiceLock> {
  const stat = await fs.lstat(file).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!stat) return { kind: 'none' };
  if (!stat.isFile()) return { kind: 'unknown' };
  const text = await fs.readFile(file, 'utf8').catch(() => null);
  if (text === null) return { kind: 'unknown' };
  let pid: unknown;
  try { pid = JSON.parse(text)?.pid; } catch { return { kind: 'unknown' }; }
  if (!Number.isSafeInteger(pid) || (pid as number) <= 0) return { kind: 'unknown' };
  let running = true;
  try { process.kill(pid as number, 0); } catch (error) { running = (error as NodeJS.ErrnoException).code === 'EPERM'; }
  return { kind: running ? 'active' : 'stale', pid: pid as number, text };
}
function serviceLockError(lock: ServiceLock, file: string): Error {
  return new Error(lock.kind === 'active'
    ? `Application components are being rebuilt by another XR Build process (${lock.pid}); wait for it to finish, then choose Retry`
    : `An unreadable lock blocks the application component rebuild: close other XR Build panels, delete ${file}, then choose Retry`);
}

async function sourceFingerprint(core: string) {
  const plan = await embeddedWorkspacePlan(core), inputs = await embeddedInputs(core, plan.excluded);
  if (plan.sourceFingerprint !== inputs.sourceFingerprint) throw new Error('Embedded service inputs changed during validation');
  return inputs.fingerprint;
}
export async function setupEmbeddedServices(core: string, workspace: string, ctx: JobContext) {
  const inputs = await sourceFingerprint(core), root = await buildStateDirectory(core, workspace, serviceStateRoot(core, workspace), true);
  const lockFile = path.join(root, SERVICE_LOCK);
  const open = () => fs.open(lockFile, 'wx', 0o600);
  const lock = await open().catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error;
    const held = await serviceLock(lockFile);
    if (held.kind !== 'stale') throw serviceLockError(held, lockFile);
    // Left by an interrupted rebuild. Remove it only if it is still that same lock, then take it.
    if (await fs.readFile(lockFile, 'utf8').catch(() => null) !== held.text) throw serviceLockError({ kind: 'unknown' }, lockFile);
    await fs.unlink(lockFile);
    ctx.line(`Removed a leftover lock from an interrupted application component rebuild (process ${held.pid} is no longer running).`);
    return open().catch((again: NodeJS.ErrnoException) => { if (again.code === 'EEXIST') throw serviceLockError({ kind: 'unknown' }, lockFile); throw again; });
  });
  const identity = { version: 1, core: canonicalFuturePath(core), source: canonicalFuturePath(path.join(core, 'embedded')), inputs };
  let started = false;
  try {
    await lock.writeFile(JSON.stringify({ pid: process.pid, started: new Date().toISOString() }));
    await writeBuildReceipt(root, SERVICE_RECEIPT, { ...identity, status: 'building' }, core, workspace); started = true;
    const built = await runEmbeddedWorkspace(core, workspace, 'build', ctx, { reserveRuntime: true });
    const relative = path.relative(canonicalFuturePath(workspace), built.workspace).split(path.sep).join('/');
    const runtime = await containedPath(canonicalFuturePath(workspace), relative);
    const output = await installedFingerprint(runtime);
    if (inputs !== await sourceFingerprint(core) || output !== await installedFingerprint(runtime)) throw new Error('Service inputs/output changed during setup; retry');
    await writeBuildReceipt(path.dirname(runtime), '.xrb-service-runtime.json', { ...identity, status: 'complete', runtime: 'workspace', output }, core, workspace);
    await writeBuildReceipt(root, SERVICE_RECEIPT, { ...identity, status: 'complete', runtime: relative, output }, core, workspace);
    return { runtime, packages: built.packages };
  } catch (error) {
    if (started) await writeBuildReceipt(root, SERVICE_RECEIPT, { ...identity, status: 'failed' }, core, workspace);
    throw error;
  } finally { await lock.close(); await fs.unlink(lockFile); }
}
export interface ServiceReadiness { root: string | null; installed: boolean; needsBuild: boolean }
export class ServiceRebuildRequired extends Error {}

/** Only owned, structurally valid stale/failed state is eligible for automatic rebuilding. */
export async function embeddedServiceReadiness(core: string, workspace: string): Promise<ServiceReadiness> {
  if (!await fs.lstat(path.join(core, 'embedded')).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; }))
    return { root: null, installed: false, needsBuild: false };
  const state = await buildStateDirectory(core, workspace, serviceStateRoot(core, workspace));
  if (!await fs.lstat(state).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; })) return { root: null, installed: false, needsBuild: false };
  const lockFile = path.join(state, SERVICE_LOCK), held = await serviceLock(lockFile);
  // An interrupted rebuild's lock only means the components need rebuilding; Rebuild clears it. Read-only here.
  if (held.kind === 'stale') return { root: null, installed: true, needsBuild: true };
  if (held.kind !== 'none') throw serviceLockError(held, lockFile);
  const saved = await buildJson(await containedPath(state, SERVICE_RECEIPT));
  if (saved?.version !== 1 || saved.core !== canonicalFuturePath(core) || saved.source !== canonicalFuturePath(path.join(core, 'embedded'))
    || typeof saved.inputs !== 'string' || !/^[a-f0-9]{64}$/.test(saved.inputs)) throw new Error('Application component state is invalid or belongs to another source; preserve it for recovery before retrying Rebuild');
  if (saved.status === 'failed' || saved.status === 'building') return { root: null, installed: true, needsBuild: true };
  if (saved.status !== 'complete' || typeof saved.runtime !== 'string' || !/^build\/embedded\/e-[a-f0-9]{20}\/w-[a-zA-Z0-9]{6}\/workspace$/.test(saved.runtime)
    || typeof saved.output !== 'string' || !/^[a-f0-9]{64}$/.test(saved.output)) throw new Error('Application component state is incomplete or belongs to another source; inspect preserved state before retrying Rebuild');
  const expected = canonicalFuturePath(path.join(workspace, 'build', 'embedded', path.basename(state)));
  const runtime = await containedPath(canonicalFuturePath(workspace), saved.runtime);
  if (!withinRoot(expected, runtime) || await installedFingerprint(runtime) !== saved.output) throw new Error('Installed application component output changed or is unsafe; inspect preserved files before retrying Rebuild');
  return { root: runtime, installed: true, needsBuild: saved.inputs !== await sourceFingerprint(core) };
}
export async function embeddedServiceRuntime(core: string, workspace: string): Promise<{ root: string | null; installed: boolean }> {
  const state = await embeddedServiceReadiness(core, workspace);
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
  const relative = path.relative(canonicalFuturePath(path.join(core, 'embedded')), sourceFile).split(path.sep).join('/');
  return { file: await containedPath(runtime.root, relative), runtimeRoot: runtime.root };
}
