// Producer check, not a delivery capability or a new exception mechanism.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { digest, hostContent } from './package-content.ts';
import { isPortableNativeMember, portableFileLeaks, portableVerificationKey, RootScanPool, rootLeak } from './portable-scan.ts';

/** Full real roots, including encoded spellings and either UTF-16 alignment.
 * Vendor-review trailing-name fingerprints are intentionally not used here:
 * core's basename is also its retained developer identity, not an author path.
 * This does not change or grant supplier-review authority at the delivery gate.
 */
export function nativeBuildRootLeak(file: string, roots: readonly string[], signal?: AbortSignal, pool?: RootScanPool): Promise<boolean> {
  // Complete encoded root spellings across windows, not just 16 KiB paths: see portable-scan.ts.
  return rootLeak(file, roots, signal, pool);
}

async function nativeRuntimePlan(runtime: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const plan = await hostContent(runtime);
  const supervisor = path.join(runtime, 'mesh-supervisor.exe');
  const stat = await fs.lstat(supervisor).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (stat) plan.files.push({ relative: 'mesh-supervisor.exe', hash: await digest(supervisor, signal) });
  return plan;
}

/** A runtime's files as [relative path, SHA-256 of its bytes], sorted. */
export type PortableNativeFiles = [string, string][];
export async function portableNativeFiles(runtime: string, signal?: AbortSignal): Promise<PortableNativeFiles> {
  const plan = await nativeRuntimePlan(runtime, signal);
  return plan.files.map((file): [string, string] => [file.relative, file.hash]).sort();
}
export const portableFilesFingerprint = (files: PortableNativeFiles) => createHash('sha256').update(JSON.stringify(files)).digest('hex');

/** Byte identity survives copying; unlike nativeBinaryFingerprint, no inode or mtime. */
export async function portableNativeFingerprint(runtime: string, signal?: AbortSignal): Promise<string> {
  return portableFilesFingerprint(await portableNativeFiles(runtime, signal));
}

/**
 * Files of an earlier runtime, re-hashed now and matching the receipt that records `check` as the key they were
 * verified with (host-artifacts.ts reusableHostRuntime). Null when there is no such record.
 */
export interface VerifiedNativeFiles { check: string | null; files: PortableNativeFiles }

/**
 * Scan the actual package-native selection, not development/test executables. A member whose path and hash equal a
 * file of `verified`, verified with the same key (roots, reviewed supplier hashes, verifier version), has the same
 * verdict and is not scanned again; every member is re-hashed at the end either way.
 */
export async function verifyPortableNativeRuntime(runtime: string, roots: readonly string[], signal?: AbortSignal, verified?: VerifiedNativeFiles | null): Promise<{ scanned: number; reused: number }> {
  const plan = await nativeRuntimePlan(runtime, signal);
  const reusable = new Map(verified?.check && verified.check === portableVerificationKey(roots) ? verified.files : []);
  const pool = new RootScanPool();
  let scanned = 0, reused = 0;
  try {
    for (const member of plan.files.filter(member => isPortableNativeMember(member.relative))) {
      signal?.throwIfAborted();
      const relative = `runtime/${member.relative}`, file = path.join(runtime, member.relative);
      // member.hash is the SHA-256 of this runtime's own bytes, checked again below.
      if (reusable.get(member.relative) === member.hash) reused++;
      else if (await portableFileLeaks(file, relative, member.hash, roots, signal, pool))
        throw new Error(`${relative}: absolute author/build path in native output; rebuild the host with the portable policy`);
      else scanned++;
      if (await digest(file, signal) !== member.hash) throw new Error(`${relative}: native output changed during portable verification`);
    }
  } finally { await pool.close(); }
  signal?.throwIfAborted();
  return { scanned, reused };
}
