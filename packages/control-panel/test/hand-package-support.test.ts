import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { handPackageSupport, meshPackageReason, CPU_PACKAGE_REASON, portableCorrectionWarning } from '../src/hand-package-support.ts';
import { handBuildReason } from '../ui/hand-package-support.js';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { prepareDelivery } from '../src/build-pipeline.ts';

const raw = () => ({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'cpu1' }, capabilities: [], settingsVersion: 1,
  settings: [{ key: 'compute', label: 'Processor', type: 'select', default: 'threaded', options: [{ value: 'threaded', label: 'CPU' }, { value: 'accelerated', label: 'Other' }] }],
  packagePolicy: { version: 1, execution: { setting: 'compute', values: ['threaded'] } } });
const choice = (compute = 'threaded') => ({ version: 1, selected: { owner: 'workspace:surface', id: 'surface' }, settings: { 'workspace:surface/surface': { version: 1, values: { compute } } } });

test('CPU support is declared using schema-valid values, not assumed device names or values', () => {
  const d = handMeshDeclaration(raw()), plugins = [{ owner: 'workspace:surface', id: d.id, declaration: d }];
  assert.equal(meshPackageReason(d, { compute: 'threaded' }), null);
  assert.equal(meshPackageReason(d, { compute: 'accelerated' }), CPU_PACKAGE_REASON);
  const support = handPackageSupport(choice('accelerated'), plugins);
  assert.equal(support.reason, CPU_PACKAGE_REASON);
  assert.equal(handBuildReason({ usesHands: true, support }), CPU_PACKAGE_REASON);
  assert.equal(handBuildReason({ usesHands: false, support }), null);
  assert.equal(handBuildReason({ usesHands: true, support: handPackageSupport(choice(), plugins) }), null);
  const disabled = { ...choice('accelerated'), enabled: false };
  assert.equal(handPackageSupport(disabled, plugins).reason, null);
  assert.equal(handBuildReason({ usesHands: true, support: handPackageSupport(disabled, plugins) }), null);
  assert.match(handBuildReason({ usesHands: true, support: null })!, /Checking/);
  assert.match(meshPackageReason(handMeshDeclaration({ ...raw(), packagePolicy: undefined }), {})!, /does not declare CPU/);
});
test('package policy refuses invalid selectors, values, fields, versions and unsafe launch descriptors', () => {
  for (const packagePolicy of [ { version: 2 }, { version: 1, fallback: 'other' }, { version: 1, execution: { setting: 'unknown', values: ['threaded'] } },
    { version: 1, execution: { setting: 'compute', values: ['undefined'] } }, { version: 1, execution: { setting: 'compute', values: [] } },
    { version: 1, launch: { program: '../engine.exe', cwd: '.', args: [] } }, { version: 1, launch: { program: 'engine.exe', cwd: '.', args: ['C:/author/runtime'] } },
    { version: 1, launch: { program: 'engine.exe', cwd: '.', args: ['--runtime=../../escape'] } },
    { version: 1, launch: { program: 'engine.exe', cwd: '.', args: ['https://example.test/model'] } } ]) {
    assert.throws(() => handMeshDeclaration({ ...raw(), packagePolicy }), /Invalid/);
  }
  assert.match(meshPackageReason(handMeshDeclaration(raw()), {}, 2)!, /schema review/);
});
test('correction omission is separate from CPU policy and the pill has no package-specific state', async () => {
  const plugins = [{ owner: 'workspace:surface', id: 'surface', declaration: handMeshDeclaration(raw()) }];
  const support = handPackageSupport(choice(), plugins);
  assert.match(portableCorrectionWarning({ version: 1, selected: { owner: 'core', id: 'refiner' }, settings: {} })!, /Correction core\/refiner is not carried/);
  assert.equal(handBuildReason({ usesHands: true, support }), null);
  const source = await fs.readFile(new URL('../ui/app.js', import.meta.url), 'utf8');
  const readiness = source.slice(source.indexOf('function handPresetReadiness('), source.indexOf('const handPresetStatus'));
  assert.doesNotMatch(readiness, /packageSupport|Not supported|handBuildReason/);
  assert.match(source, /data-build-hand-guard data-tooltip=/);
  assert.match(source, /handPresetStatus\.get\(id\) !== request/);
});
async function fixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'cpu-package-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const write = async (name: string, value: unknown) => { const file = path.join(root, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); return file; };
  await write('app/index.html', '<html>CPU fixture</html>'); await write('host/app-host.exe', 'HOST'); await write('host/mesh-supervisor.exe', 'SUPERVISOR');
  await write('layer/xrb-mesh-payload.json', { version: 2, notices: ['LICENSE.txt'], files: [{ from: 'runtime', include: ['worker.exe', 'LICENSE.txt'], redistributable: true }] });
  await write('user/plugins/surface/cpu1/LICENSE.txt', 'TERMS'); await write('user/plugins/surface/cpu1/worker.exe', 'CPU');
  const declaration = handMeshDeclaration(raw()), sourceRoot = path.join(root, 'layer');
  const owner = { key: 'workspace:surface', sourceRoot, dependencyRoot: path.join(root, 'deps'), meta: { handMesh: declaration } };
  const runtime = path.join(root, 'user/plugins/surface/cpu1');
  const receipt = () => meshRuntimeReceipt({ owner: owner.key, sourceRoot, declaration }, runtime);
  await write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await receipt());
  const selection = { input: 'simulated', display: 'desktop', platform: '' };
  const options = { mesh: { catalog: { selected: [owner] } as any, choice: choice(), userRoot: path.join(root, 'user') }, app: path.join(root, 'app'), runtimeDir: path.join(root, 'host'), plugins: [], selection,
    handPolicy: 'native' as const, config: { ...selection, plugins: {} }, projectName: 'CPU', identity: {}, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
  return { root, options, write, receipt, runtime, declaration };
}
test('non-CPU refusal matches UI before runtime access; CPU preserves preset and never visits optional generations', async t => {
  const f = await fixture(t), original = JSON.stringify(f.options.mesh.choice);
  await f.write('user/plugins/surface/optional/credentials.key', 'NEVER SCAN');
  const staged = await prepareDelivery(f.options, path.join(f.root, 'cpu'));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(staged.runtimeDir, 'hand-mesh/mesh.json'), 'utf8')).settings, { compute: 'threaded' });
  assert.equal(JSON.stringify(f.options.mesh.choice), original);
  await fs.rm(f.runtime, { recursive: true });
  await assert.rejects(prepareDelivery({ ...f.options, mesh: { ...f.options.mesh, choice: choice('accelerated') } }, path.join(f.root, 'non-cpu')), { message: CPU_PACKAGE_REASON });
  await assert.rejects(fs.access(f.options.out));
});
test('ordinary source-contained mesh payloads also require explicit redistribution approval', async t => {
  const f = await fixture(t); f.declaration.runtime = undefined;
  await f.write('layer/worker.exe', 'CPU');
  await f.write('layer/xrb-mesh-payload.json', { version: 2, files: [{ from: 'runtime', include: ['worker.exe'] }] });
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'unapproved')), /not approved for redistribution/);
});
test('CPU generation integrity remains required and package launch must be inventoried', async t => {
  const f = await fixture(t);
  await f.write('user/plugins/surface/cpu1/worker.exe', 'MODIFIED');
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'changed')), /changed/);
  await f.write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
  f.declaration.packagePolicy!.launch = { program: 'missing.exe', cwd: '.', args: [] };
  await f.write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await f.receipt());
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'missing-launch')), /omits its launch program/);
});
