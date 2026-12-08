import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { prepareDelivery } from '../src/build-pipeline.ts';
import { resolvePackagerInputs, stageResolvedInputs } from '../src/package-staging.ts';
import { publishedMeshAdmission } from '../src/published-mesh-admission.ts';
import { handProfile } from '../../runtime/src/hand-profile.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { resolveMeshPackage, type MeshPackageInput } from '../src/hand-mesh-package.ts';
import { packager, stageDesktopPackage } from '../../desktop-package/src/packager.ts';
import { inspectZip } from '../src/artifact-zip.ts';

async function fixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'mesh-package-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const write = async (file: string, value: any) => { const target = path.join(root, file); await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, typeof value === 'string' ? value : JSON.stringify(value)); return target; };
  await write('app/index.html', '<html>Hand app</html>');
  await write('host/app-host.exe', 'HOST'); await write('host/mesh-supervisor.exe', 'CONTAINMENT');
  const sourceRoot = path.join(root, 'layer'), runtime = path.join(root, 'user/plugins/surface/g1');
  await write('layer/xrb-mesh-payload.json', { version: 2, notices: ['LICENSE.txt'], files: [{ from: 'runtime', include: ['worker.exe', 'models/*.bin', 'LICENSE.txt'], redistributable: true }] });
  await write('user/plugins/surface/g1/LICENSE.txt', 'TERMS'); await write('user/plugins/surface/g1/worker.exe', 'WORKER'); await write('user/plugins/surface/g1/models/weights.bin', 'WEIGHTS');
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'g1' }, capabilities: [], packagePolicy: { version: 1 }, settingsVersion: 1, settings: [{ key: 'quality', label: 'Quality', type: 'number', min: 0, max: 2, default: 1 }] });
  const owner = { key: 'workspace:surface', sourceRoot, dependencyRoot: path.join(root, 'dependencies'), meta: { handMesh: declaration } };
  const receipt = () => meshRuntimeReceipt({ owner: owner.key, sourceRoot, declaration }, runtime);
  await write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await receipt());
  const mesh: MeshPackageInput = { catalog: { selected: [owner] } as any, userRoot: path.join(root, 'user'), choice: { version: 1, selected: { owner: owner.key, id: 'surface' }, settings: { 'workspace:surface/surface': { version: 1, values: { quality: 2 } } } } };
  const selection = { input: 'simulated', inputs: ['simulated'], display: 'desktop', platform: '' };
  const options = { mesh, publication: { publisher: 'web', id: 'surface' }, app: path.join(root, 'app'), runtimeDir: path.join(root, 'host'), plugins: [], selection, handPolicy: 'native' as const, config: { ...selection, plugins: {} }, projectName: 'Surface', identity: { version: '1.0.0' }, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
  return { root, options, write, receipt };
}
test('package launch binds typed paths to staged cwd and inventory, never author runtime membership', async t => {
  const f = await fixture(t), declaration = f.options.mesh.catalog.selected[0].meta.handMesh!;
  await f.write('user/plugins/surface/g1/service/boot.py', 'BOOT');
  await f.write('user/plugins/surface/g1/service/models/weights.bin', 'LOCAL WEIGHTS');
  // Present and receipt-checked on the author machine, but deliberately not part of the package.
  await f.write('user/plugins/surface/g1/service/private.bin', 'NOT SHIPPED');
  await f.write('layer/xrb-mesh-payload.json', { version: 2, notices: ['LICENSE.txt'], files: [{ from: 'runtime', include: ['worker.exe', 'LICENSE.txt', 'service/boot.py', 'service/models/*.bin'], redistributable: true }] });
  declaration.packagePolicy!.launch = { program: 'worker.exe', cwd: 'service', args: ['-u', { file: 'boot.py' }, { file: 'models/weights.bin', flag: '--model' }, '--models', { directory: 'models' }] };
  await f.write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
  const staged = await prepareDelivery(f.options, path.join(f.root, 'paths'));
  const manifest = JSON.parse(await fs.readFile(path.join(staged.runtimeDir, 'hand-mesh/mesh.json'), 'utf8'));
  assert.equal(manifest.cwd, 'service');
  assert.deepEqual(manifest.args, ['-u', 'boot.py', '--model=models/weights.bin', '--models', 'models']);
  assert.equal(await fs.readFile(path.join(staged.runtimeDir, 'hand-mesh/service/boot.py'), 'utf8'), 'BOOT');
  await assert.rejects(fs.access(path.join(staged.runtimeDir, 'hand-mesh/service/private.bin')));
  for (const arg of [{ file: 'private.bin' }, { file: 'service/boot.py' }, { file: 'missing.py', flag: '--script' }, { directory: 'missing', flag: '--models' }]) {
    declaration.packagePolicy!.launch.args = [arg];
    await f.write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
    await assert.rejects(resolveMeshPackage(f.options.mesh, f.options.runtimeDir), /inventoried package closure/);
  }
  // The implicit declaration.args path is subject to the same package-only gate, without changing Run.
  delete declaration.packagePolicy!.launch;
  for (const arg of ['service/missing.py', '--model=..\\\\..\\\\outside.bin', '--model=\\\\\\\\server\\\\share\\\\model.bin', '--model=/outside.bin']) {
    declaration.args = [arg];
    await f.write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
    await assert.rejects(resolveMeshPackage(f.options.mesh, f.options.runtimeDir), /Invalid mesh package launch/);
  }
  await assert.rejects(fs.access(f.options.out));
});
test('selected prepared layer freezes verified runtime and settings, relocates and reaches the desktop target', async t => {
  const f = await fixture(t), staged = await prepareDelivery(f.options, path.join(f.root, 'verified'));
  assert.equal(staged.mesh, undefined);
  const manifest = JSON.parse(await fs.readFile(path.join(staged.runtimeDir, 'hand-mesh/mesh.json'), 'utf8'));
  assert.equal(manifest.program, 'worker.exe'); assert.deepEqual(manifest.settings, { quality: 2 });
  assert.equal(JSON.stringify(manifest).includes(f.root), false);
  await assert.rejects(fs.access(path.join(staged.runtimeDir, 'hand-mesh', MESH_RUNTIME_RECEIPT)));
  await stageDesktopPackage(staged, path.join(f.root, 'portable'));
  await fs.rename(path.join(f.root, 'portable'), path.join(f.root, 'relocated'));
  const config = JSON.parse(await fs.readFile(path.join(f.root, 'relocated/app.json'), 'utf8'));
  assert.deepEqual(config.handMesh, { version: 1, manifest: 'hand-mesh/mesh.json' });
  assert.equal(await fs.readFile(path.join(f.root, 'relocated/hand-mesh/models/weights.bin'), 'utf8'), 'WEIGHTS');
});
test('both Embed values preserve complete config and identical mesh bytes without target-time projection', async t => {
  const f = await fixture(t);
  const config = { ...f.options.config, plugins: { simulated: { mode: 'precise' } },
    handProfile: { version: 1 as const, offsetMm: { x: 17, y: -3, z: 2 }, sizeFactor: 1.1, appearance: { showBones: false } } };
  const manifests = [];
  for (const embed of [true, false]) {
    const staged = await prepareDelivery({ ...f.options, config, embed, launchUrl: 'https://example.test/apps/hand/' }, path.join(f.root, `frozen-${embed}`));
    const folder = path.join(f.root, `package-${embed}`);
    await stageDesktopPackage(staged, folder);
    const bytes = await fs.readFile(path.join(folder, 'app.json'));
    assert.deepEqual(bytes, await fs.readFile(path.join(staged.stagedTree!.root, 'config.json')));
    const installed = JSON.parse(bytes.toString());
    assert.deepEqual(installed.plugins, config.plugins); assert.deepEqual(installed.handProfile, config.handProfile);
    assert.deepEqual(installed.handMesh, staged.config!.handMesh);
    assert.deepEqual(installed.handMeshAdmission, embed ? undefined : publishedMeshAdmission('https://example.test/apps/hand/', f.options.publication));
    assert.ok(!JSON.stringify(installed).includes('token'));
    manifests.push(await fs.readFile(path.join(folder, 'hand-mesh/mesh.json'), 'utf8'));
    assert.equal(JSON.parse(manifests.at(-1)!).settings.quality, 2);
    assert.equal(await fs.readFile(path.join(folder, 'hand-mesh/models/weights.bin'), 'utf8'), 'WEIGHTS');
  }
  assert.equal(manifests[0], manifests[1]);
});
test('online Desktop ZIP retains exact frozen admission config and no local app', { skip: process.platform !== 'win32' }, async t => {
  const f = await fixture(t), launchUrl = 'https://example.test/apps/surface/';
  const result = await packager.build({ ...f.options, embed: false, launchUrl });
  let config: any;
  await inspectZip(result.file, async (name, bytes) => {
    assert.ok(!name.startsWith('app/'));
    const chunks: Buffer[] = []; for await (const chunk of bytes) if (name === 'app.json') chunks.push(Buffer.from(chunk));
    if (name === 'app.json') config = JSON.parse(Buffer.concat(chunks).toString());
  });
  assert.deepEqual(config.handMeshAdmission, publishedMeshAdmission(launchUrl, f.options.publication));
  assert.ok(config.handMesh); assert.equal(config.url, launchUrl);
});
test('online admission freezes publication identity and refuses missing or inconsistent caller metadata', async t => {
  const f = await fixture(t), launchUrl = 'https://example.test/apps/surface/';
  const input = { ...f.options, embed: false, launchUrl };
  const closure = await resolvePackagerInputs(input);
  input.publication.id = 'changed-after-resolution'; input.launchUrl = 'https://example.test/other/';
  const staged = await stageResolvedInputs(closure, path.join(f.root, 'snapshot'));
  assert.deepEqual(staged.config!.handMeshAdmission, publishedMeshAdmission(launchUrl, { publisher: 'web', id: 'surface' }));
  assert.equal(staged.launchUrl, launchUrl);
  assert.deepEqual(staged.config!.handProfile, handProfile(), 'An omitted online caller profile freezes core defaults, not later publication metadata');
  await assert.rejects(prepareDelivery({ ...input, publication: undefined }, path.join(f.root, 'missing-identity')), /publication identity/);
  await assert.rejects(prepareDelivery({ ...input, config: { ...input.config, url: launchUrl } }, path.join(f.root, 'inconsistent')), /disagrees/);
});
test('packaged mesh and selected provider debug declarations survive staging together', async t => {
  const f = await fixture(t);
  const topic = { topic: 'device', title: 'Device', group: 'Input', kind: 'metrics' as const, fields: [{ key: 'hz', label: 'Rate' }] };
  const entry = { id: 'surface', topics: [topic] };
  const staged = await prepareDelivery({ ...f.options, config: { ...f.options.config, debugTopics: { simulated: entry, unused: entry } } }, path.join(f.root, 'combined'));
  assert.deepEqual(staged.config?.handMesh, { version: 1, manifest: 'hand-mesh/mesh.json' });
  assert.deepEqual(staged.config?.debugTopics, { simulated: entry });
  const frozen = JSON.parse(await fs.readFile(path.join(staged.stagedTree!.root, 'config.json'), 'utf8'));
  assert.deepEqual(frozen.handMesh, staged.config!.handMesh);
  assert.deepEqual(frozen.debugTopics, { simulated: entry });
});
test('disabled and non-Hand builds omit mesh while web builds reject runtime inputs', async t => {
  const f = await fixture(t);
  for (const [name, options] of [['off', { ...f.options, mesh: { ...f.options.mesh, choice: { version: 1, selected: null, settings: {} } } }], ['no-hand', { ...f.options, handPolicy: 'off' as const }]] as const) {
    const staged = await prepareDelivery(options, path.join(f.root, name));
    assert.equal(staged.config?.handMesh, undefined); await assert.rejects(fs.access(path.join(staged.runtimeDir, 'hand-mesh')));
  }
  await assert.rejects(prepareDelivery({ ...f.options, runtimeDir: '', config: undefined }, path.join(f.root, 'web')), /WebXR/);
});
test('missing, stale and nonredistributable mesh payloads fail before output', async t => {
  const f = await fixture(t);
  await f.write('user/plugins/surface/g1/models/weights.bin', 'CHANGED');
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'changed')), /changed/);
  await f.write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
  await f.write('layer/xrb-mesh-payload.json', { version: 2, files: [{ from: 'runtime', include: ['worker.exe'], redistributable: false }] });
  await f.write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'restricted')), /redistribution/);
  await f.write('layer/xrb-mesh-payload.json', { version: 2, files: [{ from: 'runtime', include: ['missing.exe'], redistributable: true }] });
  await f.write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'missing')), /missing declared payload/);
  // A layer that declares no package files says so and what to do, instead of a missing-file error.
  await fs.rm(path.join(f.root, 'layer/xrb-mesh-payload.json'));
  await f.write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'undeclared')), /cannot be packaged: its plugin declares no package files \(xrb-mesh-payload\.json\)\. Package with a Hands preset without a mesh/);
  await assert.rejects(fs.access(f.options.out));
});
test('disabled selections, missing containment and author paths remain blocking', async t => {
  const f = await fixture(t);
  const mesh = { ...f.options.mesh, catalog: { ...f.options.mesh.catalog, prefs: { disabled: ['workspace:surface'] } } as any };
  await assert.rejects(prepareDelivery({ ...f.options, mesh }, path.join(f.root, 'disabled')), /unavailable/);
  await f.write('user/plugins/surface/g1/models/weights.bin', 'C:\\Users\\author\\weights.bin');
  await f.write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'author-path')), /absolute author path/);
  await f.write('user/plugins/surface/g1/models/weights.bin', 'WEIGHTS');
  await f.write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
  await fs.unlink(path.join(f.root, 'host/mesh-supervisor.exe'));
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'containment')), /ENOENT/);
  await assert.rejects(fs.access(f.options.out));
});
test('an opted-in target receives the mesh runtime as one reproducible archive with its digest in mesh.json', async t => {
  const f = await fixture(t);
  const loose = await prepareDelivery(f.options, path.join(f.root, 'loose'));
  assert.ok(Object.hasOwn(loose.stagedTree!.files, 'runtime/hand-mesh/models/weights.bin'), 'targets without the flag keep loose files');
  assert.equal(Object.hasOwn(loose.stagedTree!.files, 'runtime/hand-mesh/runtime.zip'), false);
  assert.equal(JSON.parse(await fs.readFile(path.join(loose.runtimeDir, 'hand-mesh/mesh.json'), 'utf8')).archive, undefined);
  const archived = await prepareDelivery({ ...f.options, meshArchive: true }, path.join(f.root, 'archived'));
  const again = await prepareDelivery({ ...f.options, meshArchive: true }, path.join(f.root, 'again'));
  const mesh = Object.keys(archived.stagedTree!.files).filter(name => name.startsWith('runtime/hand-mesh/')).sort();
  assert.deepEqual(mesh, ['runtime/hand-mesh/mesh.json', 'runtime/hand-mesh/runtime.zip']);
  assert.ok(Object.hasOwn(archived.stagedTree!.files, 'runtime/mesh-supervisor.exe'));
  const manifest = JSON.parse(await fs.readFile(path.join(archived.runtimeDir, 'hand-mesh/mesh.json'), 'utf8'));
  const bytes = await fs.readFile(path.join(archived.runtimeDir, 'hand-mesh/runtime.zip'));
  assert.deepEqual(manifest.archive, { format: 'zip-stored-v1', file: 'runtime.zip', sha256: archived.stagedTree!.files['runtime/hand-mesh/runtime.zip'], size: bytes.length });
  assert.equal(manifest.archive.sha256, (await import('node:crypto')).createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(bytes, await fs.readFile(path.join(again.runtimeDir, 'hand-mesh/runtime.zip')), 'the same closure gives the same archive');
  const looseManifest = JSON.parse(await fs.readFile(path.join(loose.runtimeDir, 'hand-mesh/mesh.json'), 'utf8'));
  assert.deepEqual(manifest.files, looseManifest.files, 'the inventory the host verifies is unchanged');
  const members: Record<string, string> = {};
  await inspectZip(path.join(archived.runtimeDir, 'hand-mesh/runtime.zip'), async (name, stream) => { const parts: Buffer[] = []; for await (const c of stream) parts.push(c); members[name] = Buffer.concat(parts).toString('utf8'); });
  assert.deepEqual(Object.keys(members).sort(), manifest.files.map((file: { file: string }) => file.file).sort());
  assert.equal(members['models/weights.bin'], 'WEIGHTS');
});
test('meshArchive target contract: version 1 only, built tree and artifact adapter required', async () => {
  const { meshArchiveTarget } = await import('../src/build-pipeline.ts');
  const artifact = {} as any, needs = { built: true } as const, build = async () => ({}) as any;
  assert.equal(meshArchiveTarget({ name: 'plain', needs, artifact, build }), false);
  assert.equal(meshArchiveTarget({ name: 'station', needs, artifact, build, meshArchive: { version: 1 } }), true);
  for (const meshArchive of [{ version: 2 }, { version: 1, extra: true }, true, null] as any[])
    assert.throws(() => meshArchiveTarget({ name: 'station', needs, artifact, build, meshArchive }), /Target station: unsupported meshArchive contract; this core supports \{ version: 1 \}/);
  assert.throws(() => meshArchiveTarget({ name: 'station', needs, build, meshArchive: { version: 1 } }), /built-tree contract and a final artifact adapter/);
});
