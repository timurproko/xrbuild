import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { containingGitCheckout, defaultDevSnapshotRoot, devPluginStamp, devSnapshotEnv, lockDevSnapshot, prepareDevSnapshot } from '../src/dev-workspace.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT, resolveMeshRuntime } from '../src/hand-mesh-runtime.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { MESH_CAPABILITIES } from '@app/runtime/core';
import { nativeArtifacts, writeNativeReceipt } from '../src/plugin-artifacts.ts';
import { handMeshRegistry } from '../src/hand-mesh-plugins.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { privateSigningPath } from '../src/private-signing-path.ts';
import { CURRENT_SUFFIX, readSnapshotSelection } from '../src/dev-snapshot-layout.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: TestContext) {
  const base = await temporaryDirectory(t, { prefix: 'dev-workspace' });
  const source = path.join(base, 'source'), core = path.join(base, 'core'), root = path.join(base, 'snapshot'), sourceUserRoot = path.join(base, 'runtimes');
  const write = async (relative: string, value: unknown) => { const file = path.join(source, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await fs.mkdir(core); await fs.mkdir(sourceUserRoot);
  await write('plugins/tracker/xrb-plugin.json', { title: 'Tracker', type: 'input', version: '0.1.0' });
  await write('plugins/tracker/bin/provider.dll', 'fixture, never executed');
  await write('plugins/tracker/build/CMakeCache.txt', 'must not copy absolute build paths');
  await write('.git/config', 'must not copy Git state');
  await write('node_modules/.pnpm/three@1.0.0/node_modules/three/build/three.module.js', 'published entry');
  await write('node_modules/.pnpm/three@1.0.0/node_modules/three/package.json', { name: 'three', module: './build/three.module.js' });
  await write('xrb-plugins.json', { disabled: [], settings: { tracker: { quality: 4 } } });
  await write('projects/unsorted/sample/app.json', { name: 'Sample', kind: 'app', entry: 'dist' });
  await write('projects/unsorted/sample/dist/index.html', 'built app');
  return { base, source, core, root, sourceUserRoot, write, options: { source, core, root, sourceUserRoot } };
}

test('snapshot copies plugins, native output, settings and projects without Git/build caches or hard links', async t => {
  const f = await fixture(t), stamp = await devPluginStamp(f.source);
  const counts: number[] = [], phases: number[] = [];
  const snapshot = await prepareDevSnapshot({ ...f.options, progress: files => counts.push(files), phase: at => phases.push(at) });
  assert.notEqual(snapshot.root, f.root);
  assert.equal(readSnapshotSelection(f.root)?.current, path.basename(snapshot.root));
  await assert.rejects(fs.access(f.root), { code: 'ENOENT' });
  assert.deepEqual(phases, [1, 2], 'the workspace (with its quick check) and prepared runtimes are real preparation phases');
  // One call per copied file, counting up: the preparing page shows the latest.
  assert.ok(counts.length >= 3);
  assert.deepEqual(counts, counts.map((_, index) => index + 1));
  assert.equal(await fs.readFile(path.join(snapshot.workspace, 'plugins/tracker/bin/provider.dll'), 'utf8'), 'fixture, never executed');
  assert.equal(await fs.readFile(path.join(snapshot.workspace, 'projects/unsorted/sample/dist/index.html'), 'utf8'), 'built app');
  await assert.rejects(fs.access(path.join(snapshot.workspace, '.git')));
  await assert.rejects(fs.access(path.join(snapshot.workspace, 'plugins/tracker/build')));
  assert.equal(await fs.readFile(path.join(snapshot.workspace, 'node_modules/.pnpm/three@1.0.0/node_modules/three/build/three.module.js'), 'utf8'), 'published entry', 'an installed package keeps its published build folder');
  await fs.writeFile(path.join(snapshot.workspace, 'xrb-plugins.json'), 'development settings');
  assert.match(await fs.readFile(path.join(f.source, 'xrb-plugins.json'), 'utf8'), /quality/);
  assert.equal((await fs.stat(path.join(snapshot.workspace, 'plugins/tracker/bin/provider.dll'))).nlink, 1);
  assert.equal(await devPluginStamp(f.source), stamp);
});

test('snapshot omits process locks and partial setup state but keeps authored dependency lockfiles', async t => {
  const f = await fixture(t);
  for (const name of ['xrb-plugins.json.lock', 'xrb-panel.json.lock', 'plugins/tracker/setup.lock', 'plugins/tracker/data.tmp', 'plugins/tracker/runtime.preparing-123/partial.bin', 'plugins/tracker/runtime.importing-123/partial.bin']) await f.write(name, 'in progress');
  await f.write('yarn.lock', 'authored dependency pin');
  const snapshot = await prepareDevSnapshot(f.options);
  for (const name of ['xrb-plugins.json.lock', 'xrb-panel.json.lock', 'plugins/tracker/setup.lock', 'plugins/tracker/data.tmp', 'plugins/tracker/runtime.preparing-123', 'plugins/tracker/runtime.importing-123'])
    await assert.rejects(fs.access(path.join(snapshot.workspace, name)), { code: 'ENOENT' });
  assert.equal(await fs.readFile(path.join(snapshot.workspace, 'yarn.lock'), 'utf8'), 'authored dependency pin');
  assert.equal(await fs.readFile(path.join(f.source, 'plugins/tracker/setup.lock'), 'utf8'), 'in progress', 'source lock is never removed');
});

test('snapshot skips signing before reads, including aliases, and refresh preserves only old dev identities', async t => {
  const f = await fixture(t), signing = 'config/plugins/platform-neutral/signing';
  await f.write(`${signing}/com.example.app/secret.json`, { password: 'synthetic-only-password', location: f.source });
  await f.write(`${signing}/com.example.app/android.keystore`, 'synthetic-only-key');
  await f.write(`${signing}/.com.example.app.preparing-crashed/sentinel.bin`, 'synthetic-only-generation');
  await f.write('config/plugins/platform-neutral/tools/android-user/debug.keystore', 'synthetic-legacy-key');
  await f.write('legacy/secret.json', 'synthetic-legacy-secret');
  await f.write('projects/unsorted/sample/signing/art.js', 'ordinary authored asset');
  await fs.symlink(path.join(f.source, signing), path.join(f.source, 'alias-to-private-signing'), 'junction');
  const originalRead = fs.readFile.bind(fs);
  // Metadata enumeration is allowed for device/file-id isolation; signing contents must stay unopened.
  for (const method of ['readFile', 'copyFile', 'open'] as const) {
    const original = fs[method].bind(fs) as (...args: any[]) => any;
    t.mock.method(fs, method, (...args: any[]) => {
      assert.ok(!String(args[0]).replaceAll('\\', '/').includes('/config/plugins/platform-neutral/signing'), `must skip private ${method}`);
      return original(...args);
    });
  }
  const first = await prepareDevSnapshot(f.options);
  await assert.rejects(fs.access(path.join(first.workspace, signing)));
  await assert.rejects(fs.access(path.join(first.workspace, 'alias-to-private-signing')));
  await assert.rejects(fs.access(path.join(first.workspace, 'config/plugins/platform-neutral/tools/android-user/debug.keystore')));
  await assert.rejects(fs.access(path.join(first.workspace, 'legacy/secret.json')));
  assert.equal(await originalRead(path.join(first.workspace, 'projects/unsorted/sample/signing/art.js'), 'utf8'), 'ordinary authored asset');
  const devKey = path.join(first.workspace, signing, 'com.example.dev/secret.json');
  await fs.mkdir(path.dirname(devKey), { recursive: true }); await fs.writeFile(devKey, 'dev-only-identity');
  await prepareDevSnapshot(f.options);
  assert.equal(await originalRead(devKey, 'utf8'), 'dev-only-identity');
  const refreshed = await prepareDevSnapshot({ ...f.options, refresh: true });
  await assert.rejects(fs.access(path.join(refreshed.workspace, signing)));
  assert.equal(await originalRead(path.join(refreshed.backup!, 'workspace', signing, 'com.example.dev/secret.json'), 'utf8'), 'dev-only-identity');
});

test('real source and dev store never enter snapshots or delivery', async t => {
  const f = await fixture(t), identityHome = path.join(f.base, 'identity-home'), store = path.join(identityHome, 'keys', 'dev', 'v1');
  // Synthetic canaries only: a source that is itself a home with a store, and the separately captured identity home.
  await f.write('keys/dev/v1/entries/a1/secret.json', 'synthetic-source-store-secret');
  await f.write('keys/release/notes.txt', 'ordinary keys sibling');
  await fs.mkdir(path.join(store, 'entries', 'b2'), { recursive: true });
  await fs.writeFile(path.join(store, 'entries', 'b2', 'android.keystore'), 'synthetic-dev-key');
  await fs.writeFile(path.join(store, 'store.json'), '{}');
  await fs.symlink(store, path.join(f.source, 'alias-to-dev-store'), 'junction');
  for (const method of ['readFile', 'copyFile', 'open'] as const) {
    const original = fs[method].bind(fs) as (...args: any[]) => any;
    t.mock.method(fs, method, (...args: any[]) => {
      assert.ok(!/\/keys\/dev(?:\/|$)/i.test(String(args[0]).replaceAll('\\', '/')), `must not ${method} development identity storage`);
      return original(...args);
    });
  }
  const options = { ...f.options, identityHome };
  const snapshot = await prepareDevSnapshot(options);
  await assert.rejects(fs.access(path.join(snapshot.workspace, 'keys/dev')));
  await assert.rejects(fs.access(path.join(snapshot.workspace, 'alias-to-dev-store')));
  assert.equal(await fs.readFile(path.join(snapshot.workspace, 'keys/release/notes.txt'), 'utf8'), 'ordinary keys sibling');
  t.mock.restoreAll();
  // A hardlink alias of a store identity under an ordinary source name is refused, not copied.
  await fs.link(path.join(store, 'entries', 'b2', 'android.keystore'), path.join(f.source, 'projects', 'unsorted', 'sample', 'dist', 'innocent.bin'));
  await assert.rejects(prepareDevSnapshot({ ...options, refresh: true }), /aliases private signing material/);
  // The snapshot cannot be placed in the store, and delivery classification excludes the whole namespace only.
  await assert.rejects(prepareDevSnapshot({ ...options, root: path.join(identityHome, 'keys', 'dev', 'sandbox') }), /development identity store/);
  assert.equal(privateSigningPath('home/keys/dev'), true);
  assert.equal(privateSigningPath('home\\keys\\dev\\v1\\index.json'), true);
  assert.equal(privateSigningPath('home/keys/release/a.txt'), false);
  assert.equal(privateSigningPath('home/keys/developer/a.txt'), false);
});

test('snapshot retains independent copies of authored shared dependency files', async t => {
  const f = await fixture(t);
  await f.write('projects/unsorted/sample/libraries/shared/package.json', { name: 'synthetic-library' });
  await fs.link(path.join(f.source, 'projects/unsorted/sample/libraries/shared/package.json'), path.join(f.source, 'shared-metadata.json'));
  const snapshot = await prepareDevSnapshot(f.options);
  assert.equal((await fs.stat(path.join(snapshot.workspace, 'shared-metadata.json'))).nlink, 1);
  assert.equal(JSON.parse(await fs.readFile(path.join(snapshot.workspace, 'shared-metadata.json'), 'utf8')).name, 'synthetic-library');
});

test('relaunch reuses unchanged plugin files and settings without copying', async t => {
  const f = await fixture(t), lines: string[] = [];
  const first = await prepareDevSnapshot(f.options), binary = path.join(first.workspace, 'plugins/tracker/bin/provider.dll');
  await fs.writeFile(path.join(first.workspace, 'xrb-plugins.json'), 'local edit');
  const before = await fs.stat(binary);
  const reuse = await prepareDevSnapshot({ ...f.options, log: line => lines.push(line) });
  assert.equal(reuse.reused, true); assert.equal(reuse.stale, false);
  assert.equal(reuse.root, first.root);
  assert.ok(lines.some(line => /plugin code unchanged/.test(line)));
  const after = await fs.stat(binary);
  assert.equal(after.ino, before.ino); assert.equal(after.mtimeMs, before.mtimeMs);
  assert.equal(await fs.readFile(path.join(first.workspace, 'xrb-plugins.json'), 'utf8'), 'local edit');
});

test('relaunch adopts changed, added and deleted source plugin code while keeping development settings', async t => {
  const f = await fixture(t);
  const first = await prepareDevSnapshot(f.options);
  await fs.writeFile(path.join(first.workspace, 'xrb-plugins.json'), 'local edit');
  await fs.writeFile(path.join(first.workspace, 'projects/unsorted/sample/app.json'), 'project edit');
  await f.write('plugins/tracker/bin/provider.dll', 'changed binary');
  await f.write('plugins/tracker/new.txt', 'new source');
  await f.write('plugins/second/xrb-plugin.json', { title: 'Second', type: 'input', version: '0.1.0' });
  let lines: string[] = [];
  let reuse = await prepareDevSnapshot({ ...f.options, log: line => lines.push(line) });
  assert.equal(reuse.reused, true); assert.equal(reuse.stale, false);
  assert.ok(lines.some(line => /copying the current plugins/.test(line)));
  assert.ok(!lines.some(line => /WARNING/.test(line)), 'adopted plugin code is not a stale-snapshot warning');
  assert.equal(await fs.readFile(path.join(reuse.workspace, 'plugins/tracker/bin/provider.dll'), 'utf8'), 'changed binary');
  assert.equal(await fs.readFile(path.join(reuse.workspace, 'plugins/tracker/new.txt'), 'utf8'), 'new source');
  await fs.access(path.join(reuse.workspace, 'plugins/second/xrb-plugin.json'));
  assert.equal(await fs.readFile(path.join(reuse.workspace, 'xrb-plugins.json'), 'utf8'), 'local edit');
  assert.equal(await fs.readFile(path.join(reuse.workspace, 'projects/unsorted/sample/app.json'), 'utf8'), 'project edit');
  const leftovers = (await fs.readdir(path.dirname(f.root))).filter(name => name.startsWith(`${path.basename(f.root)}.plugins-`));
  assert.deepEqual(leftovers, [], 'no staging or retired plugin folders remain');

  await fs.rm(path.join(f.source, 'plugins/second'), { recursive: true });
  reuse = await prepareDevSnapshot(f.options);
  await assert.rejects(fs.access(path.join(reuse.workspace, 'plugins/second')), { code: 'ENOENT' });
  lines = [];
  await prepareDevSnapshot({ ...f.options, log: line => lines.push(line) });
  assert.ok(lines.some(line => /plugin code unchanged/.test(line)), 'adopted code is recorded, so the next launch copies nothing');
});

test('changed source plugin preferences warn and keep development preferences until refresh', async t => {
  const f = await fixture(t), lines: string[] = [];
  const first = await prepareDevSnapshot(f.options);
  await fs.writeFile(path.join(first.workspace, 'xrb-plugins.json'), 'local edit');
  await f.write('xrb-plugins.json', { disabled: ['tracker'], settings: {} });
  const reuse = await prepareDevSnapshot({ ...f.options, log: line => lines.push(line) });
  assert.equal(reuse.stale, true);
  assert.ok(lines.some(line => /WARNING.*xrb-plugins\.json.*--refresh/.test(line)));
  assert.equal(await fs.readFile(path.join(reuse.workspace, 'xrb-plugins.json'), 'utf8'), 'local edit');
});

test('a snapshot made before plugin code tracking adopts current plugin code on its next launch', async t => {
  const f = await fixture(t);
  const first = await prepareDevSnapshot(f.options), receiptFile = path.join(first.root, 'snapshot.json');
  const { pluginCode: _code, pluginSettings: _settings, ...legacy } = JSON.parse(await fs.readFile(receiptFile, 'utf8'));
  await fs.writeFile(receiptFile, JSON.stringify(legacy));
  await fs.writeFile(path.join(first.workspace, 'plugins/tracker/bin/provider.dll'), 'old plugin code');
  const lines: string[] = [];
  const reuse = await prepareDevSnapshot({ ...f.options, log: line => lines.push(line) });
  assert.equal(reuse.stale, false);
  assert.equal(await fs.readFile(path.join(reuse.workspace, 'plugins/tracker/bin/provider.dll'), 'utf8'), 'fixture, never executed');
  assert.ok(!lines.some(line => /WARNING/.test(line)));
});

test('refresh succeeds even when the previous generation cannot be renamed', async t => {
  const f = await fixture(t), first = await prepareDevSnapshot(f.options);
  await fs.writeFile(path.join(first.workspace, 'xrb-plugins.json'), 'recoverable edit');
  await f.write('plugins/tracker/revision.txt', 'new revision');
  const runtime = path.join(f.sourceUserRoot, 'plugins', 'tracker', 'v1');
  await fs.mkdir(runtime, { recursive: true }); await fs.writeFile(path.join(runtime, 'data.bin'), 'prepared runtime');
  const rename = fs.rename.bind(fs);
  t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (from === first.root || to === first.root) throw Object.assign(new Error('held generation'), { code: 'EPERM' });
    // Reject any attempt to rename a whole snapshot, including the candidate.
    assert.ok(!(await fs.lstat(from)).isDirectory(), `unexpected directory rename: ${from}`);
    return rename(from, to);
  });
  const before = await fs.stat(first.root);
  const refreshed = await prepareDevSnapshot({ ...f.options, refresh: true, invocation: 'refresh' });
  assert.equal(refreshed.backup, first.root);
  assert.notEqual(refreshed.root, first.root);
  assert.equal((await fs.stat(first.root)).ino, before.ino);
  assert.deepEqual(readSnapshotSelection(f.root), { version: 1, current: path.basename(refreshed.root), backup: { name: path.basename(first.root), invocation: 'refresh' } });
  assert.equal(await fs.readFile(path.join(refreshed.backup!, 'workspace/xrb-plugins.json'), 'utf8'), 'recoverable edit');
  assert.equal(await fs.readFile(path.join(refreshed.workspace, 'plugins/tracker/revision.txt'), 'utf8'), 'new revision');
  assert.equal(await fs.readFile(path.join(refreshed.home, '.xrbuild/plugins/tracker/v1/data.bin'), 'utf8'), 'prepared runtime');
  assert.match(await fs.readFile(path.join(refreshed.workspace, 'xrb-plugins.json'), 'utf8'), /quality/);
});

test('legacy layout is adopted in place and becomes the refresh backup without copying again', async t => {
  const f = await fixture(t), workspace = path.join(f.root, 'workspace'), home = path.join(f.root, 'home');
  const code = await devPluginStamp(f.source, 'code'), settings = await devPluginStamp(f.source, 'settings');
  const backup = { name: 'snapshot.backup-1-0000aaaa', invocation: 'legacy' };
  await fs.mkdir(workspace, { recursive: true }); await fs.mkdir(home);
  await fs.writeFile(path.join(workspace, 'local.txt'), 'legacy development edit');
  await fs.writeFile(path.join(f.root, 'snapshot.json'), JSON.stringify({ version: 1, source: await fs.realpath(f.source), sourceUserRoot: await fs.realpath(f.sourceUserRoot), signingFileIsolation: 1, packageMetadata: 1, embeddedProjects: 1, pluginCode: code, pluginSettings: settings, backup }));
  const copies: number[] = [];
  const reused = await prepareDevSnapshot({ ...f.options, progress: n => copies.push(n) });
  assert.equal(reused.root, f.root); assert.equal(reused.reused, true); assert.deepEqual(copies, []);
  assert.equal(await fs.readFile(path.join(reused.workspace, 'local.txt'), 'utf8'), 'legacy development edit');
  assert.deepEqual(readSnapshotSelection(f.root), { version: 1, current: path.basename(f.root), backup });
  const refreshed = await prepareDevSnapshot({ ...f.options, refresh: true });
  assert.equal(refreshed.backup, f.root);
  assert.equal(await fs.readFile(path.join(workspace, 'local.txt'), 'utf8'), 'legacy development edit');
  assert.notEqual(refreshed.root, f.root);
});

for (const mode of ['copy', 'runtime', 'publication'] as const) test(`failed ${mode} leaves selection and recovery metadata unchanged`, async t => {
  const f = await fixture(t), pointer = f.root + CURRENT_SUFFIX;
  if (mode === 'runtime') {
    await assert.rejects(prepareDevSnapshot({ ...f.options, prepareRuntime: async candidate => {
      assert.equal(readSnapshotSelection(f.root), null);
      assert.equal(await fs.readFile(path.join(candidate.workspace, 'projects/unsorted/sample/dist/index.html'), 'utf8'), 'built app');
      throw Error('runtime refused');
    } }), /runtime refused/);
    assert.equal(readSnapshotSelection(f.root), null, 'failed first launch has no current generation');
  }
  await prepareDevSnapshot(f.options);
  const current = await prepareDevSnapshot({ ...f.options, refresh: true, invocation: 'previous refresh' });
  const before = await fs.readFile(pointer);
  let candidate: string | undefined;
  const rename = fs.rename.bind(fs);
  if (mode === 'publication') t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (to === pointer) throw Object.assign(new Error('pointer denied'), { code: 'EPERM' });
    return rename(from, to);
  });
  await assert.rejects(prepareDevSnapshot({ ...f.options, refresh: true,
    progress() { if (mode === 'copy') throw Error('copy failed'); },
    prepareRuntime: async snapshot => {
      candidate = snapshot.root;
      assert.deepEqual(await fs.readFile(pointer), before);
      await fs.writeFile(path.join(snapshot.workspace, 'prepared.txt'), 'final path');
      if (mode === 'runtime') throw Error('runtime refused');
    },
  }), /copy failed|runtime refused|pointer denied/);
  assert.deepEqual(await fs.readFile(pointer), before);
  if (candidate) await assert.rejects(fs.access(candidate), { code: 'ENOENT' });
  assert.equal((await prepareDevSnapshot(f.options)).root, current.root);
});

test('overlap, foreign snapshots, external links and cycles refuse without replacing existing state', async t => {
  const f = await fixture(t);
  for (const root of [f.source, path.join(f.source, 'nested'), f.base, f.core, f.sourceUserRoot])
    await assert.rejects(prepareDevSnapshot({ ...f.options, root }), /overlap/);
  const first = await prepareDevSnapshot(f.options);
  await assert.rejects(prepareDevSnapshot({ ...f.options, source: f.core }), /another source/);
  const outside = path.join(f.base, 'outside'); await fs.mkdir(outside);
  await fs.symlink(outside, path.join(f.source, 'escape'), 'junction');
  await assert.rejects(prepareDevSnapshot({ ...f.options, refresh: true }), /outside its source/);
  await fs.unlink(path.join(f.source, 'escape'));
  await fs.symlink(f.source, path.join(f.source, 'cycle'), 'junction');
  await assert.rejects(prepareDevSnapshot({ ...f.options, refresh: true }), /cyclic/);
  assert.match(await fs.readFile(path.join(first.workspace, 'xrb-plugins.json'), 'utf8'), /quality/);
});

test('package-manager links inside source are materialized as independent copies', async t => {
  const f = await fixture(t);
  await f.write('node_modules/.pnpm/dependency/index.js', 'export const value = 1;');
  await fs.symlink(path.join(f.source, 'node_modules/.pnpm/dependency'), path.join(f.source, 'node_modules/dependency'), 'junction');
  const gone = path.join(f.source, 'node_modules/gone'); await fs.mkdir(gone);
  await fs.symlink(gone, path.join(f.source, 'node_modules/dangling'), 'junction'); await fs.rmdir(gone);
  const lines: string[] = [];
  const snapshot = await prepareDevSnapshot({ ...f.options, log: line => lines.push(line) }), copy = path.join(snapshot.workspace, 'node_modules/dependency');
  assert.ok(lines.some(line => /omitted dangling package-manager link/.test(line)));
  await assert.rejects(fs.access(path.join(snapshot.workspace, 'node_modules/dangling')));
  assert.equal((await fs.lstat(copy)).isSymbolicLink(), false);
  await fs.writeFile(path.join(copy, 'index.js'), 'local');
  assert.equal(await fs.readFile(path.join(f.source, 'node_modules/.pnpm/dependency/index.js'), 'utf8'), 'export const value = 1;');
});

test('a materialized pnpm package keeps its virtual-store dependencies resolvable beside it', async t => {
  const f = await fixture(t);
  const store = path.join(f.source, 'node_modules/.pnpm');
  await f.write('node_modules/.pnpm/zip@1.0.0/node_modules/zip/index.js', "module.exports = require('pend');");
  await f.write('node_modules/.pnpm/pend@1.0.0/node_modules/pend/index.js', 'module.exports = 42;');
  await fs.symlink(path.join(store, 'pend@1.0.0/node_modules/pend'), path.join(store, 'zip@1.0.0/node_modules/pend'), 'junction');
  await fs.mkdir(path.join(f.source, 'plugins/station/node_modules'), { recursive: true });
  await fs.symlink(path.join(store, 'zip@1.0.0/node_modules/zip'), path.join(f.source, 'plugins/station/node_modules/zip'), 'junction');
  const snapshot = await prepareDevSnapshot(f.options), modules = path.join(snapshot.workspace, 'plugins/station/node_modules');
  assert.equal((await fs.lstat(path.join(modules, 'zip/node_modules/pend'))).isSymbolicLink(), false);
  const run = spawnSync(process.execPath, ['-e', `console.log(require(${JSON.stringify(path.join(modules, 'zip'))}))`], { encoding: 'utf8', windowsHide: true });
  assert.equal(run.stdout.trim(), '42', run.stderr);
});

test('validated native build and installed mesh runtime are rebound only in copies, with content checks retained', async t => {
  const f = await fixture(t), plugin = path.join(f.source, 'plugins/surface');
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', args: [], settingsVersion: 1, settings: [], capabilities: MESH_CAPABILITIES,
    runtime: { id: 'surface-runtime', generation: 'g1' } });
  await f.write('plugins/surface/xrb-plugin.json', { title: 'Surface', type: 'post-processing', version: '0.1.0', handMesh: declaration });
  const runtime = path.join(f.sourceUserRoot, 'plugins/surface-runtime/g1'); await fs.mkdir(runtime, { recursive: true });
  await fs.writeFile(path.join(runtime, 'worker.exe'), 'fixture-not-executed');
  const companion = path.join(path.dirname(runtime), 'gpu-g2'); await fs.mkdir(companion);
  await fs.writeFile(path.join(companion, 'installation.json'), '{"status":"complete"}');
  for (const name of ['build', '.downloads']) {
    await fs.mkdir(path.join(path.dirname(runtime), name));
    await fs.writeFile(path.join(path.dirname(runtime), name, 'cache.txt'), 'do not copy absolute build/download caches');
  }
  const owner = { owner: 'workspace:surface', sourceRoot: plugin, declaration };
  const receipt = JSON.stringify(await meshRuntimeReceipt(owner, runtime));
  await fs.writeFile(path.join(runtime, MESH_RUNTIME_RECEIPT), receipt);
  const sourceNative = await nativeArtifacts(f.core, f.source, path.join(f.source, 'plugins/tracker'), 'workspace');
  await writeNativeReceipt(f.core, f.source, path.join(f.source, 'plugins/tracker'), sourceNative.nativeStateRoot, 'complete');
  const snapshot = await prepareDevSnapshot(f.options), catalog = await resolvePluginCatalog(snapshot.workspace, f.core, true);
  const tracker = catalog.plugins.find(p => p.id === 'tracker')!;
  assert.equal(tracker.nativeRebuilt, true); assert.equal(tracker.nativeProblem, null);
  const userRoot = path.join(snapshot.home, '.xrbuild'), registry = await handMeshRegistry(catalog, { userRoot });
  assert.equal(await fs.readFile(path.join(userRoot, 'plugins/surface-runtime/gpu-g2/installation.json'), 'utf8'), '{"status":"complete"}');
  for (const name of ['build', '.downloads']) await assert.rejects(fs.access(path.join(userRoot, 'plugins/surface-runtime', name)));
  assert.equal(registry.plugins[0].available, true);
  await registry.plugins[0].launch!();
  assert.equal(await fs.readFile(path.join(runtime, MESH_RUNTIME_RECEIPT), 'utf8'), receipt);
  await fs.writeFile(path.join(userRoot, 'plugins/surface-runtime/g1/worker.exe'), 'changed');
  await assert.rejects(resolveMeshRuntime({ ...owner, sourceRoot: path.join(snapshot.workspace, 'plugins/surface') }, { userRoot, verify: true }), /changed/);
});

test('a native build from an incompatible core is left out of the snapshot as not built, with a warning', async t => {
  const f = await fixture(t), other = path.join(f.base, 'other-core'), sdk = (core: string, text: string) => fs.mkdir(path.join(core, 'native/plugin-sdk/include'), { recursive: true })
    .then(() => fs.writeFile(path.join(core, 'native/plugin-sdk/include/xrb_plugin.h'), text));
  await sdk(f.core, 'new sdk'); await sdk(other, 'old sdk');
  const tracker = path.join(f.source, 'plugins/tracker'), sourceNative = await nativeArtifacts(other, f.source, tracker, 'workspace');
  await writeNativeReceipt(other, f.source, tracker, sourceNative.nativeStateRoot, 'complete');
  const lines: string[] = [], snapshot = await prepareDevSnapshot({ ...f.options, log: (line: string) => lines.push(line) });
  assert.ok(lines.some(line => /WARNING: tracker needs a native build in the panel \(native build is incomplete, failed or belongs to another source\)/.test(line)), lines.join('\n'));
  await assert.rejects(fs.access(path.join(snapshot.workspace, 'plugins/tracker/bin')), 'the incompatible binaries are not copied as built');
  assert.equal(await fs.readFile(path.join(tracker, 'bin/provider.dll'), 'utf8'), 'fixture, never executed', 'the source is untouched');
});

test('adopted plugin code carries its source native build and drops build state of the replaced code', async t => {
  const f = await fixture(t), tracker = path.join(f.source, 'plugins/tracker');
  const snapshot = await prepareDevSnapshot(f.options), copied = path.join(snapshot.workspace, 'plugins/tracker');
  // A build made inside the snapshot for the old code.
  const old = await nativeArtifacts(f.core, snapshot.workspace, copied, 'workspace');
  await writeNativeReceipt(f.core, snapshot.workspace, copied, old.nativeStateRoot, 'complete');
  assert.equal((await nativeArtifacts(f.core, snapshot.workspace, copied, 'workspace')).nativeRebuilt, true);
  // The source then builds new code.
  await f.write('plugins/tracker/bin/provider.dll', 'new build');
  const built = await nativeArtifacts(f.core, f.source, tracker, 'workspace');
  await writeNativeReceipt(f.core, f.source, tracker, built.nativeStateRoot, 'complete');
  await prepareDevSnapshot(f.options);
  const adopted = await nativeArtifacts(f.core, snapshot.workspace, copied, 'workspace');
  assert.equal(adopted.nativeRebuilt, true); assert.equal(adopted.nativeProblem, null);
  assert.equal(await fs.readFile(path.join(copied, 'bin/provider.dll'), 'utf8'), 'new build');
  // New code without a source build leaves no build state claiming the replaced binaries.
  await fs.rm(built.nativeStateRoot, { recursive: true });
  await f.write('plugins/tracker/bin/provider.dll', 'unbuilt change');
  await prepareDevSnapshot(f.options);
  assert.equal((await nativeArtifacts(f.core, snapshot.workspace, copied, 'workspace')).nativeRebuilt, false);
});

test('isolated child environment redirects plugin home/runtime state and ignores ambient core/project selection', async t => {
  const f = await fixture(t), snapshot = await prepareDevSnapshot(f.options);
  const env = devSnapshotEnv(snapshot, { XRB_HOME: f.source, XRB_PROJECTS_HOME: f.source, XRB_CORE: f.source, LOCALAPPDATA: f.source });
  assert.equal(env.XRB_HOME, snapshot.workspace); assert.equal(env.XRB_PROJECTS_HOME, snapshot.workspace);
  assert.equal(path.resolve(env.XRB_CORE!), path.resolve(import.meta.dirname, '../../..'));
  assert.equal(env.XRB_PLUGIN_API, path.join(env.XRB_CORE!, 'packages/plugin-api/index.ts'));
  assert.equal(env.LOCALAPPDATA, path.join(snapshot.home, 'AppData/Local'));
  const child = spawnSync(process.execPath, ['-e', 'console.log(require("os").homedir())'], { env, encoding: 'utf8', windowsHide: true });
  assert.equal(child.status, 0); assert.equal(child.stdout.trim(), snapshot.home);
});

test('exclusive launch lease refuses refresh/concurrent launch until released', async t => {
  const f = await fixture(t), snapshot = await prepareDevSnapshot(f.options), unlock = await lockDevSnapshot(f.root);
  await assert.rejects(lockDevSnapshot(f.root), /in use/);
  await assert.rejects(prepareDevSnapshot({ ...f.options, root: snapshot.root }), /stable snapshot storage/);
  await unlock();
  const again = await lockDevSnapshot(f.root); await again();
});

test('snapshot Update is refused before plugin services/Git; another panel remains reachable', async t => {
  const f = await fixture(t), snapshot = await prepareDevSnapshot(f.options);
  const own = createServer({ repo: f.core, workspace: snapshot.workspace, port: await freePort(), devSnapshot: true });
  const other = createServer({ repo: f.core, workspace: f.source, port: await freePort() });
  onTeardown(t, async () => { await own.close(); await other.close(); });
  for (const panel of [own, other]) await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  own.panel.synchronizePluginServices = async () => { throw Error('Must not reach services'); };
  const response = await fetch(own.url + 'api/update', { method: 'POST', headers: { origin: new URL(own.url).origin, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(response.status, 409); assert.match(await response.text(), /disabled.*--refresh/);
  // Nothing offers Update in a snapshot: availability reads as none, without asking Git or plugin services.
  assert.deepEqual(await (await fetch(own.url + 'api/update/available')).json(), { available: false, devSnapshot: true });
  assert.equal((await fetch(other.url + 'api/ping')).status, 200);
  assert.equal(own.panel.jobs.active().length, 0);
  const child = spawn(process.execPath, [path.join(REPO, 'tools/dev-panel/dev-panel.mjs'), `--from=${f.source}`, `--workspace=${f.root}`, '--refresh'],
    { env: { ...process.env, XRB_PANEL_PORT: String(other.port) }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', data => { output += data; }); child.stderr.on('data', data => { output += data; });
  const code = await new Promise(resolve => child.once('exit', resolve));
  assert.equal(code, 1); assert.match(output, /occupied.*No panel was stopped/);
  assert.equal((await fetch(other.url + 'api/ping')).status, 200);
  assert.equal((await fs.readdir(f.base)).some(name => name.includes('.backup-')), false);
});

test('saved absolute workspace/runtime paths are rebased only in the copied state', async t => {
  const f = await fixture(t);
  await f.write('config/plugins/tracker/preferences.json', { output: path.join(f.source, 'projects/output'), model: path.join(f.sourceUserRoot, 'plugins/surface/model.bin'), external: 'not a path' });
  const source = await fs.readFile(path.join(f.source, 'config/plugins/tracker/preferences.json'), 'utf8');
  const snapshot = await prepareDevSnapshot(f.options);
  const copied = JSON.parse(await fs.readFile(path.join(snapshot.workspace, 'config/plugins/tracker/preferences.json'), 'utf8'));
  assert.equal(copied.output, path.join(snapshot.workspace, 'projects/output'));
  assert.equal(copied.model, path.join(snapshot.home, '.xrbuild/plugins/surface/model.bin'));
  assert.equal(copied.external, 'not a path');
  assert.equal(await fs.readFile(path.join(f.source, 'config/plugins/tracker/preferences.json'), 'utf8'), source);
});

test('snapshot storage cannot write into the separate source core checkout', async t => {
  const f = await fixture(t), sourceCore = path.join(f.base, 'live-core'), source = path.join(sourceCore, '.xrbuild');
  await fs.mkdir(path.join(sourceCore, '.git'), { recursive: true }); await fs.mkdir(source);
  await assert.rejects(prepareDevSnapshot({ ...f.options, source, root: path.join(sourceCore, 'preview') }), /source core checkout/);
  await assert.rejects(fs.access(path.join(sourceCore, 'preview')));
});

test('pnpm metadata and inherited cache overrides cannot target the live workspace after copying or reuse', async t => {
  const f = await fixture(t);
  const raw = `virtualStoreDir: ${JSON.stringify(path.join(f.source, 'node_modules/.pnpm'))}\nstoreDir: ${JSON.stringify(path.join(f.source, 'store/v3'))}\nlayoutVersion: 5\n`;
  await f.write('node_modules/.modules.yaml', raw);
  const snapshot = await prepareDevSnapshot(f.options), metadata = path.join(snapshot.workspace, 'node_modules/.modules.yaml');
  const copied = await fs.readFile(metadata, 'utf8');
  assert.ok(copied.includes(JSON.stringify(path.join(snapshot.workspace, 'node_modules/.pnpm'))));
  assert.ok(copied.includes(JSON.stringify(path.join(snapshot.home, '.pnpm-store/v3'))));
  assert.equal(await fs.readFile(path.join(f.source, 'node_modules/.modules.yaml'), 'utf8'), raw);
  const receiptFile = path.join(snapshot.root, 'snapshot.json'), receipt = JSON.parse(await fs.readFile(receiptFile, 'utf8'));
  delete receipt.packageMetadata; await fs.writeFile(receiptFile, JSON.stringify(receipt)); await fs.writeFile(metadata, raw);
  const reuse = await prepareDevSnapshot(f.options);
  assert.equal(reuse.reused, true); assert.equal(await fs.readFile(metadata, 'utf8'), copied);
  const env = devSnapshotEnv(snapshot, { NPM_CONFIG_STORE_DIR: f.source, npm_config_cache: f.source, NPM_CONFIG_VIRTUAL_STORE_DIR: f.source });
  assert.equal(env.NPM_CONFIG_STORE_DIR, undefined); assert.equal(env.NPM_CONFIG_VIRTUAL_STORE_DIR, undefined);
  assert.equal(env.npm_config_store_dir, path.join(snapshot.home, '.pnpm-store'));
  assert.equal(env.COREPACK_HOME, path.join(snapshot.home, '.cache/corepack'));
});

test('the default snapshot group is under the home, separate from each checkout', async (t: TestContext) => {
  const home = await temporaryDirectory(t, { prefix: 'xrb-dev-home' });
  const first = defaultDevSnapshotRoot(path.join(home, 'a', 'xrbuild'), home), second = defaultDevSnapshotRoot(path.join(home, 'b', 'xrbuild'), home);
  assert.equal(path.dirname(first), path.join(home, '.xrbuild-dev'));
  assert.match(path.basename(first), /^xrbuild-[0-9a-f]{8}$/);
  assert.notEqual(first, second, 'checkouts with the same folder name get separate snapshots');
  assert.equal(defaultDevSnapshotRoot(path.join(home, 'a', 'xrbuild'), home), first, 'the same checkout reuses its snapshot');
  const checkout = path.join(home, 'repo');
  await fs.mkdir(path.join(checkout, '.artifacts', 'dev-panel'), { recursive: true });
  await fs.writeFile(path.join(checkout, '.git'), 'gitdir: elsewhere\n');
  assert.equal(await containingGitCheckout(path.join(checkout, '.artifacts', 'dev-panel')), checkout, 'a linked worktree counts as Git');
  assert.equal(await containingGitCheckout(path.join(home, '.xrbuild-dev')), await containingGitCheckout(home), 'the supplied home, not the checkout, determines Git containment');
});

test('every prepared runtime generation of the regular user root follows into the snapshot, also on reuse', async t => {
  const f = await fixture(t);
  const generation = path.join(f.sourceUserRoot, 'plugins/tracker-payload/rnd4-v2');
  const prepare = async (inputs: string) => {
    await fs.mkdir(generation, { recursive: true });
    await fs.writeFile(path.join(generation, 'model.onnx'), `model ${inputs}`);
    // Runtime content named like a process lock (Python installs ship empty `.lock` markers) is part of the runtime.
    await fs.mkdir(path.join(generation, 'site-packages'), { recursive: true });
    await fs.writeFile(path.join(generation, 'site-packages/.lock'), '');
    await fs.writeFile(path.join(generation, MESH_RUNTIME_RECEIPT), JSON.stringify({ version: 1, status: 'complete', owner: 'workspace:tracker', id: 'rnd4-payload', source: await fs.realpath(path.join(f.source, 'plugins/tracker')), inputs }));
  };
  await prepare('a'.repeat(64));
  // Not prepared output: a download cache and a generation still being written by another tool.
  await fs.mkdir(path.join(f.sourceUserRoot, 'plugins/tracker-payload/cache'), { recursive: true });
  await fs.writeFile(path.join(f.sourceUserRoot, 'plugins/tracker-payload/cache/part.bin'), 'partial download');
  await fs.mkdir(path.join(f.sourceUserRoot, 'plugins/tracker-payload/rnd4-v3.preparing-1'), { recursive: true });
  // A generation without a receipt is copied as it is: its consumer reports it the same way in both launches.
  await fs.mkdir(path.join(f.sourceUserRoot, 'plugins/other-runtime/gpu-v1'), { recursive: true });
  await fs.writeFile(path.join(f.sourceUserRoot, 'plugins/other-runtime/gpu-v1/runtime.json'), '{}');

  const snapshot = await prepareDevSnapshot(f.options);
  const copied = path.join(snapshot.home, '.xrbuild/plugins/tracker-payload/rnd4-v2');
  const receipt = async () => JSON.parse(await fs.readFile(path.join(copied, MESH_RUNTIME_RECEIPT), 'utf8'));
  assert.equal((await receipt()).source, path.join(snapshot.workspace, 'plugins/tracker'), 'bound to the copied plugin source');
  assert.equal((await receipt()).inputs, 'a'.repeat(64), 'fingerprints stay as prepared');
  assert.equal(await fs.readFile(path.join(copied, 'model.onnx'), 'utf8'), `model ${'a'.repeat(64)}`);
  assert.equal(await fs.readFile(path.join(copied, 'site-packages/.lock'), 'utf8'), '', 'a prepared runtime is copied exactly, lock-named files included');
  assert.ok(await fs.stat(path.join(snapshot.home, '.xrbuild/plugins/other-runtime/gpu-v1/runtime.json')));
  for (const left of ['tracker-payload/cache', 'tracker-payload/rnd4-v3.preparing-1'])
    await assert.rejects(fs.lstat(path.join(snapshot.home, '.xrbuild/plugins', left)), { code: 'ENOENT' }, `${left} stays behind`);
  const original = JSON.parse(await fs.readFile(path.join(generation, MESH_RUNTIME_RECEIPT), 'utf8'));
  assert.equal(original.source, await fs.realpath(path.join(f.source, 'plugins/tracker')), 'the regular user root is never changed');

  // Prepared again in the regular user root: the next ordinary start picks it up, without --refresh.
  await fs.rm(generation, { recursive: true }); await prepare('b'.repeat(64));
  const lines: string[] = [];
  const reused = await prepareDevSnapshot({ ...f.options, log: line => lines.push(line) });
  assert.equal(reused.reused, true);
  assert.equal((await receipt()).inputs, 'b'.repeat(64));
  assert.equal(await fs.readFile(path.join(copied, 'model.onnx'), 'utf8'), `model ${'b'.repeat(64)}`);
  assert.ok(lines.some(line => /Copying prepared runtime tracker-payload\/rnd4-v2/.test(line)));
  // Unchanged generations are not copied again.
  lines.length = 0;
  await prepareDevSnapshot({ ...f.options, log: line => lines.push(line) });
  assert.equal(lines.some(line => /Copying prepared runtime tracker-payload\/rnd4-v2/.test(line)), false);
});
