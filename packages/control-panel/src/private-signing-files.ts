// Metadata-only provenance: realpath resolves symbolic links, but only device/file-id identifies hardlink aliases.
import fs from 'node:fs/promises';
import type { BigIntStats } from 'node:fs';
import path from 'node:path';
import { privateSigningPath } from './private-signing-path.ts';

const identity = (stat: BigIntStats) => `${stat.dev}:${stat.ino}`;
const canonical = (file: string) => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const missing = (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; };
interface FileNames { private: boolean; names: Set<string> }
export interface SigningFileIndex {
  assertFile(file: string, stat: BigIntStats, allowNonSigningLinks?: boolean): Promise<void>;
  assertNotSigning(file: string, stat: BigIntStats): void;
  /** Audits this index's own non-private names against `protect` (default: this index alone). */
  assertTree(protect?: SigningFileIndex): Promise<void>;
}

const assertLinks = (file: string, stat: BigIntStats, allowNonSigningLinks: boolean): void => {
  // Only metadata that may be rewritten requires exclusive ownership. Snapshot content is materialized
  // independently through checked handles, so non-signing hardlinks retain the pre-existing copy behavior.
  if (!allowNonSigningLinks && stat.nlink !== 1n) throw new Error(`Snapshot metadata input must be regular and unlinked: ${file}`);
};

/**
 * One protected-identity set across several owners (source, runtime and snapshot trees). A file is refused when
 * any owner holds it as private signing material, so an alias in one owner of another owner's identity is caught.
 */
export function combineSigningIndexes(parts: readonly SigningFileIndex[]): SigningFileIndex {
  const combined: SigningFileIndex = {
    assertNotSigning(file, stat) { for (const part of parts) part.assertNotSigning(file, stat); },
    async assertFile(file, stat, allowNonSigningLinks = false) { combined.assertNotSigning(file, stat); assertLinks(file, stat, allowNonSigningLinks); },
    async assertTree(protect = combined) { for (const part of parts) await part.assertTree(protect); },
  };
  return combined;
}

/** Never opens, hashes or reads file contents, including secrets and signing generations. Symlinks are not followed. */
export async function signingFileIndex(roots: string[]): Promise<SigningFileIndex> {
  const files = new Map<string, FileNames>(), visited = new Set<string>();
  const visit = async (file: string, inheritedPrivate = false): Promise<void> => {
    const name = canonical(file); if (visited.has(name)) return; visited.add(name);
    const stat = await fs.lstat(file, { bigint: true }).catch(missing); if (!stat) return;
    const protectedFile = inheritedPrivate || privateSigningPath(file);
    if (stat.isSymbolicLink()) { if (protectedFile) throw new Error('Private signing storage must be plain to establish file identities'); return; }
    if (stat.isDirectory()) {
      for (const entry of await fs.readdir(file)) if (entry !== '.git') await visit(path.join(file, entry), protectedFile);
      const after = await fs.lstat(file, { bigint: true });
      if (after.isSymbolicLink() || after.ino !== stat.ino || after.dev !== stat.dev) throw new Error('Signing input directories changed during metadata inspection');
    } else if (stat.isFile()) {
      const key = identity(stat), entry = files.get(key) ?? { private: false, names: new Set<string>() };
      entry.private ||= protectedFile; entry.names.add(name); files.set(key, entry);
    }
  };
  for (const root of roots) {
    if (path.resolve(root) === path.parse(path.resolve(root)).root) throw new Error('Signing input metadata scope cannot be a volume root');
    await visit(root);
  }
  const assertNotSigning = (file: string, stat: BigIntStats): void => {
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Snapshot/source input must be a regular file');
    if (privateSigningPath(file) || files.get(identity(stat))?.private) throw new Error(`Input aliases private signing material; preserve it outside snapshots and delivery: ${file}`);
  };
  const assertFile = async (file: string, stat: BigIntStats, allowNonSigningLinks = false): Promise<void> => {
    // Always check identity first, including dependency/runtime trees. pnpm's ordinary external-store links
    // do not weaken that boundary and must not require enumerating unrelated global storage.
    assertNotSigning(file, stat);
    assertLinks(file, stat, allowNonSigningLinks);
  };
  const own: SigningFileIndex = { assertFile, assertNotSigning, async assertTree(protect = own) {
    for (const entry of files.values()) {
      // Private-only files stay entirely unread. A public alias of that same identity is always refused.
      for (const name of entry.names) if (!privateSigningPath(name)) {
        const stat = await fs.lstat(name, { bigint: true });
        await protect.assertFile(name, stat, true);
      }
    }
  } };
  return own;
}

/** Copy from a checked open handle, not a path that copyFile could follow after its link checks. */
export async function copyCheckedInput(source: string, target: string, validate: (stat: BigIntStats) => Promise<void>, signal?: AbortSignal): Promise<void> {
  const before = await fs.lstat(source, { bigint: true });
  if (!before.isFile() || before.isSymbolicLink()) throw new Error('Input must be a regular file');
  await validate(before); signal?.throwIfAborted();
  const input = await fs.open(source, 'r'); let output: Awaited<ReturnType<typeof fs.open>> | undefined, complete = false;
  try {
    const opened = await input.stat({ bigint: true });
    if (opened.dev !== before.dev || opened.ino !== before.ino || opened.nlink !== before.nlink) throw new Error('Input changed while opening');
    await validate(opened); signal?.throwIfAborted();
    output = await fs.open(target, 'wx', 0o600);
    const buffer = Buffer.allocUnsafe(Math.max(1, Math.min(Number(opened.size), 256 * 1024))); let total = 0n;
    while (true) {
      signal?.throwIfAborted(); const { bytesRead } = await input.read(buffer, 0, buffer.length, null); if (!bytesRead) break;
      let written = 0;
      while (written < bytesRead) { const result = await output.write(buffer, written, bytesRead - written, null); if (!result.bytesWritten) throw new Error('Input copy stopped making progress'); written += result.bytesWritten; }
      total += BigInt(bytesRead);
    }
    const after = await input.stat({ bigint: true }), named = await fs.lstat(source, { bigint: true });
    if (total !== opened.size || after.dev !== opened.dev || after.ino !== opened.ino || after.nlink !== opened.nlink || after.size !== opened.size || after.mtimeNs !== opened.mtimeNs || named.isSymbolicLink() || named.dev !== opened.dev || named.ino !== opened.ino || named.nlink !== opened.nlink) throw new Error('Input changed during copying');
    await validate(after); await output.chmod(Number(opened.mode & 0o777n)); complete = true;
  } finally {
    await input.close();
    if (output) {
      const own = await output.stat({ bigint: true }); await output.close();
      if (!complete) { const current = await fs.lstat(target, { bigint: true }).catch(missing); if (current?.dev === own.dev && current.ino === own.ino) await fs.unlink(target); }
    }
  }
}
