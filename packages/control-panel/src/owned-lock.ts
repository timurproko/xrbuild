import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';

/**
 * Exclusive lock files that record their writer as `{ pid, started }`. A lock whose process is no longer running was
 * left by an interrupted operation (a closed or restarted panel): readers may treat it as "needs a retry" and the next
 * writer replaces it. A lock held by a running process, or one that cannot be read, is never touched.
 */
export type OwnedLock = { kind: 'none' } | { kind: 'stale' | 'active'; pid: number; text: string } | { kind: 'unknown' };

export async function readOwnedLock(file: string): Promise<OwnedLock> {
  const stat = await fs.lstat(file).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!stat) return { kind: 'none' };
  if (!stat.isFile()) return { kind: 'unknown' };
  // A lock released between the two reads is simply gone.
  const text = await fs.readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? undefined : null);
  if (text === undefined) return { kind: 'none' };
  if (text === null) return { kind: 'unknown' };
  let pid: unknown;
  try { pid = JSON.parse(text)?.pid; } catch { return { kind: 'unknown' }; }
  if (!Number.isSafeInteger(pid) || (pid as number) <= 0) return { kind: 'unknown' };
  let running = true;
  try { process.kill(pid as number, 0); } catch (error) { running = (error as NodeJS.ErrnoException).code === 'EPERM'; }
  return { kind: running ? 'active' : 'stale', pid: pid as number, text };
}

/**
 * The error a job shows as its one-line summary (kept short enough for the dialog's single line). Details that do
 * not fit, such as the lock's path, go to the job output through `ownedLockAdvice`.
 */
export function ownedLockError(lock: OwnedLock): Error {
  return new Error(lock.kind === 'active'
    ? 'Another XR Build panel is rebuilding; wait, then choose Retry'
    : 'An unreadable lock blocks Rebuild; the output says what to do');
}
export function ownedLockAdvice(lock: OwnedLock, file: string): string {
  return lock.kind === 'active'
    ? `Process ${lock.pid} holds ${file}; it is released when that panel finishes.`
    : `Close other XR Build panels, delete ${file}, then choose Retry.`;
}

/**
 * Creates `file` holding `text`, failing with EEXIST when it already exists. The text goes to a private temporary file
 * first, which is then hard-linked into place, so a reader never sees the lock empty or half-written (it would read it
 * as unreadable and fail instead of waiting). A file system without hard links falls back to an exclusive create
 * followed by the write.
 */
export async function createLockFile(file: string, text: string): Promise<fs.FileHandle> {
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(temporary, text, { flag: 'wx', mode: 0o600 });
  try {
    await fs.link(temporary, file);
  } catch (error) {
    if (!['EPERM', 'ENOTSUP', 'ENOSYS', 'EXDEV', 'EINVAL'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
    const handle = await fs.open(file, 'wx', 0o600);
    await handle.writeFile(text);
    return handle;
  } finally {
    await fs.unlink(temporary).catch(() => {});
  }
  return fs.open(file, 'r');
}

/**
 * Takes the lock exclusively and records this process. A leftover from a process that is no longer running is replaced
 * (only if it is still that same file), with a line in the job output; anything else fails with `ownedLockError`.
 */
export async function takeOwnedLock(file: string, work: string, line: (text: string) => void): Promise<fs.FileHandle> {
  const open = () => afterRetention(file, () => createLockFile(file, JSON.stringify({ pid: process.pid, started: new Date().toISOString() })));
  const refuse = (lock: OwnedLock) => { line(ownedLockAdvice(lock, file)); return ownedLockError(lock); };
  const handle = await open().catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error;
    const held = await readOwnedLock(file);
    if (held.kind !== 'stale') throw refuse(held);
    if (await fs.readFile(file, 'utf8').catch(() => null) !== held.text) throw refuse({ kind: 'unknown' });
    // A leftover that cannot be removed (held open without delete sharing, or delete denied) is a named refusal.
    await fs.unlink(file).catch((removal: NodeJS.ErrnoException) => { if (removal.code !== 'ENOENT') throw refuse({ kind: 'unknown' }); });
    line(`Removed a leftover lock from an interrupted ${work} (process ${held.pid} is no longer running).`);
    return open().catch((again: NodeJS.ErrnoException) => { if (again.code === 'EEXIST') throw refuse({ kind: 'unknown' }); throw again; });
  });
  return handle;
}

/**
 * Automatic output retention briefly takes a producer's lock (marked `maintenance: 'retention'`) only to rename an old
 * generation into its quarantine. Readers hold reader leases instead, so they ignore such a lock; producers wait for it
 * (bounded) instead of failing. A retention lock left by a killed pass (its process is gone) is removed here: the
 * pass's journal, not the lock, carries its state.
 */
export const RETENTION_MAINTENANCE = 'retention';
export const RETENTION_WAIT_MS = 30_000;
const retentionPid = (text: string): number | null => {
  try { const value = JSON.parse(text); return value?.maintenance === RETENTION_MAINTENANCE && Number.isSafeInteger(value.pid) && value.pid > 0 ? value.pid : null; }
  catch { return null; }
};
const running = (pid: number) => { try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; } };

/** True when `file` is a retention maintenance lock (held or left by a killed pass): a reader may proceed under its lease. */
export async function isRetentionLock(file: string): Promise<boolean> {
  const text = await fs.readFile(file, 'utf8').catch(() => null);
  return text !== null && retentionPid(text) !== null;
}
export function isRetentionLockSync(file: string): boolean {
  try { return retentionPid(readFileSync(file, 'utf8')) !== null; } catch { return false; }
}

/**
 * Waits while `file` is a retention lock of a running process (at most `timeoutMs`), and removes one left by a killed
 * pass. Returns 'none' when the lock is gone, 'other' when another (or an unreadable) lock holds it or the wait ran out,
 * including when a killed pass's leftover cannot be removed; the caller then refuses with its usual busy error.
 */
export async function awaitRetentionLock(file: string, { timeoutMs = RETENTION_WAIT_MS, pollMs = 50 } = {}): Promise<'none' | 'other'> {
  const end = Date.now() + timeoutMs;
  const sharingError = Symbol('Windows lock read access error');
  let readRetryUntil: number | undefined;
  for (;;) {
    const text = await fs.readFile(file, 'utf8').catch((error: NodeJS.ErrnoException): typeof sharingError | null | undefined => {
      if (error.code === 'ENOENT') return undefined;
      if (process.platform === 'win32' && (error.code === 'EPERM' || error.code === 'EACCES')) return sharingError;
      return null;
    });
    if (text === undefined) return 'none';
    if (text === sharingError) {
      // Windows can deny reads while a releasing owner unlinks the lock. Reobserve briefly; do not treat it as absent.
      const now = Date.now();
      readRetryUntil ??= Math.min(end, now + 1000);
      const remaining = readRetryUntil - now;
      if (remaining <= 0) return 'other';
      await new Promise(resolve => setTimeout(resolve, Math.min(pollMs, remaining)));
      continue;
    }
    readRetryUntil = undefined;
    const pid = text === null ? null : retentionPid(text);
    if (pid === null) return 'other';
    if (!running(pid)) {
      // Only that same leftover file is removed; a replacement is decided again. A leftover that cannot be removed
      // (another process holds it open without delete sharing, or an ACL denies delete) is waited on like a held
      // lock: bounded by the same deadline, never retried in a tight loop.
      if (await fs.readFile(file, 'utf8').catch(() => null) !== text) continue;
      const removed = await fs.unlink(file).then(() => true, (error: NodeJS.ErrnoException) => error.code === 'ENOENT');
      if (removed) continue;
    }
    if (Date.now() >= end) return 'other';
    await new Promise(resolve => setTimeout(resolve, pollMs));
  }
}

/** Runs an exclusive lock create, retrying while only a retention maintenance lock is in the way. */
export async function afterRetention<T>(file: string, open: () => Promise<T>, o: { timeoutMs?: number; pollMs?: number } = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await open(); }
    catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 20 || !(code === 'EEXIST' || process.platform === 'win32' && code === 'EPERM')) throw error;
      if (await awaitRetentionLock(file, o) !== 'none') throw error;
      // Do not exhaust the exclusive-create retries in one turn if Windows still sees the deleting name.
      if (process.platform === 'win32') await new Promise(resolve => setTimeout(resolve, o.pollMs ?? 50));
    }
  }
}
