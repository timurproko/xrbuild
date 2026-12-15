import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import {
  captureDevelopmentIdentityHome, DEV_IDENTITY_ENV, developmentIdentityResetTime, developmentIdentityRoot, developmentLineage, developmentStoreReference, isIssuedDevelopmentIdentityStore,
  issueDevelopmentIdentityStore, openDevelopmentStore, acquireDevelopmentStoreUse, resetDevelopmentIdentities, privateRestriction, verifyDevelopmentStoreIgnore, type PrivateRestriction,
} from '../src/dev-identity-store.ts';
import { devSnapshotEnv, prepareDevSnapshot } from '../src/dev-workspace.ts';
import { pluginServiceContext, useDevelopmentIdentityStore } from '../src/plugin-service.ts';
import { preserveLegacyDevIdentities } from '../src/dev-identity-migration.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

// Store creation adds a local Git exclude rule to the containing repository. Every fixture therefore owns its
// repository, or proves it is outside any Git working tree; a test never touches this checkout's exclude file.
async function fixture(t: TestContext) {
  const base = await fs.realpath(await temporaryDirectory(t, { prefix: 'dev-identity' }));
  if (await insideGit(base)) throw new Error('No scratch root outside a Git working tree; set XRB_TEST_ROOT to one');
  const restricted: Array<[string, boolean]> = [];
  // Records which files are restricted; the real current-user ACL check runs in its own test.
  const restrict: PrivateRestriction = async (file, options) => { restricted.push([path.relative(base, file), !!options?.create]); };
  return { base, restrict, restricted };
}
async function insideGit(dir: string): Promise<boolean> {
  for (let current = dir; ; current = path.dirname(current)) {
    if (await fs.lstat(path.join(current, '.git')).then(() => true, () => false)) return true;
    if (path.dirname(current) === current) return false;
  }
}
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });
const gitRepository = (dir: string) => {
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 'fixture@example.invalid'); git(dir, 'config', 'user.name', 'Fixture');
};

test('development store selects keys dev under original configured home', async () => {
  const configured = path.resolve('/configured/xr-home');
  assert.equal(captureDevelopmentIdentityHome({ XRB_HOME: configured }), configured);
  assert.equal(captureDevelopmentIdentityHome({}), path.join(os.homedir(), '.xrbuild'));
  assert.equal(developmentIdentityRoot(configured), path.join(configured, 'keys', 'dev', 'v1'));
  assert.throws(() => developmentIdentityRoot('relative/home'), /absolute/);
  // Inside a sandbox HOME/XRB_HOME are the sandbox's: the store is never selected from there, and --workspace,
  // --from and --source-user-root never reach it.
  const sandboxEnv = devSnapshotEnv({ root: path.resolve('/dev/xrbuild-0123abcd'), workspace: path.resolve('/dev/xrbuild-0123abcd/workspace'), home: path.resolve('/dev/xrbuild-0123abcd/home') }, { XRB_HOME: configured });
  assert.throws(() => captureDevelopmentIdentityHome(sandboxEnv), /before entering a development sandbox/);
});

test('store creation outside Git leaves keys siblings and real signing untouched', async t => {
  const f = await fixture(t), home = path.join(f.base, 'home');
  const sibling = path.join(home, 'keys', 'release.txt'), real = path.join(f.base, 'workspace', 'config', 'plugins', 'platform-headset', 'signing', 'com.example.app', 'secret.json');
  await fs.mkdir(path.dirname(sibling), { recursive: true }); await fs.writeFile(sibling, 'sibling');
  await fs.mkdir(path.dirname(real), { recursive: true }); await fs.writeFile(real, 'real secret');
  const siblingStat = await fs.stat(sibling);
  const store = await openDevelopmentStore(home, { restrict: f.restrict });
  assert.equal(store.root, path.join(home, 'keys', 'dev', 'v1'));
  assert.equal(store.git.repository, null);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(store.root, 'store.json'), 'utf8')), { purpose: 'xr-build-development-signing', version: 1 });
  assert.deepEqual(f.restricted, [[path.join('home', 'keys', 'dev'), true], [path.join('home', 'keys', 'dev', 'v1'), true], [path.join('home', 'keys', 'dev', 'v1', 'index.json'), true], [path.join('home', 'keys', 'dev', 'v1', 'store.json'), true]]);
  // Reopening verifies; it never re-permissions or adopts.
  f.restricted.length = 0;
  await openDevelopmentStore(home, { restrict: f.restrict });
  assert.ok(f.restricted.every(([, create]) => !create));
  assert.equal(await fs.readFile(sibling, 'utf8'), 'sibling');
  assert.equal((await fs.stat(sibling)).mode, siblingStat.mode);
  assert.equal(await fs.readFile(real, 'utf8'), 'real secret');
  await fs.writeFile(path.join(store.root, 'store.json'), JSON.stringify({ purpose: 'something-else', version: 1 }));
  await assert.rejects(openDevelopmentStore(home, { restrict: f.restrict }), /another purpose/);
});

test('development store is conditionally ignored and never tracked', async t => {
  const f = await fixture(t), repo = path.join(f.base, 'repo'), home = path.join(repo, 'home');
  await fs.mkdir(home, { recursive: true }); gitRepository(repo);
  await fs.writeFile(path.join(repo, 'README.md'), 'x'); git(repo, 'add', 'README.md'); git(repo, 'commit', '-qm', 'init');
  const head = git(repo, 'rev-parse', 'HEAD');
  const store = await openDevelopmentStore(home, { restrict: f.restrict });
  assert.equal(path.resolve(store.git.repository!), path.resolve(repo));
  assert.match(await fs.readFile(path.join(repo, '.git', 'info', 'exclude'), 'utf8'), /^\/home\/keys\/dev\/$/m);
  await fs.mkdir(path.join(store.root, 'entries', 'a1'), { recursive: true }); await fs.writeFile(path.join(store.root, 'entries', 'a1', 'secret.json'), '{}');
  assert.equal(git(repo, 'status', '--porcelain', '--untracked-files=all'), '', 'nothing under the store shows up');
  assert.equal(git(repo, 'diff', '--cached', '--name-only'), '', 'nothing staged');
  assert.equal(git(repo, 'rev-parse', 'HEAD'), head, 'nothing committed');
  assert.equal(await fs.lstat(path.join(repo, '.gitignore')).catch(() => null), null, 'no tracked .gitignore written');
  // Idempotent: the rule is not repeated.
  await verifyDevelopmentStoreIgnore(home);
  assert.equal((await fs.readFile(path.join(repo, '.git', 'info', 'exclude'), 'utf8')).match(/\/home\/keys\/dev\//g)?.length, 1);
});

test('a tracked store path or a negated ignore refuses before anything is written', async t => {
  const f = await fixture(t), repo = path.join(f.base, 'repo'), home = path.join(repo, 'home');
  await fs.mkdir(path.join(home, 'keys', 'dev'), { recursive: true }); gitRepository(repo);
  await fs.writeFile(path.join(home, 'keys', 'dev', 'tracked.txt'), 'x'); git(repo, 'add', '.');
  await assert.rejects(openDevelopmentStore(home, { restrict: f.restrict }), /tracked by Git/);
  assert.equal(await fs.lstat(path.join(home, 'keys', 'dev', 'v1')).catch(() => null), null);
  git(repo, 'rm', '-q', '--cached', 'home/keys/dev/tracked.txt');
  await fs.rm(path.join(home, 'keys', 'dev', 'tracked.txt'));
  // A higher-precedence tracked negation would re-admit future entries: exclusion cannot be proven.
  // Git cannot re-include a file below an excluded folder, but a higher-precedence folder negation re-admits it.
  await fs.writeFile(path.join(repo, '.gitignore'), '!/home/keys/dev/\n');
  await assert.rejects(openDevelopmentStore(home, { restrict: f.restrict }), /Could not exclude/);
  assert.equal(await fs.lstat(path.join(home, 'keys', 'dev', 'v1')).catch(() => null), null);
  assert.equal(f.restricted.length, 0);
});

test('a home inside a linked worktree uses that repository\'s local exclude', async t => {
  const f = await fixture(t), repo = path.join(f.base, 'main');
  await fs.mkdir(repo); gitRepository(repo);
  await fs.writeFile(path.join(repo, 'a'), 'a'); git(repo, 'add', 'a'); git(repo, 'commit', '-qm', 'init');
  const linked = path.join(f.base, 'linked');
  git(repo, 'worktree', 'add', '-q', linked);
  const home = path.join(linked, 'nested', 'home');
  const store = await openDevelopmentStore(home, { restrict: f.restrict });
  assert.equal(path.resolve(store.git.repository!), path.resolve(linked));
  assert.match(await fs.readFile(store.git.excludeFile!, 'utf8'), /^\/nested\/home\/keys\/dev\/$/m);
  assert.equal(git(linked, 'status', '--porcelain', '--untracked-files=all'), '');
});

test('linked parents refuse the store', async t => {
  const f = await fixture(t), target = path.join(f.base, 'elsewhere'), home = path.join(f.base, 'home');
  await fs.mkdir(target); await fs.mkdir(home);
  await fs.symlink(target, path.join(home, 'keys'), 'junction');
  await assert.rejects(openDevelopmentStore(home, { restrict: f.restrict }), /plain directory parents/);
  assert.deepEqual(await fs.readdir(target), []);
});

test('the default restriction makes new store folders private to the current user', async t => {
  const f = await fixture(t), home = path.join(f.base, 'home');
  const store = await openDevelopmentStore(home, { restrict: privateRestriction });
  await privateRestriction(store.root);
  await privateRestriction(path.join(store.root, 'store.json'));
  await resetDevelopmentIdentities(home);
  await privateRestriction(path.join(store.root, 'store.json'));
  const open = path.join(f.base, 'open');
  await fs.mkdir(open);
  if (process.platform !== 'win32') { await fs.chmod(open, 0o755); await assert.rejects(privateRestriction(open), /current user/); }
});

test('a home Git already ignores gets no new exclude rule', async t => {
  const f = await fixture(t), repo = path.join(f.base, 'repo'), home = path.join(repo, 'ignored', 'home');
  await fs.mkdir(home, { recursive: true }); gitRepository(repo);
  await fs.writeFile(path.join(repo, '.gitignore'), '/ignored/\n');
  const before = await fs.readFile(path.join(repo, '.git', 'info', 'exclude'), 'utf8').catch(() => '');
  const store = await openDevelopmentStore(home, { restrict: f.restrict });
  assert.equal(store.git.excludeFile, undefined);
  assert.equal(await fs.readFile(path.join(repo, '.git', 'info', 'exclude'), 'utf8').catch(() => ''), before);
});

test('only core-issued dev reference selects signing store', async t => {
  const f = await fixture(t), home = path.join(f.base, 'home'), snapshot = path.join(f.base, 'sandbox');
  const root = developmentIdentityRoot(home);
  t.after(() => useDevelopmentIdentityStore(undefined));
  // Outside a development sandbox an environment path grants nothing.
  assert.equal(await issueDevelopmentIdentityStore({ [DEV_IDENTITY_ENV]: root }, { restrict: f.restrict }), undefined);
  await fs.mkdir(snapshot);
  const env = { XRB_DEV_SNAPSHOT: snapshot, [DEV_IDENTITY_ENV]: root };
  const receipt = (value: unknown) => fs.writeFile(path.join(snapshot, 'snapshot.json'), JSON.stringify(value));
  // A sandbox whose receipt does not bind this store gets an unavailable reference: signing refuses, no fallback.
  await receipt({ version: 1 });
  let ref = await issueDevelopmentIdentityStore(env, { restrict: f.restrict });
  assert.equal(ref?.available, false);
  assert.match((ref as { problem: string }).problem, /does not bind this development identity store/);
  await receipt({ version: 1, identityStore: { root: path.join(f.base, 'other', 'keys', 'dev', 'v1'), lineage: developmentLineage(snapshot) } });
  assert.equal((await issueDevelopmentIdentityStore(env, { restrict: f.restrict }))?.available, false);
  await receipt({ version: 1, identityStore: { root, lineage: developmentLineage(path.join(f.base, 'another-sandbox')) } });
  assert.equal((await issueDevelopmentIdentityStore(env, { restrict: f.restrict }))?.available, false);
  await receipt({ version: 1, identityStore: { root, lineage: developmentLineage(snapshot) } });
  ref = await issueDevelopmentIdentityStore(env, { restrict: f.restrict });
  assert.ok(ref?.available);
  assert.equal(ref.root, root);
  assert.equal(ref.entryName('com.example.app'), null);
  const entry = await ref.allocate('com.example.app');
  assert.match(entry, /^[0-9a-f]{8}$/);
  assert.equal(ref.entryName('com.example.app'), entry);
  assert.equal(await ref.allocate('com.example.app'), entry, 'allocation reuses the bound entry');
  // A recreated sandbox elsewhere reuses the stable default for the app.
  const other = await developmentStoreReference(home, developmentLineage(path.join(f.base, 'recreated')), { restrict: f.restrict });
  assert.ok(other.available);
  assert.equal(other.entryName('com.example.app'), entry);
  // Look-alike objects (JSON, configuration, a browser request) are never accepted.
  assert.equal(isIssuedDevelopmentIdentityStore(JSON.parse(JSON.stringify(ref))), false);
  assert.throws(() => useDevelopmentIdentityStore({ ...ref } as never), /core-issued/);
  useDevelopmentIdentityStore(ref);
  const plugin = { id: 'platform-neutral', key: 'platform-neutral', origin: 'workspace', meta: { title: 'Neutral' } } as unknown as Parameters<typeof pluginServiceContext>[0];
  assert.equal((await pluginServiceContext(plugin, path.join(f.base, 'workspace'))).developmentIdentityStore, ref);
  useDevelopmentIdentityStore(undefined);
  assert.equal('developmentIdentityStore' in await pluginServiceContext(plugin, path.join(f.base, 'workspace')), false, 'normal services get no reference');
});

for (const missing of ['entry', 'index'] as const) test(`a missing committed development ${missing} refuses replacement keys`, async t => {
  const f = await fixture(t), home = path.join(f.base, 'home'), lineage = developmentLineage(path.join(f.base, 'sandbox'));
  const ref = await developmentStoreReference(home, lineage, { restrict: f.restrict }); assert.ok(ref.available);
  const id = 'com.example.continuity', name = await ref.allocate(id);
  const dir = path.join(ref.entries, name), index = path.join(ref.root, 'index.json');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'android.keystore'), 'synthetic original identity');
  await ref.commit(id);
  const before = await fs.readFile(path.join(dir, 'android.keystore'));
  if (missing === 'entry') await fs.rm(dir, { recursive: true }); else await fs.unlink(index);
  if (missing === 'entry') assert.equal(await ref.generationAllowed(id), false, 'a bound committed ref never grants generation');
  else await assert.rejects(ref.generationAllowed(id), /[Pp]reserve.*restore.*original/);
  await assert.rejects(ref.allocate(id), /[Pp]reserve.*restore.*original/);
  const reopened = async () => {
    const next = await developmentStoreReference(home, lineage, { restrict: f.restrict }); assert.ok(next.available);
    await next.allocate(id);
  };
  await assert.rejects(reopened(), /[Pp]reserve.*restore.*original/);
  if (missing === 'index') assert.deepEqual(await fs.readFile(path.join(dir, 'android.keystore')), before);
  else assert.equal(await fs.lstat(dir).catch(() => null), null);
});

test('new development allocation can retry a failed first generation but not replace a committed key', async t => {
  const f = await fixture(t), home = path.join(f.base, 'home'), lineage = developmentLineage(path.join(f.base, 'sandbox'));
  let ref = await developmentStoreReference(home, lineage, { restrict: f.restrict }); assert.ok(ref.available);
  assert.equal(await ref.generationAllowed('com.example.new'), true);
  const name = await ref.allocate('com.example.new');
  // Reopening an allocation that failed before publication still permits the first generation, using the same ref.
  ref = await developmentStoreReference(home, lineage, { restrict: f.restrict }); assert.ok(ref.available);
  assert.equal(await ref.generationAllowed('com.example.new'), true);
  assert.equal(await ref.allocate('com.example.new'), name);
  await fs.mkdir(path.join(ref.entries, name), { recursive: true });
  await ref.commit('com.example.new');
  assert.equal(await ref.generationAllowed('com.example.new'), false);
});

test('a sandbox receipt binds one identity home and refuses another', async t => {
  const base = await fs.realpath(await temporaryDirectory(t, { prefix: 'dev-binding' }));
  const source = path.join(base, 'source'), core = path.join(base, 'core'), root = path.join(base, 'sandbox'), sourceUserRoot = path.join(base, 'runtimes');
  await fs.mkdir(path.join(source, 'plugins'), { recursive: true }); await fs.mkdir(core); await fs.mkdir(sourceUserRoot);
  const identityHome = path.join(base, 'home'), store = developmentIdentityRoot(identityHome), restrict: PrivateRestriction = async () => {};
  await openDevelopmentStore(identityHome, { restrict });
  const options = { core, source, root, sourceUserRoot, identityHome };
  const first = await prepareDevSnapshot(options);
  const receipt = JSON.parse(await fs.readFile(path.join(first.root, 'snapshot.json'), 'utf8'));
  assert.deepEqual(receipt.identityStore, { root: store, lineage: developmentLineage(root) });
  const firstRef = await issueDevelopmentIdentityStore({ XRB_DEV_SNAPSHOT: first.root, [DEV_IDENTITY_ENV]: store }, { restrict });
  assert.ok(firstRef?.available);
  const entry = await firstRef.allocate('com.example.app');
  const second = await prepareDevSnapshot({ ...options, refresh: true });
  const ref = await issueDevelopmentIdentityStore({ XRB_DEV_SNAPSHOT: second.root, [DEV_IDENTITY_ENV]: store }, { restrict });
  assert.ok(ref?.available);
  assert.equal(await ref.allocate('com.example.app'), entry);
  assert.equal((await issueDevelopmentIdentityStore({ XRB_DEV_SNAPSHOT: first.root, [DEV_IDENTITY_ENV]: store }, { restrict }))?.available, false, 'a retired copy cannot issue a child reference');
  await assert.rejects(prepareDevSnapshot({ ...options, identityHome: path.join(base, 'other-home') }), /bound to another development identity home/);
});

test('a repeated interrupted reset retains its anti-resurrection epoch and recovers explicitly', async t => {
  const f = await fixture(t), home = path.join(f.base, 'home'), root = developmentIdentityRoot(home), lineage = developmentLineage(path.join(f.base, 'sandbox'));
  await openDevelopmentStore(home, { restrict: f.restrict });
  await resetDevelopmentIdentities(home, { restrict: f.restrict });
  const firstEpoch = await developmentIdentityResetTime(home, { restrict: f.restrict }); assert.ok(firstEpoch);
  const mkdir = fs.mkdir.bind(fs) as (...args: any[]) => any;
  let interrupted = false;
  t.mock.method(fs, 'mkdir', (...args: any[]) => {
    if (path.resolve(String(args[0])) === path.resolve(root)) { interrupted = true; throw new Error('injected failure after deleting v1'); }
    return mkdir(...args);
  });
  await assert.rejects(resetDevelopmentIdentities(home, { restrict: f.restrict }), /injected failure/);
  t.mock.restoreAll(); assert.equal(interrupted, true);
  assert.equal(await fs.lstat(root).catch(() => null), null, 'the real destructive boundary was reached');
  assert.ok((await developmentIdentityResetTime(home, { restrict: f.restrict }))! >= firstEpoch);
  const snapshot = path.join(f.base, 'old-sandbox'), signing = path.join(snapshot, 'workspace', 'config', 'plugins', 'platform-headset', 'signing', 'com.example.old');
  await fs.mkdir(signing, { recursive: true });
  await fs.writeFile(path.join(snapshot, 'snapshot.json'), JSON.stringify({ version: 1, signingFileIsolation: 1, created: '2020-01-01T00:00:00.000Z' }));
  await fs.writeFile(path.join(signing, 'android.keystore'), 'previously reset identity');
  assert.deepEqual(await preserveLegacyDevIdentities(snapshot, home, lineage, { restrict: f.restrict }), { disposable: true, entries: [] });
  await assert.rejects(openDevelopmentStore(home, { restrict: f.restrict }), /reset was interrupted/);
  await resetDevelopmentIdentities(home, { restrict: f.restrict });
  assert.deepEqual(await preserveLegacyDevIdentities(snapshot, home, lineage, { restrict: f.restrict }), { disposable: true, entries: [] });
  const fresh = await developmentStoreReference(home, lineage, { restrict: f.restrict }); assert.ok(fresh.available);
  assert.equal(fresh.entryName('com.example.old'), null);
  assert.deepEqual(await fs.readdir(root), ['index.json', 'store.json']);
});

test('reset revalidates later Git tracking private admission and purpose before deleting anything', async t => {
  const f = await fixture(t), home = path.join(f.base, 'home'), root = (await openDevelopmentStore(home, { restrict: f.restrict })).root;
  const entry = path.join(root, 'entries', 'deadbeef'); await fs.mkdir(entry, { recursive: true });
  const key = path.join(entry, 'android.keystore'); await fs.writeFile(key, 'tracked identity');
  gitRepository(home); git(home, 'add', '--force', 'keys/dev');
  await assert.rejects(resetDevelopmentIdentities(home, { restrict: f.restrict }), /tracked by Git/);
  assert.equal(await fs.readFile(key, 'utf8'), 'tracked identity');
  assert.equal(git(home, 'diff', '--name-only'), '', 'not even a tracked control file was changed');
  assert.equal(await fs.lstat(path.join(home, 'keys', 'dev', 'control')).catch(() => null), null, 'no reset journal or lock was written');
  git(home, 'rm', '-q', '--cached', '-r', 'keys/dev');
  await assert.rejects(resetDevelopmentIdentities(home, { restrict: async () => { throw new Error('private owner cannot be verified'); } }), /private owner/);
  assert.equal(await fs.readFile(key, 'utf8'), 'tracked identity');
  await fs.writeFile(path.join(root, 'store.json'), JSON.stringify({ purpose: 'foreign', version: 1 }));
  await assert.rejects(resetDevelopmentIdentities(home, { restrict: f.restrict }), /another purpose/);
  assert.equal(await fs.readFile(key, 'utf8'), 'tracked identity');
});

test('identity reset is explicit warns and excludes live use', async t => {
  const f = await fixture(t), home = path.join(f.base, 'home'), lineage = developmentLineage(path.join(f.base, 'sandbox'));
  const sibling = path.join(home, 'keys', 'release.txt'), real = path.join(f.base, 'workspace', 'config', 'plugins', 'platform-headset', 'signing', 'com.example.app', 'secret.json');
  await fs.mkdir(path.dirname(sibling), { recursive: true }); await fs.writeFile(sibling, 'sibling');
  await fs.mkdir(path.dirname(real), { recursive: true }); await fs.writeFile(real, 'real');
  const ref = await developmentStoreReference(home, lineage, { restrict: f.restrict });
  assert.ok(ref.available);
  const entry = await ref.allocate('com.example.app');
  await fs.mkdir(path.join(ref.entries, entry), { recursive: true }); await fs.writeFile(path.join(ref.entries, entry, 'secret.json'), 'dev');
  // A live development wrapper holds the store: reset refuses and deletes nothing.
  const use = await acquireDevelopmentStoreUse(home);
  await assert.rejects(resetDevelopmentIdentities(home, { restrict: f.restrict }), /running development panel/);
  assert.equal(await fs.readFile(path.join(ref.entries, entry, 'secret.json'), 'utf8'), 'dev');
  await use.release();
  // An active signing operation also refuses.
  await fs.mkdir(path.join(ref.entries, '.control'), { recursive: true }); await fs.writeFile(path.join(ref.entries, '.control', 'com.example.app.lock'), 'x');
  await assert.rejects(resetDevelopmentIdentities(home, { restrict: f.restrict }), /signing operation is active/);
  await fs.rm(path.join(ref.entries, '.control'), { recursive: true });
  const result = await resetDevelopmentIdentities(home, { restrict: f.restrict });
  assert.deepEqual(result, { removed: true, warning: 'Development signing identity will be removed. Apps on a headset signed with it must be uninstalled before a new build with a new identity installs.' });
  assert.equal(await fs.lstat(path.join(ref.entries, entry)).catch(() => null), null);
  assert.equal(await fs.readFile(sibling, 'utf8'), 'sibling');
  assert.equal(await fs.readFile(real, 'utf8'), 'real');
  // A later explicit Build gets a fresh entry; a sandbox made before the reset cannot resurrect the removed identity.
  const fresh = await developmentStoreReference(home, lineage, { restrict: f.restrict });
  assert.ok(fresh.available);
  assert.equal(fresh.entryName('com.example.app'), null);
  assert.notEqual(await fresh.allocate('com.example.app'), undefined);
  const old = path.join(f.base, 'old-sandbox'), signing = path.join(old, 'workspace', 'config', 'plugins', 'platform-headset', 'signing', 'com.example.app');
  await fs.mkdir(signing, { recursive: true });
  await fs.writeFile(path.join(old, 'snapshot.json'), JSON.stringify({ version: 1, signingFileIsolation: 1, created: '2020-01-01T00:00:00.000Z' }));
  await fs.writeFile(path.join(signing, 'android.keystore'), 'removed-identity');
  assert.deepEqual(await preserveLegacyDevIdentities(old, home, lineage, { restrict: f.restrict }), { disposable: true, entries: [] });
  // A reset in progress refuses a new development launch.
  await fs.writeFile(path.join(home, 'keys', 'dev', 'control', 'reset.lock'), JSON.stringify({ pid: process.pid, token: 'x' }));
  await assert.rejects(acquireDevelopmentStoreUse(home), /being reset/);
});
