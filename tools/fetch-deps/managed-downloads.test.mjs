import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { onTeardown, temporaryDirectory } from '../test-runner/temp.mjs';
import { depGroups, syncGroup, syncSources, managedDownloadPaths, HashMismatchError } from './fetch-deps.mjs';
import { PAYLOAD_OWNER, isManagedDownloads, removeRecorded } from './managed-downloads.mjs';

const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe') : 'tar';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

/** A synthetic tar archive of `files` under one top folder (extraction strips it). */
async function tarball(dir, name, files) {
  const top = path.join(dir, 'archives', name, 'top');
  for (const [rel, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(top, rel)), { recursive: true });
    await fs.writeFile(path.join(top, rel), text);
  }
  const file = path.join(dir, 'archives', `${name}.tar`);
  execFileSync(TAR, ['-cf', file, '-C', path.dirname(top), 'top']);
  const bytes = await fs.readFile(file);
  return { bytes, hash: sha(bytes) };
}

/** A workspace with plugins declaring archive sources, and a local fetch stub serving `served` by URL. */
async function workspace(t) {
  const ws = await temporaryDirectory(t, { prefix: 'managed-dl' });
  const served = new Map(), calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async url => { calls.push(url); const bytes = served.get(url); return bytes ? new Response(bytes) : new Response('missing', { status: 404 }); };
  t.after(() => { globalThis.fetch = original; });
  const plugin = async (name, sources, lock) => {
    await fs.mkdir(path.join(ws, 'plugins', name), { recursive: true });
    await fs.writeFile(path.join(ws, 'plugins', name, 'deps.json'), JSON.stringify({ sources }));
    await fs.writeFile(path.join(ws, 'plugins', name, 'deps.lock.json'), JSON.stringify(lock));
  };
  const group = async name => (await depGroups('unused', [], { workspace: ws, plugins: [name] }, {}))[0];
  const sync = async name => { const cleanup = []; const summary = await syncGroup(await group(name), { cleanup }); return { summary, cleanup }; };
  const paths = managedDownloadPaths(ws);
  const blob = hash => path.join(paths.blobs, `${hash}.archive`);
  return { ws, served, calls, plugin, sync, paths, blob };
}

const find = (cleanup, state, reason) => cleanup.find(item => item.state === state && item.reason === reason);
const exists = p => fs.access(p).then(() => true, () => false);
async function nlinks(dir) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true, recursive: true })) if (e.isFile()) out.push((await fs.stat(path.join(e.parentPath ?? e.path, e.name))).nlink);
  return out;
}

test('managed downloads reuse one verified blob without losing pinned payload', async t => {
  const f = await workspace(t);
  const a = await tarball(f.ws, 'a', { 'lib.dll': 'runtime-a', 'sub/data.bin': 'data-a' });
  const b = await tarball(f.ws, 'b', { 'lib.dll': 'runtime-b', 'sub/data.bin': 'data-b' });
  const notTar = Buffer.from('not an archive at all');
  const RT = 'https://example.invalid/rt.tar', SHARED = 'https://example.invalid/shared.tar';
  f.served.set(RT, a.bytes); f.served.set(SHARED, a.bytes);
  await f.plugin('alpha', [{ id: 'rt', kind: 'archive', dest: 'alpha/rt', url: RT }], { 'archive:rt': a.hash });
  // An optional but declared consumer of the same archive is still a reference.
  await f.plugin('beta', [{ id: 'shared', kind: 'archive', dest: 'beta/shared', url: SHARED, optional: true }], { 'archive:shared': a.hash });
  const alphaRt = path.join(f.ws, 'third_party/alpha/rt');

  // One download serves every consumer of one SHA-256, including a repeated fresh fetch of the same payload.
  let r = await f.sync('alpha');
  assert.deepEqual(r.summary, { rt: 'extracted' });
  assert.ok(find(r.cleanup, 'kept', 'downloaded-verified'));
  assert.equal(await fs.readFile(path.join(alphaRt, 'sub/data.bin'), 'utf8'), 'data-a');
  r = await f.sync('beta');
  assert.ok(find(r.cleanup, 'kept', 'reused-verified'));
  await fs.rm(alphaRt, { recursive: true });
  r = await f.sync('alpha');
  assert.deepEqual(r.summary, { rt: 'extracted' });
  assert.deepEqual(f.calls, [RT], 'the same SHA is downloaded once');
  assert.deepEqual(await fs.readdir(f.paths.blobs), [`${a.hash}.archive`]);
  r = await f.sync('alpha');
  assert.deepEqual(r.summary, { rt: 'kept' });
  assert.ok(find(r.cleanup, 'kept', 'current-inventory-matches'));

  // Readback corruption: the stored blob is hashed before reuse, refused and fetched again by this explicit fetch.
  await fs.writeFile(f.blob(a.hash), 'bit rot');
  await fs.rm(alphaRt, { recursive: true });
  r = await f.sync('alpha');
  assert.ok(find(r.cleanup, 'removed', 'blob-corrupt'));
  assert.equal(f.calls.length, 2);
  assert.equal(sha(await fs.readFile(f.blob(a.hash))), a.hash);

  // Stream corruption: the download does not match the new pin; nothing is stored and the payload stays.
  await f.plugin('alpha', [{ id: 'rt', kind: 'archive', dest: 'alpha/rt', url: RT }], { 'archive:rt': b.hash });
  f.served.set(RT, Buffer.concat([b.bytes, Buffer.from('x')]));
  let failure = await syncGroup((await depGroups('unused', [], { workspace: f.ws, plugins: ['alpha'] }, {}))[0]).catch(e => e);
  assert.ok(failure instanceof HashMismatchError, String(failure));
  assert.ok(find(failure.cleanup, 'removed', 'operation-partial'));
  assert.equal(await exists(f.blob(b.hash)), false);
  assert.deepEqual(await fs.readdir(f.paths.partial), []);
  assert.equal(await fs.readFile(path.join(alphaRt, 'lib.dll'), 'utf8'), 'runtime-a');

  // A failed extraction removes only its own staging; the current usable payload is untouched.
  const c = sha(notTar);
  f.served.set(RT, notTar);
  await f.plugin('alpha', [{ id: 'rt', kind: 'archive', dest: 'alpha/rt', url: RT }], { 'archive:rt': c });
  failure = await f.sync('alpha').catch(e => e);
  assert.equal(failure.code, 'EEXTRACT', String(failure));
  assert.ok(find(failure.cleanup, 'removed', 'failed-extraction'));
  assert.ok(find(failure.cleanup, 'kept', 'current-payload-after-failed-extraction'));
  assert.equal(await fs.readFile(path.join(alphaRt, 'lib.dll'), 'utf8'), 'runtime-a');
  assert.deepEqual((await fs.readdir(path.dirname(alphaRt))).sort(), ['rt']);

  // Dependency pin change with a reader in use: the unreferenced failed blob stays while a live lease reads it.
  f.served.set(RT, b.bytes);
  await f.plugin('alpha', [{ id: 'rt', kind: 'archive', dest: 'alpha/rt', url: RT }], { 'archive:rt': b.hash });
  const lease = path.join(f.paths.leases, `${c}.${process.pid}-${'0'.repeat(12)}.lease`);
  await fs.writeFile(lease, '{}');
  const exited = spawnSync(process.execPath, ['-e', '']).pid;
  const stale = path.join(f.paths.leases, `${c}.${exited}-${'1'.repeat(12)}.lease`);
  await fs.writeFile(stale, '{}');
  r = await f.sync('alpha');
  assert.deepEqual(r.summary, { rt: 'extracted' });
  assert.equal(await fs.readFile(path.join(alphaRt, 'lib.dll'), 'utf8'), 'runtime-b');
  assert.ok(find(r.cleanup, 'removed', 'superseded-verified-payload'));
  assert.ok(r.cleanup.some(i => i.relative === `sha256/${c}.archive` && i.state === 'kept' && i.reason === 'in-use'));
  assert.ok(r.cleanup.some(i => i.relative === `sha256/${a.hash}.archive` && i.state === 'kept' && i.reason === 'declared-pin'), 'the optional consumer keeps blob a');
  assert.ok(find(r.cleanup, 'removed', 'stale-lease'));
  await fs.rm(lease);
  r = await f.sync('alpha');
  assert.ok(r.cleanup.some(i => i.relative === `sha256/${c}.archive` && i.state === 'removed' && i.reason === 'obsolete-unreferenced'));
  assert.equal(await fs.readFile(path.join(f.ws, 'third_party/beta/shared/lib.dll'), 'utf8'), 'runtime-a', 'the other consumer keeps its payload');

  // Unknown and Git/LFS-tracked files in the archive root, and a tracked destination, are never removed or replaced.
  const d = await tarball(f.ws, 'd', { 'lib.dll': 'runtime-d' });
  await fs.writeFile(path.join(f.paths.blobs, 'runtime.tar.bz2'), 'foreign');
  await fs.writeFile(f.blob(d.hash), d.bytes);
  const gitConfig = path.join(f.ws, 'empty.gitconfig'); await fs.writeFile(gitConfig, '');
  const git = args => execFileSync('git', args, { cwd: f.ws, stdio: 'ignore', env: { ...process.env, GIT_CONFIG_GLOBAL: gitConfig, GIT_CONFIG_NOSYSTEM: '1' } });
  git(['init', '-q']);
  await fs.writeFile(path.join(f.ws, '.gitattributes'), '*.archive filter=lfs diff=lfs merge=lfs -text\n');
  git(['add', '.gitattributes', `build/dependency-downloads/sha256/${d.hash}.archive`, 'third_party/beta/shared']);
  await f.plugin('beta', [{ id: 'shared', kind: 'archive', dest: 'beta/shared', url: SHARED, optional: true }], { 'archive:shared': b.hash });
  failure = await f.sync('beta').catch(e => e);
  assert.match(String(failure), /tracked by Git/);
  assert.ok(find(failure.cleanup, 'kept', 'git-tracked'));
  assert.equal(await fs.readFile(path.join(f.ws, 'third_party/beta/shared/lib.dll'), 'utf8'), 'runtime-a');
  r = await f.sync('alpha');
  assert.ok(r.cleanup.some(i => i.relative === 'sha256/runtime.tar.bz2' && i.state === 'kept' && i.reason === 'unknown-entry'));
  assert.ok(r.cleanup.some(i => i.relative === `sha256/${d.hash}.archive` && i.state === 'kept' && i.reason === 'git-tracked'));
  assert.equal(await fs.readFile(path.join(f.paths.blobs, 'runtime.tar.bz2'), 'utf8'), 'foreign');
  assert.ok(await exists(f.blob(d.hash)));
  assert.ok(r.cleanup.every(i => ['removed', 'kept', 'failed'].includes(i.state) && i.reason && !JSON.stringify(i).includes(f.ws)), 'named, sanitized outcomes');

  // No cross-file hardlinks: every blob and extracted file has exactly one name.
  for (const dir of [f.paths.blobs, path.join(f.ws, 'third_party')]) assert.ok((await nlinks(dir)).every(n => n === 1), dir);
  assert.ok(f.calls.every(url => url === RT || url === SHARED), 'only the local fetch stub was used');
});

test('a standalone fresh output stays unshared and removes only its own download folder after success', async t => {
  const root = await temporaryDirectory(t, { prefix: 'fresh-dl' });
  const a = await tarball(root, 'a', { 'lib.dll': 'runtime-a' });
  const original = globalThis.fetch; globalThis.fetch = async () => new Response(a.bytes);
  t.after(() => { globalThis.fetch = original; });
  const out = path.join(root, 'out'); await fs.mkdir(out);
  const cleanup = [];
  await syncSources([{ id: 'rt', kind: 'archive', dest: 'rt', url: 'https://example.invalid/rt.tar' }], { root: out, lock: { 'archive:rt': a.hash }, fresh: true, cleanup });
  assert.deepEqual((await fs.readdir(out)).sort(), ['rt']);
  assert.ok(find(cleanup, 'removed', 'operation-cache'));
  assert.equal(await exists(path.join(root, 'build')), false, 'no shared archive root without the capability');
  // A look-alike of the capability does not enable sharing.
  assert.equal(isManagedDownloads({ ...managedDownloadPaths(root) }), false);
  assert.equal(isManagedDownloads(managedDownloadPaths(root)), true);
});

test('legacy adoption needs full equivalence: an extracted-tree marker tamper keeps the tree with its reason', async t => {
  const f = await workspace(t);
  const a = await tarball(f.ws, 'a', { 'lib.dll': 'runtime-a', 'sub/data.bin': 'data-a' });
  await f.plugin('alpha', [{ id: 'rt', kind: 'archive', dest: 'alpha/rt', url: 'https://example.invalid/rt.tar' }], { 'archive:rt': a.hash });
  const tree = path.join(f.ws, 'third_party/alpha/rt');
  // A legacy tree: extracted files plus only the `.fetched-sha256` marker, one file changed at equal size.
  await fs.mkdir(path.join(tree, 'sub'), { recursive: true });
  await fs.writeFile(path.join(tree, 'lib.dll'), 'runtime-a');
  await fs.writeFile(path.join(tree, 'sub/data.bin'), 'data-X');
  await fs.writeFile(path.join(tree, '.fetched-sha256'), a.hash);

  // Without the pinned archive nothing proves the tree; it is kept as is and nothing is downloaded to decide.
  let r = await f.sync('alpha');
  assert.deepEqual(r.summary, { rt: 'kept' });
  assert.ok(find(r.cleanup, 'kept', 'marker-only-without-pinned-archive'));
  assert.deepEqual(f.calls, []);

  // With the verified pinned archive available the marker is checked against a scratch extraction: tamper found.
  await fs.mkdir(f.paths.blobs, { recursive: true }); await fs.writeFile(f.blob(a.hash), a.bytes);
  const failure = await f.sync('alpha').catch(e => e);
  assert.match(String(failure), /differs from its pinned archive/);
  assert.ok(find(failure.cleanup, 'kept', 'extracted-tree-differs-from-pinned-archive'));
  assert.equal(await fs.readFile(path.join(tree, 'sub/data.bin'), 'utf8'), 'data-X', 'the tampered tree is preserved');
  assert.deepEqual(await fs.readdir(f.paths.work), [], 'the scratch extraction is removed');

  // An equal tree is adopted (its inventory recorded); a later tamper is then found from the inventory.
  await fs.writeFile(path.join(tree, 'sub/data.bin'), 'data-a');
  r = await f.sync('alpha');
  assert.ok(find(r.cleanup, 'kept', 'current-legacy-tree-adopted'));
  await fs.rm(f.blob(a.hash));
  await fs.writeFile(path.join(tree, 'lib.dll'), 'runtime-Z');
  const again = await f.sync('alpha').catch(e => e);
  assert.ok(find(again.cleanup, 'kept', 'extracted-tree-modified'));
  assert.equal(await fs.readFile(path.join(tree, 'lib.dll'), 'utf8'), 'runtime-Z');
  assert.deepEqual(f.calls, []);
});

// fs.rm's own maxRetries repeat at every folder level, so a running program this deep held the delete for minutes.
test('a superseded payload with a program running three folders down is left within seconds and removed once it ends', { timeout: 180_000 }, async t => {
  if (process.platform !== 'win32' && process.getuid?.() === 0) return t.skip('root deletes files from read-only folders');
  const root = await temporaryDirectory(t, { prefix: 'held-payload' }), retired = path.join(root, '.cef.old-1-000000000000');
  const file = path.join(retired, 'Release', 'swiftshader', 'holder.exe');
  await fs.mkdir(path.dirname(file), { recursive: true });
  let release;
  if (process.platform === 'win32') {
    await fs.copyFile(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'waitfor.exe'), file);
    const child = spawn(file, ['/T', '120', `xrbheld${process.pid}`], { stdio: 'ignore', windowsHide: true });
    await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
    const exited = new Promise(resolve => child.once('exit', resolve));
    release = async () => { child.kill(); await exited; };
  } else {
    await fs.writeFile(file, ''); await fs.chmod(path.dirname(file), 0o555);
    release = () => fs.chmod(path.dirname(file), 0o755);
  }
  onTeardown(t, release);
  const cleanup = [], began = Date.now();
  assert.equal(await removeRecorded(cleanup, root, PAYLOAD_OWNER, path.basename(retired), retired, 'superseded-verified-payload'), false);
  const took = Date.now() - began;
  assert.ok(took < 10_000, `given up after ${took} ms`);
  assert.equal(cleanup[0].state, 'failed');
  assert.ok(await exists(file), 'the held payload is left for a later run');
  await release();
  assert.equal(await removeRecorded(cleanup, root, PAYLOAD_OWNER, path.basename(retired), retired, 'superseded-verified-payload'), true);
  assert.equal(await exists(retired), false);
});
