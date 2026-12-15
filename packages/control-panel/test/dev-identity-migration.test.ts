import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { IdentityProvenanceRefusal, MIGRATION_RECEIPT, preserveLegacyDevIdentities, recoverDevelopmentIdentityStore } from '../src/dev-identity-migration.ts';
import { developmentIdentityRoot, developmentLineage, developmentStoreReference, privateRestriction, readDevelopmentIdentityIndex, type PrivateRestriction } from '../src/dev-identity-store.ts';
import { prepareDevSnapshot } from '../src/dev-workspace.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

const SIGNING = path.join('workspace', 'config', 'plugins', 'platform-headset', 'signing');
// Synthetic material only. Fixtures stay under this checkout's ignored scratch, so the store adds no exclude rule.
async function fixture(t: TestContext) {
  const base = await fs.realpath(await temporaryDirectory(t, { prefix: 'dev-migrate' }));
  const home = path.join(base, 'home'), restrict: PrivateRestriction = async () => {};
  const sandbox = async (name: string, receipt: object, keys: Record<string, Record<string, string>>) => {
    const root = path.join(base, name);
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(root, 'snapshot.json'), JSON.stringify(receipt));
    for (const [id, files] of Object.entries(keys)) {
      await fs.mkdir(path.join(root, SIGNING, id), { recursive: true });
      for (const [file, text] of Object.entries(files)) await fs.writeFile(path.join(root, SIGNING, id, file), text);
    }
    return root;
  };
  return { base, home, restrict, sandbox, store: developmentIdentityRoot(home) };
}
const isolated = { version: 1, signingFileIsolation: 1 };
const pair = (key: string) => ({ 'android.keystore': key, 'secret.json': JSON.stringify({ alias: 'mobile', password: `synthetic-${key}` }) });

test('migration commits a private verified independent copy before deletion', async t => {
  const f = await fixture(t), lineage = developmentLineage(path.join(f.base, 'primary'));
  const primary = await f.sandbox('primary', isolated, { 'com.example.app': pair('key-one') });
  const result = await preserveLegacyDevIdentities(primary, f.home, lineage, { restrict: f.restrict });
  assert.equal(result.entries.length, 1);
  const [{ ref, state, reused }] = result.entries;
  assert.deepEqual([state, reused], ['usable', false]);
  const entry = path.join(f.store, 'entries', ref);
  assert.equal(await fs.readFile(path.join(entry, 'android.keystore'), 'utf8'), 'key-one');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(primary, MIGRATION_RECEIPT), 'utf8')), { identityStoreVersion: 1, entries: [{ packageId: 'com.example.app', ref }] });
  // Independent copy: deleting the sandbox leaves the store bytes.
  assert.notEqual((await fs.stat(path.join(entry, 'android.keystore'))).ino, (await fs.stat(path.join(primary, SIGNING, 'com.example.app', 'android.keystore'))).ino);
  // Idempotent: the same identity in a backup is reused, not duplicated; a different one is kept separately.
  const backup = await f.sandbox('primary.backup-1-aaaaaaaa', isolated, { 'com.example.app': pair('key-one') });
  assert.deepEqual((await preserveLegacyDevIdentities(backup, f.home, lineage, { restrict: f.restrict })).entries.map(e => [e.ref, e.reused]), [[ref, true]]);
  const older = await f.sandbox('primary.backup-0-bbbbbbbb', isolated, { 'com.example.app': pair('key-older') });
  const [variant] = (await preserveLegacyDevIdentities(older, f.home, lineage, { restrict: f.restrict })).entries;
  assert.notEqual(variant.ref, ref);
  const index = await readDevelopmentIdentityIndex(f.store);
  assert.equal(index.defaults['com.example.app'], ref, 'the first preserved identity stays the default');
  assert.equal(index.lineages[lineage]['com.example.app'], ref);
  assert.equal(Object.keys(index.entries).length, 2);
  for (const root of [primary, backup, older]) await fs.rm(root, { recursive: true });
  const reference = await developmentStoreReference(f.home, lineage, { restrict: f.restrict });
  assert.ok(reference.available);
  assert.equal(await fs.readFile(path.join(reference.entries, reference.entryName('com.example.app')!, 'android.keystore'), 'utf8'), 'key-one');
});

test('a held migration receipt is not required for durable key preservation', async t => {
  const f = await fixture(t), root = await f.sandbox('held', isolated, { 'com.example.app': pair('held-key') });
  const receipt = path.join(root, MIGRATION_RECEIPT), lineage = developmentLineage(root);
  await fs.writeFile(receipt, 'original receipt');
  const rename = fs.rename.bind(fs);
  t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (to === receipt) throw Object.assign(new Error('held migration receipt'), { code: 'EPERM' });
    return rename(from, to);
  });
  const [{ ref }] = (await preserveLegacyDevIdentities(root, f.home, lineage, { restrict: f.restrict, writeReceipt: false })).entries;
  assert.equal((await readDevelopmentIdentityIndex(f.store)).lineages[lineage]['com.example.app'], ref);
  assert.equal(await fs.readFile(path.join(f.store, 'entries', ref, 'android.keystore'), 'utf8'), 'held-key');
  assert.equal(await fs.readFile(receipt, 'utf8'), 'original receipt');
});

test('aliases and unknown files are refused before any secret is read or committed', async t => {
  const f = await fixture(t), lineage = developmentLineage(path.join(f.base, 's'));
  const linked = await f.sandbox('linked', isolated, { 'com.example.app': pair('key') });
  await fs.link(path.join(linked, SIGNING, 'com.example.app', 'android.keystore'), path.join(f.base, 'real-alias.keystore'));
  await assert.rejects(preserveLegacyDevIdentities(linked, f.home, lineage, { restrict: f.restrict }), /plain, unlinked/);
  const odd = await f.sandbox('odd', isolated, { 'com.example.app': { ...pair('key'), 'notes.txt': 'x' } });
  await assert.rejects(preserveLegacyDevIdentities(odd, f.home, lineage, { restrict: f.restrict }), /Unrecognized file/);
  assert.equal(await fs.lstat(path.join(f.store, 'entries')).catch(() => null), null, 'nothing committed');
});

test('linked intervening parents never admit foreign signing bytes', async t => {
  for (const relative of ['workspace', path.join('workspace', 'config'), path.join('workspace', 'config', 'plugins'), path.join('workspace', 'config', 'plugins', 'platform-headset'), SIGNING]) {
    const f = await fixture(t), root = await f.sandbox('sandbox', isolated, { 'com.example.foreign': pair('foreign-canary') });
    const link = path.join(root, relative), outside = path.join(f.base, 'foreign-owner');
    await fs.rename(link, outside); await fs.symlink(outside, link, 'junction');
    const open = fs.open.bind(fs) as (...args: any[]) => any;
    t.mock.method(fs, 'open', (...args: any[]) => {
      assert.ok(!/android\.keystore|secret\.json/.test(String(args[0])), 'no signing member is opened behind a linked parent');
      return open(...args);
    });
    await assert.rejects(preserveLegacyDevIdentities(root, f.home, developmentLineage(root), { restrict: f.restrict }), /plain directory parents|plain/);
    t.mock.restoreAll();
    assert.equal(await fs.lstat(f.store).catch(() => null), null, 'no destination was created for foreign bytes');
    const suffix = path.relative(relative, path.join(SIGNING, 'com.example.foreign', 'android.keystore'));
    assert.equal(await fs.readFile(path.join(outside, suffix), 'utf8'), 'foreign-canary');
  }
});

test('deduplication never certifies a missing changed or incomplete preserved copy', async t => {
  for (const damage of ['missing', 'changed-bytes', 'extra-member', 'private-admission']) {
    const f = await fixture(t), root = await f.sandbox('sandbox', isolated, { 'com.example.app': pair('last-surviving-key') }), lineage = developmentLineage(root);
    const [{ ref }] = (await preserveLegacyDevIdentities(root, f.home, lineage, { restrict: f.restrict })).entries;
    const dir = path.join(f.store, 'entries', ref);
    if (damage === 'missing') await fs.rm(dir, { recursive: true });
    if (damage === 'changed-bytes') await fs.writeFile(path.join(dir, 'android.keystore'), 'different-key');
    if (damage === 'extra-member') await fs.writeFile(path.join(dir, 'unknown'), 'unique material');
    const restrict: PrivateRestriction = async file => { if (damage === 'private-admission' && file === dir) throw new Error('inaccessible private copy'); };
    await assert.rejects(preserveLegacyDevIdentities(root, f.home, lineage, { restrict }), /preserve the sandbox.*restore the original store/);
    assert.equal(await fs.readFile(path.join(root, SIGNING, 'com.example.app', 'android.keystore'), 'utf8'), 'last-surviving-key');
    if (damage === 'missing') assert.equal(await fs.lstat(dir).catch(() => null), null, 'missing destination is not silently certified by its index digest');
  }
});

test('an interrupted migration is recovered without loss or duplicates', async t => {
  const f = await fixture(t), lineage = developmentLineage(path.join(f.base, 's'));
  const root = await f.sandbox('s', isolated, { 'com.example.app': pair('key') });
  // Kill point after publication, before the index commit: a published entry with its own record but no index row.
  const [{ ref }] = (await preserveLegacyDevIdentities(root, f.home, lineage, { restrict: f.restrict })).entries;
  await fs.writeFile(path.join(f.store, 'index.json'), JSON.stringify({ version: 1, entries: {}, defaults: {}, lineages: {} }));
  // Kill point during staging: an uncommitted private copy.
  await fs.mkdir(path.join(f.store, '.staging', 'deadbeef'), { recursive: true });
  await fs.writeFile(path.join(f.store, '.staging', 'deadbeef', 'android.keystore'), 'partial');
  await recoverDevelopmentIdentityStore(f.home, { restrict: f.restrict });
  const index = await readDevelopmentIdentityIndex(f.store);
  assert.equal(index.entries[ref]?.packageId, 'com.example.app');
  assert.deepEqual(await fs.readdir(path.join(f.store, '.staging')), []);
  assert.deepEqual((await preserveLegacyDevIdentities(root, f.home, lineage, { restrict: f.restrict })).entries.map(e => [e.ref, e.reused]), [[ref, true]]);
});

test('legacy provenance cannot be invented', async t => {
  const f = await fixture(t), lineage = developmentLineage(path.join(f.base, 's'));
  // Pre-isolation private material: refused, not imported and not deleted.
  const old = await f.sandbox('old', { version: 1 }, { 'com.example.app': pair('unproven') });
  await assert.rejects(preserveLegacyDevIdentities(old, f.home, lineage, { restrict: f.restrict }), (e: unknown) => e instanceof IdentityProvenanceRefusal && /--include-identity/.test(e.message));
  assert.equal(await fs.readFile(path.join(old, SIGNING, 'com.example.app', 'android.keystore'), 'utf8'), 'unproven');
  assert.equal(await fs.lstat(f.store).catch(() => null), null, 'no store write for unproven material');
  // A pre-isolation sandbox without private material is freely disposable.
  const empty = await f.sandbox('empty', { version: 1 }, {});
  assert.deepEqual(await preserveLegacyDevIdentities(empty, f.home, lineage, { restrict: f.restrict }), { disposable: true, entries: [] });
  // A partial isolation-era identity is preserved but never activated or repaired.
  const partial = await f.sandbox('partial', isolated, { 'com.example.app': { 'android.keystore': 'only-key' } });
  const [entry] = (await preserveLegacyDevIdentities(partial, f.home, lineage, { restrict: f.restrict })).entries;
  assert.equal(entry.state, 'preserved-unverified');
  assert.deepEqual(await fs.readdir(path.join(f.store, 'entries', entry.ref)), ['android.keystore', 'entry.json']);
  // No receipt, no admission.
  await fs.rm(path.join(partial, 'snapshot.json'));
  await assert.rejects(preserveLegacyDevIdentities(partial, f.home, lineage, { restrict: f.restrict }), IdentityProvenanceRefusal);
});

test('refresh and wipe preserve identity without preserving a backup', async t => {
  const f = await fixture(t), source = path.join(f.base, 'source'), core = path.join(f.base, 'core'), root = path.join(f.base, 'sandbox'), sourceUserRoot = path.join(f.base, 'runtimes');
  await fs.mkdir(path.join(source, 'plugins'), { recursive: true }); await fs.mkdir(core); await fs.mkdir(sourceUserRoot);
  // A real source identity: snapshot code must never read or copy it.
  await fs.mkdir(path.join(source, 'config', 'plugins', 'platform-headset', 'signing', 'com.example.real'), { recursive: true });
  await fs.writeFile(path.join(source, 'config', 'plugins', 'platform-headset', 'signing', 'com.example.real', 'android.keystore'), 'real-source-key');
  const options = { core, source, root, sourceUserRoot, identityHome: f.home };
  const first = await prepareDevSnapshot(options);
  // An isolation-era sandbox holding a development identity (as created before the store existed).
  await fs.mkdir(path.join(first.workspace, 'config', 'plugins', 'platform-headset', 'signing', 'com.example.dev'), { recursive: true });
  const privateDir = path.join(first.workspace, 'config', 'plugins', 'platform-headset', 'signing', 'com.example.dev');
  await privateRestriction(privateDir, { create: true });
  for (const [name, text] of Object.entries(pair('dev-key'))) {
    const file = path.join(privateDir, name); await fs.writeFile(file, text); await privateRestriction(file, { create: true });
  }
  const original = fs.open.bind(fs) as (...args: any[]) => any;
  t.mock.method(fs, 'open', (...args: any[]) => {
    assert.ok(!String(args[0]).replaceAll('\\', '/').includes('com.example.real'), 'real source signing is never opened');
    return original(...args);
  });
  const heldReceipt = path.join(first.root, MIGRATION_RECEIPT), rename = fs.rename.bind(fs);
  await fs.writeFile(heldReceipt, 'original migration metadata');
  t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (to === heldReceipt) throw Object.assign(new Error('held legacy migration receipt'), { code: 'EPERM' });
    return rename(from, to);
  });
  const refreshed = await prepareDevSnapshot({ ...options, refresh: true });
  t.mock.restoreAll();
  assert.equal(refreshed.backup, first.root);
  assert.equal(await fs.readFile(heldReceipt, 'utf8'), 'original migration metadata');
  await assert.rejects(fs.access(path.join(refreshed.workspace, 'config', 'plugins', 'platform-headset', 'signing')), 'the replacement holds no key copy');
  // Delete every sandbox and backup: the identity survives in the store and a recreated lineage reuses it.
  for (const name of await fs.readdir(f.base)) if (name.startsWith('sandbox')) await fs.rm(path.join(f.base, name), { recursive: true });
  const recreated = await prepareDevSnapshot(options);
  const reference = await developmentStoreReference(f.home, developmentLineage(root), { restrict: f.restrict });
  assert.ok(reference.available);
  const ref = reference.entryName('com.example.dev');
  assert.ok(ref);
  assert.equal(await fs.readFile(path.join(reference.entries, ref, 'android.keystore'), 'utf8'), 'dev-key');
  assert.equal(reference.entryName('com.example.real'), null, 'copied source keys never become development identities');
  // A refused preservation stops the refresh before replacing anything.
  const receipt = JSON.parse(await fs.readFile(path.join(recreated.root, 'snapshot.json'), 'utf8'));
  const workspace = recreated.workspace;
  await fs.mkdir(path.join(workspace, 'config', 'plugins', 'platform-headset', 'signing', 'com.example.other'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'config', 'plugins', 'platform-headset', 'signing', 'com.example.other', 'android.keystore'), 'unproven');
  await fs.writeFile(path.join(recreated.root, 'snapshot.json'), JSON.stringify({ ...receipt, signingFileIsolation: undefined }));
  await assert.rejects(prepareDevSnapshot({ ...options, refresh: true }), IdentityProvenanceRefusal);
  assert.equal(await fs.readFile(path.join(workspace, 'config', 'plugins', 'platform-headset', 'signing', 'com.example.other', 'android.keystore'), 'utf8'), 'unproven');
  assert.deepEqual((await fs.readdir(f.base)).filter(name => name.startsWith('sandbox.backup')), []);
});
