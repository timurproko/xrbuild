import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { PackageList, packageOutput, readZipEntry, versionFolder } from '../src/packages.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

test('lists zips with their identity, caches by size and time', async t => {
  const out = await temporaryDirectory(t, { prefix: 'panel-out' });
  await fs.mkdir(path.join(out, 'desktop'));
  await fs.mkdir(path.join(out, 'cx'));
  await fs.writeFile(path.join(out, 'desktop', 'Demo App.zip'), 'zip-a');
  await fs.writeFile(path.join(out, 'cx', 'Demo App.zip'), 'zip-c');
  await fs.writeFile(path.join(out, 'Broken.zip'), 'zip-b');
  await fs.writeFile(path.join(out, 'notes.txt'), 'not a zip');
  let reads = 0;
  const list = new PackageList(out, async (zip) => {
    reads++;
    if (zip.endsWith('Broken.zip')) throw new Error('not a zip');
    return JSON.stringify({ id: 'Demo App', title: 'Demo App', version: zip.includes(`${path.sep}cx${path.sep}`) ? '9.0.0' : '0.1.1' });
  });
  const pkgs = await list.list();
  assert.deepEqual(pkgs.map((p) => `${p.channel}:${p.file}`).sort(), [':Broken.zip', 'cx:Demo App.zip', 'desktop:Demo App.zip']);
  const hp = pkgs.find((p) => p.channel === 'desktop' && p.file === 'Demo App.zip')!;
  assert.equal(hp.channel, 'desktop');
  assert.equal(hp.version, '0.1.1');
  assert.equal(hp.sizeBytes, 5);
  assert.match(pkgs.find((p) => p.file === 'Broken.zip')!.error!, /cannot read/);
  assert.equal(await list.versionOf('Demo App', 'desktop'), '0.1.1');
  assert.equal(await list.versionOf('Demo App', 'cx'), '9.0.0');
  assert.equal(reads, 3, 'second listing came from the cache');
  await fs.writeFile(path.join(out, 'desktop', 'Demo App.zip'), 'zip-a2');
  await list.list();
  assert.equal(reads, 4, 'changed zip is read again');
  assert.equal(await list.delete('desktop', 'Demo App.zip'), true);
  await assert.rejects(fs.access(path.join(out, 'desktop', 'Demo App.zip')));
  assert.equal(await list.delete('desktop', 'Demo App.zip'), false);
  assert.equal(await list.delete('../desktop', 'Broken.zip'), false, 'paths outside builds are refused');
  assert.equal(await list.delete('', '../Broken.zip'), false, 'file paths outside builds are refused');
  assert.equal(await list.delete('', 'notes.txt'), false, 'only listed package files can be deleted');
});

test('reads package.json of a real package zip with Windows tar', { skip: process.platform !== 'win32' }, async (t) => {
  const builds = path.resolve(import.meta.dirname, '../../../builds');
  const name = (await fs.readdir(builds).catch(() => [] as string[])).find((f) => f.endsWith('.zip'));
  if (!name) return t.skip('no package in builds/ on this machine');
  const pkg = JSON.parse(await readZipEntry(path.join(builds, name), 'package.json'));
  assert.ok(typeof pkg.id === 'string' && pkg.id.length > 0);
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
});

test('versions publish into their own folders beside the earlier flat layout: both listed, counted, deletable', async t => {
  const out = await temporaryDirectory(t, { prefix: 'panel-out' });
  const station = path.join(out, 'station');
  await fs.mkdir(path.join(station, '0.1.1'), { recursive: true }); await fs.mkdir(path.join(station, '0.1.2'));
  await fs.mkdir(path.join(station, '.delivery-x')); await fs.mkdir(path.join(station, 'notes'));
  // The earlier flat package stays where it is; two later versions share its file name in their own folders.
  await fs.writeFile(path.join(station, 'Demo Kit.zip'), 'v010');
  await fs.writeFile(path.join(station, '0.1.1', 'Demo Kit.zip'), 'v011');
  await fs.writeFile(path.join(station, '0.1.2', 'Demo Kit.zip'), 'v012');
  await fs.writeFile(path.join(station, '0.1.2', 'Unreadable.zip'), 'broken');
  await fs.writeFile(path.join(station, '.delivery-x', 'Demo Kit.zip'), 'in progress');
  await fs.writeFile(path.join(station, 'notes', 'Other.zip'), 'not a version folder');
  const versions: Record<string, string> = { v010: '0.1.0', v011: '0.1.1', v012: '0.1.2' };
  const list = new PackageList(out, async zip => {
    const bytes = await fs.readFile(zip, 'utf8');
    if (!versions[bytes]) throw new Error('not a zip');
    return JSON.stringify({ id: 'Demo Kit', title: 'Demo Kit', version: versions[bytes] });
  });
  const pkgs = await list.list();
  assert.deepEqual(pkgs.map(p => `${p.channel}/${p.folder}/${p.file}:${p.version}`).sort(), [
    'station//Demo Kit.zip:0.1.0', 'station/0.1.1/Demo Kit.zip:0.1.1', 'station/0.1.2/Demo Kit.zip:0.1.2', 'station/0.1.2/Unreadable.zip:null',
  ], 'quarantine and other folders are not packages');
  const unreadable = pkgs.find(p => p.file === 'Unreadable.zip')!;
  assert.equal(unreadable.id, null); assert.match(unreadable.error!, /cannot read package\.json/);
  assert.deepEqual((await list.versionsOf('Demo Kit', 'station')).sort(), ['0.1.0', '0.1.1', '0.1.2'], 'both layouts count for the same-version check');
  assert.equal(await list.delete('station', 'Demo Kit.zip', '0.1.1'), true);
  await assert.rejects(fs.access(path.join(station, '0.1.1')), 'the last package of a version takes its empty folder with it');
  assert.equal(await fs.readFile(path.join(station, 'Demo Kit.zip'), 'utf8'), 'v010', 'the flat package of the same name is untouched');
  assert.equal(await list.delete('station', 'Demo Kit.zip', '0.1.2'), true);
  await fs.access(path.join(station, '0.1.2')); // still holds Unreadable.zip
  assert.equal(await list.delete('station', 'Unreadable.zip', '0.1.2'), true);
  await assert.rejects(fs.access(path.join(station, '0.1.2')));
  assert.equal(await list.delete('station', 'Demo Kit.zip'), true, 'a flat package is deleted by channel and name');
  for (const folder of ['..', '.', '...', '0.1.0/..', '..\\0.1.0', '0.1.0\\..', '0.1.0/x', 'notes', '.delivery-x', '1', 'v1.0.0']) {
    assert.equal(await list.delete('station', 'Demo Kit.zip', folder), false, `unsafe version folder ${folder}`);
  }
  assert.equal(await list.delete('', 'Demo Kit.zip', '0.1.0'), false, 'a version folder needs its channel');
  assert.equal(await fs.readFile(path.join(station, '.delivery-x', 'Demo Kit.zip'), 'utf8'), 'in progress');
});

test('a build output folder is a safe single version segment under its channel', () => {
  assert.equal(packageOutput(path.join('w', 'builds'), 'station', '0.1.1'), path.join('w', 'builds', 'station', '0.1.1'));
  for (const version of ['', '..', '.', '...', '1', '0.1.1/..', '..\\x', '0.1.1\\..', '0.1.1/x', '0.1.1 ', '1.2.3.4.5', 'v1.0.0', '1..2']) {
    assert.throws(() => packageOutput('builds', 'station', version), /Unsafe package version folder/, JSON.stringify(version));
  }
  assert.throws(() => packageOutput('builds', '../station', '0.1.1'), /Unsafe package channel/);
  assert.equal(versionFolder('10.20.30.40'), true);
});
