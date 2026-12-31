import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { checkedPackageStorage } from '../src/package-storage.ts';
import { packageDataFolder } from '../src/package-data-folder.ts';

// Asked for with the Domain field's Open folder button: it opens the folder under the field, and a folder the package has
// not made yet opens its nearest existing parent instead of nothing. The temporary folders stand in for the two Windows
// known folders, LocalAppDataLow for a package with a Domain and LocalAppData for one without.
test('Open folder shows the Domain data folder, or the nearest folder above it that exists, and creates nothing', async t => {
  const root = await temporaryDirectory(t, { prefix: 'data-folder' });
  const low = path.join(root, 'LocalLow'), local = path.join(root, 'Local');
  await Promise.all([fs.mkdir(low), fs.mkdir(local)]);
  const asked: boolean[] = [];
  const knownFolder = async (isLow: boolean) => { asked.push(isLow); return isLow ? low : local; };
  const open = (domain: string, packageId: string) => packageDataFolder(checkedPackageStorage(domain, packageId), knownFolder);
  const showroom = path.join(low, 'Example Company', 'Showroom');

  assert.deepEqual(await open('Example Company', 'Showroom'), { folder: showroom, opened: low }, 'neither the Domain nor the app folder exists yet');
  await fs.mkdir(path.join(low, 'Example Company'));
  assert.deepEqual(await open('Example Company', 'Showroom'), { folder: showroom, opened: path.join(low, 'Example Company') }, 'another app made the Domain folder');
  await fs.mkdir(showroom);
  assert.deepEqual(await open('Example Company', 'Showroom'), { folder: showroom, opened: showroom }, 'the app has started once');
  assert.deepEqual(await open('', 'Showroom'), { folder: path.join(local, 'Apps', 'Showroom'), opened: local }, 'no Domain is Local AppData\'s Apps folder');
  assert.deepEqual(asked, [true, true, true, false]);
  assert.deepEqual(await fs.readdir(local), [], 'nothing is created');
});
