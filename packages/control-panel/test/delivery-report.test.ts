import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { prepareDelivery, buildDelivery } from '../src/build-pipeline.ts';
import { containerArtifact, writeContainer } from './helpers/hosted-container.ts';
import { resolvePackagerInputs, stageResolvedInputs } from '../src/package-staging.ts';
import { prepareSourceDelivery } from '../src/source-staging.ts';
import { handProfile } from '../../runtime/src/hand-profile.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { stageDesktopPackage } from '../../desktop-package/src/packager.ts';
import { peFixture } from './pe.fixture.ts';

async function fixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'closure-report-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const write = async (name: string, value: unknown) => { const file = path.join(root, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); return file; };
  await write('app/index.html', '<html>CPU fixture</html>'); await write('host/app-host.exe', 'HOST'); await write('host/mesh-supervisor.exe', 'SUPERVISOR');
  await write('bin/tracker/tracker.dll', peFixture()); await write('bin/tracker/models.bin', 'MODELS'); await write('bin/tracker/LICENSE.txt', 'TERMS');
  const nodes = [
    { id: 'terms', label: 'Provider terms', kind: 'notice', payload: 'terms.json', redistributable: true },
    ...['library', 'models'].map(id => ({ id, label: id, kind: 'payload', payload: `${id}.json`, notices: ['terms'], redistributable: true })),
    { id: 'unused', label: 'Unselected profile', kind: 'payload', payload: 'absent.json', notices: ['terms'], redistributable: true, when: { settings: { profile: 'old' } } },
  ];
  await write('provider/xrb-delivery.json', { version: 1, nodes });
  for (const [id, file] of [['terms', 'LICENSE.txt'], ['library', 'tracker.dll'], ['models', 'models.bin']]) await write(`provider/${id}.json`, { version: 2, files: [{ from: 'bin', include: [file], redistributable: true }] });
  await write('surface/terms/LICENSE.txt', 'MESH TERMS');
  await write('surface/terms.json', { version: 2, files: [{ from: 'terms', include: ['LICENSE.txt'], redistributable: true }] });
  const payload = { version: 2, files: [{ from: 'runtime', include: ['worker.exe', 'include/api.h'], redistributable: true }] };
  await write('surface/xrb-mesh-payload.json', payload); await write('surface/runtime.json', payload);
  await write('surface/xrb-delivery.json', { version: 1, nodes: [
    { id: 'terms', label: 'Mesh terms', kind: 'notice', payload: 'terms.json', redistributable: true },
    { id: 'cpu', label: 'CPU runtime', kind: 'runtime', payload: 'runtime.json', runtime: { id: 'surface', generation: 'cpu1', program: 'worker.exe' }, requires: ['workspace:tracker/models'], notices: ['terms'], redistributable: true },
  ] });
  await write('user/plugins/surface/cpu1/worker.exe', 'CPU ENGINE'); await write('user/plugins/surface/cpu1/include/api.h', 'REQUIRED HEADER');
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'cpu1' }, capabilities: [], packagePolicy: { version: 1 }, settingsVersion: 1 });
  const owner = { key: 'workspace:surface', sourceRoot: path.join(root, 'surface'), dependencyRoot: path.join(root, 'deps'), meta: { handMesh: declaration } };
  await write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await meshRuntimeReceipt({ owner: owner.key, sourceRoot: owner.sourceRoot, declaration }, path.join(root, 'user/plugins/surface/cpu1')));
  const selection = { input: 'tracker', inputs: ['tracker'], display: 'desktop', platform: '', handProfile: handProfile({ sizeFactor: 1.1 }) };
  const lines: string[] = [];
  const options = { publication: { publisher: 'web', id: 'surface' }, mesh: { catalog: { selected: [owner] } as any, userRoot: path.join(root, 'user'), choice: { version: 1, selected: { owner: owner.key, id: 'surface' }, settings: {} } },
    app: path.join(root, 'app'), runtimeDir: path.join(root, 'host'), pluginDirs: { tracker: path.join(root, 'bin/tracker') }, pluginPayloads: { tracker: { owner: 'workspace:tracker', sourceRoot: path.join(root, 'provider'), dependencyRoot: path.join(root, 'deps') } }, plugins: ['tracker'], selection,
    handPolicy: 'native' as const, handSelection: { presetId: 'p-example', revision: 'a'.repeat(64) }, config: { ...selection, plugins: { tracker: { profile: 'current' } } }, projectName: 'CPU hand', identity: { version: '1.0.0' }, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log: (line: string) => lines.push(line) };
  const source = path.join(root, 'owner/app');
  await write('owner/package.json', { private: true, packageManager: 'pnpm@9.15.9' });
  await write('owner/app/package.json', { name: 'sample', type: 'module', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime' } });
  await write('owner/app/index.html', '<html><script type="module" src="./src/main.js"></script></html>');
  await write('owner/app/src/main.js', 'export const value = 42;');
  await write('owner/app/runtime/package.json', { name: '@app/runtime', version: '1.0.0', type: 'module', exports: './index.js' });
  await write('owner/app/runtime/index.js', 'export const createApp = () => {};');
  await write('owner/pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  app:\n    dependencies:\n      '@app/runtime':\n        specifier: file:./runtime\n        version: link:runtime\n  app/runtime: {}\npackages: {}\nsnapshots: {}\n");
  return { root, options, lines, write, source };
}
test('one graph crosses selected owners, measures a neutral summary and reaches Desktop and a station-style target', async t => {
  const f = await fixture(t), staged = await prepareDelivery(f.options, path.join(f.root, 'desktop-input'));
  const summary = JSON.parse(await fs.readFile(path.join(staged.runtimeDir, 'closure-summary.json'), 'utf8'));
  assert.deepEqual(summary.preset, { id: 'p-example', revision: 'a'.repeat(64) });
  const cpu = summary.decisions.find((d: any) => d.id === 'workspace:surface/cpu');
  assert.deepEqual(cpu.requires, ['workspace:tracker/models', 'workspace:surface/terms']); assert.equal(cpu.generation, 'cpu1');
  const excluded = summary.decisions.find((d: any) => d.id === 'workspace:tracker/unused');
  assert.equal(excluded.bytes, null); assert.equal(excluded.files, 0);
  assert.equal(summary.measurements.archiveBytes, null); assert.equal(summary.measurements.peakDiskBytes, null);
  const names = Object.keys(staged.stagedTree!.files).filter(n => n !== 'runtime/closure-summary.json');
  let bytes = 0; for (const name of names) bytes += (await fs.stat(path.join(staged.stagedTree!.root, name))).size;
  assert.equal(summary.totals.payloadBytes, bytes); assert.equal(summary.totals.payloadFiles, names.length);
  assert.equal(JSON.stringify(summary).includes(f.root), false); assert.equal(JSON.stringify(summary).includes(MESH_RUNTIME_RECEIPT), false);
  await stageDesktopPackage(staged, path.join(f.root, 'desktop'));
  assert.equal(await fs.readFile(path.join(f.root, 'desktop/hand-mesh/include/api.h'), 'utf8'), 'REQUIRED HEADER');
  let received: Record<string, string> = {};
  const result = await buildDelivery({ name: 'station-fixture', artifact: containerArtifact, needs: { built: true }, async build(input) {
    received = { ...input.built.files };
    assert.deepEqual(input.project.config?.handProfile, staged.config?.handProfile);
    assert.deepEqual(input.project.config?.handMesh, staged.config?.handMesh);
    const file = path.join(input.out, 'fixture.bin'); await writeContainer(input, file);
    return { file, sizeBytes: 123456 };
  } }, f.options, path.join(f.root, 'station-input'));
  assert.deepEqual(received, staged.stagedTree!.files);
  assert.equal(result.sizeBytes, (await fs.stat(result.file)).size);
  assert.notEqual(result.sizeBytes, 123456);
  assert.ok(f.lines.some(line => line.includes(`target archive bytes: ${result.sizeBytes} measured bytes`)), 'actual output size wins over a target estimate');
});
test('Embed off carries the same CPU/provider closure and correction is omitted with a report, not refused', async t => {
  const f = await fixture(t);
  const staged = await prepareDelivery({ ...f.options, embed: false, launchUrl: 'https://example.test/app/', handCorrection: { version: 1, selected: { owner: 'core', id: 'refiner' }, settings: {} } }, path.join(f.root, 'online'));
  assert.ok(staged.stagedTree!.files['runtime/hand-mesh/include/api.h']);
  assert.ok(staged.stagedTree!.files['plugins/tracker/models.bin']);
  assert.equal((staged.config as any).url, 'https://example.test/app/');
  assert.deepEqual(staged.config?.handMesh, { version: 1, manifest: 'hand-mesh/mesh.json' });
  const summary = JSON.parse(await fs.readFile(path.join(staged.runtimeDir, 'closure-summary.json'), 'utf8'));
  assert.equal(summary.decisions.find((d: any) => d.id === 'correction').status, 'excluded');
  assert.ok(f.lines.some(line => /warning: Correction core\/refiner is not carried/.test(line)));
  assert.equal(staged.handCorrection, undefined);
});
test('Desktop source delivery reuses the native graph independent of Embed and retains checked runtime headers', async t => {
  const f = await fixture(t), tree = await prepareSourceDelivery({ sourceDir: f.source, dependencyRoot: path.join(f.root, 'owner'), native: { ...f.options, embed: false }, log: f.options.log }, path.join(f.root, 'source'));
  assert.ok(tree.files['native/hand-mesh/include/api.h']); assert.ok(tree.files['native/plugins/tracker/models.bin']);
  assert.ok(tree.files['native/closure-summary.json']);
  const config = JSON.parse(await fs.readFile(path.join(tree.root, 'config.json'), 'utf8'));
  assert.equal(config.url, undefined); assert.deepEqual(config.handProfile, f.options.selection.handProfile); assert.ok(config.handMesh);
});
test('None and no-Hand omit mesh without inspecting its unavailable runtime', async t => {
  const f = await fixture(t); await fs.rm(path.join(f.root, 'user'), { recursive: true });
  const none = await prepareDelivery({ ...f.options, mesh: { ...f.options.mesh, choice: { version: 1, selected: null, settings: {} } } }, path.join(f.root, 'none'));
  assert.ok(none.stagedTree!.files['plugins/tracker/models.bin']);
  assert.equal(Object.keys(none.stagedTree!.files).some(n => n.includes('hand-mesh/')), false);
  const selection = { input: 'none', inputs: [], display: 'desktop', platform: '' };
  const noHand = await prepareDelivery({ ...f.options, handPolicy: 'off', plugins: [], pluginDirs: {}, pluginPayloads: {}, selection, config: { ...selection, plugins: {} }, mesh: { ...f.options.mesh, choice: { invalidUnusedChoice: true } } }, path.join(f.root, 'no-hand'));
  assert.equal(Object.keys(noHand.stagedTree!.files).some(n => /hand-mesh|plugins\/tracker|mesh-supervisor/.test(n)), false);
});
test('blocked requirements are logged with a safe prerequisite identity and no artifact is published', async t => {
  const f = await fixture(t); await fs.unlink(path.join(f.root, 'bin/tracker/models.bin'));
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'fail')), /Prerequisite workspace:tracker\/models/);
  assert.ok(f.lines.some(line => /workspace:tracker\/models: blocked/.test(line)));
  assert.equal(f.lines.join('\n').includes(f.root), false);
  await assert.rejects(fs.access(f.options.out));
});
test('legacy v2 inventories are snapshot adapters and cannot change declarations during staging', async t => {
  const f = await fixture(t); await fs.unlink(path.join(f.root, 'provider/xrb-delivery.json'));
  const manifest = { version: 2, files: [{ from: 'bin', include: ['tracker.dll', 'models.bin', 'LICENSE.txt'], redistributable: true }] };
  await f.write('bin/tracker/xrb-runtime.json', manifest);
  const options = { ...f.options, mesh: undefined };
  const closure = await resolvePackagerInputs(options);
  await f.write('bin/tracker/xrb-runtime.json', { ...manifest, files: [{ ...manifest.files[0], include: ['tracker.dll'] }] });
  await assert.rejects(stageResolvedInputs(closure, path.join(f.root, 'legacy-changed')), /provider declaration changed/);
  const next = await resolvePackagerInputs(options);
  await f.write('provider/xrb-delivery.json', { version: 1, nodes: [] });
  await assert.rejects(stageResolvedInputs(next, path.join(f.root, 'new-graph')), /Delivery declaration.*changed/);
});
test('large staged inventories cancel promptly without publishing output or changing saved choices', async t => {
  const f = await fixture(t), controller = new AbortController();
  for (let i = 0; i < 128; i++) await f.write(`bin/tracker/extra/${i}.bin`, Buffer.alloc(4096));
  await f.write('provider/models.json', { version: 2, files: [{ from: 'bin', include: ['models.bin', 'extra/*.bin'], redistributable: true }] });
  const before = JSON.stringify(f.options.mesh.choice), options = { ...f.options, signal: controller.signal };
  const closure = await resolvePackagerInputs(options), timer = setTimeout(() => controller.abort(new Error('Cancelled fixture')), 15), start = Date.now();
  try { await assert.rejects(stageResolvedInputs(closure, path.join(f.root, 'cancelled')), /Cancelled fixture/); }
  finally { clearTimeout(timer); }
  assert.ok(Date.now() - start < 5000); assert.equal(JSON.stringify(f.options.mesh.choice), before);
  await assert.rejects(fs.access(f.options.out));
});
