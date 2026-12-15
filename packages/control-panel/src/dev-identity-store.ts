// The development signing identity store: `<original XR Build home>/keys/dev/v1`. It lives outside every disposable
// development sandbox, so refresh, orphan removal and wipes never destroy the only copy of a development key.
// Real signing stays in its real workspace; nothing here reads, moves or copies it.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomBytes } from 'node:crypto';
import { originalXrbuildHome, plainDirectoryParents, privateRestriction, protectFromGit, takeExclusiveLock, type GitProtection, type PrivateRestriction } from './private-storage.ts';
import { GENERATION, readLayoutRecord, readSnapshotMemberOwner, readSnapshotSelection, sameName, SNAPSHOT_RECEIPT } from './dev-snapshot-layout.ts';
export { privateRestriction, type GitProtection, type PrivateRestriction } from './private-storage.ts';
export const DEV_IDENTITY_STORE_VERSION = 1;
export const DEV_IDENTITY_PURPOSE = 'xr-build-development-signing';
/** Relative to the selected home. Only this subtree is reserved; other `keys/` siblings are never touched. */
export const DEV_IDENTITY_NAMESPACE = ['keys', 'dev'] as const;
const MARKER = 'store.json';

/**
 * The selected original home, captured before a development launch redirects HOME/USERPROFILE/XRB_HOME into its
 * sandbox. `--workspace`, `--from` and `--source-user-root` never select it.
 */
export function captureDevelopmentIdentityHome(env: NodeJS.ProcessEnv = process.env): string {
  if (env.XRB_DEV_SNAPSHOT) throw new Error('The development identity home must be captured before entering a development sandbox');
  return originalXrbuildHome(env);
}
/** `<home>/keys/dev/v1`. A configured home selects its own store; another home's store is never searched or copied. */
export function developmentIdentityRoot(home: string): string {
  if (!path.isAbsolute(home)) throw new Error('Development identity home must be an absolute path');
  return path.join(path.resolve(home), ...DEV_IDENTITY_NAMESPACE, `v${DEV_IDENTITY_STORE_VERSION}`);
}
export const developmentIdentityNamespace = (home: string) => path.join(path.resolve(home), ...DEV_IDENTITY_NAMESPACE);

/** Store probes cover the marker, index, entries and generations, so future names are excluded too. */
const STORE_PROBES = ['v1/store.json', 'v1/index.json', 'v1/entries/probe/android.keystore', 'v1/entries/probe/secret.json', 'v1/.staging/probe', 'v1/.control/probe.lock'];
export async function verifyDevelopmentStoreIgnore(home: string): Promise<GitProtection> {
  return protectFromGit(home, developmentIdentityNamespace(home), STORE_PROBES);
}

export interface DevelopmentStore { home: string; namespace: string; root: string; git: GitProtection }
export interface StoreOptions { restrict?: PrivateRestriction }

/**
 * Opens the store for a write: plain parents, Git protection, then private `keys/dev` and `v1` folders and the
 * purpose marker. Existing folders are verified, never re-permissioned or adopted. `keys/` and its siblings are
 * created plainly when absent and otherwise left as they are.
 */
export async function openDevelopmentStore(home: string, options: StoreOptions = {}): Promise<DevelopmentStore> {
  const restrict = options.restrict ?? privateRestriction;
  const root = developmentIdentityRoot(home), namespace = path.dirname(root);
  if (path.resolve(home) === path.resolve(os.homedir())) throw new Error('Development identity home must be an XR Build home, not the user profile itself');
  await plainDirectoryParents(root);
  if ((await readResetEpoch(home, restrict))?.state === 'pending') throw new Error('Development identity reset was interrupted. Preserve keys/dev and retry the explicit identity reset before signing or migration.');
  const git = await verifyDevelopmentStoreIgnore(home);
  await fs.mkdir(path.dirname(namespace), { recursive: true });
  for (const directory of [namespace, root]) {
    const created = await fs.mkdir(directory, { mode: 0o700 }).then(() => true, (e: NodeJS.ErrnoException) => { if (e.code === 'EEXIST') return false; throw e; });
    await restrict(directory, { create: created });
  }
  await plainDirectoryParents(root);
  const initialization = await takeExclusiveLock(path.join(root, '.initialize.lock'), { describe: 'Development identity initialization' });
  try {
    const marker = path.join(root, MARKER);
    const text = await fs.readFile(marker, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (text === null) {
      // Only a genuinely new store may start empty. Missing bookkeeping beside existing material is not a reset.
      const children = await fs.readdir(root);
      if (children.some(name => !/^\.initialize\.lock(?:\.\d+\.[0-9a-f]{8}\.new|\.takeover-[0-9a-f]{16})?$/.test(name))) throw new Error(STORE_RECOVERY);
      const index = await fs.open(indexFile(root), 'wx', 0o600);
      try { await index.writeFile(JSON.stringify(emptyIndex()) + '\n'); await index.sync(); } finally { await index.close(); }
      await restrict(indexFile(root), { create: true });
      const handle = await fs.open(marker, 'wx', 0o600);
      try { await handle.writeFile(JSON.stringify({ purpose: DEV_IDENTITY_PURPOSE, version: DEV_IDENTITY_STORE_VERSION }) + '\n'); await handle.sync(); }
      finally { await handle.close(); }
      await restrict(marker, { create: true });
    } else {
      let value: { purpose?: unknown; version?: unknown };
      try { value = JSON.parse(text); } catch { throw new Error('Development identity store marker is unreadable; preserve the store and check it'); }
      if (value.purpose !== DEV_IDENTITY_PURPOSE || value.version !== DEV_IDENTITY_STORE_VERSION) throw new Error('Development identity store has another purpose or version; preserve it');
      await restrict(marker);
      // In particular, never recreate an index that used to bind installed apps to their original keys.
      await readDevelopmentIdentityIndex(root);
      await restrict(indexFile(root));
    }
    return { home: path.resolve(home), namespace, root, git };
  } finally { await initialization.release(); }
}

// ---- Index, lineage bindings and the core-issued reference -------------------------------------------------------

const PACKAGE_ID = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;
const REF = /^[0-9a-f]{8}$/;
export interface DevelopmentIdentityEntry {
  created: string; state: 'usable' | 'preserved-unverified'; origin: 'generated' | 'migrated';
  /** The app this identity signs; migrated entries also record a content digest to reuse identical copies. */
  packageId?: string; digest?: string;
  /** false only for a new allocation whose first generation has not committed; absent on legacy entries means committed. */
  initialized?: boolean;
}
/** Private, bounded bookkeeping: entries by opaque short ref, the default ref per app, and refs per sandbox lineage. */
export interface DevelopmentIdentityIndex {
  version: 1;
  entries: Record<string, DevelopmentIdentityEntry>;
  defaults: Record<string, string>;
  lineages: Record<string, Record<string, string>>;
}
const emptyIndex = (): DevelopmentIdentityIndex => ({ version: 1, entries: {}, defaults: {}, lineages: {} });
const indexFile = (root: string) => path.join(root, 'index.json');
const STORE_RECOVERY = 'Development signing store bookkeeping or a committed identity is missing. Preserve keys/dev and restore the original store from a private backup; do not generate a replacement. An explicit identity reset loses installed-app update continuity.';

export async function readDevelopmentIdentityIndex(root: string): Promise<DevelopmentIdentityIndex> {
  const text = await fs.readFile(indexFile(root), 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (text === null) throw new Error(STORE_RECOVERY);
  let value: DevelopmentIdentityIndex;
  try { value = JSON.parse(text); } catch { throw new Error('Development identity index is unreadable; preserve the store'); }
  if (value?.version !== 1 || typeof value.entries !== 'object' || typeof value.defaults !== 'object' || typeof value.lineages !== 'object') throw new Error('Development identity index has an unsupported version; preserve the store');
  return value;
}

/** One short index transaction under the store's control lock; never held across a sandbox deletion. */
export async function withDevelopmentIdentityIndex<T>(root: string, change: (index: DevelopmentIdentityIndex) => T | Promise<T>, restrict: PrivateRestriction = privateRestriction): Promise<T> {
  const control = path.join(root, '.control');
  const created = await fs.mkdir(control, { mode: 0o700 }).then(() => true, (e: NodeJS.ErrnoException) => { if (e.code === 'EEXIST') return false; throw e; });
  if (created) await restrict(control, { create: true });
  const lock = await takeExclusiveLock(path.join(control, 'index.lock'), { describe: 'Development identity index' });
  try {
    const index = await readDevelopmentIdentityIndex(root), before = JSON.stringify(index);
    const result = await change(index);
    if (JSON.stringify(index) !== before) {
      const temporary = `${indexFile(root)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
      try {
        const output = await fs.open(temporary, 'wx', 0o600);
        try { await output.writeFile(JSON.stringify(index, null, 2) + '\n'); await output.sync(); } finally { await output.close(); }
        await fs.rename(temporary, indexFile(root));
      } catch (error) { await fs.unlink(temporary).catch(() => {}); throw error; } // our own uncommitted temporary
    }
    return result;
  } finally {
    await lock.release();
  }
}

/** A sandbox lineage: the same managed destination keeps its development identities across refresh and recreation. */
export function developmentLineage(snapshotRoot: string): string {
  const canonical = process.platform === 'win32' ? path.resolve(snapshotRoot).toLowerCase() : path.resolve(snapshotRoot);
  return `l${createHash('sha256').update(canonical).digest('hex').slice(0, 12)}`;
}
const resolveRef = (index: DevelopmentIdentityIndex, lineage: string, packageId: string): string | null =>
  index.lineages[lineage]?.[packageId] ?? index.defaults[packageId] ?? null;

export const DEV_IDENTITY_KIND = 'xr-build-development-identity-store';
/**
 * Core-issued, given to plugin services only in an authorized development launch. Identifies the verified store and
 * this sandbox's lineage; it holds no key or password. Signing providers resolve one app's entry folder from it and
 * use exactly that pair. `available: false` tells a provider to refuse signing instead of falling back elsewhere.
 */
export type DevelopmentIdentityStoreRef = {
  readonly kind: typeof DEV_IDENTITY_KIND; readonly version: 1; readonly available: true;
  /** `<home>/keys/dev/v1`. */
  readonly root: string;
  /** Folder holding one subfolder per opaque entry ref. */
  readonly entries: string;
  readonly lineage: string;
  /** The entry folder name for an app, or null when it has none yet (absent identity). */
  entryName(packageId: string): string | null;
  /** Explicit Build only: binds an app to its entry (reusing an existing one) and returns its folder name. */
  allocate(packageId: string): Promise<string>;
  /** True only for a genuinely new, not-yet-committed allocation. Revalidates persistent bookkeeping. */
  generationAllowed(packageId: string): Promise<boolean>;
  /** Marks a successfully verified/published first generation committed; retries may finish this after publication. */
  commit(packageId: string): Promise<void>;
  /** Rechecks Git exclusion and private permissions before a secret write. */
  protect(): Promise<void>;
} | { readonly kind: typeof DEV_IDENTITY_KIND; readonly version: 1; readonly available: false; readonly problem: string };

const issued = new WeakSet<object>();
/** True only for a reference this core created; a look-alike object from JSON, configuration or a browser is not. */
export const isIssuedDevelopmentIdentityStore = (value: unknown): value is DevelopmentIdentityStoreRef => typeof value === 'object' && value !== null && issued.has(value);

export async function developmentStoreReference(home: string, lineage: string, options: StoreOptions = {}): Promise<DevelopmentIdentityStoreRef> {
  if (!/^l[0-9a-f]{12}$/.test(lineage)) throw new Error('Invalid development sandbox lineage');
  const store = await openDevelopmentStore(home, options), entries = path.join(store.root, 'entries');
  let index = await readDevelopmentIdentityIndex(store.root);
  const ref: DevelopmentIdentityStoreRef = Object.freeze({
    kind: DEV_IDENTITY_KIND, version: 1, available: true, root: store.root, entries, lineage,
    entryName(packageId: string) { return PACKAGE_ID.test(packageId) ? resolveRef(index, lineage, packageId) : null; },
    async allocate(packageId: string) {
      if (!PACKAGE_ID.test(packageId)) throw new Error('Invalid package ID');
      await openDevelopmentStore(home, options);
      const name = await withDevelopmentIdentityIndex(store.root, async current => {
        let entry = resolveRef(current, lineage, packageId);
        if (!entry) {
          do entry = randomBytes(4).toString('hex'); while (current.entries[entry]);
          current.entries[entry] = { created: new Date().toISOString(), state: 'usable', origin: 'generated', packageId, initialized: false };
          current.defaults[packageId] ??= entry;
        }
        if (!REF.test(entry) || !current.entries[entry]) throw new Error(STORE_RECOVERY);
        if (current.entries[entry].initialized !== false) {
          const dir = await fs.lstat(path.join(entries, entry)).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
          if (!dir?.isDirectory() || dir.isSymbolicLink()) throw new Error(STORE_RECOVERY);
        }
        (current.lineages[lineage] ??= {})[packageId] = entry;
        index = structuredClone(current);
        return entry;
      }, options.restrict);
      if (!REF.test(name)) throw new Error('Development identity index holds an invalid entry reference; preserve the store');
      return name;
    },
    async generationAllowed(packageId: string) {
      await openDevelopmentStore(home, options);
      const current = await readDevelopmentIdentityIndex(store.root), name = resolveRef(current, lineage, packageId);
      if (resolveRef(index, lineage, packageId) && name !== resolveRef(index, lineage, packageId)) throw new Error(STORE_RECOVERY);
      index = current;
      if (!name) return true;
      if (!REF.test(name) || !current.entries[name]) throw new Error(STORE_RECOVERY);
      return current.entries[name].initialized === false;
    },
    async commit(packageId: string) {
      await openDevelopmentStore(home, options);
      await withDevelopmentIdentityIndex(store.root, async current => {
        const name = resolveRef(current, lineage, packageId);
        if (!name || !REF.test(name) || !current.entries[name]) throw new Error(STORE_RECOVERY);
        const dir = await fs.lstat(path.join(entries, name));
        if (!dir.isDirectory() || dir.isSymbolicLink()) throw new Error(STORE_RECOVERY);
        current.entries[name].initialized = true;
        index = structuredClone(current);
      }, options.restrict);
    },
    async protect() { await openDevelopmentStore(home, options); },
  });
  issued.add(ref);
  return ref;
}
const unavailable = (problem: string): DevelopmentIdentityStoreRef => {
  const ref = Object.freeze({ kind: DEV_IDENTITY_KIND, version: 1 as const, available: false as const, problem });
  issued.add(ref);
  return ref;
};

/** Environment name the development wrapper uses to name the store it bound into the sandbox receipt. */
export const DEV_IDENTITY_ENV = 'XRB_DEV_IDENTITY_STORE';
/**
 * Issues the reference in a development panel child. An environment path alone grants nothing: the sandbox receipt
 * written by the wrapper under its lease must name the same store and this sandbox's lineage, and the store must pass
 * its purpose, Git and permission checks. Outside a development sandbox there is no reference (undefined).
 */
export async function issueDevelopmentIdentityStore(env: NodeJS.ProcessEnv = process.env, options: StoreOptions = {}): Promise<DevelopmentIdentityStoreRef | undefined> {
  const snapshot = env.XRB_DEV_SNAPSHOT;
  if (!snapshot) return undefined;
  try {
    const named = env[DEV_IDENTITY_ENV];
    if (!named || !path.isAbsolute(named)) throw new Error('this development launch did not bind a development identity store; restart it with the development command');
    if (!path.isAbsolute(snapshot)) throw new Error('the development snapshot path is not absolute');
    const receipt = readLayoutRecord(path.join(snapshot, SNAPSHOT_RECEIPT));
    const bound = receipt?.identityStore as { root?: unknown; lineage?: unknown } | undefined;
    const name = path.basename(snapshot), generation = GENERATION.exec(name);
    const groupRoot = generation ? path.join(path.dirname(snapshot), generation[1]) : snapshot;
    const same = (a: string, b: string) => sameName(path.resolve(a), path.resolve(b));
    if (generation && (typeof receipt?.group !== 'string' || !sameName(receipt.group, generation[1]) || !(await readSnapshotMemberOwner(groupRoot, name))?.present))
      throw new Error('the sandbox receipt does not bind this development generation');
    const selected = readSnapshotSelection(groupRoot);
    if ((generation || selected) && (!selected || !sameName(selected.current, name))) throw new Error('the development generation is not current');
    if (typeof bound?.root !== 'string' || !same(bound.root, named) || bound.lineage !== developmentLineage(groupRoot)) throw new Error('the sandbox receipt does not bind this development identity store');
    const home = path.dirname(path.dirname(path.dirname(path.resolve(named))));
    if (!same(developmentIdentityRoot(home), named)) throw new Error('the development identity store path is not a keys/dev store');
    return await developmentStoreReference(home, bound.lineage, options);
  } catch (error) {
    return unavailable(`Development signing is unavailable: ${(error as Error).message}`);
  }
}

// ---- Store use leases and explicit reset ------------------------------------------------------------------------

export const IDENTITY_RESET_WARNING = 'Development signing identity will be removed. Apps on a headset signed with it must be uninstalled before a new build with a new identity installs.';
const controlDir = (home: string) => path.join(developmentIdentityNamespace(home), 'control');
const leaseAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };

export interface StoreUse { release(): Promise<void> }
/**
 * Marks the store as in use for the lifetime of a development wrapper (including custom external sandboxes), so an
 * identity reset cannot remove a key that a running panel may sign with. Refuses while a reset is in progress.
 */
export async function acquireDevelopmentStoreUse(home: string): Promise<StoreUse> {
  const control = controlDir(home);
  await plainDirectoryParents(control);
  await fs.mkdir(control, { recursive: true, mode: 0o700 });
  const file = path.join(control, `use-${process.pid}-${randomBytes(4).toString('hex')}.lease`);
  await fs.writeFile(file, JSON.stringify({ pid: process.pid, started: new Date().toISOString() }), { flag: 'wx', mode: 0o600 });
  // Lease first, then check for a reset: either the reset sees this lease or this sees the reset.
  if (await fs.lstat(path.join(control, 'reset.lock')).then(() => true, () => false)) {
    await fs.unlink(file);
    throw new Error('Development signing identities are being reset; start the development panel again afterwards');
  }
  return { async release() { await fs.unlink(file).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e; }); } };
}

export interface ResetResult { removed: boolean; warning: string }
/**
 * Explicit, separately requested reset: removes only this home's `keys/dev` development identities, after taking the
 * reset lock and proving no live wrapper uses the store and no signing operation holds an entry lock. Real signing,
 * other `keys/` siblings and other homes' stores are untouched. Never uninstalls anything from a device.
 */
export async function resetDevelopmentIdentities(home: string, options: StoreOptions = {}): Promise<ResetResult> {
  const namespace = developmentIdentityNamespace(home), root = developmentIdentityRoot(home), control = controlDir(home);
  const restrict = options.restrict ?? privateRestriction;
  if (!await fs.lstat(namespace).catch(missingPrivateState)) return { removed: false, warning: IDENTITY_RESET_WARNING };
  await plainDirectoryParents(root); await plainDirectoryParents(control);
  // Reset is a write too: Git initialized/tracking added after creation must refuse before any mutation.
  await verifyDevelopmentStoreIgnore(home); await restrict(namespace);
  const created = await fs.mkdir(control, { mode: 0o700 }).then(() => true, (error: NodeJS.ErrnoException) => { if (error.code === 'EEXIST') return false; throw error; });
  await restrict(control, { create: created });
  const lock = await takeExclusiveLock(path.join(control, 'reset.lock'), { describe: 'Development identity reset', waitMs: 0 });
  try {
    const previous = await readResetEpoch(home, restrict);
    const existing = await fs.lstat(root).catch(missingPrivateState);
    if (existing) {
      await restrict(root);
      const marker = await readStoreMarker(root, restrict);
      if (!marker && previous?.state !== 'pending') throw new Error('Development identity purpose marker is missing; preserve the store');
      // A pending epoch admits only recovery of this explicitly interrupted reset, never a foreign purpose.
      if (marker && (marker.purpose !== DEV_IDENTITY_PURPOSE || marker.version !== 1)) throw new Error('Development identity store has another purpose or version; preserve it');
      await verifyPrivateTree(root, restrict);
    } else if (previous?.state !== 'pending') throw new Error('Development identity store is missing without a reset journal; preserve keys/dev');
    for (const name of await fs.readdir(control)) {
      if (!name.endsWith('.lease')) continue;
      const lease = await fs.readFile(path.join(control, name), 'utf8').then(text => JSON.parse(text) as { pid?: number }, () => null);
      if (!lease?.pid || leaseAlive(lease.pid)) throw new Error(`A running development panel (process ${lease?.pid ?? 'unknown'}) uses the development identities; stop it before resetting them`);
      await fs.unlink(path.join(control, name));
    }
    const operations = await fs.readdir(path.join(root, 'entries', '.control')).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return []; throw error; });
    if (operations.length) throw new Error('A development signing operation is active or was interrupted; stop it before resetting identities');
    const index = await fs.lstat(path.join(root, '.control', 'index.lock')).catch(missingPrivateState);
    const initialization = await fs.lstat(path.join(root, '.initialize.lock')).catch(missingPrivateState);
    if (index || initialization) throw new Error('The development identity index is being updated; retry when it is idle');
    // Commit anti-resurrection evidence OUTSIDE v1 before deleting it. Repeated/interrupted resets cannot erase it.
    const epoch: ResetEpoch = { purpose: RESET_PURPOSE, version: 1, root, reset: new Date(Math.max(Date.now(), previous ? Date.parse(previous.reset) : 0)).toISOString(), state: 'pending' };
    await writeResetEpoch(home, epoch, restrict);
    if (existing) await removePlainTree(root);
    await fs.mkdir(root, { mode: 0o700 }); await restrict(root, { create: true });
    await fs.writeFile(indexFile(root), JSON.stringify(emptyIndex()) + '\n', { flag: 'wx', mode: 0o600 }); await restrict(indexFile(root), { create: true });
    const markerFile = path.join(root, 'store.json');
    await fs.writeFile(markerFile, JSON.stringify({ purpose: DEV_IDENTITY_PURPOSE, version: DEV_IDENTITY_STORE_VERSION, reset: epoch.reset }) + '\n', { flag: 'wx', mode: 0o600 }); await restrict(markerFile, { create: true });
    await writeResetEpoch(home, { ...epoch, state: 'complete' }, restrict);
    return { removed: true, warning: IDENTITY_RESET_WARNING };
  } finally { await lock.release(); }
}
const missingPrivateState = (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; };
const RESET_PURPOSE = 'xr-build-development-reset';
interface ResetEpoch { purpose: typeof RESET_PURPOSE; version: 1; root: string; reset: string; state: 'pending' | 'complete' }
async function readStoreMarker(root: string, restrict: PrivateRestriction): Promise<{ purpose?: string; version?: number; reset?: string } | null> {
  const file = path.join(root, MARKER), stat = await fs.lstat(file).catch(missingPrivateState);
  if (!stat) return null;
  await restrict(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 4096) throw new Error('Unsafe development identity marker; preserve the store');
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { throw new Error('Development identity marker is unreadable; preserve the store'); }
}
async function readResetEpoch(home: string, restrict: PrivateRestriction): Promise<ResetEpoch | null> {
  const control = controlDir(home), file = path.join(control, 'reset-epoch.json');
  await plainDirectoryParents(control);
  const stat = await fs.lstat(file).catch(missingPrivateState); if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 4096) throw new Error('Unsafe development reset journal; preserve keys/dev');
  await restrict(file);
  let value: ResetEpoch;
  try { value = JSON.parse(await fs.readFile(file, 'utf8')); } catch { throw new Error('Development reset journal is unreadable; preserve keys/dev'); }
  if (value?.purpose !== RESET_PURPOSE || value.version !== 1 || value.root !== developmentIdentityRoot(home) || !['pending', 'complete'].includes(value.state) || !Number.isFinite(Date.parse(value.reset))) throw new Error('Invalid development reset journal; preserve keys/dev');
  return value;
}
async function writeResetEpoch(home: string, epoch: ResetEpoch, restrict: PrivateRestriction): Promise<void> {
  await verifyDevelopmentStoreIgnore(home);
  const file = path.join(controlDir(home), 'reset-epoch.json'), temporary = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  const handle = await fs.open(temporary, 'wx', 0o600);
  try { await restrict(temporary, { create: true }); await handle.writeFile(JSON.stringify(epoch) + '\n'); await handle.sync(); }
  finally { await handle.close(); }
  try { await fs.rename(temporary, file); } finally { await fs.unlink(temporary).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; }); }
}
async function verifyPrivateTree(dir: string, restrict: PrivateRestriction): Promise<void> {
  await plainDirectoryParents(dir); await restrict(dir);
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Development identity store contains a link; preserve it and check it');
    if (entry.isDirectory()) await verifyPrivateTree(file, restrict);
    else { const stat = await fs.lstat(file); if (!stat.isFile() || stat.nlink !== 1) throw new Error('Development identity store contains an unsafe file; preserve it'); await restrict(file); }
  }
}
/** Store contents are plain by construction; a link inside is refused rather than followed. */
async function removePlainTree(dir: string): Promise<void> {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Development identity store contains a link; preserve it and check it');
    if (entry.isDirectory()) await removePlainTree(file); else {
      const stat = await fs.lstat(file);
      if (!stat.isFile() || stat.nlink !== 1) throw new Error('Development identity store contains an unsafe file; preserve it');
      await fs.unlink(file);
    }
  }
  await fs.rmdir(dir);
}
/** When this home's development identities were last reset, if ever. */
export async function developmentIdentityResetTime(home: string, options: StoreOptions = {}): Promise<number | null> {
  const restrict = options.restrict ?? privateRestriction, epoch = await readResetEpoch(home, restrict);
  if (epoch) return Date.parse(epoch.reset); // Pending reset still irrevocably excludes pre-reset copies.
  await plainDirectoryParents(developmentIdentityRoot(home));
  const marker = await readStoreMarker(developmentIdentityRoot(home), restrict);
  if (!marker?.reset) return null;
  const time = Date.parse(marker.reset);
  if (!Number.isFinite(time)) throw new Error('Development identity reset timestamp is invalid; preserve keys/dev');
  return time;
}
