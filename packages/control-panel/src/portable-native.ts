// Producer check, not a delivery capability or a new exception mechanism.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { digest, hostContent, plainPath } from './package-content.ts';
import { scanDeliveryFile } from './delivery-scan.ts';
import { containsProtectedAuthorPath } from './vendor-path-reviews.ts';
import { REVIEWED_RUNTIME_PATH_HASHES } from './delivery-gates.ts';

/** Full real roots, including encoded spellings and either UTF-16 alignment.
 * Vendor-review trailing-name fingerprints are intentionally not used here:
 * core's basename is also its retained developer identity, not an author path.
 * This does not change or grant supplier-review authority at the delivery gate.
 */
export async function nativeBuildRootLeak(file: string, roots: readonly string[], signal?: AbortSignal): Promise<boolean> {
  signal?.throwIfAborted();
  await plainPath(file);
  const handle = await fs.open(file, 'r');
  let tail = Buffer.alloc(0);
  // Match complete encoded root spellings across chunks, not just 16 KiB paths.
  const overlap = Math.max(16384, ...roots.map(root => Buffer.byteLength(root, 'utf8') * 12 + 16));
  try {
    for await (const chunk of handle.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024 })) {
      signal?.throwIfAborted();
      const bytes = Buffer.concat([tail, chunk]);
      for (const text of [bytes.toString('utf8'), bytes.toString('latin1'), bytes.toString('utf16le'), bytes.subarray(1).toString('utf16le')])
        if (containsProtectedAuthorPath(text, roots)) return true;
      tail = Buffer.from(bytes.subarray(-overlap));
    }
    signal?.throwIfAborted();
    return false;
  } finally { await handle.close(); }
}

async function nativeRuntimePlan(runtime: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const plan = await hostContent(runtime);
  const supervisor = path.join(runtime, 'mesh-supervisor.exe');
  const stat = await fs.lstat(supervisor).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (stat) plan.files.push({ relative: 'mesh-supervisor.exe', hash: await digest(supervisor, signal) });
  return plan;
}

/** Byte identity survives copying; unlike nativeBinaryFingerprint, no inode or mtime. */
export async function portableNativeFingerprint(runtime: string, signal?: AbortSignal): Promise<string> {
  const plan = await nativeRuntimePlan(runtime, signal);
  return createHash('sha256').update(JSON.stringify(plan.files.map(file => [file.relative, file.hash]).sort())).digest('hex');
}

/** Scan the actual package-native selection, not development/test executables. */
export async function verifyPortableNativeRuntime(runtime: string, roots: readonly string[], signal?: AbortSignal): Promise<void> {
  const plan = await nativeRuntimePlan(runtime, signal);
  for (const member of plan.files.filter(member => /\.(exe|dll)$/i.test(member.relative))) {
    signal?.throwIfAborted();
    const relative = `runtime/${member.relative}`, file = path.join(runtime, member.relative);
    const leaks = await scanDeliveryFile(file, relative, false, signal);
    // Reuse only the existing exact supplier hashes. Core-authored host/helper
    // bytes never qualify; any actual author root blocks even those supplier files.
    if ((leaks.author && REVIEWED_RUNTIME_PATH_HASHES[relative] !== member.hash) || await nativeBuildRootLeak(file, roots, signal))
      throw new Error(`${relative}: absolute author/build path in native output; rebuild the host with the portable policy`);
    if (await digest(file, signal) !== member.hash) throw new Error(`${relative}: native output changed during portable verification`);
  }
  signal?.throwIfAborted();
}
