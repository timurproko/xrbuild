// Lease the stable group path, never a physical generation. Legacy wrappers contend on the same .lock sibling.
// A dead wrapper alone is never proof a child is gone.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { plainDirectoryParents, takeExclusiveLock } from './private-storage.ts';

export type DevSnapshotPhase = 'preparing' | 'starting' | 'running' | 'between-children';
export type DevProcessState = 'live' | 'absent' | 'uncertain';
export type DevProcessProbe = (pid: number) => DevProcessState | Promise<DevProcessState>;
interface Owner { purpose: 'xr-build-dev-snapshot'; version: 2; token: string; pid: number; started: string; phase: DevSnapshotPhase; childPid?: number }
export interface DevSnapshotLock {
  file: string; identity: string | null; owner: Owner | null;
  disposition: 'missing' | 'stale' | 'protected'; reason: string;
}
const phases = new Set(['preparing', 'starting', 'running', 'between-children']);
const pidValid = (pid: unknown): pid is number => Number.isSafeInteger(pid) && Number(pid) > 0;
const probeProcess: DevProcessProbe = pid => {
  try { process.kill(pid, 0); return 'live'; }
  catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH' ? 'absent' : 'uncertain'; }
};
const missing = (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; };
async function observe(file: string) {
  const before = await fs.lstat(file, { bigint: true }).catch(missing);
  if (!before) return null;
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1n || before.size > 4096n) throw new Error(`Unsafe development snapshot lock: ${file}`);
  const handle = await fs.open(file, 'r');
  try {
    const opened = await handle.stat({ bigint: true });
    const text = await handle.readFile('utf8'), after = await fs.lstat(file, { bigint: true }).catch(missing);
    if (!after || opened.nlink !== 1n || after.nlink !== 1n || opened.dev !== before.dev || opened.ino !== before.ino || after.ino !== before.ino || after.dev !== before.dev || after.mtimeNs !== before.mtimeNs || after.size !== before.size) throw new Error(`Development snapshot lock changed during inspection: ${file}`);
    return { text, identity: `${before.dev}:${before.ino}:${before.mtimeNs}:${text}` };
  } finally { await handle.close(); }
}
/** Metadata-only inspection. Failed, malformed, legacy or spawn-gap evidence never means an absent process. */
export async function readDevSnapshotLock(root: string, probe: DevProcessProbe = probeProcess): Promise<DevSnapshotLock> {
  const file = `${path.resolve(root)}.lock`, seen = await observe(file);
  if (!seen) return { file, identity: null, owner: null, disposition: 'missing', reason: 'no-lease' };
  let value: Partial<Owner>;
  try { value = JSON.parse(seen.text); } catch { value = {}; }
  const protectedLock = (reason: string): DevSnapshotLock => ({ file, identity: seen.identity, owner: null, disposition: 'protected', reason });
  if (value?.purpose !== 'xr-build-dev-snapshot' || value.version !== 2 || !pidValid(value.pid) || typeof value.token !== 'string' || !value.token || !phases.has(value.phase!)) return protectedLock('legacy-or-unreadable-lease-child-unknown');
  const owner = value as Owner;
  const result = (disposition: 'stale' | 'protected', reason: string): DevSnapshotLock => ({ file, identity: seen.identity, owner, disposition, reason });
  const state = async (pid: number): Promise<DevProcessState> => { try { const result = await probe(pid); return ['live', 'absent', 'uncertain'].includes(result) ? result : 'uncertain'; } catch { return 'uncertain'; } };
  const wrapper = await state(owner.pid);
  if (wrapper !== 'absent') return result('protected', wrapper === 'live' ? 'live-wrapper' : 'wrapper-liveness-uncertain');
  // Persisted before spawn. If the wrapper died before registration there may still be an unrecorded child.
  if (owner.phase === 'starting') return result('protected', 'spawn-registration-gap');
  if (owner.phase === 'running' && !pidValid(owner.childPid)) return result('protected', 'child-liveness-unknown');
  if (owner.childPid !== undefined) {
    if (!pidValid(owner.childPid)) return result('protected', 'child-liveness-unknown');
    const child = await state(owner.childPid);
    if (child !== 'absent') return result('protected', child === 'live' ? 'live-child' : 'child-liveness-uncertain');
  }
  return result('stale', 'all-recorded-owners-absent');
}

export interface DevSnapshotLease {
  root: string;
  /** Persist starting before spawn, running immediately after PID registration, between-children only after exit. */
  setPhase(phase: DevSnapshotPhase, childPid?: number): Promise<void>;
  release(): Promise<void>;
}
/** Launch and cleanup use this same admission. Serializes takeover/update/release and rechecks the exact lock identity. */
export async function acquireDevSnapshotLease(root: string, { probe = probeProcess }: { probe?: DevProcessProbe } = {}): Promise<DevSnapshotLease> {
  root = path.resolve(root);
  await plainDirectoryParents(path.dirname(root));
  await fs.mkdir(path.dirname(root), { recursive: true });
  const file = `${root}.lock`, guardFile = `${file}.guard`;
  let owner: Owner = { purpose: 'xr-build-dev-snapshot', version: 2, token: randomUUID(), pid: process.pid, started: new Date().toISOString(), phase: 'preparing' };
  let identity: string, released = false;
  const guard = () => takeExclusiveLock(guardFile, { waitMs: 1000, describe: 'Development snapshot lease transaction' });
  const transaction = await guard();
  try {
    const seen = await readDevSnapshotLock(root, probe);
    if (seen.disposition === 'protected') throw new Error(`Snapshot is in use or uncertain (${seen.reason}): ${file}. Stop its panel and inspect its owner; no lock was removed.`);
    if (seen.disposition === 'stale') {
      if ((await observe(file))?.identity !== seen.identity) throw new Error(`Development snapshot lease changed: ${file}`);
      await fs.unlink(file);
    }
    // Complete ownership is published without a replace/empty window. An older wrapper using wx still contends here.
    const temporary = `${file}.${owner.token}.new`;
    await fs.writeFile(temporary, JSON.stringify(owner), { flag: 'wx', mode: 0o600 });
    try { await fs.link(temporary, file); } finally { await fs.unlink(temporary); }
    identity = (await observe(file))!.identity;
  } finally { await transaction.release(); }
  const assertMine = async () => { if ((await observe(file))?.identity !== identity) throw new Error(`Development snapshot lease ownership changed: ${file}`); };
  return {
    root,
    async setPhase(phase, childPid) {
      if (released || !phases.has(phase) || phase === 'running' && !pidValid(childPid) || childPid !== undefined && !pidValid(childPid)) throw new Error('Invalid development snapshot lease transition');
      const lock = await guard();
      try {
        await assertMine();
        const next = { ...owner, phase, childPid };
        const temporary = `${file}.${owner.token}.update`;
        const record = JSON.stringify(next);
        await fs.writeFile(temporary, record, { flag: 'wx', mode: 0o600 });
        let staged: Awaited<ReturnType<typeof observe>> = null;
        try {
          staged = await observe(temporary);
          if (!staged || staged.text !== record) throw new Error(`Development snapshot lease update changed: ${temporary}`);
          for (let attempt = 0; ; attempt++) {
            await assertMine();
            if ((await observe(temporary))?.identity !== staged.identity) throw new Error(`Development snapshot lease update changed: ${temporary}`);
            try { await fs.rename(temporary, file); break; }
            catch (error) {
              // Windows can refuse replacement while sandbox inventory or another reader holds the current lease open.
              const code = (error as NodeJS.ErrnoException).code;
              if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '') || attempt >= 9) throw error;
              await delay(15 * (attempt + 1));
            }
          }
        } catch (error) {
          if (staged?.text === record && (await observe(temporary))?.identity === staged.identity) await fs.unlink(temporary);
          throw error;
        }
        // Rename preserves the staged file identity. An uncommitted starting phase must not imply a child was spawned.
        identity = staged.identity;
        owner = next;
      } finally { await lock.release(); }
    },
    async release() {
      if (released) return;
      const lock = await guard();
      try {
        // Never unlink a replacement, even if it happens to record the same PID.
        await assertMine();
        if (owner.phase === 'starting' || owner.childPid !== undefined && await probe(owner.childPid) !== 'absent') throw new Error(`Development snapshot child has not been drained: ${file}`);
        await fs.unlink(file); released = true;
      } finally { await lock.release(); }
    },
  };
}
/** Compatibility API for short preparation-only callers. */
export async function lockDevSnapshot(root: string): Promise<() => Promise<void>> {
  const lease = await acquireDevSnapshotLease(root);
  return () => lease.release();
}
