import fs from 'node:fs/promises';
import path from 'node:path';
import { standaloneEnvironment, windowsKnownFolder } from '@xr-build/pc-checks/installed-package';
import type { PackageStorage } from './package-storage.ts';

export interface PackageDataFolder {
  /** The folder the Domain field's Open folder button shows. */
  folder: string;
  /** Whether it exists; a missing folder is never made or replaced by a folder above it. */
  exists: boolean;
}

export type KnownFolder = (low: boolean) => Promise<string>;

// Reading a known folder starts PowerShell, and the folder stays put while the panel runs, so each is read once. The
// package's own launch, not the panel's, decides it: a development panel reads its launcher's profile, not its sandbox home.
const known = new Map<boolean, Promise<string>>();
const cachedKnownFolder: KnownFolder = low => {
  let found = known.get(low);
  if (!found) {
    found = windowsKnownFolder(low, undefined, standaloneEnvironment(process.env));
    found.catch(() => known.delete(low));
    known.set(low, found);
  }
  return found;
};

const isDirectory = (folder: string) => fs.stat(folder).then(stat => stat.isDirectory(), () => false);

/**
 * The folder the Domain field's Open folder button shows, laid out as the host lays out a new Windows package's data
 * (knownStorageDir in native/host/src/log.cpp): the Domain's own folder, which holds each of its apps' folders, or the
 * package's folder under Apps where it has no Domain. Nothing is created: the host makes the package's folder, with its
 * ownership marker, on the package's first start.
 */
export async function packageDataFolder(storage: PackageStorage, knownFolder: KnownFolder = cachedKnownFolder): Promise<PackageDataFolder> {
  const base = await knownFolder(storage.domain !== null);
  const folder = storage.domain === null ? path.join(base, 'Apps', storage.packageId) : path.join(base, storage.domain);
  return { folder, exists: await isDirectory(folder) };
}
