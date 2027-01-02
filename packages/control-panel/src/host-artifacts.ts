// Core-bound host builds and immutable published runtimes; discovery never creates state.
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { canonicalFuturePath, nativeDirectory, nativeBinaryFingerprint } from './plugin-artifacts.ts';
import { portableFilesFingerprint, portableNativeFiles, portableNativeFingerprint, type PortableNativeFiles } from './portable-native.ts';
import { replaceFile } from './projects.ts';
import { holdOutputLease } from './workspace-output-leases.ts';
import { isRetentionLockSync } from './owned-lock.ts';

export const HOST_RECEIPT = '.app-host-build.json';
export const HOST_LOCK = '.app-host-build.lock';
// Keep in step with native/cmake/PortableArtifacts.cmake. A new policy gets a
// fresh compiler tree, never the old cache's path-bearing wrapper objects.
export const HOST_PORTABLE_POLICY = 2;
const MAX_RECEIPT = 16384, SHA256 = /^[a-f0-9]{64}$/;

/** Legacy/source-development layout, also the packaged runtime before a local rebuild exists. */
export function hostPaths(repo: string) {
  const hostDir = path.join(repo, 'native', 'host'), buildDir = path.join(hostDir, 'build');
  return { hostDir, buildDir, releaseDir: path.join(buildDir, 'Release'), exe: path.join(buildDir, 'Release', 'app-host.exe'),
    sources: ['src', 'CMakeLists.txt', 'FFMPEG-NOTICE.txt', 'tests', 'testpages'].map(name => path.join(hostDir, name)).concat([
      ...['main.cpp', 'CMakeLists.txt'].map(name => path.join(repo, 'native/mesh-supervisor', name)),
      path.join(repo, 'native/plugin-sdk/include'), path.join(repo, 'native/plugin-sdk/tests'), path.join(repo, 'tools/fetch-deps/deps.lock.json'),
      path.join(repo, 'native/cmake'),
      ...['acquisition.h', 'acquisition_main.cpp', 'main.cpp', 'supervise.cpp', 'published_frame.h', 'provider_events.h', 'input_registry.cpp', 'CMakeLists.txt', 'tests'].map(name => path.join(repo, 'native/provider-session', name)),
    ]) };
}
/** Standalone CLI default; this query does not prepare or start a host. */
export function hostRuntimeDirectory(core: string): string { return hostPaths(core).releaseDir; }

export function hostCachePaths(repo: string, workspace: string) {
  const core = canonicalFuturePath(repo), user = canonicalFuturePath(workspace);
  const key = createHash('sha256').update(process.platform === 'win32' ? core.toLowerCase() : core).digest('hex').slice(0, 20);
  const stateRoot = path.join(user, 'build', 'native', `h-${key}`), buildDir = path.join(stateRoot, `b-p${HOST_PORTABLE_POLICY}`);
  return { ...hostPaths(core), stateRoot, buildDir, releaseDir: path.join(buildDir, 'Release'), exe: path.join(buildDir, 'Release', 'app-host.exe') };
}
export function hostSourceFingerprint(repo: string): string {
  const hash = createHash('sha256').update(`portable-policy:${HOST_PORTABLE_POLICY}\0`);
  const core = canonicalFuturePath(repo);
  for (const file of hostPaths(core).sources) {
    let current = core;
    for (const part of path.relative(core, file).split(path.sep)) {
      current = path.join(current, part);
      if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('Host source path contains a symbolic link or junction');
    }
    hash.update(file).update('\0');
    if (lstatSync(file, { throwIfNoEntry: false })) {
      nativeBinaryFingerprint(file); // Preserve regular/unlinked source restrictions.
      const visit = (entry: string) => {
        const stat = lstatSync(entry);
        hash.update(path.relative(core, entry)).update(stat.isDirectory() ? '\0d\0' : '\0f\0');
        if (stat.isDirectory()) for (const name of readdirSync(entry).sort()) visit(path.join(entry, name));
        else hash.update(readFileSync(entry)).update('\0');
      };
      visit(file);
    } else hash.update('missing\0');
  }
  return hash.digest('hex');
}
export async function validateHostCache(repo: string, workspace: string, create = false, forWrite = create): Promise<void> {
  const core = canonicalFuturePath(repo), user = canonicalFuturePath(workspace), relative = path.relative(core, user);
  // Repository-local independent .xrbuild is valid; product source/dependency directories are not user roots.
  if (forWrite && (!relative || !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`)
    && ['native', 'embedded', 'packages', 'third_party', '.cache', 'templates', 'tools', 'config', 'docs', 'openspec', '.claude'].includes(relative.split(path.sep)[0].toLowerCase())))
    throw new Error('Host cache workspace must be outside product source and dependency directories');
  const hp = hostCachePaths(repo, workspace);
  await nativeDirectory(workspace, hp.stateRoot, create);
  await nativeDirectory(workspace, hp.buildDir);
}

export interface HostArtifacts extends ReturnType<typeof hostPaths> {
  stateRoot: string;
  rebuilt: boolean;
  problem: string | null;
  inputs?: string;
  builtMs?: number;
}
async function readReceipt(file: string) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > MAX_RECEIPT) throw new Error('Unsafe host build receipt');
  const handle = await fs.open(file, 'r');
  try {
    const opened = await handle.stat();
    if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== 1) throw new Error('Host receipt changed while opening');
    const bytes = Buffer.alloc(MAX_RECEIPT + 1);
    let size = 0;
    while (size < bytes.length) {
      const next = await handle.read(bytes, size, bytes.length - size, null);
      if (!next.bytesRead) break;
      size += next.bytesRead;
    }
    if (size > MAX_RECEIPT) throw new Error('Oversized host build receipt');
    let receipt;
    try { receipt = JSON.parse(bytes.subarray(0, size).toString('utf8')); }
    catch { throw new Error('Invalid host build receipt'); }
    return { receipt, builtMs: stat.mtimeMs };
  } finally { await handle.close(); }
}

export async function resolvedHostPaths(repo: string, workspace: string): Promise<HostArtifacts> {
  const hp = hostCachePaths(repo, workspace), base = { ...hp, rebuilt: false, problem: null };
  try {
    await validateHostCache(repo, workspace);
    const state = await fs.lstat(hp.stateRoot).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    if (!state) {
      const packaged = hostPaths(canonicalFuturePath(repo));
      await nativeDirectory(canonicalFuturePath(repo), packaged.releaseDir);
      const exe = lstatSync(packaged.exe, { throwIfNoEntry: false });
      if (exe) {
        if (!exe.isFile()) throw new Error('Host executable must be a regular file');
        nativeBinaryFingerprint(packaged.exe);
      }
      return { ...base, ...packaged };
    }
    if (lstatSync(path.join(hp.stateRoot, HOST_LOCK), { throwIfNoEntry: false }) && !isRetentionLockSync(path.join(hp.stateRoot, HOST_LOCK))) throw new Error('Host rebuild lock exists; wait for completion or verify the previous builder stopped');
    const { receipt, builtMs } = await completeHostReceipt(repo, hp);
    if (receipt.inputs !== hostSourceFingerprint(repo)) throw new Error('Host source, dependency pins or portable recipe changed; rebuild the host');
    const { releaseDir, exe } = await verifiedHostRuntime(workspace, hp, receipt);
    // A host started from this runtime keeps using it: leased for this panel process's life.
    await holdOutputLease(hp.stateRoot, receipt.runtime, 'host-runtime');
    return { ...base, releaseDir, exe, rebuilt: true, inputs: receipt.inputs, builtMs };
  } catch (error) { return { ...base, problem: (error as Error).message }; }
}

/** The receipt of a complete host build of this core and source with the current portable recipe; throws otherwise. */
async function completeHostReceipt(repo: string, hp: ReturnType<typeof hostCachePaths>) {
  const { receipt, builtMs } = await readReceipt(path.join(hp.stateRoot, HOST_RECEIPT));
  if (receipt?.core !== canonicalFuturePath(repo) || receipt.source !== hp.hostDir || receipt.status !== 'complete')
    throw new Error('Host rebuild is incomplete, failed or belongs to another core/source; rebuild the host');
  if (receipt.version !== 2 || receipt.portablePolicy !== HOST_PORTABLE_POLICY)
    throw new Error('Host portable build recipe is obsolete or missing; rebuild the host');
  if (typeof receipt.inputs !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.inputs) || typeof receipt.runtime !== 'string' || !/^r-[a-zA-Z0-9]{6}$/.test(receipt.runtime)) throw new Error('Invalid host runtime receipt');
  return { receipt, builtMs };
}

/** The receipt's published runtime, when its files still match the receipt's output and portable fingerprints. */
async function verifiedHostRuntime(workspace: string, hp: ReturnType<typeof hostCachePaths>, receipt: { runtime: string; output?: unknown; portableOutput?: unknown }) {
  const releaseDir = path.join(hp.stateRoot, receipt.runtime), exe = path.join(releaseDir, 'app-host.exe');
  await nativeDirectory(workspace, releaseDir);
  if (!(await fs.lstat(exe)).isFile() || typeof receipt.output !== 'string' || nativeBinaryFingerprint(releaseDir) !== receipt.output || typeof receipt.portableOutput !== 'string')
    throw new Error('Host runtime output is missing, changed or unsafe; rebuild the host');
  // Hashed now, so the list is the runtime's actual bytes; equal to the receipt's fingerprint, so it is what the receipt describes.
  const files = await portableNativeFiles(releaseDir);
  if (portableFilesFingerprint(files) !== receipt.portableOutput) throw new Error('Host runtime output is missing, changed or unsafe; rebuild the host');
  return { releaseDir, exe, files };
}

/**
 * The published runtime a host rebuild may keep when its new output is the same: the current receipt is complete for
 * this core, source and portable recipe, and its runtime still matches the receipt. The source fingerprint may differ
 * (that is why the host is rebuilding). Null when there is none to keep; the rebuild then publishes a new runtime.
 * `files` are its files as hashed now and `portableCheck` the key its portable verification used (null when the receipt
 * records none), so a new runtime's verification can skip files with the same path and bytes under the same key.
 */
export async function reusableHostRuntime(repo: string, workspace: string): Promise<{ runtime: string; output: string; portableOutput: string; portableCheck: string | null; files: PortableNativeFiles } | null> {
  try {
    const hp = hostCachePaths(repo, workspace);
    await validateHostCache(repo, workspace);
    const { receipt } = await completeHostReceipt(repo, hp);
    const { files } = await verifiedHostRuntime(workspace, hp, receipt);
    const portableCheck = typeof receipt.portableCheck === 'string' && SHA256.test(receipt.portableCheck) ? receipt.portableCheck : null;
    return { runtime: receipt.runtime, output: receipt.output, portableOutput: receipt.portableOutput, portableCheck, files };
  } catch { return null; }
}

/** `portableCheck` is the key (portableVerificationKey) the complete runtime's portable verification used. */
export async function writeHostReceipt(repo: string, workspace: string, status: 'building' | 'complete' | 'failed', inputs: string, runtime?: string, verifiedOutput?: string, portableOutput?: string, signal?: AbortSignal, portableCheck?: string): Promise<void> {
  signal?.throwIfAborted();
  await validateHostCache(repo, workspace, false, true);
  const hp = hostCachePaths(repo, workspace), file = path.join(hp.stateRoot, HOST_RECEIPT), temporary = `${file}.${randomUUID()}.tmp`;
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)) throw new Error('Unsafe host build receipt');
  if (!SHA256.test(inputs) || status === 'complete' && (!runtime || !/^r-[a-zA-Z0-9]{6}$/.test(runtime)) || portableCheck !== undefined && !SHA256.test(portableCheck)) throw new Error('Invalid host receipt fields');
  if (runtime) await nativeDirectory(workspace, path.join(hp.stateRoot, runtime));
  if (status === 'complete' && (!verifiedOutput || !portableOutput || nativeBinaryFingerprint(path.join(hp.stateRoot, runtime!)) !== verifiedOutput
    || await portableNativeFingerprint(path.join(hp.stateRoot, runtime!)) !== portableOutput))
    throw new Error('Host output changed after portable verification; rebuild the host');
  signal?.throwIfAborted();
  const content = JSON.stringify({ version: 2, portablePolicy: HOST_PORTABLE_POLICY, core: canonicalFuturePath(repo), source: hp.hostDir, status, inputs, runtime,
    output: status === 'complete' ? verifiedOutput : undefined, portableOutput: status === 'complete' ? portableOutput : undefined, portableCheck: status === 'complete' ? portableCheck : undefined });
  if (Buffer.byteLength(content) > MAX_RECEIPT) throw new Error('Oversized host build receipt');
  try {
    const handle = await fs.open(temporary, 'wx', 0o600);
    try { await handle.writeFile(content); await handle.sync(); }
    finally { await handle.close(); }
    signal?.throwIfAborted();
    // Held for a moment by a reader (the panel's own status read, a scanner): retried briefly, as manifest saves are.
    await replaceFile(temporary, file);
  } finally { await fs.unlink(temporary).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; }); }
}
