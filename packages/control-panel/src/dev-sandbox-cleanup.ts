// Automatic and explicit collection of managed development sandboxes and their backups.
// Ownership comes only from recorded receipts; a hash, source, age, branch or folder name never proves an orphan.
// Every candidate attempt ends as removed, kept with a named reason, or failed with a named error.
import fs from 'node:fs/promises';
import path from 'node:path';
import { measureOwnedTree, removeOwnedTree, type OwnedStorageError } from '@xr-build/panel-bootstrap/owned-storage';
import { acquireDevSnapshotLease, readDevSnapshotLock, type DevProcessProbe, type DevSnapshotLease } from './dev-snapshot-lock.ts';
import { IdentityProvenanceRefusal, preserveLegacyDevIdentities } from './dev-identity-migration.ts';
import { developmentIdentityNamespace, developmentLineage, resetDevelopmentIdentities, IDENTITY_RESET_WARNING, type StoreOptions } from './dev-identity-store.ts';
import type { CleanupOutcome } from './cleanup-pending.ts';
import { plainDirectoryParents } from './private-storage.ts';
import { CURRENT_SUFFIX, GENERATION, LEGACY_BACKUP, OWNER_SUFFIX, SNAPSHOT_RECEIPT as RECEIPT, readLayoutRecord, readSnapshotSelection, readSnapshotMemberOwner, recordSnapshotMember, recoveryCopy, sameName, snapshotMember, writeLayoutRecord, type SnapshotMemberOwner, type SnapshotSelection } from './dev-snapshot-layout.ts';

export const DEV_SANDBOX_OWNER = 'dev-sandbox';
const PRIMARY = /^.+-[0-9a-f]{8}$/;
const LOCK_SUFFIX = '.lock';

const canonical = (file: string) => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const same = (a: string, b: string) => canonical(a) === canonical(b);

/** Ownership facts a sandbox receipt records. Only plain, supported receipts count. */
export interface SandboxReceiptFacts {
  state: 'valid' | 'missing' | 'invalid';
  reason?: string;
  worktree?: string;
  backup?: { name: string; invocation: string };
  /** Physical generation receipt binding; absent in the old layout. */
  group?: string;
}
interface SandboxMember { name: string; receipt: SandboxReceiptFacts; owner?: SnapshotMemberOwner; present: boolean }
export interface DevSandboxGroup {
  /** Stable group and lease path, even when the current snapshot lives in a generation sibling. */
  name: string;
  root: string;
  primary: SandboxReceiptFacts | null;
  current?: SandboxMember;
  selection?: SnapshotSelection;
  backups: SandboxMember[];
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
/** Recognize our own lease without assuming anything about the recorded process. */
async function holdsLeaseRecord(root: string): Promise<boolean> {
  try { return !!(await readDevSnapshotLock(root, () => 'uncertain')).owner; } catch { return false; }
}

/** No-follow read of one receipt: the sandbox folder and the receipt must be plain, unaliased and bounded. */
export async function readSandboxReceipt(dir: string, group = path.basename(dir)): Promise<SandboxReceiptFacts> {
  try {
    const value = readLayoutRecord(path.join(dir, RECEIPT));
    if (!value) return { state: 'missing', reason: 'no-receipt' };
    const facts: SandboxReceiptFacts = { state: 'valid' };
    if (value.worktree !== undefined) {
      if (typeof value.worktree !== 'string' || !path.isAbsolute(value.worktree)) return { state: 'invalid', reason: 'malformed-owner' };
      facts.worktree = value.worktree;
    }
    if (value.group !== undefined) {
      if (typeof value.group !== 'string' || !sameName(group, value.group)) return { state: 'invalid', reason: 'foreign-snapshot-group' };
      facts.group = value.group;
    }
    const backup = recoveryCopy(value.backup, group, group);
    if (backup) facts.backup = backup;
    return facts;
  } catch (error) { return { state: 'invalid', reason: error instanceof SyntaxError ? 'malformed-receipt' : `receipt-unreadable:${(error as NodeJS.ErrnoException).code ?? 'error'}` }; }
}

/** Classify exact siblings, not by a broad prefix. Owner records outlive partial removals. */
function classify(entry: string, custom?: string): { group: string; kind: 'lock' | 'selection' | 'member' | 'owner'; name: string } | null {
  const admit = (group: string) => custom ? sameName(custom, group) : PRIMARY.test(group);
  for (const [suffix, kind] of [[LOCK_SUFFIX, 'lock'], [CURRENT_SUFFIX, 'selection']] as const) {
    if (!entry.endsWith(suffix)) continue;
    const group = entry.slice(0, -suffix.length);
    if (admit(group)) return { group, kind, name: entry };
  }
  const owner = entry.endsWith(OWNER_SUFFIX), name = owner ? entry.slice(0, -OWNER_SUFFIX.length) : entry;
  const group = GENERATION.exec(name)?.[1] ?? LEGACY_BACKUP.exec(name)?.[1] ?? name;
  return admit(group) && snapshotMember(group, name) ? { group: custom ?? group, kind: owner ? 'owner' : 'member', name } : null;
}

async function listBoundary(root: string, custom?: string): Promise<DevSandboxInventory> {
  root = path.resolve(root);
  const stat = await fs.lstat(root).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; });
  if (!stat) return { root, absent: true, groups: [], unrelated: [], unrecognized: [] };
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Managed sandbox root must be a plain folder: ${root}`);
  await plainDirectoryParents(root);
  const files = new Map<string, { group: DevSandboxGroup; entries: Map<string, { name: string; dir?: boolean; sidecar?: boolean }>; all: string[] }>();
  const unrelated: string[] = [], unrecognized: Array<{ name: string; reason: string }> = [], groups: DevSandboxGroup[] = [];
  const key = (name: string) => process.platform === 'win32' ? name.toLowerCase() : name;
  const leave = (name: string, reason: string) => { unrelated.push(name); unrecognized.push({ name, reason }); };
  for (const entry of (await fs.readdir(root, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const match = classify(entry.name, custom);
    if (!match) { unrelated.push(entry.name); continue; }
    const name = custom ?? match.group, groupKey = key(name);
    let row = files.get(groupKey);
    if (!row) files.set(groupKey, row = { group: { name, root: path.join(root, name), primary: null, backups: [], lock: false }, entries: new Map(), all: [] });
    row.all.push(entry.name);
    const { group, entries } = row;
    if (match.kind === 'lock') {
      if (!entry.isFile() || entry.isSymbolicLink()) group.unsafe ??= `lock-not-plain-file:${entry.name}`;
      else { group.lock = true; group.leaseRecord = await holdsLeaseRecord(group.root); }
    } else if (match.kind === 'selection') {
      try { group.selection = readSnapshotSelection(group.root) ?? undefined; }
      catch { group.unsafe ??= `invalid-selection:${entry.name}`; }
    } else {
      const memberKey = key(match.name), member = entries.get(memberKey) ?? { name: match.name };
      entries.set(memberKey, member);
      if (match.kind === 'owner') member.sidecar = true;
      else { member.name = entry.name; member.dir = entry.isDirectory() && !entry.isSymbolicLink(); }
    }
  }
  for (const { group, entries, all } of files.values()) {
    const current = group.selection?.current ?? group.name;
    const admitted: SandboxMember[] = [], legacyPaired: SandboxMember[] = [];
    const unknown: { name: string; reason: string }[] = [];
    for (const { name, dir, sidecar } of entries.values()) {
      const memberKind = snapshotMember(group.name, name), selected = sameName(name, current);
      try {
        if (dir === false) throw Error('member-not-plain-folder');
        const record = sidecar ? await readSnapshotMemberOwner(group.root, name) : null;
        if (sidecar && (!record || record.present !== !!dir)) throw Error('member-owner-record-changed');
        const receipt = dir ? await readSandboxReceipt(path.join(root, name), group.name) : { state: 'missing' as const };
        if (record?.owner.worktree && receipt.worktree && !same(record.owner.worktree, receipt.worktree)) throw Error('conflicting-member-owners');
        const member = { name, receipt, owner: record?.owner, present: !!dir };
        if (memberKind === 'generation' ? !!record : !!record || receipt.state === 'valid') {
          admitted.push(member);
          if (selected) {
            group.current = member;
            group.primary = memberKind === 'generation' && !receipt.group ? { state: 'invalid', reason: 'no-complete-generation-receipt' } : receipt;
          }
        } else if (memberKind === 'backup' && receipt.state === 'missing' && dir && sameName(current, group.name)) {
          // Only a validated plain legacy primary allows the old receiptless pairing rule. A generation
          // proves nothing about pre-existing siblings; migrated pairings have their own owner record.
          legacyPaired.push(member);
        } else throw Error(receipt.reason ?? 'no-owner-record');
      } catch (error) {
        if (selected) group.primary = { state: 'invalid', reason: safeError(error) };
        if (selected && (group.selection || dir === false || sidecar)) group.unsafe ??= `invalid-current-member:${name}`;
        unknown.push({ name, reason: safeError(error) });
        if (sidecar) unknown.push({ name: `${name}${OWNER_SUFFIX}`, reason: safeError(error) });
      }
    }
    if (group.primary?.state === 'valid') admitted.push(...legacyPaired);
    else for (const member of legacyPaired) unknown.push({ name: member.name, reason: 'unpaired-legacy-backup' });
    group.backups = admitted.filter(m => !sameName(m.name, current));
    if (group.selection || admitted.length || group.lock && group.leaseRecord) {
      // Conflicting owner evidence never authorizes touching another checkout's tree.
      if (group.primary?.worktree && group.backups.some(b => (b.receipt.worktree ?? b.owner?.worktree) && !same((b.receipt.worktree ?? b.owner?.worktree)!, group.primary!.worktree!)))
        group.unsafe ??= 'conflicting-member-owners';
      groups.push(group);
      for (const entry of unknown) leave(entry.name, entry.reason);
    } else {
      for (const name of all) unrelated.push(name);
      unrecognized.push(...unknown);
    }
  }
  unrelated.sort();
  return { root, absent: false, groups, unrelated, unrecognized };
}
/** The managed sandbox root is a folder named `.xrbuild-dev` (normally `~/.xrbuild-dev`); collection refuses any other root. */
export const MANAGED_ROOT_NAME = '.xrbuild-dev';
export function assertManagedSandboxRoot(root: string): string {
  const resolved = path.resolve(root);
  if (path.basename(resolved) !== MANAGED_ROOT_NAME) throw new Error(`Not a managed development sandbox root (its folder must be named ${MANAGED_ROOT_NAME}): ${resolved}`);
  return resolved;
}
/** Groups managed names with exact generation, legacy backup, receipt and lease siblings. Nothing is followed. */
export const listDevSandboxes = (root: string): Promise<DevSandboxInventory> => listBoundary(root);

/** One exact sibling group, including custom destinations; never inspect its parent's other entries. */
export async function inspectDevSandboxGroup(sandbox: string): Promise<DevSandboxGroup | null> {
  const root = path.resolve(sandbox);
  return (await listBoundary(path.dirname(root), path.basename(root))).groups[0] ?? null;
}

export type OwnerState = 'present' | 'missing' | 'uncertain';
/** Only a positively absent recorded checkout is missing. Any other error or an existing (even reused) path stays. */
export async function recordedOwnerState(worktree: string): Promise<OwnerState> {
  try { await fs.lstat(worktree); return 'present'; }
  catch (error) { return ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code!) ? 'missing' : 'uncertain'; }
}

/** The group's recorded owner, or the named reason it is unknown. Backup-only groups need consistent owners. */
export function groupOwner(group: DevSandboxGroup): { worktree: string } | { unknown: string } {
  if (group.primary || group.current) {
    const worktree = group.primary?.worktree ?? group.current?.owner?.worktree;
    if (worktree) return { worktree };
    return { unknown: group.primary?.reason ?? 'no-recorded-owner' };
  }
  if (!group.backups.length) return { unknown: 'lock-only-no-owner-evidence' };
  const owners = group.backups.map(b => b.receipt.worktree ?? b.owner?.worktree);
  if (owners.some(owner => !owner)) return { unknown: 'backup-without-recorded-owner' };
  if (owners.some(owner => !same(owner!, owners[0]!))) return { unknown: 'conflicting-backup-owners' };
  return { worktree: owners[0]! };
}

export interface SandboxPlanFacts {
  /** The running sandbox root: its entire sibling group is never collected. */
  current?: string;
  /** Sources and other paths the current launch uses read-only may not be collected either. */
  protect?: readonly string[];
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
    const overlaps = (a: string, b: string) => [path.relative(a, b), path.relative(b, a)].some(rel => rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
    if (facts.protect?.some(file => [group.root, ...members(group).map(member => path.join(path.dirname(group.root), member.name))].some(dir => overlaps(dir, file)))) return keep('source-in-use');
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
    if (o.recorded && sameName(o.recorded.name, name) && o.recorded.invocation === o.invocation) keep.push({ name, reason: 'created-by-this-start' });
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

const members = (group: DevSandboxGroup) => [...group.backups, ...(group.current ? [group.current] : [])];
const metadataNames = (group: DevSandboxGroup) => [...members(group).filter(member => member.owner).map(member => member.name + OWNER_SUFFIX), ...(group.selection ? [group.name + CURRENT_SUFFIX] : [])];
const listNames = (group: DevSandboxGroup) => [...members(group).filter(member => member.present).map(member => member.name), ...metadataNames(group)];
const operationFailure = (name: string, file: string, reason: string, error: unknown): MemberResult => ({ name, result: 'failed', reason, removedBytes: 0, bytes: null, errors: [{ path: file, code: (error as NodeJS.ErrnoException).code ?? 'ERROR', error: safeError(error) }] });

/** Only unlink a small, validated metadata file after its ownership check. No tree deletion through a sidecar. */
async function removeMetadata(file: string, check: () => void): Promise<number> {
  await plainDirectoryParents(path.dirname(file));
  const before = await fs.lstat(file, { bigint: true });
  check();
  const after = await fs.lstat(file, { bigint: true });
  if (!after.isFile() || after.isSymbolicLink() || after.nlink !== 1n || after.dev !== before.dev || after.ino !== before.ino || after.ctimeNs !== before.ctimeNs)
    throw Error('Development metadata changed before removal');
  await fs.unlink(file);
  return Number(after.size);
}

/** Preserve each member's keys before removal; a failed/locked member never prevents attempting independent members. */
async function retireMembers(group: DevSandboxGroup, retired: readonly SandboxMember[], o: { identityHome?: string; preserve: boolean; store?: StoreOptions; signal?: AbortSignal }): Promise<MemberResult[]> {
  const results: MemberResult[] = [], boundary = path.dirname(group.root);
  for (const { name, owner, present, receipt } of retired) {
    o.signal?.throwIfAborted();
    const dir = path.join(boundary, name), marker = dir + OWNER_SUFFIX;
    if (present && o.preserve) {
      try {
        if (!o.identityHome) throw new Error('No development identity home was selected; nothing can be preserved, so nothing is removed');
        await preserveLegacyDevIdentities(dir, o.identityHome, developmentLineage(group.root), { ...o.store, writeReceipt: false });
      } catch (error) {
        const refusal = error instanceof IdentityProvenanceRefusal;
        results.push({ ...operationFailure(name, dir, refusal ? 'unproven-identity-origin' : 'identity-preservation-failed', error), result: refusal ? 'kept' : 'failed' });
        continue; // never delete the only copy of a key
      }
    }
    const result: MemberResult = { name, result: 'removed', reason: 'verified-absent', removedBytes: 0, bytes: 0, errors: [] };
    try {
      const checked = await readSnapshotMemberOwner(group.root, name);
      if (owner ? checked?.owner.directory !== owner.directory || checked.present !== present : !!checked) throw Error('Development member ownership changed before removal');
      // Legacy trees need a retry receipt too: the remover may unlink their in-tree receipt before rmdir fails.
      const proof = owner ?? await recordSnapshotMember(group.root, name, receipt.worktree ?? group.primary?.worktree);
      if (present) {
        const removal = await removeOwnedTree(boundary, name, { signal: o.signal });
        Object.assign(result, { result: removal.result, reason: removal.reason, removedBytes: removal.removedBytes, bytes: removal.inventory.bytes, errors: removal.errors });
      }
      if (result.result === 'removed') {
        if ((await readSnapshotMemberOwner(group.root, name))?.present !== false) throw Error('Development member is not confirmed absent');
        const bytes = await removeMetadata(marker, () => {
          if (readLayoutRecord(marker)?.directory !== proof.directory) throw Error('Development member owner record changed');
        });
        if (owner) result.removedBytes += bytes; // do not claim metadata created in this cleanup attempt as freed space
      }
    } catch (error) {
      const failure = operationFailure(name, dir, 'member-cleanup-failed', error);
      Object.assign(result, failure, { removedBytes: result.removedBytes });
    }
    results.push(result);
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
  if (JSON.stringify([fresh.selection, members(fresh)]) !== JSON.stringify([group.selection, members(group)])) return { reason: 'group-membership-changed' };
  return { group: fresh };
}

export interface CollectOptions {
  /** The managed sandbox root (`<home>/.xrbuild-dev`). Custom external destinations are never swept. */
  root: string;
  current?: string;
  protect?: readonly string[];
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
  if (!o.only) for (const entry of inventory.unrecognized ?? []) log(`[dev-panel] ${path.join(inventory.root, entry.name)} looks like development storage but could not be verified (${entry.reason}); it is kept. Check it and remove it by hand if it is no longer needed.`);
  const facts = await gatherFacts(inventory, o.probe);
  const results: GroupResult[] = [];
  for (const decision of planDevSandboxCleanup(inventory.groups, { ...facts, current: o.current, protect: o.protect })) {
    if (decision.notice) log(decision.notice);
    if (decision.action !== 'remove') {
      if (decision.reason !== 'current-group') results.push({ root: decision.group.root, result: decision.action === 'refuse' ? 'failed' : 'kept', reason: decision.reason, ...(decision.notice ? { notice: decision.notice } : {}), removedBytes: 0, bytes: null, members: [] });
      continue;
    }
    o.signal?.throwIfAborted();
    results.push(await collectGroup(inventory.root, decision.group, { ...o, recheckFacts: { current: o.current, protect: o.protect } }));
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
    else {
      const fresh = checked.group, options = { identityHome: o.identityHome, preserve: o.preserve ?? true, store: o.store, signal: o.signal };
      const retired = await retireMembers(fresh, fresh.backups, options);
      if (retired.every(m => m.result === 'removed') && fresh.current) retired.push(...await retireMembers(fresh, [fresh.current], options));
      if (retired.every(m => m.result === 'removed') && fresh.selection) {
        const file = fresh.root + CURRENT_SUFFIX, name = fresh.name + CURRENT_SUFFIX;
        try {
          const bytes = await removeMetadata(file, () => {
            if (JSON.stringify(readSnapshotSelection(fresh.root)) !== JSON.stringify(fresh.selection)) throw Error('Development selection changed');
          });
          retired.push({ name, result: 'removed', reason: 'selection-removed', removedBytes: bytes, bytes, errors: [] });
        } catch (error) { retired.push(operationFailure(name, file, 'selection-cleanup-failed', error)); }
      }
      result = summarize(group.root, retired, { result: 'removed', reason: 'stale-lease-removed' });
    }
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
 * Retires obsolete copies only after the wrapper's own child became ready, under the held group lease. A failed
 * removal leaves its owner record in place for the next successful invocation or an explicit wipe.
 */
export async function expireDevSnapshotBackups(o: { root: string; invocation: string; identityHome?: string; store?: StoreOptions; signal?: AbortSignal; log?: (line: string) => void }): Promise<MemberResult[]> {
  const root = path.resolve(o.root), boundary = path.dirname(root), log = o.log ?? (() => {});
  const group = await inspectDevSandboxGroup(root);
  if (group?.unsafe) throw new Error(`Development sandbox group is unsafe (${group.unsafe}); its backups were left untouched`);
  if (group?.primary?.state !== 'valid') return [];
  const recorded = group.selection ? group.selection.backup : group.primary.backup;
  const decision = backupRetentionDecision({ backups: group.backups.map(b => b.name), recorded, invocation: o.invocation, ready: true });
  const results = await retireMembers(group, group.backups.filter(member => decision.expire.includes(member.name)), { identityHome: o.identityHome, preserve: true, store: o.store, signal: o.signal });
  for (const r of results) log(r.result === 'removed' ? `[dev-panel] Expired development backup ${path.join(boundary, r.name)} (${r.removedBytes} bytes).` : `[dev-panel] Development backup ${path.join(boundary, r.name)} was not removed: ${r.result} (${r.reason}${r.errors[0] ? `: ${r.errors[0].error}` : ''}). Cleanup will retry.`);
  // Bookkeeping follows physical removal; retry this tiny update if it was previously blocked.
  if (recorded && recorded.invocation !== o.invocation) {
    const present = async (file: string) => fs.lstat(file).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; });
    const retired = path.join(boundary, recorded.name);
    try {
      if (!await present(retired) && !await present(retired + OWNER_SUFFIX)) {
        if (group.selection) await writeLayoutRecord(root + CURRENT_SUFFIX, { version: 1, current: group.selection.current });
        else {
          const file = path.join(root, RECEIPT), receipt = readLayoutRecord(file);
          if (receipt) { delete receipt.backup; await writeLayoutRecord(file, receipt); }
        }
      }
    } catch (error) { log(`[dev-panel] Could not update backup expiry for ${retired}: ${safeError(error)}. Cleanup will retry.`); }
  }
  return results;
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
    for (const name of listNames(d.group)) { const m = await measureOwnedTree(inventory.root, name); sizes.push({ name, bytes: m.bytes, size: m.size }); }
    report.inventory.push({ root: d.group.root, members: sizes });
  }
  const leases: Array<{ decision: SandboxDecision; lease: DevSnapshotLease }> = [], blocked: SandboxDecision[] = [];
  for (const d of decisions) {
    if (d.action !== 'remove') { blocked.push(d); continue; }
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
