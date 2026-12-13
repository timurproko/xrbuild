// Automatic and explicit collection of managed development sandboxes and their backups.
// Ownership comes only from recorded receipts; a hash, source, age, branch or folder name never proves an orphan.
// Every candidate attempt ends as removed, kept with a named reason, or failed with a named error.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { measureOwnedTree, removeOwnedTree, type OwnedStorageError } from '@xr-build/panel-bootstrap/owned-storage';
import { acquireDevSnapshotLease, readDevSnapshotLock, type DevProcessProbe, type DevSnapshotLease } from './dev-snapshot-lock.ts';
import { IdentityProvenanceRefusal, preserveLegacyDevIdentities } from './dev-identity-migration.ts';
import { developmentIdentityNamespace, developmentLineage, resetDevelopmentIdentities, IDENTITY_RESET_WARNING, type StoreOptions } from './dev-identity-store.ts';
import type { CleanupOutcome } from './cleanup-pending.ts';

export const DEV_SANDBOX_OWNER = 'dev-sandbox';
const PRIMARY = /^.+-[0-9a-f]{8}$/;
const BACKUP = /^(.+-[0-9a-f]{8})\.backup-(\d+)-([0-9a-f]{8})$/;
const LOCK = /^(.+-[0-9a-f]{8})\.lock$/;
const ANY_BACKUP = /^[^\\/:]+\.backup-\d+-[0-9a-f]{8}$/;
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RECEIPT = 'snapshot.json';
const RECEIPT_LIMIT = 64 * 1024;

const canonical = (file: string) => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const same = (a: string, b: string) => canonical(a) === canonical(b);

/** Ownership facts a sandbox receipt records. Only plain, supported receipts count. */
export interface SandboxReceiptFacts {
  state: 'valid' | 'missing' | 'invalid';
  reason?: string;
  worktree?: string;
  generation?: string;
  backup?: { name: string; invocation: string };
}
export interface DevSandboxGroup {
  /** `<name>-<8 hex>`: the primary's name, whether or not the primary exists. */
  name: string;
  root: string;
  primary: SandboxReceiptFacts | null;
  backups: Array<{ name: string; receipt: SandboxReceiptFacts }>;
  lock: boolean;
  /** The lock file holds this tool's own lease record (purpose and version), whatever its liveness. */
  leaseRecord?: boolean;
  /** A recognized name with an unsafe entry type (link, file where a folder belongs): the group is never touched. */
  unsafe?: string;
}
export interface DevSandboxInventory {
  root: string; absent: boolean; groups: DevSandboxGroup[]; unrelated: string[];
  /** Sandbox-shaped `<name>-<8 hex>` folders that are not recognized, with the receipt problem that excludes them. */
  unrecognized?: Array<{ name: string; reason: string }>;
}
/** True when a lock file holds this tool's lease record. Small, no-follow read; anything else is not ours. */
async function holdsLeaseRecord(file: string): Promise<boolean> {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096) return false;
    const value = JSON.parse(await fs.readFile(file, 'utf8'));
    return value?.purpose === 'xr-build-dev-snapshot' && value.version === 2 && typeof value.token === 'string' && !!value.token;
  } catch { return false; }
}

/** No-follow read of one receipt: the sandbox folder and the receipt must be plain, unaliased and bounded. */
export async function readSandboxReceipt(dir: string): Promise<SandboxReceiptFacts> {
  const file = path.join(dir, RECEIPT);
  try {
    const folder = await fs.lstat(dir);
    if (!folder.isDirectory() || folder.isSymbolicLink()) return { state: 'invalid', reason: 'sandbox-not-plain-folder' };
    const before = await fs.lstat(file, { bigint: true }).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!before) return { state: 'missing', reason: 'no-receipt' };
    if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1n || before.size > BigInt(RECEIPT_LIMIT)) return { state: 'invalid', reason: 'unsafe-receipt' };
    const handle = await fs.open(file, 'r');
    let text: string;
    try {
      const opened = await handle.stat({ bigint: true });
      if (opened.dev !== before.dev || opened.ino !== before.ino || opened.nlink !== 1n) return { state: 'invalid', reason: 'receipt-changed' };
      text = await handle.readFile('utf8');
    } finally { await handle.close(); }
    let value: Record<string, unknown>;
    try { value = JSON.parse(text); } catch { return { state: 'invalid', reason: 'malformed-receipt' }; }
    if (!value || typeof value !== 'object' || value.version !== 1) return { state: 'invalid', reason: 'unsupported-receipt' };
    const facts: SandboxReceiptFacts = { state: 'valid' };
    if (value.worktree !== undefined) {
      if (typeof value.worktree !== 'string' || !path.isAbsolute(value.worktree)) return { state: 'invalid', reason: 'malformed-owner' };
      facts.worktree = value.worktree;
    }
    if (typeof value.generation === 'string') facts.generation = value.generation;
    const backup = value.backup as { name?: unknown; invocation?: unknown } | undefined;
    if (backup !== undefined) {
      if (!backup || typeof backup.name !== 'string' || !ANY_BACKUP.test(backup.name) || typeof backup.invocation !== 'string' || !backup.invocation) return { state: 'invalid', reason: 'malformed-backup-record' };
      facts.backup = { name: backup.name, invocation: backup.invocation };
    }
    return facts;
  } catch (error) { return { state: 'invalid', reason: `receipt-unreadable:${(error as NodeJS.ErrnoException).code ?? 'error'}` }; }
}

async function listBoundary(root: string, classify: (name: string) => { kind: 'primary' | 'backup' | 'lock'; group: string } | null): Promise<DevSandboxInventory> {
  root = path.resolve(root);
  const stat = await fs.lstat(root).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; });
  if (!stat) return { root, absent: true, groups: [], unrelated: [], unrecognized: [] };
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Managed sandbox root must be a plain folder: ${root}`);
  const groups = new Map<string, DevSandboxGroup>(), unrelated: string[] = [];
  const group = (name: string) => {
    let value = groups.get(name);
    if (!value) groups.set(name, value = { name, root: path.join(root, name), primary: null, backups: [], lock: false });
    return value;
  };
  for (const entry of (await fs.readdir(root, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const kind = classify(entry.name);
    if (kind?.kind === 'backup') {
      const g = group(kind.group);
      if (!entry.isDirectory() || entry.isSymbolicLink()) g.unsafe ??= `backup-not-plain-folder:${entry.name}`;
      else g.backups.push({ name: entry.name, receipt: await readSandboxReceipt(path.join(root, entry.name)) });
    } else if (kind?.kind === 'lock') {
      const g = group(kind.group);
      if (!entry.isFile() || entry.isSymbolicLink()) g.unsafe ??= `lock-not-plain-file:${entry.name}`;
      else { g.lock = true; g.leaseRecord = await holdsLeaseRecord(path.join(root, entry.name)); }
    } else if (kind?.kind === 'primary') {
      const g = group(kind.group);
      if (!entry.isDirectory() || entry.isSymbolicLink()) g.unsafe ??= `sandbox-not-plain-folder:${entry.name}`;
      else g.primary = await readSandboxReceipt(path.join(root, entry.name));
    } else unrelated.push(entry.name);
  }
  // Only a group with a valid receipt (its primary's, or a backup's) is a sandbox. A name alone never is: a plain
  // `<name>-<8 hex>` folder, or a lock or backup-shaped name without a receipted sibling, stays untouched as unrelated.
  // A lone lock holding this tool's own lease record is an obsolete lease: recognized, with no members but the lock;
  // its lease state still decides (a live or uncertain lease protects it).
  const recognized = [...groups.values()].filter(g => g.primary?.state === 'valid' || g.backups.some(b => b.receipt.state === 'valid')
    || !g.primary && !g.backups.length && g.lock && g.leaseRecord && !g.unsafe);
  const unrecognized: Array<{ name: string; reason: string }> = [];
  for (const g of groups.values()) if (!recognized.includes(g)) {
    if (g.primary) { unrelated.push(g.name); unrecognized.push({ name: g.name, reason: g.primary.reason ?? 'no-receipt' }); }
    for (const b of g.backups) unrelated.push(b.name);
    if (g.lock) unrelated.push(`${g.name}.lock`);
    if (g.unsafe) unrelated.push(g.unsafe.slice(g.unsafe.indexOf(':') + 1));
  }
  unrelated.sort();
  return { root, absent: false, groups: recognized, unrelated, unrecognized };
}
/** The managed sandbox root is a folder named `.xrbuild-dev` (normally `~/.xrbuild-dev`); collection refuses any other root. */
export const MANAGED_ROOT_NAME = '.xrbuild-dev';
export function assertManagedSandboxRoot(root: string): string {
  const resolved = path.resolve(root);
  if (path.basename(resolved) !== MANAGED_ROOT_NAME) throw new Error(`Not a managed development sandbox root (its folder must be named ${MANAGED_ROOT_NAME}): ${resolved}`);
  return resolved;
}
/** Groups only exact `<name>-<8 hex>` roots with their `.backup-<time>-<8 hex>` and `.lock` siblings. Nothing is followed. */
export function listDevSandboxes(root: string): Promise<DevSandboxInventory> {
  return listBoundary(root, name => {
    const backup = BACKUP.exec(name), lock = LOCK.exec(name);
    return backup ? { kind: 'backup', group: backup[1] } : lock ? { kind: 'lock', group: lock[1] } : PRIMARY.test(name) ? { kind: 'primary', group: name } : null;
  });
}
/** One sandbox's exact sibling group, whatever its name (custom destinations included); never its parent's other entries. */
export async function inspectDevSandboxGroup(sandbox: string): Promise<DevSandboxGroup | null> {
  const name = path.basename(path.resolve(sandbox)), backup = new RegExp(`^${escape(name)}\\.backup-\\d+-[0-9a-f]{8}$`);
  const inventory = await listBoundary(path.dirname(path.resolve(sandbox)), entry =>
    entry === name ? { kind: 'primary', group: name } : entry === `${name}.lock` ? { kind: 'lock', group: name } : backup.test(entry) ? { kind: 'backup', group: name } : null);
  return inventory.groups[0] ?? null;
}

export type OwnerState = 'present' | 'missing' | 'uncertain';
/** Only a positively absent recorded checkout is missing. Any other error or an existing (even reused) path stays. */
export async function recordedOwnerState(worktree: string): Promise<OwnerState> {
  try { await fs.lstat(worktree); return 'present'; }
  catch (error) { return ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code!) ? 'missing' : 'uncertain'; }
}

/** The group's recorded owner, or the named reason it is unknown. Backup-only groups need consistent owners. */
export function groupOwner(group: DevSandboxGroup): { worktree: string } | { unknown: string } {
  if (group.primary) {
    if (group.primary.state !== 'valid') return { unknown: group.primary.reason ?? 'unreadable-receipt' };
    return group.primary.worktree ? { worktree: group.primary.worktree } : { unknown: 'no-recorded-owner' };
  }
  if (!group.backups.length) return { unknown: 'lock-only-no-owner-evidence' };
  const owners = group.backups.map(b => b.receipt.state === 'valid' ? b.receipt.worktree : undefined);
  if (owners.some(owner => !owner)) return { unknown: 'backup-without-recorded-owner' };
  if (owners.some(owner => !same(owner!, owners[0]!))) return { unknown: 'conflicting-backup-owners' };
  return { worktree: owners[0]! };
}

export interface SandboxPlanFacts {
  /** The running sandbox root: its entire sibling group is never collected. */
  current?: string;
  owners: ReadonlyMap<string, OwnerState>;
  /** Lease disposition per group root; anything but missing or stale protects. */
  locks: ReadonlyMap<string, 'missing' | 'stale' | 'protected' | 'uncertain'>;
  /** Explicit wipe: recognized groups are eligible without owner evidence. Automatic collection never sets this. */
  ownerless?: boolean;
}
export interface SandboxDecision {
  group: DevSandboxGroup;
  action: 'remove' | 'keep' | 'refuse';
  reason: string;
  /** One named line for a group the collector cannot attribute. */
  notice?: string;
}
/** Pure: the same facts always give the same decisions. No age, source, hash or branch inference. */
export function planDevSandboxCleanup(groups: readonly DevSandboxGroup[], facts: SandboxPlanFacts): SandboxDecision[] {
  return groups.map(group => {
    const keep = (reason: string, notice?: string): SandboxDecision => ({ group, action: 'keep', reason, ...(notice ? { notice } : {}) });
    if (facts.current && same(group.root, facts.current)) return keep('current-group');
    if (group.unsafe) return { group, action: 'refuse', reason: group.unsafe, notice: `[dev-panel] Development sandbox ${group.root} was left untouched: ${group.unsafe}.` };
    const lock = facts.locks.get(group.root) ?? 'uncertain';
    if (lock === 'protected' || lock === 'uncertain') return keep(`lease-${lock}`);
    if (facts.ownerless) return { group, action: 'remove', reason: 'explicit-wipe' };
    const owner = groupOwner(group);
    if ('unknown' in owner) {
      // A lock-only group has no owner evidence either way; it is not worth a notice of its own.
      return keep(`unknown-owner:${owner.unknown}`, owner.unknown === 'lock-only-no-owner-evidence' ? undefined
        : `[dev-panel] Development sandbox ${group.root} has no recorded owning checkout (${owner.unknown}); it is kept. Remove it with pnpm panel:dev:clean if it is no longer needed.`);
    }
    const state = facts.owners.get(canonical(owner.worktree)) ?? 'uncertain';
    if (state === 'present') return keep('owner-present');
    if (state === 'uncertain') return keep('owner-uncertain');
    return { group, action: 'remove', reason: 'recorded-owner-missing' };
  });
}

/**
 * Pure backup rule: at most one backup, kept by the invocation that created it, expired by the next distinct
 * invocation whose own child became ready. Unrecorded (older) backups are expired by any ready invocation.
 */
export function backupRetentionDecision(o: { backups: readonly string[]; recorded?: { name: string; invocation: string }; invocation: string; ready: boolean }): { expire: string[]; keep: Array<{ name: string; reason: string }> } {
  if (!o.ready) return { expire: [], keep: o.backups.map(name => ({ name, reason: 'awaiting-successful-start' })) };
  const expire: string[] = [], keep: Array<{ name: string; reason: string }> = [];
  for (const name of o.backups) {
    if (o.recorded?.name === name && o.recorded.invocation === o.invocation) keep.push({ name, reason: 'created-by-this-start' });
    else expire.push(name);
  }
  return { expire, keep };
}

export interface MemberResult { name: string; result: 'removed' | 'kept' | 'failed'; reason: string; removedBytes: number; bytes: number | null; errors: OwnedStorageError[] }
export interface GroupResult {
  root: string; result: 'removed' | 'kept' | 'failed'; reason: string; notice?: string;
  removedBytes: number; bytes: number | null; members: MemberResult[];
}
const safeError = (error: unknown) => error instanceof Error ? error.message : String(error);

/** Preserve every development identity of each member, then remove the members with the contained no-follow remover. */
async function retireMembers(boundary: string, groupRoot: string, names: readonly string[], o: { identityHome?: string; preserve: boolean; store?: StoreOptions; signal?: AbortSignal }): Promise<MemberResult[]> {
  const results: MemberResult[] = [];
  for (const name of names) {
    o.signal?.throwIfAborted();
    const dir = path.join(boundary, name);
    if (o.preserve) {
      try {
        if (!o.identityHome) throw new Error('No development identity home was selected; nothing can be preserved, so nothing is removed');
        await preserveLegacyDevIdentities(dir, o.identityHome, developmentLineage(groupRoot), o.store);
      } catch (error) {
        const refusal = error instanceof IdentityProvenanceRefusal;
        results.push({ name, result: refusal ? 'kept' : 'failed', reason: refusal ? 'unproven-identity-origin' : 'identity-preservation-failed', removedBytes: 0, bytes: null, errors: [{ path: dir, code: refusal ? 'IDENTITY_REFUSED' : 'PRESERVATION_FAILED', error: safeError(error) }] });
        continue; // never delete the only copy of a key
      }
    }
    const removal = await removeOwnedTree(boundary, name, { signal: o.signal });
    results.push({ name, result: removal.result, reason: removal.reason, removedBytes: removal.removedBytes, bytes: removal.inventory.bytes, errors: removal.errors });
  }
  return results;
}
function summarize(root: string, members: MemberResult[], fallback: { result: GroupResult['result']; reason: string }): GroupResult {
  const removedBytes = members.reduce((sum, m) => sum + m.removedBytes, 0);
  const bytes = members.some(m => m.bytes === null) ? null : members.reduce((sum, m) => sum + (m.bytes ?? 0), 0);
  const failed = members.find(m => m.result === 'failed'), kept = members.find(m => m.result === 'kept');
  const result = failed ? 'failed' : kept ? 'kept' : members.length ? 'removed' : fallback.result;
  return { root, result, reason: failed?.reason ?? kept?.reason ?? (members.length ? 'group-removed' : fallback.reason), removedBytes, bytes, members };
}

async function gatherFacts(inventory: DevSandboxInventory, probe?: DevProcessProbe) {
  const owners = new Map<string, OwnerState>(), locks = new Map<string, 'missing' | 'stale' | 'protected' | 'uncertain'>();
  for (const group of inventory.groups) {
    const owner = groupOwner(group);
    if ('worktree' in owner && !owners.has(canonical(owner.worktree))) owners.set(canonical(owner.worktree), await recordedOwnerState(owner.worktree));
    try { locks.set(group.root, (await readDevSnapshotLock(group.root, probe)).disposition); } catch { locks.set(group.root, 'uncertain'); }
  }
  return { owners, locks };
}
const memberNames = (group: DevSandboxGroup) => [...group.backups.map(b => b.name), ...(group.primary ? [group.name] : [])];

/** Rechecks a group under its held lease. A changed owner, lease or membership is a refusal, never a deletion. */
async function recheck(boundary: string, group: DevSandboxGroup, facts: Omit<SandboxPlanFacts, 'owners' | 'locks'>): Promise<{ group: DevSandboxGroup } | { reason: string }> {
  const fresh = (await listDevSandboxes(boundary)).groups.find(g => g.name === group.name);
  if (!fresh) return { reason: 'group-vanished' };
  const owner = groupOwner(fresh);
  const owners = new Map<string, OwnerState>();
  if ('worktree' in owner) owners.set(canonical(owner.worktree), await recordedOwnerState(owner.worktree));
  // The held lease is ours: membership and owner are what matter now.
  const [decision] = planDevSandboxCleanup([fresh], { ...facts, owners, locks: new Map([[fresh.root, 'missing']]) });
  if (decision.action !== 'remove') return { reason: `recheck-${decision.reason}` };
  if (JSON.stringify(memberNames(fresh)) !== JSON.stringify(memberNames(group))) return { reason: 'group-membership-changed' };
  return { group: fresh };
}

export interface CollectOptions {
  /** The managed sandbox root (`<home>/.xrbuild-dev`). Custom external destinations are never swept. */
  root: string;
  current?: string;
  identityHome?: string;
  probe?: DevProcessProbe;
  signal?: AbortSignal;
  store?: StoreOptions;
  log?: (line: string) => void;
  /** Restrict this pass to one group name (a pending-cleanup retry). */
  only?: string;
}
/**
 * Background orphan collection, one group at a time: only groups whose recorded owning checkout is positively absent.
 * Each takes the same lease launch uses, rechecks, preserves identities, then removes the primary, backups and lock.
 */
export async function cleanupDevSandboxes(o: CollectOptions): Promise<GroupResult[]> {
  const log = o.log ?? (() => {});
  const listed = await listDevSandboxes(assertManagedSandboxRoot(o.root));
  const inventory = o.only ? { ...listed, groups: listed.groups.filter(g => g.name === o.only) } : listed;
  if (inventory.absent) return [];
  // A sandbox-shaped folder this pass cannot recognize is never guessed away, but it is named once per pass.
  if (!o.only) for (const entry of inventory.unrecognized ?? []) log(`[dev-panel] ${path.join(inventory.root, entry.name)} looks like a development sandbox but has no valid snapshot.json (${entry.reason}); it is kept. Check it and remove it by hand if it is no longer needed.`);
  const facts = await gatherFacts(inventory, o.probe);
  const results: GroupResult[] = [];
  for (const decision of planDevSandboxCleanup(inventory.groups, { ...facts, current: o.current })) {
    if (decision.notice) log(decision.notice);
    if (decision.action !== 'remove') {
      if (decision.reason !== 'current-group') results.push({ root: decision.group.root, result: decision.action === 'refuse' ? 'failed' : 'kept', reason: decision.reason, ...(decision.notice ? { notice: decision.notice } : {}), removedBytes: 0, bytes: null, members: [] });
      continue;
    }
    o.signal?.throwIfAborted();
    results.push(await collectGroup(inventory.root, decision.group, { ...o, recheckFacts: { current: o.current } }));
    const last = results.at(-1)!;
    if (last.result === 'removed') log(`[dev-panel] Removed orphaned development sandbox ${last.root} (${last.removedBytes} bytes).`);
    else log(`[dev-panel] Development sandbox ${last.root} was not removed: ${last.result} (${last.reason}${last.members.flatMap(m => m.errors).slice(0, 1).map(e => `: ${e.error}`).join('')}).`);
  }
  return results;
}
async function collectGroup(boundary: string, group: DevSandboxGroup, o: CollectOptions & { recheckFacts: Omit<SandboxPlanFacts, 'owners' | 'locks'>; held?: DevSnapshotLease; preserve?: boolean }): Promise<GroupResult> {
  let lease = o.held;
  if (!lease) {
    try { lease = await acquireDevSnapshotLease(group.root, { probe: o.probe }); }
    catch (error) { return { root: group.root, result: 'kept', reason: 'lease-contended', removedBytes: 0, bytes: null, members: [{ name: group.name, result: 'kept', reason: 'lease-contended', removedBytes: 0, bytes: null, errors: [{ path: `${group.root}.lock`, code: 'LEASED', error: safeError(error) }] }] }; }
  }
  let result: GroupResult;
  try {
    const checked = await recheck(boundary, group, o.recheckFacts);
    if ('reason' in checked) result = { root: group.root, result: 'kept', reason: checked.reason, removedBytes: 0, bytes: null, members: [] };
    else result = summarize(group.root, await retireMembers(boundary, group.root, memberNames(checked.group), { identityHome: o.identityHome, preserve: o.preserve ?? true, store: o.store, signal: o.signal }), { result: 'removed', reason: 'stale-lease-removed' });
  } catch (error) {
    result = { root: group.root, result: 'failed', reason: 'collection-error', removedBytes: 0, bytes: null, members: [{ name: group.name, result: 'failed', reason: 'collection-error', removedBytes: 0, bytes: null, errors: [{ path: group.root, code: (error as NodeJS.ErrnoException).code ?? 'ERROR', error: safeError(error) }] }] };
  }
  // Our own lease goes with the group (the obsolete lock is part of it); a held caller lease stays the caller's.
  if (!o.held) await lease.release().catch(error => { result = { ...result, result: 'failed', reason: 'lease-release-failed', members: [...result.members, { name: `${group.name}.lock`, result: 'failed', reason: 'lease-release-failed', removedBytes: 0, bytes: null, errors: [{ path: `${group.root}.lock`, code: 'LEASE', error: safeError(error) }] }] }; });
  return result;
}

/** Ledger rows for collection results; removed groups become tombstones, kept and failed groups stay pending. */
export function sandboxCleanupOutcomes(boundary: string, results: readonly GroupResult[]): CleanupOutcome[] {
  return results.map(r => ({
    owner: DEV_SANDBOX_OWNER, boundary, path: r.root, identity: `group:${path.basename(r.root)}`,
    result: r.result, reason: r.reason, bytes: r.result === 'removed' ? r.removedBytes : r.bytes,
    ...(r.result === 'failed' ? { error: r.members.flatMap(m => m.errors).map(e => `${e.code}: ${e.error}`)[0] ?? r.reason } : {}),
    ...(r.removedBytes && r.result !== 'removed' ? { partial: true } : {}),
    unique: r.reason === 'unproven-identity-origin' || r.reason.startsWith('unknown-owner'),
  }));
}

/** Ledger rows for backup expiry results of one group. */
export function backupCleanupOutcomes(root: string, results: readonly MemberResult[]): CleanupOutcome[] {
  const boundary = path.dirname(path.resolve(root));
  return results.map(r => ({
    owner: DEV_SANDBOX_OWNER, boundary, path: path.join(boundary, r.name), identity: `backup:${r.name}`,
    result: r.result, reason: r.reason, bytes: r.result === 'removed' ? r.removedBytes : r.bytes,
    ...(r.result === 'failed' ? { error: r.errors.map(e => `${e.code}: ${e.error}`)[0] ?? r.reason } : {}),
    ...(r.removedBytes && r.result !== 'removed' ? { partial: true } : {}),
    unique: r.reason === 'unproven-identity-origin',
  }));
}

/**
 * Expires backups of the running group after its own child became ready, under the wrapper's held lease. A backup the
 * current invocation created survives it; every other backup is preserved (identities) and removed.
 */
export async function expireDevSnapshotBackups(o: { root: string; invocation: string; identityHome?: string; store?: StoreOptions; signal?: AbortSignal; log?: (line: string) => void }): Promise<MemberResult[]> {
  const root = path.resolve(o.root), boundary = path.dirname(root);
  const group = await inspectDevSandboxGroup(root);
  if (!group || group.primary?.state !== 'valid') return [];
  if (group.unsafe) throw new Error(`Development sandbox group is unsafe (${group.unsafe}); its backups were left untouched`);
  const decision = backupRetentionDecision({ backups: group.backups.map(b => b.name), recorded: group.primary.backup, invocation: o.invocation, ready: true });
  const results = await retireMembers(boundary, root, decision.expire, { identityHome: o.identityHome, preserve: true, store: o.store, signal: o.signal });
  // Bookkeeping follows the actual removal: a backup that is still there stays recorded.
  if (group.primary.backup && results.some(r => r.name === group.primary!.backup!.name && r.result === 'removed')) await rewriteReceipt(root, value => { delete value.backup; });
  for (const r of results) (o.log ?? (() => {}))(r.result === 'removed' ? `[dev-panel] Expired development backup ${path.join(boundary, r.name)} (${r.removedBytes} bytes).` : `[dev-panel] Development backup ${path.join(boundary, r.name)} was not removed: ${r.result} (${r.reason}${r.errors[0] ? `: ${r.errors[0].error}` : ''}).`);
  return results;
}
async function rewriteReceipt(root: string, change: (value: Record<string, unknown>) => void): Promise<void> {
  const file = path.join(root, RECEIPT), before = await fs.lstat(file);
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || before.size > RECEIPT_LIMIT) throw new Error('Unsafe development snapshot receipt');
  const value = JSON.parse(await fs.readFile(file, 'utf8'));
  change(value);
  const temporary = `${file}.${randomUUID().slice(0, 8)}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(value, null, 2), { flag: 'wx' });
  try { await fs.rename(temporary, file); } catch (error) { await fs.unlink(temporary).catch(() => {}); throw error; }
}

/**
 * Before an explicit refresh retires the current tree: preserve and remove every older backup, so at most one backup
 * (the one this refresh creates) remains. Throws if any backup cannot be safely retired: the refresh is then refused
 * before anything is replaced.
 */
export async function pruneBackupsForRefresh(o: { root: string; identityHome?: string; store?: StoreOptions }): Promise<void> {
  const root = path.resolve(o.root), boundary = path.dirname(root);
  const group = await inspectDevSandboxGroup(root);
  if (!group?.backups.length) return;
  if (group.unsafe) throw new Error(`Development sandbox group is unsafe (${group.unsafe}); refresh refused, nothing was replaced`);
  const results = await retireMembers(boundary, root, group.backups.map(b => b.name), { identityHome: o.identityHome, preserve: true, store: o.store });
  const failed = results.find(r => r.result !== 'removed');
  if (failed) throw new Error(`The previous development backup ${path.join(boundary, failed.name)} could not be retired (${failed.reason}${failed.errors[0] ? `: ${failed.errors[0].error}` : ''}); refresh refused, nothing was replaced`);
}

export interface WipeOptions {
  root: string;
  identityHome: string;
  skipLocked?: boolean;
  includeIdentity?: boolean;
  probe?: DevProcessProbe;
  store?: StoreOptions;
  log?: (line: string) => void;
}
export interface WipeReport {
  root: string; absent: boolean; refused: boolean;
  /** Sizes inventoried before deletion; null means unknown. */
  inventory: Array<{ root: string; members: Array<{ name: string; bytes: number | null; size: string }> }>;
  groups: GroupResult[];
  untouched: Array<{ root: string; reason: string }>;
  unrelated: string[];
  /** Sandbox-shaped folders left because their receipt is missing or damaged, with the reason. */
  unrecognized: Array<{ name: string; reason: string }>;
  removedBytes: number;
  identity: { requested: boolean; removed: boolean; reason: string; protectedBytes: number | null };
}
/**
 * Explicit wipe of every recognized managed group. By default all leases are taken first and any blocker deletes
 * nothing; with skipLocked blocked groups are left whole. The development identity store survives unless
 * includeIdentity explicitly authorizes its reset.
 */
export async function wipeDevSandboxes(o: WipeOptions): Promise<WipeReport> {
  const log = o.log ?? (() => {});
  const inventory = await listDevSandboxes(assertManagedSandboxRoot(o.root));
  const report: WipeReport = { root: inventory.root, absent: inventory.absent, refused: false, inventory: [], groups: [], untouched: [], unrelated: inventory.unrelated, unrecognized: inventory.unrecognized ?? [], removedBytes: 0,
    identity: { requested: !!o.includeIdentity, removed: false, reason: o.includeIdentity ? 'not-performed' : 'preserved-by-default', protectedBytes: null } };
  const facts = await gatherFacts(inventory, o.probe);
  const decisions = planDevSandboxCleanup(inventory.groups, { ...facts, ownerless: true });
  for (const d of decisions) {
    const sizes = [];
    for (const name of memberNames(d.group)) { const m = await measureOwnedTree(inventory.root, name); sizes.push({ name, bytes: m.bytes, size: m.size }); }
    report.inventory.push({ root: d.group.root, members: sizes });
  }
  const leases: Array<{ decision: SandboxDecision; lease: DevSnapshotLease }> = [], blocked: SandboxDecision[] = [];
  for (const d of decisions) {
    if (d.action === 'refuse') { report.untouched.push({ root: d.group.root, reason: d.reason }); continue; }
    if (d.action === 'keep') { blocked.push(d); continue; }
    try { leases.push({ decision: d, lease: await acquireDevSnapshotLease(d.group.root, { probe: o.probe }) }); }
    catch { blocked.push({ ...d, action: 'keep', reason: 'lease-contended' }); }
  }
  const releaseAll = async () => { for (const { lease } of leases) await lease.release().catch(() => {}); };
  if (blocked.length && !o.skipLocked) {
    await releaseAll();
    report.refused = true;
    for (const d of blocked) report.untouched.push({ root: d.group.root, reason: d.reason });
    return report;
  }
  for (const d of blocked) report.untouched.push({ root: d.group.root, reason: `skipped:${d.reason}` });
  try {
    let reset = false;
    if (o.includeIdentity) {
      if (blocked.length) report.identity.reason = 'reset-not-performed:sandbox-in-use';
      else {
        log(`[dev-panel] ${IDENTITY_RESET_WARNING}`);
        try { const r = await resetDevelopmentIdentities(o.identityHome, o.store); reset = r.removed; /* no store removed: keys in sandboxes may be the only copies */ report.identity = { ...report.identity, removed: r.removed, reason: r.removed ? 'reset' : 'no-identity-store' }; }
        catch (error) { report.identity.reason = `reset-refused:${safeError(error)}`; }
      }
    }
    for (const { decision, lease } of leases) {
      // After an authorized reset, keys in older sandboxes are not imported just to be erased.
      const result = await collectGroup(inventory.root, decision.group, { root: o.root, identityHome: o.identityHome, probe: o.probe, store: o.store, held: lease, preserve: !reset, recheckFacts: { ownerless: true } });
      report.groups.push(result);
      report.removedBytes += result.removedBytes;
    }
  } finally {
    // Each lease is released after its group: the obsolete lock leaves with the group.
    for (const { lease } of leases) await lease.release().catch(error => { report.groups.push({ root: lease.root, result: 'failed', reason: 'lease-release-failed', removedBytes: 0, bytes: null, members: [{ name: `${path.basename(lease.root)}.lock`, result: 'failed', reason: 'lease-release-failed', removedBytes: 0, bytes: null, errors: [{ path: `${lease.root}.lock`, code: 'LEASE', error: safeError(error) }] }] }); });
  }
  if (!report.identity.removed) {
    const namespace = developmentIdentityNamespace(o.identityHome);
    const store = await measureOwnedTree(path.dirname(namespace), path.basename(namespace)).catch(() => null);
    report.identity.protectedBytes = store && !store.absent ? store.bytes : store?.absent ? 0 : null;
  }
  return report;
}
