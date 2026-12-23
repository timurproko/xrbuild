// Durable cleanup results. Every inspected cleanup candidate ends an attempt as removed, kept (with a named reason) or
// failed (with a named error); kept and failed items stay in this private ledger and are retried until removed.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import type { BigIntStats } from 'node:fs';
import { NotPrivateError, plainDirectoryParents, privateRestriction, protectFromGit, takeExclusiveLock, type ExclusiveLock, type PrivateRestriction } from './private-storage.ts';

export const CLEANUP_LEDGER_VERSION = 1;
export const CLEANUP_RESULTS = ['removed', 'kept', 'failed'] as const;
export type CleanupResult = typeof CLEANUP_RESULTS[number];
/** Pending items reach their threshold after this many completed attempts or this age; then fresh proof is required. */
export const ESCALATION_ATTEMPTS = 3;
export const ESCALATION_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Warning thresholds for actionable (not required-current) pending storage. */
export const WARN_BYTES = 1024 ** 3;
export const WARN_AGE_MS = 24 * 60 * 60 * 1000;
/** Completed rows are bounded tombstones, not a second cache. */
export const TOMBSTONE_LIMIT = 1000;
export const TOMBSTONE_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** One inspected candidate: who owns it, the authorized boundary it lives in, and the exact identity inspected. */
export interface CleanupCandidate {
  /** Owner kind, which also selects the retry executor, for example `dev-sandbox` or `test-run`. */
  owner: string;
  /** Canonical authorized deletion boundary; the candidate path must be strictly inside it. */
  boundary: string;
  path: string;
  /** File identity, generation or fingerprint. A same-name replacement with another identity is a new item. */
  identity: string;
}
export interface CleanupFacts {
  result: CleanupResult;
  /** Named reason code (always required; for removed it says why, for example `removed` or `verified-absent`). */
  reason: string;
  /** Sanitized error, required for failed. */
  error?: string;
  /** Logical bytes, or null when unknown. Never 0 for unknown. */
  bytes: number | null;
  /** The size or removal is partial (some bytes were removed or measured). */
  partial?: boolean;
  /** Required-current policy storage (for example the current runtime): visible, but not an actionable leak. */
  protectedCurrent?: boolean;
  /** Holds unique, live, KEEP, unmerged or unverified material that age can never authorize deleting. */
  unique?: boolean;
}
export type CleanupOutcome = CleanupCandidate & CleanupFacts;

export interface CleanupEscalation {
  /** State-bound fingerprint; an unchanged item is escalated once. */
  fingerprint: string;
  at: string;
  /** One exact next-action command, rendered from a trusted existing tool checkout, never from candidate data. */
  command: string | null;
  /** Set once the escalation was shown; a failed notification stays unset and is shown again. */
  notified: boolean;
}
export interface PendingRecord extends CleanupCandidate {
  id: string;
  state: CleanupResult;
  reason: string;
  error?: string;
  bytes: number | null;
  partial: boolean;
  protectedCurrent: boolean;
  unique: boolean;
  firstSeen: string;
  lastAttempt: string;
  attempts: number;
  removedAt?: string;
  escalation?: CleanupEscalation;
}
export interface CleanupLedger { version: 1; items: PendingRecord[] }

/** A ledger that cannot be read or committed. Callers refuse dependent destructive work when they see it. */
export class CleanupLedgerError extends Error {
  readonly file: string;
  constructor(message: string, file: string) { super(`${message}: ${file}`); this.name = 'CleanupLedgerError'; this.file = file; }
}

/** The ledger under a selected original XR Build home (never inside a deletion candidate or run). */
export function cleanupLedgerFile(home: string): string {
  return path.join(path.resolve(home), '.xrb', 'maintenance', 'cleanup-pending-v1.json');
}
export { originalXrbuildHome } from './private-storage.ts';

const canonical = (file: string) => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const strictlyInside = (root: string, file: string) => {
  const relative = path.relative(path.resolve(root), path.resolve(file));
  return !!relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};
const key = (c: CleanupCandidate) => `${c.owner}\n${canonical(c.boundary)}\n${canonical(c.path)}`;
/** One line, bounded, without the user's home directory. */
export function sanitizeCleanupError(error: unknown): string {
  const raw = error instanceof Error ? `${(error as NodeJS.ErrnoException).code ? `${(error as NodeJS.ErrnoException).code}: ` : ''}${error.message}` : String(error);
  const home = os.homedir();
  const line = raw.split(/\r?\n/, 1)[0].split(home).join('~').trim();
  return (line || 'unknown error').slice(0, 300);
}

function checkOutcome(o: CleanupOutcome): void {
  if (!CLEANUP_RESULTS.includes(o.result)) throw new Error(`Cleanup outcome must be removed, kept or failed: ${String(o.result)}`);
  if (!o.owner || !/^[a-z][a-z0-9-]{0,63}$/.test(o.owner)) throw new Error(`Cleanup owner must be a short kind name: ${o.owner}`);
  if (!o.reason || typeof o.reason !== 'string') throw new Error(`Cleanup outcome needs a named reason: ${o.path}`);
  if (o.result === 'failed' && !o.error) throw new Error(`A failed cleanup outcome needs its named error: ${o.path}`);
  if (!o.identity) throw new Error(`Cleanup outcome needs the inspected identity: ${o.path}`);
  if (!path.isAbsolute(o.boundary) || !path.isAbsolute(o.path) || !strictlyInside(o.boundary, o.path)) throw new Error(`Cleanup candidate must be strictly inside its authorized boundary: ${o.path}`);
  if (o.bytes !== null && !(Number.isSafeInteger(o.bytes) && o.bytes >= 0)) throw new Error(`Cleanup size must be a byte count or null (unknown): ${o.path}`);
}

async function readLedger(file: string): Promise<CleanupLedger> {
  const stat = await fs.lstat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw new CleanupLedgerError(`Cleanup ledger cannot be inspected (${e.code})`, file); });
  if (!stat) return { version: 1, items: [] };
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new CleanupLedgerError('Cleanup ledger must be a plain unlinked file', file);
  let value: CleanupLedger;
  try { value = JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (e) { throw new CleanupLedgerError(`Cleanup ledger is unreadable (${sanitizeCleanupError(e)}); it is kept for review`, file); }
  if (value?.version !== CLEANUP_LEDGER_VERSION || !Array.isArray(value.items)) throw new CleanupLedgerError('Cleanup ledger has an unsupported version', file);
  return value;
}

async function writeLedger(file: string, ledger: CleanupLedger): Promise<void> {
  const temporary = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  try {
    const handle = await fs.open(temporary, 'wx', 0o600);
    try { await handle.writeFile(JSON.stringify(ledger, null, 2) + '\n'); await handle.sync(); } finally { await handle.close(); }
    await fs.rename(temporary, file);
  } catch (e) {
    await fs.unlink(temporary).catch(() => {}); // our own uncommitted temporary only; the error below is the result
    throw new CleanupLedgerError(`Cleanup ledger could not be committed (${sanitizeCleanupError(e)})`, file);
  }
}

const LOCK_WAIT_MS = 10_000;
/** Every read-modify-write runs under one exclusive lock, so concurrent cleaners never lose each other's items. */
/**
 * Private local state, checked before every write: plain parents; never tracked, staged or left unignored by a
 * containing Git working tree (rechecked each time, so later tracking cannot bypass it); and a current-user-only folder,
 * created restricted, otherwise verified and never re-permissioned. Re-permissioning would make whatever others wrote
 * into an open folder look private, so a folder the check finds open is set aside unread and a new one is created.
 */
async function protectLedgerFolder(file: string, restrict: PrivateRestriction): Promise<void> {
  const directory = path.dirname(file);
  try {
    await plainDirectoryParents(directory);
    // The selected home is two levels above `.xrb/maintenance`; other ledger locations protect their own folder.
    const home = path.basename(directory) === 'maintenance' && path.basename(path.dirname(directory)) === '.xrb' ? path.dirname(path.dirname(directory)) : path.dirname(directory);
    await protectFromGit(home, directory, [path.basename(file), `${path.basename(file)}.lock`]);
    await fs.mkdir(path.dirname(directory), { recursive: true });
    // Ownership and permissions are verified before every mutation, like Git tracking: never remembered. Another writer
    // can create the folder, or set an open one aside, while this one checks it: a folder that changed is checked again.
    for (let attempt = 1; ; attempt++) {
      if (await createPrivateFolder(directory, restrict)) return;
      const found = await folderAt(directory);
      try {
        if (!found) throw new Error('The ledger folder disappeared while it was checked');
        await restrict(directory);
        return;
      } catch (e) {
        if (attempt >= 4) throw e;
        const now = await folderAt(directory);
        if (!found || !now || now.dev !== found.dev || now.ino !== found.ino) continue;
        // Only a verdict that the folder is open moves it; a check that could not run, or a link, stays a refusal.
        if (!(e instanceof NotPrivateError) || found.isSymbolicLink() || !found.isDirectory()) throw e;
        await setAsideOpenFolder(directory, found);
      }
    }
  } catch (e) { throw new CleanupLedgerError(`Cleanup ledger folder is not private local state (${sanitizeCleanupError(e)})`, directory); }
}

const folderAt = (directory: string) => fs.lstat(directory, { bigint: true }).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });

/**
 * Creates `directory` restricted under a private staging name and renames it into place, so a concurrent writer never
 * sees it before it is restricted. False when a folder is already there, also when another writer won that race: the
 * caller verifies it.
 */
async function createPrivateFolder(directory: string, restrict: PrivateRestriction): Promise<boolean> {
  if (await folderAt(directory)) return false;
  const stage = `${directory}.${process.pid}.${randomUUID().slice(0, 8)}.new`;
  await fs.mkdir(stage, { mode: 0o700 });
  try {
    await restrict(stage, { create: true });
    // Until it was restricted the stage had its parent's access, which below a second drive's root lets every signed-in
    // user add files. Anything added then keeps its writer as owner, so such a stage never becomes the ledger folder.
    if ((await fs.readdir(stage)).length) throw new Error('A new private folder already held entries when it was restricted; it was left in place');
    return await fs.rename(stage, directory).then(() => true, (e: NodeJS.ErrnoException) => { if (['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(e.code ?? '')) return false; throw e; });
  } finally { await fs.rmdir(stage).catch(() => {}); } // our own staging folder, removed only while empty and not renamed
}

/**
 * Moves an open ledger folder aside as `<folder>.not-private-<time>-<id>` without reading it: anyone who could write
 * there could have written its ledger, which names paths to delete. It is kept for the user to review and delete. Only
 * the folder that failed the check moves; one another writer has since put in its place stays and is verified.
 */
async function setAsideOpenFolder(directory: string, found: BigIntStats): Promise<void> {
  const current = await folderAt(directory);
  if (!current || current.dev !== found.dev || current.ino !== found.ino) return;
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  try { await fs.rename(directory, `${directory}.not-private-${stamp}-${randomUUID().slice(0, 8)}`); }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw new Error(`Private storage must be owned by and accessible only to the current user, and the open folder could not be set aside (${(e as NodeJS.ErrnoException).code ?? 'error'})`);
  }
}

async function withLedger<T>(file: string, change: (ledger: CleanupLedger) => T | Promise<T>, restrict: PrivateRestriction = privateRestriction): Promise<T> {
  const directory = path.dirname(file);
  await protectLedgerFolder(file, restrict);
  let lock: ExclusiveLock;
  try { lock = await takeExclusiveLock(`${file}.lock`, { waitMs: LOCK_WAIT_MS, describe: 'Cleanup ledger' }); }
  catch (e) { throw new CleanupLedgerError(`Cleanup ledger lock failed (${sanitizeCleanupError(e)})`, `${file}.lock`); }
  try {
    // Interrupted writers can leave their uncommitted temporaries; the committed ledger is unaffected.
    const base = path.basename(file);
    for (const name of await fs.readdir(directory)) {
      const match = name.startsWith(`${base}.`) && /\.(\d+)\.[0-9a-f]{8}\.tmp$/.exec(name);
      if (match && Number(match[1]) !== process.pid && !isRunning(Number(match[1]))) await fs.unlink(path.join(directory, name)).catch(() => {});
    }
    const ledger = await readLedger(file), before = JSON.stringify(ledger);
    const result = await change(ledger);
    if (JSON.stringify(ledger) !== before) await writeLedger(file, ledger);
    return result;
  } finally {
    await lock.release();
  }
}
const isRunning = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };

function pruneTombstones(ledger: CleanupLedger, now: number): void {
  const removed = ledger.items.filter(item => item.state === 'removed').sort((a, b) => Date.parse(b.removedAt ?? b.lastAttempt) - Date.parse(a.removedAt ?? a.lastAttempt));
  const drop = new Set(removed.filter((item, index) => index >= TOMBSTONE_LIMIT || now - Date.parse(item.removedAt ?? item.lastAttempt) > TOMBSTONE_AGE_MS));
  if (drop.size) ledger.items = ledger.items.filter(item => !drop.has(item));
}

function apply(ledger: CleanupLedger, outcome: CleanupOutcome, now: number): PendingRecord {
  checkOutcome(outcome);
  const at = new Date(now).toISOString(), id = key(outcome);
  for (const old of ledger.items) {
    // A same-name replacement never inherits the old item's age, attempts or authorization.
    if (old.state !== 'removed' && key(old) === id && old.identity !== outcome.identity) {
      Object.assign(old, { state: 'removed', reason: 'replaced-by-new-identity', removedAt: at, lastAttempt: at });
      delete old.error; delete old.escalation;
    }
  }
  let record = ledger.items.find(item => item.state !== 'removed' && key(item) === id && item.identity === outcome.identity);
  if (!record) {
    record = { id: randomUUID().slice(0, 12), owner: outcome.owner, boundary: path.resolve(outcome.boundary), path: path.resolve(outcome.path), identity: outcome.identity,
      state: outcome.result, reason: outcome.reason, bytes: outcome.bytes, partial: false, protectedCurrent: false, unique: false, firstSeen: at, lastAttempt: at, attempts: 0 };
    ledger.items.push(record);
  }
  Object.assign(record, { state: outcome.result, reason: outcome.reason, bytes: outcome.bytes, partial: !!outcome.partial,
    protectedCurrent: !!outcome.protectedCurrent, unique: !!outcome.unique, lastAttempt: at, attempts: record.attempts + 1 });
  if (outcome.result === 'failed') record.error = sanitizeCleanupError(outcome.error); else delete record.error;
  if (outcome.result === 'removed') { record.removedAt = at; delete record.escalation; }
  return { ...record };
}

export interface LedgerOptions {
  now?: () => number;
  /** Private-folder check; defaults to current-user-only ACL or 0700. */
  restrict?: PrivateRestriction;
}

/**
 * Records attempt results. Removed items become tombstones; kept and failed items stay pending. Throws
 * `CleanupLedgerError` when the result cannot be committed durably: callers must then refuse dependent deletion.
 */
export async function recordCleanupOutcomes(file: string, outcomes: readonly CleanupOutcome[], options: LedgerOptions = {}): Promise<PendingRecord[]> {
  for (const outcome of outcomes) checkOutcome(outcome);
  const now = options.now?.() ?? Date.now();
  return withLedger(file, ledger => {
    const records = outcomes.map(outcome => apply(ledger, outcome, now));
    pruneTombstones(ledger, now);
    return records;
  }, options.restrict);
}
export async function recordCleanupOutcome(file: string, outcome: CleanupOutcome, options: LedgerOptions = {}): Promise<PendingRecord> {
  return (await recordCleanupOutcomes(file, [outcome], options))[0];
}

export async function readCleanupLedger(file: string): Promise<CleanupLedger> { return readLedger(file); }

export const thresholdReached = (record: PendingRecord, now: number) =>
  record.attempts >= ESCALATION_ATTEMPTS || now - Date.parse(record.firstSeen) >= ESCALATION_AGE_MS;

/** Re-evaluates one pending item with fresh facts. `thresholdReached` asks for fresh proof: remove when proven safe. */
export type CleanupRetryExecutor = (record: Readonly<PendingRecord>, context: { thresholdReached: boolean }) => Promise<CleanupFacts & { identity?: string }>;

/** Single-quoted for POSIX shells (Git Bash), so a path cannot inject a command. */
export const shellQuote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;
/**
 * The exact retry command for one item, anchored in an existing trusted tool checkout (never the candidate). Returns
 * null when that checkout is unavailable, so the escalation says so instead of naming a dead folder.
 */
export async function cleanupActionCommand(core: string | undefined, id: string): Promise<string | null> {
  if (!core || !/^[0-9a-f-]{6,40}$/.test(id)) return null;
  const manifest = await fs.readFile(path.join(core, 'package.json'), 'utf8').then(text => JSON.parse(text), () => null);
  if (!manifest?.scripts?.['cleanup:pending']) return null;
  return `cd ${shellQuote(path.resolve(core).replaceAll('\\', '/'))} && pnpm cleanup:pending --item=${id} --retry`;
}

export interface RetryOptions extends LedgerOptions {
  /** Only this item; otherwise every pending item. */
  item?: string;
  /** Trusted existing tool checkout used to render escalation commands. */
  core?: string;
}
export interface RetryReport { records: PendingRecord[]; escalations: PendingRecord[] }

/**
 * Retries kept and failed items with their owner's executor, outside the ledger lock (removal can be slow), then
 * records the fresh result. A missing executor or a thrown error is a named failure, never a silent skip. Items still
 * pending at their threshold receive one state-bound escalation; an unchanged escalated item is not escalated again.
 */
export async function retryPendingCleanup(file: string, executors: Readonly<Record<string, CleanupRetryExecutor>>, options: RetryOptions = {}): Promise<RetryReport> {
  const clock = options.now ?? Date.now;
  // Executors act on the rows read here, before any write would check the folder: an open folder's rows are never run.
  await protectLedgerFolder(file, options.restrict ?? privateRestriction);
  const ledger = await readLedger(file);
  const pending = ledger.items.filter(item => item.state !== 'removed' && (!options.item || item.id === options.item));
  if (options.item && !pending.length && !ledger.items.some(item => item.id === options.item)) throw new Error(`No cleanup item ${options.item}`);
  const records: PendingRecord[] = [], escalations: PendingRecord[] = [];
  for (const item of pending) {
    const executor = executors[item.owner];
    let facts: CleanupFacts & { identity?: string };
    if (!executor) facts = { result: 'failed', reason: 'no-retry-executor', error: `No cleanup executor is available for ${item.owner} in this process`, bytes: item.bytes, protectedCurrent: item.protectedCurrent, unique: item.unique };
    else {
      try { facts = await executor(item, { thresholdReached: thresholdReached(item, clock()) }); }
      catch (error) { facts = { result: 'failed', reason: 'retry-error', error: sanitizeCleanupError(error), bytes: item.bytes, protectedCurrent: item.protectedCurrent, unique: item.unique }; }
    }
    const command = await cleanupActionCommand(options.core, item.id);
    const record = await withLedger(file, current => {
      const now = clock();
      const live = current.items.find(candidate => candidate.id === item.id);
      // Another cleaner already resolved or replaced it: record nothing stale.
      if (!live || live.state === 'removed') return live ? { ...live } : null;
      const next = apply(current, { owner: live.owner, boundary: live.boundary, path: live.path, identity: facts.identity ?? live.identity, ...facts }, now);
      const stored = current.items.find(candidate => candidate.id === next.id)!;
      // Required-current policy storage that is deliberately kept is visible, never escalated as stale by age.
      if (stored.state !== 'removed' && !(stored.state === 'kept' && stored.protectedCurrent) && thresholdReached(stored, now)) {
        const fingerprint = createHash('sha256').update(JSON.stringify([stored.id, stored.identity, stored.state, stored.reason, stored.error ?? '', stored.bytes, stored.unique, command])).digest('hex').slice(0, 16);
        if (stored.escalation?.fingerprint !== fingerprint) {
          stored.escalation = { fingerprint, at: new Date(now).toISOString(), command, notified: false };
          escalations.push({ ...stored });
        }
      }
      pruneTombstones(current, now);
      return { ...stored };
    }, options.restrict);
    if (record) records.push(record);
  }
  return { records, escalations };
}

/** Marks an escalation as shown. A changed item has a new fingerprint and is escalated again. */
export async function acknowledgeCleanupEscalation(file: string, id: string, fingerprint: string, options: LedgerOptions = {}): Promise<boolean> {
  return withLedger(file, ledger => {
    const item = ledger.items.find(candidate => candidate.id === id);
    if (!item?.escalation || item.escalation.fingerprint !== fingerprint) return false;
    item.escalation.notified = true;
    return true;
  }, options.restrict);
}

export interface PendingCleanupRow {
  id: string; owner: string; path: string; state: CleanupResult; reason: string; error?: string;
  bytes: number | null; partial: boolean; protectedCurrent: boolean; unique: boolean;
  firstSeen: string; ageMs: number; attempts: number; escalation?: CleanupEscalation;
}
export interface PendingCleanupSummary {
  version: 1;
  pending: number;
  /** Known bytes of kept/failed items that are not required-current storage. */
  actionableBytes: number;
  /** Known bytes of required-current policy storage, shown apart so it is not mistaken for a leak. */
  protectedBytes: number;
  /** Items whose size is unknown or partial; their bytes are not included as 0. */
  unknownSizes: number;
  oldestAgeMs: number;
  warnings: string[];
  items: PendingCleanupRow[];
}
const gib = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
const age = (ms: number) => ms >= 2 * 86_400_000 ? `${Math.floor(ms / 86_400_000)} days` : `${Math.floor(ms / 3_600_000)} hours`;

/** Data-only projection (version 1) for the report, status surfaces, `cleanup:pending --json` and external readers. */
export function pendingCleanupSummary(ledger: CleanupLedger, now = Date.now()): PendingCleanupSummary {
  const items = ledger.items.filter(item => item.state !== 'removed').map((item): PendingCleanupRow => ({
    id: item.id, owner: item.owner, path: item.path, state: item.state, reason: item.reason, ...(item.error ? { error: item.error } : {}),
    bytes: item.bytes, partial: item.partial, protectedCurrent: item.protectedCurrent, unique: item.unique,
    firstSeen: item.firstSeen, ageMs: Math.max(0, now - Date.parse(item.firstSeen)), attempts: item.attempts,
    ...(item.escalation ? { escalation: item.escalation } : {}),
  }));
  const actionable = items.filter(item => !item.protectedCurrent);
  const sum = (rows: PendingCleanupRow[]) => rows.reduce((total, row) => total + (row.bytes ?? 0), 0);
  const actionableBytes = sum(actionable), protectedBytes = sum(items.filter(item => item.protectedCurrent));
  const oldestActionable = Math.max(0, ...actionable.map(item => item.ageMs));
  const warnings: string[] = [];
  if (actionableBytes >= WARN_BYTES) warnings.push(`${gib(actionableBytes)} of cleanup is pending (${gib(protectedBytes)} more is required current storage).`);
  if (oldestActionable >= WARN_AGE_MS) warnings.push(`A cleanup item has been pending for ${age(oldestActionable)}.`);
  for (const item of items) if (item.escalation && !item.escalation.notified) {
    warnings.push(`Needs attention: ${item.path} (${item.reason}${item.error ? `: ${item.error}` : ''}). ${item.escalation.command ? `Next: ${item.escalation.command}` : 'No trusted tool checkout is available to retry it.'}`);
  }
  return { version: 1, pending: items.length, actionableBytes, protectedBytes, unknownSizes: items.filter(item => item.bytes === null || item.partial).length,
    oldestAgeMs: Math.max(0, ...items.map(item => item.ageMs)), warnings, items };
}

/** Plain text rows: path, state, named reason or error, size (unknown when unknown) and first-seen age. */
export function formatPendingCleanup(summary: PendingCleanupSummary): string[] {
  if (!summary.pending) return ['No cleanup is pending.'];
  const size = (row: PendingCleanupRow) => row.bytes === null ? 'size unknown' : `${(row.bytes / 1024 ** 2).toFixed(1)} MiB${row.partial ? ' (partial)' : ''}`;
  return [
    `${summary.pending} cleanup item(s) pending: ${gib(summary.actionableBytes)} actionable, ${gib(summary.protectedBytes)} required current${summary.unknownSizes ? `, ${summary.unknownSizes} of unknown size` : ''}.`,
    ...summary.items.map(row => `${row.id}  ${row.state}  ${row.reason}${row.error ? ` (${row.error})` : ''}  ${size(row)}  first seen ${age(row.ageMs)} ago  ${row.path}`),
    ...summary.warnings.map(line => `WARNING: ${line}`),
  ];
}
