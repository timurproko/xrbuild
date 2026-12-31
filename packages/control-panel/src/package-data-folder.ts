import fs from 'node:fs/promises';
import path from 'node:path';
import { standaloneEnvironment, windowsKnownFolder } from '@xr-build/pc-checks/installed-package';
import type { PackageStorage } from './package-storage.ts';

export interface PackageDataFolder {
  /** Where the package keeps its data. */
  folder: string;
  /** The folder to show: `folder` itself, or the nearest folder above it that exists. */
  opened: string;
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
 * The data folder of a new Windows package, laid out as the host lays it out (knownStorageDir in native/host/src/log.cpp),
 * and the nearest of it and its parents that exists. Nothing is created: the host makes the folder, with its ownership
 * marker, on the package's first start.
 */
export async function packageDataFolder(storage: PackageStorage, knownFolder: KnownFolder = cachedKnownFolder): Promise<PackageDataFolder> {
  const base = await knownFolder(storage.domain !== null);
  const folder = path.join(base, storage.domain ?? 'Apps', storage.packageId);
  let opened = folder;
  while (opened !== base && !await isDirectory(opened)) opened = path.dirname(opened);
  return { folder, opened };
}
