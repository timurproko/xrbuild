// Faster package passes keep every content check: one prerequisite verification, root-level overlap checks,
// per-pass ancestor checks, a fingerprint bound to the declared inventory, hashed copies and a bounded pool.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { resolvePackagerInputs, stageResolvedInputs } from '../src/package-staging.ts';
import { assertPackageDestination } from '../src/package-content.ts';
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
