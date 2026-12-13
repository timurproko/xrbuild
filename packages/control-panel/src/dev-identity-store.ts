// The development signing identity store: `<original XR Build home>/keys/dev/v1`. It lives outside every disposable
// development sandbox, so refresh, orphan removal and wipes never destroy the only copy of a development key.
// Real signing stays in its real workspace; nothing here reads, moves or copies it.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { originalXrbuildHome, plainDirectoryParents, privateRestriction, protectFromGit, type GitProtection, type PrivateRestriction } from './private-storage.ts';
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
