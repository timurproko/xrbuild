import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { checkedPackageStorage } from '../src/package-storage.ts';
import { packageDataFolder } from '../src/package-data-folder.ts';

// Asked for with the Domain field's Open folder button: with a Domain it shows the Domain's own folder, which holds its
// apps' folders, and without one the app's folder under Apps; a folder not made yet is reported missing, never swapped
// for a folder above it. The temporary folders stand in for the two Windows known folders, LocalAppDataLow for a package
// with a Domain and LocalAppData for one without.
test('Open folder shows the Domain folder, or the app folder without a Domain, says whether it exists and creates nothing', async t => {
  const root = await temporaryDirectory(t, { prefix: 'data-folder' });
  const low = path.join(root, 'LocalLow'), local = path.join(root, 'Local');
  await Promise.all([fs.mkdir(low), fs.mkdir(local)]);
  const asked: boolean[] = [];
  const knownFolder = async (isLow: boolean) => { asked.push(isLow); return isLow ? low : local; };
  const open = (domain: string, packageId: string) => packageDataFolder(checkedPackageStorage(domain, packageId), knownFolder);
  const company = path.join(low, 'Example Company'), apps = path.join(local, 'Apps', 'Showroom');

  assert.deepEqual(await open('Example Company', 'Showroom'), { folder: company, exists: false }, 'the Domain folder does not exist yet');
  await fs.mkdir(company);
  assert.deepEqual(await open('Example Company', 'Showroom'), { folder: company, exists: true }, 'another app made the Domain folder; Showroom\'s inside it need not exist');
  assert.deepEqual(await open('', 'Showroom'), { folder: apps, exists: false }, 'no Domain is Local AppData\'s Apps folder');
  await fs.mkdir(apps, { recursive: true });
  assert.deepEqual(await open('', 'Showroom'), { folder: apps, exists: true }, 'the app has started once');
  assert.deepEqual(asked, [true, true, false, false]);
  assert.deepEqual(await fs.readdir(company), [], 'nothing is created');
});
