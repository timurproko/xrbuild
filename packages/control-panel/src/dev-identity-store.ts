// The development signing identity store: `<original XR Build home>/keys/dev/v1`. It lives outside every disposable
// development sandbox, so refresh, orphan removal and wipes never destroy the only copy of a development key.
// Real signing stays in its real workspace; nothing here reads, moves or copies it.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomBytes } from 'node:crypto';
import { originalXrbuildHome, plainDirectoryParents, privateRestriction, protectFromGit, takeExclusiveLock, type GitProtection, type PrivateRestriction } from './private-storage.ts';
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
  const git = await verifyDevelopmentStoreIgnore(home);
  await fs.mkdir(path.dirname(namespace), { recursive: true });
  for (const directory of [namespace, root]) {
    const created = await fs.mkdir(directory, { mode: 0o700 }).then(() => true, (e: NodeJS.ErrnoException) => { if (e.code === 'EEXIST') return false; throw e; });
    await restrict(directory, { create: created });
  }
  await plainDirectoryParents(root);
  const marker = path.join(root, MARKER);
  const text = await fs.readFile(marker, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (text === null) {
    const handle = await fs.open(marker, 'wx', 0o600);
    try { await handle.writeFile(JSON.stringify({ purpose: DEV_IDENTITY_PURPOSE, version: DEV_IDENTITY_STORE_VERSION }) + '\n'); await handle.sync(); }
    finally { await handle.close(); }
    await restrict(marker, { create: true });
  } else {
    let value: { purpose?: unknown; version?: unknown };
    try { value = JSON.parse(text); } catch { throw new Error('Development identity store marker is unreadable; preserve the store and check it'); }
    if (value.purpose !== DEV_IDENTITY_PURPOSE || value.version !== DEV_IDENTITY_STORE_VERSION) throw new Error('Development identity store has another purpose or version; preserve it');
    await restrict(marker);
  }
  return { home: path.resolve(home), namespace, root, git };
}

// ---- Index, lineage bindings and the core-issued reference -------------------------------------------------------

const PACKAGE_ID = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;
const REF = /^[0-9a-f]{8}$/;
export interface DevelopmentIdentityEntry {
  created: string; state: 'usable' | 'preserved-unverified'; origin: 'generated' | 'migrated';
  /** The app this identity signs; migrated entries also record a content digest to reuse identical copies. */
  packageId?: string; digest?: string;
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

export async function readDevelopmentIdentityIndex(root: string): Promise<DevelopmentIdentityIndex> {
  const text = await fs.readFile(indexFile(root), 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (text === null) return emptyIndex();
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
      const name = await withDevelopmentIdentityIndex(store.root, current => {
        let entry = resolveRef(current, lineage, packageId);
        if (!entry) {
          do entry = randomBytes(4).toString('hex'); while (current.entries[entry]);
          current.entries[entry] = { created: new Date().toISOString(), state: 'usable', origin: 'generated', packageId };
          current.defaults[packageId] ??= entry;
        }
        (current.lineages[lineage] ??= {})[packageId] = entry;
        index = structuredClone(current);
        return entry;
      }, options.restrict);
      if (!REF.test(name)) throw new Error('Development identity index holds an invalid entry reference; preserve the store');
      return name;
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
    const receiptFile = path.join(snapshot, 'snapshot.json'), stat = await fs.lstat(receiptFile);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error('the sandbox receipt is not a plain file');
    const receipt = JSON.parse(await fs.readFile(receiptFile, 'utf8')) as { identityStore?: { root?: unknown; lineage?: unknown } };
    const bound = receipt.identityStore;
    const same = (a: string, b: string) => process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);
    if (typeof bound?.root !== 'string' || !same(bound.root, named) || bound.lineage !== developmentLineage(snapshot)) throw new Error('the sandbox receipt does not bind this development identity store');
    const home = path.dirname(path.dirname(path.dirname(path.resolve(named))));
    if (!same(developmentIdentityRoot(home), named)) throw new Error('the development identity store path is not a keys/dev store');
    return await developmentStoreReference(home, bound.lineage, options);
  } catch (error) {
    return unavailable(`Development signing is unavailable: ${(error as Error).message}`);
  }
}
