import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshRuntimeReceipt, resolveMeshRuntime, verifiedMeshGeneration, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { readPluginPayload } from '../src/plugin-payload.ts';
import { copyContent, runtimePortableFile } from '../src/package-content.ts';
import { prepareDelivery } from '../src/build-pipeline.ts';

async function fixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'runtime-proof-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const write = async (name: string, value: unknown) => { const file = path.join(root, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); return file; };
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'cpu1' }, capabilities: [], packagePolicy: { version: 1 }, settingsVersion: 1 });
  const sourceRoot = path.join(root, 'plugin'), runtime = path.join(root, 'user/plugins/surface/cpu1');
  const payload = { version: 2, notices: ['LICENSE.txt'], files: [{ from: 'runtime', include: ['**/*'], redistributable: true }] };
  await write('plugin/xrb-mesh-payload.json', payload);
  for (const file of ['worker.exe', 'LICENSE.txt', 'python/include/library.h', 'pkg/tests/test_cpu.py', 'build/runtime.lib', 'config/runtime.json']) await write(`user/plugins/surface/cpu1/${file}`, 'CPU runtime content');
  const owner = { owner: 'workspace:surface', sourceRoot, declaration }, context = { sourceRoot, dependencyRoot: path.join(root, 'deps') };
  const receipt = () => meshRuntimeReceipt(owner, runtime);
  await write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await receipt());
  const checked = () => resolveMeshRuntime(owner, { verify: true, userRoot: path.join(root, 'user') });
  const read = async (value: any = payload, proof?: object) => readPluginPayload(runtime, value, context, runtime, { verifiedRuntime: proof ?? (await checked()).verification });
  const selection = { input: 'simulated', display: 'desktop', platform: '' };
  await write('app/index.html', '<html>CPU runtime</html>'); await write('host/app-host.exe', 'HOST'); await write('host/mesh-supervisor.exe', 'SUPERVISOR');
  const options = { mesh: { catalog: { selected: [{ key: owner.owner, ...context, meta: { handMesh: declaration } }] } as any, userRoot: path.join(root, 'user'), choice: { version: 1, selected: { owner: owner.owner, id: declaration.id }, settings: {} } },
    app: path.join(root, 'app'), runtimeDir: path.join(root, 'host'), plugins: [], selection, handPolicy: 'native' as const, config: { ...selection, plugins: {} }, projectName: 'CPU', identity: {}, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
  return { root, runtime, sourceRoot, context, write, receipt, checked, read, payload, options };
}
test('only a complete verified generation admits runtime operational names and survives staged copying', async t => {
  const f = await fixture(t), content = await f.read();
  assert.ok(content.files.some(v => v.relative === 'python/include/library.h'));
  assert.ok(content.files.every(v => v.runtimeProof));
  assert.equal(content.files.some(v => v.relative === MESH_RUNTIME_RECEIPT), false);
  await copyContent(content, path.join(f.root, 'copy'));
  const staged = await prepareDelivery(f.options, path.join(f.root, 'staged'));
  assert.equal(await fs.readFile(path.join(staged.runtimeDir, 'hand-mesh/build/runtime.lib'), 'utf8'), 'CPU runtime content');
  assert.equal(JSON.stringify(staged.stagedTree).includes('runtimeProof'), false);
  assert.equal(JSON.stringify(staged.stagedTree).includes(f.sourceRoot), false);
});
test('source-root runtime strings, forged capabilities and bin/dependency entries get no runtime privileges', async t => {
  const f = await fixture(t);
  await assert.rejects(readPluginPayload(f.runtime, f.payload, f.context, f.runtime), /forbidden/);
  await assert.rejects(f.read(f.payload, {}), /provenance/);
  const checked = await f.checked();
  const generation = verifiedMeshGeneration(checked.verification)!; generation.root = f.sourceRoot;
  assert.equal(verifiedMeshGeneration(checked.verification)!.root, await fs.realpath(f.runtime), 'callers cannot mutate the canonical root in the verifier registry');
  await assert.rejects(f.read({ ...f.payload, files: [{ ...f.payload.files[0], from: 'bin' }] }, checked.verification), /forbidden/);
  const other = { ...f.context, sourceRoot: path.join(f.root, 'other') }; await fs.mkdir(other.sourceRoot);
  await assert.rejects(readPluginPayload(f.runtime, f.payload, other, f.runtime, { verifiedRuntime: checked.verification }), /provenance/);
});
test('runtime privileges require explicit approval and an included checked notice', async t => {
  const f = await fixture(t);
  await assert.rejects(f.read({ ...f.payload, files: [{ ...f.payload.files[0], redistributable: undefined }] }), /approval|notice/);
  await assert.rejects(f.read({ ...f.payload, notices: [] }), /notice/);
  await assert.rejects(f.read({ ...f.payload, notices: ['NOTICE.txt'] }), /notice/);
  await assert.rejects(f.read({ ...f.payload, notices: ['worker.exe'] }), /notice/);
});
test('secret names, dot-files, certificates and unsafe destinations never receive the exception', async t => {
  for (const file of ['.env', '.npmrc', '.pypirc', '.ssh/id_rsa', 'credentials.json', 'private.key', 'signing.pfx', 'public.crt', 'keys/data.bin', '../escape.h', 'C:/author.h', '//host/file', 'test/CON.h', 'test/file.', 'test/a:b']) assert.throws(() => runtimePortableFile(file), /forbidden/);
  for (const name of ['.env', 'credentials.json', 'private.key']) {
    const f = await fixture(t); await f.write(`user/plugins/surface/cpu1/${name}`, 'sensitive');
    await f.write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
    await assert.rejects(f.read(), /sensitive|forbidden/);
  }
});
test('changed bytes, collision, linked sources and forged copy mappings are refused', async t => {
  const f = await fixture(t), checked = await f.checked();
  await f.write('user/plugins/surface/cpu1/python/include/library.h', 'CHANGED');
  await assert.rejects(f.read(f.payload, checked.verification), /provenance/);
  await f.write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
  const content = await f.read(), file = content.files.find(f => f.relative.endsWith('.h'))!;
  await assert.rejects(copyContent({ root: content.root, files: [{ ...file, relative: '../escape.h' }] }, path.join(f.root, 'escape')), /provenance|forbidden/);
  await assert.rejects(copyContent({ root: content.root, files: [{ ...file, hash: '0'.repeat(64) }] }, path.join(f.root, 'forged')), /provenance/);
  await assert.rejects(f.read({ ...f.payload, files: [f.payload.files[0], f.payload.files[0]] }), /duplicate/);
  await assert.rejects(f.read({ ...f.payload, files: [
    { from: 'runtime', include: ['worker.exe'], to: 'CPU', redistributable: true },
    { from: 'runtime', include: ['worker.exe'], to: 'cpu', redistributable: true },
    { from: 'runtime', include: ['LICENSE.txt'], redistributable: true },
  ] }), /duplicate/);
  await fs.link(path.join(f.runtime, 'worker.exe'), path.join(f.root, 'foreign.exe'));
  await assert.rejects(f.checked(), /unlinked|changed|regular/);
});
test('junction and destination aliases cannot redirect runtime copying', async t => {
  const f = await fixture(t), content = await f.read();
  await fs.mkdir(path.join(f.root, 'outside'));
  await fs.symlink(path.join(f.root, 'outside'), path.join(f.root, 'aliased'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(copyContent(content, path.join(f.root, 'aliased')), /unlinked/);
  await fs.symlink(path.join(f.root, 'outside'), path.join(f.runtime, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(f.read(), /Linked|linked|junction/);
});
test('runtime proof does not waive author-path or non-app marker scanning', async t => {
  for (const text of ['C:\\Users\\author\\models.bin', 'xrb-project.json']) {
    const f = await fixture(t); await f.write('user/plugins/surface/cpu1/python/include/library.h', text);
    await f.write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
    await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'leak')), /author path|marker/);
    await assert.rejects(fs.access(f.options.out));
  }
});
