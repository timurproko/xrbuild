// Recover only a bounded, ordinary host lock whose recorded OS process generation is proven gone.
import fs from 'node:fs/promises';
import { lstatSync, readFileSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { ownProcessBirth, recordedOwnerAlive } from './process-owner.ts';
import { afterRetention } from './owned-lock.ts';

/** How long a just-created, still empty lock is given for its owner to write itself into it. */
const LOCK_WRITE_MS = 2000;

export async function acquireHostBuildLock(file: string, log: (line: string) => void,
  alive: (pid: number, birth?: string) => Promise<boolean> = recordedOwnerAlive): Promise<() => Promise<void>> {
  const birth = await ownProcessBirth();
  const content = JSON.stringify({ version: 1, pid: process.pid, ...(birth ? { birth } : {}), token: randomUUID(), started: new Date().toISOString() });
  // A new owner creates the lock exclusively and only then writes itself into it, so a contender can read an empty lock
  // for a moment. Such a lock is read again while it is new, instead of being reported as having no valid owner.
  const settled = Date.now() + LOCK_WRITE_MS;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const handle = await afterRetention(file, () => fs.open(file, 'wx', 0o600));
      try { await handle.writeFile(content); await handle.sync(); }
      catch (error) { await handle.close(); await fs.unlink(file); throw error; }
      return async () => {
        await handle.close();
        // Never unlink a replacement lock if an external actor changed ownership.
        try { if (readFileSync(file, 'utf8') === content) await fs.unlink(file); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const stat = await fs.lstat(file).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    if (!stat) continue;
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 4096) throw new Error('Host rebuild lock is unsafe; refusing recovery');
    const reader = await fs.open(file, 'r');
    let raw: string;
    try {
      const opened = await reader.stat();
      if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== 1) throw new Error('Host rebuild lock changed while opening; refusing recovery');
      const bytes = Buffer.alloc(4097);
      let size = 0;
      while (size < bytes.length) { const next = await reader.read(bytes, size, bytes.length - size, null); if (!next.bytesRead) break; size += next.bytesRead; }
      if (size > 4096) throw new Error('Host rebuild lock is oversized; refusing recovery');
      raw = bytes.subarray(0, size).toString('utf8');
    } finally { await reader.close(); }
    if (!raw && Date.now() < settled && Date.now() - stat.mtimeMs < LOCK_WRITE_MS) {
      await new Promise(resolve => setTimeout(resolve, 25));
      attempt--;
      continue;
    }
    let owner: { pid?: number; birth?: string };
    try { owner = JSON.parse(raw); } catch { throw new Error('Host rebuild lock has no valid owner; refusing recovery'); }
    if (!owner || !Number.isSafeInteger(owner.pid) || owner.pid! <= 0 || owner.birth !== undefined && !/^\d+$/.test(owner.birth))
      throw new Error('Host rebuild lock has no valid owner; refusing recovery');
    if (await alive(owner.pid!, owner.birth)) throw new Error(`Host rebuild is already running (builder ${owner.pid}); wait for it to finish`);
    // Claim this exact inode before removal. Other compliant contenders refuse multiply linked locks, so none can
    // unlink a new live owner's replacement between our final identity check and unlink. Unknown hard links fail closed.
    const claim = `${file}.recover-${process.pid}-${randomUUID()}`;
    try { await fs.link(file, claim); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error; }
    try {
      const current = lstatSync(file, { throwIfNoEntry: false }), claimed = lstatSync(claim);
      if (!current || current.ino !== stat.ino || current.dev !== stat.dev || current.ino !== claimed.ino
        || current.nlink !== 2 || current.mtimeMs !== stat.mtimeMs || readFileSync(file, 'utf8') !== raw)
        throw new Error('Host rebuild lock changed during recovery; retry after the current builder finishes');
      unlinkSync(file);
      log(`Recovered stale host rebuild lock: builder ${owner.pid} has exited.`);
    } finally { await fs.unlink(claim); }
  }
  throw new Error('Host rebuild ownership changed repeatedly; retry after the current builder finishes');
}
