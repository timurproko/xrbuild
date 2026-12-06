// Faster package passes keep every content check: one prerequisite verification, root-level overlap checks,
// per-pass ancestor checks, a fingerprint bound to the declared inventory, hashed copies and a bounded pool.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { resolvePackagerInputs, stageResolvedInputs } from '../src/package-staging.ts';
import { assertPackageDestination, checkedCopy, verifyContent, digest, entriesFingerprint, plainPath, stagedContentFingerprint, withPathPass } from '../src/package-content.ts';
import { verifyDelivery } from '../src/delivery-gates.ts';
import { verifyMeshPackage } from '../src/hand-mesh-package.ts';
import { handProfile } from '../../runtime/src/hand-profile.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshRuntimeReceipt, meshSourceFingerprint, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { peFixture } from './pe.fixture.ts';

export async function scratch(t: TestContext, name: string) {
  const base = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(base, { recursive: true });
  const root = await fs.mkdtemp(path.join(base, `${name}-`)); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const write = async (relative: string, value: unknown) => {
    const file = path.join(root, relative); await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); return file;
  };
  return { root, write };
}

/** A hosted closure with a tracker provider and a CPU mesh runtime, both through the declared prerequisite graph. */
export async function meshClosure(t: TestContext, meshFiles = 3) {
  const { root, write } = await scratch(t, 'build-speed');
  await write('app/index.html', '<html>speed fixture</html>'); await write('host/app-host.exe', 'HOST'); await write('host/mesh-supervisor.exe', 'SUPERVISOR');
  await write('bin/tracker/tracker.dll', peFixture()); await write('bin/tracker/models.bin', 'MODELS'); await write('bin/tracker/LICENSE.txt', 'TERMS');
  await write('provider/xrb-delivery.json', { version: 1, nodes: [
    { id: 'terms', label: 'Provider terms', kind: 'notice', payload: 'terms.json', redistributable: true },
    ...['library', 'models'].map(id => ({ id, label: id, kind: 'payload', payload: `${id}.json`, notices: ['terms'], redistributable: true })),
  ] });
  for (const [id, file] of [['terms', 'LICENSE.txt'], ['library', 'tracker.dll'], ['models', 'models.bin']]) await write(`provider/${id}.json`, { version: 2, files: [{ from: 'bin', include: [file], redistributable: true }] });
  await write('surface/terms/LICENSE.txt', 'MESH TERMS');
  await write('surface/terms.json', { version: 2, files: [{ from: 'terms', include: ['LICENSE.txt'], redistributable: true }] });
  const payload = { version: 2, files: [{ from: 'runtime', include: ['**/*'], redistributable: true }] };
  await write('surface/xrb-mesh-payload.json', payload); await write('surface/runtime.json', payload);
  await write('surface/xrb-delivery.json', { version: 1, nodes: [
    { id: 'terms', label: 'Mesh terms', kind: 'notice', payload: 'terms.json', redistributable: true },
    { id: 'cpu', label: 'CPU runtime', kind: 'runtime', payload: 'runtime.json', runtime: { id: 'surface', generation: 'cpu1' , program: 'worker.exe' }, requires: ['workspace:tracker/models'], notices: ['terms'], redistributable: true },
  ] });
  await write('user/plugins/surface/cpu1/worker.exe', 'CPU ENGINE');
  for (let i = 0; i < meshFiles; i++) await write(`user/plugins/surface/cpu1/lib/pkg${i % 3}/mod${i}.bin`, `MESH ${i}`);
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'cpu1' }, capabilities: [], packagePolicy: { version: 1 }, settingsVersion: 1 });
  const owner = { key: 'workspace:surface', sourceRoot: path.join(root, 'surface'), dependencyRoot: path.join(root, 'deps'), meta: { handMesh: declaration } };
  await write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await meshRuntimeReceipt({ owner: owner.key, sourceRoot: owner.sourceRoot, declaration }, path.join(root, 'user/plugins/surface/cpu1')));
  const selection = { input: 'tracker', inputs: ['tracker'], display: 'desktop', platform: '', handProfile: handProfile({ sizeFactor: 1.1 }) };
  const lines: string[] = [];
  const options = { publication: { publisher: 'web', id: 'surface' }, mesh: { catalog: { selected: [owner] } as any, userRoot: path.join(root, 'user'), choice: { version: 1, selected: { owner: owner.key, id: 'surface' }, settings: {} } },
    app: path.join(root, 'app'), runtimeDir: path.join(root, 'host'), pluginDirs: { tracker: path.join(root, 'bin/tracker') }, pluginPayloads: { tracker: { owner: 'workspace:tracker', sourceRoot: path.join(root, 'provider'), dependencyRoot: path.join(root, 'deps') } }, plugins: ['tracker'], selection,
    handPolicy: 'native' as const, handSelection: { presetId: 'p-example', revision: 'a'.repeat(64) }, config: { ...selection, plugins: { tracker: { profile: 'current' } } }, projectName: 'Speed', identity: { version: '1.0.0' },
    out: path.join(root, 'out'), workDir: path.join(root, 'work'), signal: new AbortController().signal, log: (line: string) => lines.push(line) };
  return { root, write, options, lines, owner };
}

test('staging verifies the shared prerequisite graph once and still refuses a payload changed after resolution', async t => {
  const f = await meshClosure(t);
  const closure = await resolvePackagerInputs(f.options as any, false, path.join(f.root, 'stage'));
  assert.equal(closure.prerequisites, closure.mesh!.prerequisites, 'the mesh shares the package graph');
  await stageResolvedInputs(closure, path.join(f.root, 'stage'));
  assert.equal(f.lines.filter(line => line.startsWith('check prerequisites:')).length, 1);
  assert.equal(f.lines.filter(line => line.startsWith('check mesh prerequisites:')).length, 0, 'the same graph is not verified twice');

  const again = await meshClosure(t);
  const resolved = await resolvePackagerInputs(again.options as any, false, path.join(again.root, 'stage'));
  await again.write('user/plugins/surface/cpu1/lib/pkg1/mod1.bin', 'MESH X');
  await assert.rejects(stageResolvedInputs(resolved, path.join(again.root, 'stage')), /changed/);
});

test('a mesh graph other than the one already verified is still verified', async t => {
  const { root, write } = await scratch(t, 'mesh-verify');
  await write('source/plugin.txt', 'SOURCE');
  let shared = 0, own = 0;
  const base = { sourceRoot: path.join(root, 'source'), inputs: await meshSourceFingerprint(path.join(root, 'source')), signal: undefined, async verifyRuntime() {} };
  const graph = { async verify() { shared++; } }, other = { async verify() { own++; } };
  await verifyMeshPackage({ ...base, prerequisites: graph } as any, () => {}, graph);
  await verifyMeshPackage({ ...base, prerequisites: other } as any, () => {}, graph);
  await verifyMeshPackage({ ...base, prerequisites: graph } as any);
  assert.deepEqual([shared, own], [1, 1]);
});

test('destination overlap is checked against the outermost listed sources with the same result', async t => {
  const { root, write } = await scratch(t, 'overlap');
  const files = await Promise.all([0, 1, 2].map(i => write(`inputs/deep/a${i}/file${i}.bin`, 'X')));
  const sources = [path.join(root, 'inputs'), ...files];
  await assertPackageDestination(path.join(root, 'out'), sources);
  await assert.rejects(assertPackageDestination(path.join(root, 'inputs/deep/a1/out'), sources), /must not overlap/);
  await assert.rejects(assertPackageDestination(files[2], files), /must not overlap/, 'a file listed alone is still checked');
  await assert.rejects(assertPackageDestination(root, sources), /must not overlap/, 'an output folder holding the inputs overlaps them');
  await assert.rejects(assertPackageDestination(path.join(root, 'out'), [...sources, path.join(root, 'missing/file.bin')]), /ENOENT/, 'a listed source outside every other one is still checked');
});

test('a path pass checks each directory once, still refuses linked files, and fails when a directory became a junction', async t => {
  const { root, write } = await scratch(t, 'path-pass');
  const first = await write('tree/deep/dir/first.bin', '1'), second = await write('tree/deep/dir/second.bin', '2');
  await write('elsewhere/second.bin', '2');
  // Every file is still checked on its own: a hard link is refused inside a pass.
  await fs.link(first, path.join(root, 'tree/deep/dir/linked.bin'));
  await assert.rejects(withPathPass(async () => { await plainPath(second); await plainPath(first); }), /regular and unlinked/);
  await fs.rm(path.join(root, 'tree/deep/dir/linked.bin'));
  // A directory replaced by a junction after the pass checked it fails the pass when it ends.
  const directory = path.join(root, 'tree/deep/dir');
  await assert.rejects(withPathPass(async () => {
    await plainPath(first);
    await fs.rename(directory, path.join(root, 'tree/deep/moved'));
    await fs.symlink(path.join(root, 'elsewhere'), directory, 'junction');
    await plainPath(second);
  }), /regular and unlinked/);
  await assert.rejects(plainPath(second), /regular and unlinked/, 'outside a pass every ancestor is checked');
  // The accepted gap: a junction swapped in and back between two files of one pass is not seen.
  await fs.rm(directory); await fs.rename(path.join(root, 'tree/deep/moved'), directory);
  await withPathPass(async () => {
    await plainPath(first);
    await fs.rename(directory, path.join(root, 'tree/deep/moved'));
    await fs.symlink(path.join(root, 'elsewhere'), directory, 'junction');
    await plainPath(second);
    await fs.rm(directory); await fs.rename(path.join(root, 'tree/deep/moved'), directory);
  });
});

test('the leak gate returns the tree fingerprint a fresh walk computes, and a file changed after the gate read it no longer matches', async t => {
  const { root, write } = await scratch(t, 'gate-fingerprint');
  const tree = path.join(root, 'tree'), declared: Record<string, string> = {};
  for (const name of ['config.json', 'app/index.html', 'app/b/z.js', 'app/b/a.js', 'runtime/B.bin', 'runtime/a.bin', 'runtime/sub/x.dat']) declared[name] = await digest(await write(`tree/${name}`, `content of ${name}`));
  await fs.mkdir(path.join(tree, 'runtime/empty'));
  const fingerprint = await verifyDelivery(tree, declared);
  assert.equal(fingerprint, await stagedContentFingerprint(tree), 'same order, separators and hashes as a walk, including an empty directory');
  assert.equal(entriesFingerprint(new Map([['b', 'd'], ['a', 'f'.repeat(64)]])), entriesFingerprint(new Map([['a', 'f'.repeat(64)], ['b', 'd']])));
  // A file rewritten once the gate has read it: the fingerprint still names the declared bytes, so the target refuses.
  let rewritten = false;
  const late = await verifyDelivery(tree, declared, () => {}, 'package', undefined, undefined, undefined, undefined, { add(_bytes, item) {
    if (!rewritten && item === 'config.json') { rewritten = true; void fs.writeFile(path.join(tree, 'config.json'), 'changed after the gate'); }
  } });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(rewritten);
  assert.equal(late, fingerprint);
  assert.notEqual(await stagedContentFingerprint(tree), late, 'the next tree check sees the change');
  await assert.rejects(verifyDelivery(tree, declared), /declared content changed/);
});

test('a staged copy is one hashed read of its source, then one digest of the copy', async t => {
  const { root, write } = await scratch(t, 'hashed-copy');
  const bytes = Buffer.alloc(3 * 256 * 1024 + 17, 7), source = await write('in/a.bin', bytes), hash = await digest(source);
  assert.equal(await checkedCopy(source, path.join(root, 'out/a.bin'), hash), bytes.length);
  assert.deepEqual(await fs.readFile(path.join(root, 'out/a.bin')), bytes);
  await assert.rejects(checkedCopy(source, path.join(root, 'out/a.bin'), hash), /EEXIST/, 'never overwrites');
  await assert.rejects(checkedCopy(source, path.join(root, 'out/b.bin'), 'a'.repeat(64)), /changed before copying/, 'bytes other than the resolved ones');
  const aborted = new AbortController(); aborted.abort();
  await assert.rejects(checkedCopy(source, path.join(root, 'out/c.bin'), hash, aborted.signal), { name: 'AbortError' });
  await fs.link(source, path.join(root, 'in/linked.bin'));
  await assert.rejects(checkedCopy(source, path.join(root, 'out/d.bin'), hash), /regular and unlinked/);
  await fs.rm(path.join(root, 'in/linked.bin'));
  // The source grows while it is read: its open handle's size and mtime no longer match.
  const open = fs.open;
  t.after(() => { (fs as any).open = open; });
  (fs as any).open = async (...args: Parameters<typeof fs.open>) => {
    const handle = await open(...args);
    if (path.resolve(String(args[0])) === path.resolve(source) && (args[1] ?? 'r') === 'r') {
      const read = handle.read.bind(handle); let calls = 0;
      (handle as any).read = async (...rest: any[]) => { if (calls++ === 1) await fs.appendFile(source, 'grown'); return (read as any)(...rest); };
    }
    return handle;
  };
  await assert.rejects(checkedCopy(source, path.join(root, 'out/e.bin'), hash), /changed during copying/);
  (fs as any).open = open;
  // A rewrite that keeps size and mtime is not seen by the copy itself; the content check after staging refuses it.
  const stat = await fs.stat(source);
  await fs.writeFile(source, Buffer.alloc(stat.size, 9)); await fs.utimes(source, stat.atime, stat.mtime);
  await assert.rejects(verifyContent({ root: path.join(root, 'in'), files: [{ relative: 'a.bin', hash }] }), /changed during staging/);
});

test('the pool keeps at most its width in flight, reports in index order and throws the first failure a sequential pass would', async () => {
  const { inPool } = await import('../src/package-content.ts');
  let active = 0, peak = 0;
  const reported: number[] = [];
  const delays = [30, 5, 20, 1, 15, 2, 9, 4];
  const results = await inPool(delays, async (delay, index) => {
    active++; peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, delay)); active--; return index * 10;
  }, undefined, (_result, index) => reported.push(index), 3);
  assert.deepEqual(results, [0, 10, 20, 30, 40, 50, 60, 70]);
  assert.deepEqual(reported, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(peak, 3);
  // Item 3 fails late and item 5 early: the reported error is item 3's, and nothing after the failures starts.
  const started: number[] = [];
  await assert.rejects(inPool([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], async index => {
    started.push(index);
    await new Promise(resolve => setTimeout(resolve, index === 3 ? 40 : 5));
    if (index === 3 || index === 5) throw new Error(`item ${index}`);
  }, undefined, undefined, 4), /item 3/);
  assert.ok(!started.includes(9), 'no new work after a failure');
  // Abort: no new item starts, the items in flight finish, then the abort is thrown.
  const controller = new AbortController(), finished: number[] = [];
  await assert.rejects(inPool(Array.from({ length: 20 }, (_, i) => i), async index => {
    if (index === 2) controller.abort();
    await new Promise(resolve => setTimeout(resolve, 10)); finished.push(index);
  }, controller.signal, undefined, 4), { name: 'AbortError' });
  assert.ok(finished.length >= 3 && finished.length <= 4, `in-flight items settle and nothing new starts (${finished.length})`);
});

test('pooled staging and checks give the same tree, fingerprint and progress order as one file at a time', async t => {
  const f = await meshClosure(t, 40);
  const closure = await resolvePackagerInputs(f.options as any, false, path.join(f.root, 'stage'));
  const staged = await stageResolvedInputs(closure, path.join(f.root, 'stage'));
  const fingerprint = await verifyDelivery(staged.stagedTree!.root, staged.stagedTree!.files);
  assert.equal(fingerprint, await stagedContentFingerprint(staged.stagedTree!.root));
  for (const [name, hash] of Object.entries(staged.stagedTree!.files)) assert.equal(await digest(path.join(staged.stagedTree!.root, name)), hash, name);
  // Copy progress names the files in plan order.
  const { copyContent } = await import('../src/package-content.ts');
  const plan = closure.runtime!, order: string[] = [];
  await copyContent(plan, path.join(f.root, 'again'), undefined, { add(_bytes, item) { order.push(item); } });
  assert.deepEqual(order, plan.files.map(file => file.relative));
});
