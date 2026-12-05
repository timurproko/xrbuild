import fs from 'node:fs/promises';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { resolveMeshPackage, type MeshPackageInput } from '../src/hand-mesh-package.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { resolvePackagerInputs, stageResolvedInputs } from '../src/package-staging.ts';
import { bindPrerequisiteResources } from '../src/prerequisite-resources.ts';
import { verifyDelivery } from '../src/delivery-gates.ts';
import { stagedContentFingerprint } from '../src/package-content.ts';
import { surfacePrerequisite } from './user-prerequisite.fixture.ts';

export async function prerequisitePackageFixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'prerequisite-package-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const write = async (name: string, value: any) => { const file = path.join(root, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); return file; };
  await write('app/index.html', '<!doctype html><title>Surface</title>Surface');
  await write('host/app-host.exe', 'HOST'); await write('host/mesh-supervisor.exe', 'SUPERVISOR');
  await write('layer/xrb-mesh-payload.json', { version: 2, notices: ['LICENSE.txt'], files: [{ from: 'runtime', include: ['engine/tool.exe', 'LICENSE.txt'], redistributable: true }] });
  await write('user/plugins/surface/g1/engine/tool.exe', 'NEUTRAL ENGINE AND CONVERTER');
  await write('user/plugins/surface/g1/LICENSE.txt', 'Component notices');
  await write('local-data/SurfaceData/data.bin', 'USER DATA MUST NEVER SHIP');
  await write('author/archive.zip', 'SOURCE ARCHIVE MUST NEVER SHIP');
  const runtime = path.join(root, 'user/plugins/surface/g1'), sourceRoot = path.join(root, 'layer');
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'engine/tool.exe', args: [], runtime: { id: 'surface', generation: 'g1' },
    capabilities: [], packagePolicy: { version: 1, prerequisite: surfacePrerequisite() }, settingsVersion: 1 });
  const owner = { key: 'workspace:surface', sourceRoot, dependencyRoot: path.join(root, 'dependencies'), meta: { handMesh: declaration } };
  const receipt = async () => write(`user/plugins/surface/g1/${MESH_RUNTIME_RECEIPT}`, await meshRuntimeReceipt({ owner: owner.key, sourceRoot, declaration }, runtime));
  await receipt();
  const mesh: MeshPackageInput = { catalog: { selected: [owner] } as any, userRoot: path.join(root, 'user'), choice: { version: 1, selected: { owner: owner.key, id: 'surface' }, settings: {} } };
  const selection = { input: 'simulated', inputs: ['simulated'], display: 'desktop', platform: '' };
  const options = { mesh, app: path.join(root, 'app'), runtimeDir: path.join(root, 'host'), plugins: [], selection, handPolicy: 'native' as const,
    config: { ...selection, plugins: {} }, projectName: 'Surface', identity: { version: '1.0.0' }, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
  return { root, write, receipt, options, declaration };
}

/** Tests compose lower-level checked staging only. No production capability bypass or fake capable host is installed. */
export async function stagePrerequisiteFixture(f: Awaited<ReturnType<typeof prerequisitePackageFixture>>, folder: string, embed = true) {
  const p = f.declaration.packagePolicy!.prerequisite;
  delete f.declaration.packagePolicy!.prerequisite; await f.receipt();
  const options = { ...f.options, embed, publication: { publisher: 'web', id: 'surface' }, launchUrl: 'https://example.test/surface/' };
  const closure = await resolvePackagerInputs(options);
  f.declaration.packagePolicy!.prerequisite = p; await f.receipt();
  closure.mesh = await resolveMeshPackage(f.options.mesh, f.options.runtimeDir);
  closure.config!.handMesh = { version: 1, manifest: 'hand-mesh/mesh.json', prerequisite: { version: 1, id: p!.id, view: 'prerequisites/index.html' } };
  const staged = await stageResolvedInputs(closure, folder);
  const resourceContext = await bindPrerequisiteResources(closure.mesh!.resources!, folder, staged.stagedTree!.files);
  await verifyDelivery(folder, staged.stagedTree!.files, () => {}, 'package', undefined, undefined, resourceContext);
  staged.stagedTree = { ...staged.stagedTree!, fingerprint: await stagedContentFingerprint(folder) };
  return { staged, mesh: closure.mesh!, resourceContext };
}
