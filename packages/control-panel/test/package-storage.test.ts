import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { checkedPackageStorage, checkedWindowsPackageTitle } from '../src/package-storage.ts';
import { portableHostConfig } from '../src/package-content.ts';
import { saveManifest } from '../src/projects.ts';

test('approved app domain persists with its manifest and rejects unsafe edits', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'package-domain' });
  const manifest = { name: 'Showroom', kind: 'app' as const, domain: 'Example Company' };
  const saved = await saveManifest(dir, manifest);
  assert.deepEqual(saved.errors, []);
  const file = path.join(dir, 'app.json');
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).domain, 'Example Company');
  for (const domain of ['../other', 'Америя']) {
    const rejected = await saveManifest(dir, { ...manifest, domain }, saved.mtimeMs);
    assert.equal(rejected.errors[0]?.field, 'domain');
    if (domain === 'Америя') assert.match(rejected.errors[0].message, /Cyrillic/);
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).domain, 'Example Company');
  }
});

test('approved domain layout freezes a package identity and explicit unassigned state', () => {
  assert.deepEqual(checkedPackageStorage('Example Company', 'Showroom'), {
    version: 1, domain: 'Example Company', packageId: 'Showroom',
  });
  assert.deepEqual(checkedPackageStorage('', 'Showroom'), {
    version: 1, domain: null, packageId: 'Showroom',
  });
});

test('approved domain layout survives portable host configuration and refuses mixed legacy contracts', () => {
  const selection = { input: 'none', inputs: [], display: 'desktop', platform: '' };
  const build = (packageStorage: unknown, dataFolder?: unknown) => portableHostConfig({
    plugins: [], selection, config: { ...selection, plugins: {}, packageStorage, ...(dataFolder === undefined ? {} : { dataFolder }) },
  } as any) as { packageStorage?: unknown };
  assert.deepEqual(build({ version: 1, domain: null, packageId: 'Showroom' }).packageStorage,
    { version: 1, domain: null, packageId: 'Showroom' });
  assert.throws(() => build({ version: 1, domain: null, packageId: 'Showroom' }, 'Apps'));
  assert.throws(() => build({ version: 1, packageId: 'Showroom' }));
  assert.throws(() => build({ version: 2, domain: null, packageId: 'Showroom' }));
});

test('captain decision limits Windows package titles and identifiers', () => {
  assert.doesNotThrow(() => checkedWindowsPackageTitle('A'.repeat(64), 'Showroom'));
  assert.throws(() => checkedWindowsPackageTitle('A'.repeat(65), 'Showroom'), /Package title/);
  assert.throws(() => checkedWindowsPackageTitle('Showroom', 'A'.repeat(65)), /Package title/);
  assert.throws(() => checkedWindowsPackageTitle('Шоурум', 'Showroom'), /Package title/);
  assert.throws(() => checkedWindowsPackageTitle('Showroom', 'Шоурум'), /Package title/);
});

test('approved domain layout rejects unsafe segments and reserves the unassigned host identity', () => {
  for (const domain of ['..', 'Example/Other', 'Example\\Other', 'NUL', 'Example.', 'Example ', 'Америя']) {
    assert.throws(() => checkedPackageStorage(domain, 'Showroom'));
  }
  for (const id of ['..', 'Other/Showroom', 'CON.txt', 'Showroom.']) {
    assert.throws(() => checkedPackageStorage('Example Company', id));
  }
  assert.throws(() => checkedPackageStorage('', 'hOsT'), /reserved/);
  assert.equal(checkedPackageStorage('Example Company', 'Host').packageId, 'Host');
});
