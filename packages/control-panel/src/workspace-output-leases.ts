// Reader leases on generated output generations, shared by readers and retention. A reader writes its lease before
// it checks the generation exists; retention renames a generation away, then reads the leases again and puts it back
// when a reader arrived. So a racing read either holds a retained generation or fails to find it, never reads a
// quarantined path. Lease files record only owner facts (process, purpose, generation, times), never secrets.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const OUTPUT_LEASE_DIR = '.xrb-leases';
export const OUTPUT_LEASE_VERSION = 1;
/** Written once per producer root by the first lease-aware process; readers older than it hold no leases. */
export const OUTPUT_LEASE_PROTOCOL = 'protocol.json';
const GENERATION = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,63}$/;
const PURPOSE = /^[a-z][a-z0-9-]{0,31}$/;
const LEASE_FILE = /^([a-zA-Z0-9][a-zA-Z0-9-]{0,63})\.(\d+)\.([a-z0-9-]{1,40})\.json$/;

export type ProcessState = 'alive' | 'dead' | 'uncertain';
/** EPERM or any other probe failure is uncertain: a reader is never guessed dead. */
export type ProcessProbe = (pid: number) => ProcessState;
export const processProbe: ProcessProbe = pid => {
  try { process.kill(pid, 0); return 'alive'; } catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH' ? 'dead' : 'uncertain'; }
};

/** The generation disappeared (pruned or replaced) before the lease could be confirmed: resolve again. */
export class OutputLeaseLost extends Error {
  constructor(generation: string) { super(`Output generation ${generation} is no longer available; resolve the current output again`); this.name = 'OutputLeaseLost'; }
}

export interface OutputLeaseOptions {
  /** A reader without an explicit end (a resolved output a later step reads): the lease expires after this time. */
  ttlMs?: number;
  now?: () => number;
}
export interface OutputLease { root: string; generation: string; file: string; release(): Promise<void> }
interface LeaseRecord { version: 1; pid: number; generation: string; purpose: string; acquired: string; expires?: string }

const held = new Map<string, number>(), sticky = new Map<string, Promise<OutputLease>>();
const canonicalRoot = (root: string) => process.platform === 'win32' ? path.resolve(root).toLowerCase() : path.resolve(root);

// Retention triggers. Producers and readers only announce; the configured maintenance (cache-maintenance.ts) decides.
export type RetentionTrigger = { kind: 'commit'; core: string; workspace: string } | { kind: 'lease-release'; root: string } | { kind: 'startup-idle' };
let listener: ((trigger: RetentionTrigger) => void) | null = null;
export function onRetentionTrigger(next: ((trigger: RetentionTrigger) => void) | null): void { listener = next; }
/** Called after a producer committed its receipt and released its lock. Never throws into the producer. */
export function notifyOutputCommitted(core: string, workspace: string): void {
  try { listener?.({ kind: 'commit', core, workspace }); } catch { /* maintenance reports its own failures; a producer never fails for it */ }
}
function notifyRelease(root: string) {
  try { listener?.({ kind: 'lease-release', root }); } catch { /* as above */ }
}

async function adoptProtocol(directory: string, now: number) {
  const file = path.join(directory, OUTPUT_LEASE_PROTOCOL);
  await fs.writeFile(file, JSON.stringify({ version: OUTPUT_LEASE_VERSION, adopted: new Date(now).toISOString() }), { flag: 'wx', mode: 0o600 })
    .catch((error: NodeJS.ErrnoException) => { if (error.code !== 'EEXIST') throw error; });
}
/** Marks the root as lease-aware (retention does this too, before it reads leases). */
export async function adoptOutputLeases(root: string, now = Date.now()): Promise<void> {
  const directory = path.join(root, OUTPUT_LEASE_DIR);
  await fs.mkdir(directory, { recursive: true });
  await adoptProtocol(directory, now);
}

async function writeLease(file: string, record: LeaseRecord, replace: boolean) {
  const text = JSON.stringify(record);
  if (!replace) { await fs.writeFile(file, text, { flag: 'wx', mode: 0o600 }); return; }
  const temporary = `${file}.${randomUUID().slice(0, 8)}.tmp`;
  await fs.writeFile(temporary, text, { flag: 'wx', mode: 0o600 });
  try { await fs.rename(temporary, file); } catch (error) { await fs.unlink(temporary).catch(() => {}); throw error; }
}

/**
 * Leases `generation` (a direct child of `root`) for this process. The lease is written first, then the generation is
 * confirmed to be a plain directory; when it is gone the lease is withdrawn and `OutputLeaseLost` is thrown.
 */
export async function acquireOutputLease(root: string, generation: string, purpose: string, options: OutputLeaseOptions = {}): Promise<OutputLease> {
  if (!GENERATION.test(generation)) throw new Error(`Invalid output generation for a lease: ${generation}`);
  if (!PURPOSE.test(purpose)) throw new Error(`Invalid output lease purpose: ${purpose}`);
  const now = options.now?.() ?? Date.now(), directory = path.join(root, OUTPUT_LEASE_DIR);
  const rootStat = await fs.lstat(root).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!rootStat) throw new OutputLeaseLost(generation);
  await fs.mkdir(directory, { recursive: true });
  await adoptProtocol(directory, now);
  // A lease with an expiry is renewed in place (one file per generation, process and purpose); others are unique.
  const id = options.ttlMs ? purpose : `${purpose}-${randomUUID().slice(0, 8)}`;
  const file = path.join(directory, `${generation}.${process.pid}.${id}.json`);
  await writeLease(file, { version: OUTPUT_LEASE_VERSION, pid: process.pid, generation, purpose, acquired: new Date(now).toISOString(),
    ...(options.ttlMs ? { expires: new Date(now + options.ttlMs).toISOString() } : {}) }, !!options.ttlMs);
  const stat = await fs.lstat(path.join(root, generation)).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!stat?.isDirectory() || stat.isSymbolicLink()) {
    await fs.unlink(file).catch(() => {});
    throw new OutputLeaseLost(generation);
  }
  // An expiring lease has no explicit end: it never counts toward the last release of its root.
  const key = canonicalRoot(root), counted = !options.ttlMs;
  if (counted) held.set(key, (held.get(key) ?? 0) + 1);
  let released = false;
  return { root, generation, file, async release() {
    if (released) return; released = true;
    try { await fs.unlink(file).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; }); }
    finally {
      if (!counted) return;
      const left = (held.get(key) ?? 1) - 1;
      if (left > 0) held.set(key, left); else { held.delete(key); notifyRelease(root); }
    }
  } };
}

/** Holds a lease while `work` reads the generation; the last release of a root announces a retention opportunity. */
export async function withOutputLease<T>(root: string, generation: string, purpose: string, work: (lease: OutputLease) => Promise<T>, options: OutputLeaseOptions = {}): Promise<T> {
  const lease = await acquireOutputLease(root, generation, purpose, options);
  try { return await work(lease); } finally { await lease.release(); }
}

/**
 * A lease for the life of this process (a loaded service runtime, a host or dependency root a child process uses). It
 * is taken once per root, generation and purpose; when this process ends the lease's owner is gone and it lapses.
 */
export function holdOutputLease(root: string, generation: string, purpose: string): Promise<OutputLease> {
  const key = `${canonicalRoot(root)}\0${generation}\0${purpose}`;
  let lease = sticky.get(key);
  if (!lease) {
    lease = acquireOutputLease(root, generation, purpose);
    sticky.set(key, lease);
    lease.catch(() => sticky.delete(key));
  }
  return lease;
}
/** How long a resolved output stays leased after its last resolution (one preview page or packaging step). */
export const RESOLVED_OUTPUT_TTL_MS = 30 * 60_000;
const renewals = new Map<string, { at: number; pending: Promise<unknown> }>();
/**
 * Leases a resolved output generation for `ttlMs` after this resolution, for readers without an explicit end (preview
 * pages, run, package and export steps that read the resolved path later). Each preview asset resolves again, so the
 * file is rewritten at most once a minute per generation; concurrent resolutions share one write.
 */
export async function leaseResolvedOutput(root: string, generation: string, purpose = 'resolved-output', ttlMs = RESOLVED_OUTPUT_TTL_MS): Promise<void> {
  const key = `${canonicalRoot(root)}\0${generation}\0${purpose}`, now = Date.now(), last = renewals.get(key);
  if (last && now - last.at < 60_000) {
    await last.pending;
    const stat = await fs.lstat(path.join(root, generation)).catch(() => null);
    if (!stat?.isDirectory() || stat.isSymbolicLink()) throw new OutputLeaseLost(generation);
    return;
  }
  const pending = acquireOutputLease(root, generation, purpose, { ttlMs });
  renewals.set(key, { at: now, pending: pending.catch(() => {}) });
  try { await pending; } catch (error) { renewals.delete(key); throw error; }
}

export interface LeaseHolder { generation: string; pid: number; purpose: string; state: 'alive' | 'uncertain'; file: string }
export interface OutputLeaseState {
  /** When this root became lease-aware; null when no lease-aware process used it yet. */
  adopted: number | null;
  holders: LeaseHolder[];
  /** Generations held by a live or uncertain reader, with the reason retention reports. */
  held: Map<string, 'reader-lease' | 'reader-uncertain'>;
  /** Lease files whose process is gone or whose expiry passed: retention may withdraw them under its owner lock. */
  lapsed: string[];
  /** A lease that cannot be read blocks pruning of the whole root (named, never ignored). */
  fence: string | null;
}

/** Reads the leases of one producer root. A dead process's or an expired lease has lapsed; EPERM stays uncertain. */
export async function readOutputLeases(root: string, options: { probe?: ProcessProbe; now?: () => number } = {}): Promise<OutputLeaseState> {
  const probe = options.probe ?? processProbe, now = options.now?.() ?? Date.now(), directory = path.join(root, OUTPUT_LEASE_DIR);
  const state: OutputLeaseState = { adopted: null, holders: [], held: new Map(), lapsed: [], fence: null };
  const names = await fs.readdir(directory).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!names) return state;
  for (const name of names.sort()) {
    const file = path.join(directory, name);
    if (name === OUTPUT_LEASE_PROTOCOL) {
      try {
        const value = JSON.parse(await fs.readFile(file, 'utf8'));
        const adopted = Date.parse(value?.adopted);
        if (value?.version !== OUTPUT_LEASE_VERSION || !Number.isFinite(adopted)) throw new Error('unsupported');
        state.adopted = adopted;
      } catch { state.fence = `unreadable lease protocol record ${name}`; }
      continue;
    }
    if (name.endsWith('.tmp')) continue; // a renewal in progress; its committed lease is read instead
    const match = LEASE_FILE.exec(name);
    let record: LeaseRecord | null = null;
    try {
      const stat = await fs.lstat(file);
      if (!match || !stat.isFile() || stat.isSymbolicLink() || stat.size > 4096) throw new Error('unexpected entry');
      record = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; // released while listed
      state.fence = `unreadable reader lease ${name}`; continue;
    }
    if (!record || record.version !== OUTPUT_LEASE_VERSION || record.generation !== match![1] || record.pid !== Number(match![2]) || !Number.isSafeInteger(record.pid) || record.pid <= 0
      || typeof record.purpose !== 'string' || record.expires !== undefined && !Number.isFinite(Date.parse(record.expires))) { state.fence = `unsupported reader lease ${name}`; continue; }
    const liveness = record.pid === process.pid ? 'alive' : probe(record.pid);
    if (liveness === 'dead' || record.expires && Date.parse(record.expires) <= now) { state.lapsed.push(file); continue; }
    const holder: LeaseHolder = { generation: record.generation, pid: record.pid, purpose: record.purpose, state: liveness === 'alive' ? 'alive' : 'uncertain', file };
    state.holders.push(holder);
    if (state.held.get(holder.generation) !== 'reader-uncertain') state.held.set(holder.generation, holder.state === 'alive' ? 'reader-lease' : 'reader-uncertain');
  }
  return state;
}
