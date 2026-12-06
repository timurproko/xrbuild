import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { packager } from '../../desktop-package/src/packager.ts';
import { prepareSourceDelivery } from '../src/source-staging.ts';
import { archiveSourceDelivery } from '../src/source-export.ts';
import { inspectZip } from '../src/artifact-zip.ts';
import { scanDeliveryFile } from '../src/delivery-scan.ts';
import { summarizePathFindings } from '../src/vendor-path-reviews.ts';
import { generateVendorPathReviews, vendorPathReviewCli } from '../src/vendor-path-review-generator.ts';
import { vendorBuildFixture, vendorPE } from './vendor-build.fixture.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { packageDeliveryNeeds } from '../src/package-staging.ts';
import { prepareDeliveryDependencies } from '../src/delivery-dependency-setup.ts';
import { REPO } from '../src/env.ts';

async function zipHashes(file: string) {
  const hashes: Record<string, string> = {};
  await inspectZip(file, async (name, bytes) => { const hash = createHash('sha256'); for await (const chunk of bytes) hash.update(chunk); hashes[name] = hash.digest('hex'); });
  return hashes;
}

for (const sidecar of [false, true]) test(`ordinary Desktop Build and native-source ZIP preserve reviewed vendor bytes (${sidecar ? 'CLI sidecar' : 'inline'})`, async t => {
  const f = await vendorBuildFixture(t);
  const files = [{ dependency: 'supplier', dependencyPath: 'library.dll', path: 'library.dll' }];
  if (sidecar) {
    await fs.mkdir(path.join(f.context.sourceRoot, 'LICENSES'));
    await f.write('mapping.json', { version: 1, files });
    await vendorPathReviewCli(['--owner', f.context.sourceRoot, '--dependencies', f.context.dependencyRoot,
      '--files', path.join(f.root, 'mapping.json'), '--reason', 'Reviewed supplier build metadata',
      '--out', path.join(f.context.sourceRoot, f.sidecarPath), '--audit', path.join(f.root, 'audit.json')]);
    f.manifest.vendorPathExceptions = f.sidecarPath;
  } else f.manifest.vendorPathExceptions = (await generateVendorPathReviews({ ...f.context, files, reason: 'Reviewed supplier build metadata' })).declaration;
  await f.save();
  for (const embed of [true, false]) {
    const result = await packager.build({ ...f.options, embed, launchUrl: 'https://example.test/apps/sample/', out: path.join(f.root, `out-${embed}`), workDir: path.join(f.root, `work-${embed}`) });
    const hashes = await zipHashes(result.file);
    assert.equal(hashes['plugins/provider/library.dll'], f.review.sha256);
    assert.equal(Object.keys(hashes).some(name => /vendor-path-review|audit\.json/.test(name)), false);
    assert.equal(Object.keys(hashes).some(name => name.startsWith('app/')), embed);
  }
  const tree = await prepareSourceDelivery(f.sourceOptions, path.join(f.root, 'source-stage'));
  assert.equal(tree.files['native/plugins/provider/library.dll'], f.review.sha256);
  assert.equal(JSON.stringify(tree).includes(f.context.sourceRoot), false);
  const zip = await archiveSourceDelivery(tree, path.join(f.root, 'source-out'), path.join(f.root, 'source-work'), () => {});
  assert.equal((await zipHashes(zip.file))['native/plugins/provider/library.dll'], f.review.sha256);
});

for (const consumer of ['package', 'native-source'] as const) for (const kind of ['missing', 'stale', 'wrong-hash', 'extra-finding', 'unused', 'author-path', 'raw-author-identity'] as const) {
  test(`${consumer} refuses ${kind} through ordinary resolution and staging`, async t => {
    const f = await vendorBuildFixture(t, true);
    if (kind === 'missing') delete f.manifest.vendorPathExceptions;
    if (kind === 'stale') await f.replace(vendorPE([]));
    if (kind === 'wrong-hash') f.review.sha256 = '0'.repeat(64);
    if (kind === 'extra-finding') await f.replace(vendorPE(['R:/supplier/build/library.cpp', 'S:/extra/build/source.cpp']));
    if (kind === 'unused') f.review.path = 'unused.dll';
    if (kind === 'author-path' || kind === 'raw-author-identity') {
      await f.replace(vendorPE(['R:/supplier/build/library.cpp', kind === 'author-path'
        ? `${f.root.replaceAll('\\', '/')}/author/private/source.cpp` : `opaque[]${path.basename(f.root)}!?opaque`]));
      // Even malicious exact review of all these bytes cannot authorize protected findings.
      f.review.findings = summarizePathFindings((await scanDeliveryFile(f.source, 'library.dll', true, undefined, true)).paths);
    }
    await f.save(); await f.write('out/keep.txt', 'existing publication');
    const run = consumer === 'package' ? () => packager.build(f.options) : () => prepareSourceDelivery(f.sourceOptions, path.join(f.root, 'source-stage'));
    await assert.rejects(run(), /absolute author path|exact finding set|per-file pin|Unused|protected author path/);
    assert.deepEqual(await fs.readdir(f.options.out), ['keep.txt']);
    assert.equal(await fs.readFile(path.join(f.options.out, 'keep.txt'), 'utf8'), 'existing publication');
  });
}

test('changing a selected review sidecar after resolution cannot be adopted during staging', async t => {
  const f = await vendorBuildFixture(t, true);
  f.options.log = message => {
    if (message === 'pipeline: stage') writeFileSync(path.join(f.context.sourceRoot, f.sidecarPath), JSON.stringify({ version: 1, files: [{ ...f.review, reason: 'Changed after resolution' }] }));
  };
  await assert.rejects(packager.build(f.options), /pins\/declaration changed/);
});

test('catalogue CLI and bounded sidecar deliver 618 independently pinned prepared-runtime files through Build and native-source staging', async t => {
  const f = await vendorBuildFixture(t), pins: Record<string, string> = { 'supplier/library.dll': f.review.sha256 };
  const catalogue: any = { version: 1, generation: 'cpu1', coreRevision: 'a'.repeat(40), scope: 'Selected runtime', files: [] };
  for (let n = 0; n < 618; n++) {
    const relative = `python/Lib/site-packages/module${n}.pyd`, bytes = Buffer.from(`R:/supplier/build/file-${n}.cpp\0`);
    const hash = createHash('sha256').update(bytes).digest('hex'); pins[`supplier/${relative}`] = hash;
    await f.write(`dependencies/supplier/${relative}`, bytes); await f.write(`user/plugins/surface/cpu1/${relative}`, bytes);
    catalogue.files.push({ path: relative, sha256: hash, packaged: true, findings: ['absolute author path'] });
  }
  for (let n = 0; n < 11; n++) catalogue.files.push({ path: `omitted/console${n}.exe`, sha256: '0'.repeat(64), packaged: false, findings: ['absolute author path', 'build-tool marker'] });
  await f.write('owner/deps.lock.json', pins); await f.write('catalogue.json', catalogue); await fs.mkdir(path.join(f.context.sourceRoot, 'LICENSES'));
  const sidecar = 'LICENSES/cpu-path-reviews.json';
  await vendorPathReviewCli(['--owner', f.context.sourceRoot, '--dependencies', f.context.dependencyRoot,
    '--catalog', path.join(f.root, 'catalogue.json'), '--dependency', 'supplier', '--reason', 'Reviewed supplier build metadata',
    '--out', path.join(f.context.sourceRoot, sidecar), '--audit', path.join(f.root, 'cpu-audit.json')]);
  const generated = JSON.parse(await fs.readFile(path.join(f.context.sourceRoot, sidecar), 'utf8'));
  assert.equal(generated.files.length, 618);
  assert.ok(Buffer.byteLength(JSON.stringify(generated)) > 65536, 'sidecar does not enlarge the payload manifest boundary');
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'cpu1' }, capabilities: [], packagePolicy: { version: 1 }, settingsVersion: 1 });
  await f.write('user/plugins/surface/cpu1/worker.exe', 'neutral worker'); await f.write('user/plugins/surface/cpu1/LICENSE.txt', 'Supplier notices');
  await f.write('owner/xrb-mesh-payload.json', { version: 2, notices: ['LICENSE.txt'], files: [{ from: 'runtime', include: ['**/*'], redistributable: true }], vendorPathExceptions: sidecar });
  const runtime = path.join(f.root, 'user/plugins/surface/cpu1'), owner = { owner: 'workspace:surface', sourceRoot: f.context.sourceRoot, declaration };
  await f.write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await meshRuntimeReceipt(owner, runtime));
  f.options.mesh = { catalog: { selected: [{ key: owner.owner, ...f.context, meta: { handMesh: declaration } }] } as any,
    choice: { version: 1, selected: { owner: owner.owner, id: declaration.id }, settings: {} }, userRoot: path.join(f.root, 'user') };
  f.options.handPolicy = 'native';
  const built = await packager.build(f.options), hashes = await zipHashes(built.file);
  assert.equal(Object.keys(hashes).filter(name => /^hand-mesh\/python\/.+\.pyd$/.test(name)).length, 618);
  const tree = await prepareSourceDelivery(f.sourceOptions, path.join(f.root, 'source-stage'));
  assert.equal(Object.keys(tree.files).filter(name => /^native\/hand-mesh\/python\/.+\.pyd$/.test(name)).length, 618);
  assert.equal(Object.keys(tree.files).some(name => /cpu-path-reviews|catalogue|cpu-audit/.test(name)), false);
});

test('sidecar review references refuse traversal, hidden metadata and absent files', async t => {
  for (const reference of ['../review.json', '.hidden.json', 'LICENSES/missing.json']) {
    const f = await vendorBuildFixture(t); f.manifest.vendorPathExceptions = reference; await f.save();
    await assert.rejects(packager.build(f.options), /forbidden|nonportable|ENOENT/);
  }
});

test('a mesh layer reaching its dependency only through reviewed vendor paths gets it prepared by its plugin on Build, then resolves', async t => {
  const f = await vendorBuildFixture(t), workspace = path.join(f.root, 'ws'), plugin = 'ws/plugins/surface', dependencyRoot = path.join(workspace, 'third_party');
  const sourceRoot = path.join(f.root, plugin), pins: Record<string, string> = {};
  const catalogue: any = { version: 1, generation: 'cpu1', coreRevision: 'a'.repeat(40), scope: 'Selected runtime', files: [] };
  for (let n = 0; n < 3; n++) {
    const relative = `python/Lib/module${n}.pyd`, bytes = Buffer.from(`R:/supplier/build/file-${n}.cpp\0`);
    const hash = createHash('sha256').update(bytes).digest('hex'); pins[`surface-cpu/${relative}`] = hash;
    for (const root of ['ws/third_party/surface-cpu', 'user/plugins/surface/cpu1', 'supplier-archive']) await f.write(`${root}/${relative}`, bytes);
    catalogue.files.push({ path: relative, sha256: hash, packaged: true, findings: ['absolute author path'] });
  }
  await f.write(`${plugin}/deps.json`, [{ id: 'cpu', kind: 'dir', dest: 'surface-cpu' }]); await f.write(`${plugin}/deps.lock.json`, pins);
  await f.write('catalogue.json', catalogue); await fs.mkdir(path.join(sourceRoot, 'LICENSES'));
  const sidecar = 'LICENSES/cpu-path-reviews.json';
  await vendorPathReviewCli(['--owner', sourceRoot, '--dependencies', dependencyRoot, '--catalog', path.join(f.root, 'catalogue.json'), '--dependency', 'cpu',
    '--reason', 'Reviewed supplier build metadata', '--out', path.join(sourceRoot, sidecar), '--audit', path.join(f.root, 'cpu-audit.json')]);
  await fs.rm(path.join(dependencyRoot, 'surface-cpu'), { recursive: true });
  const raw = { version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'cpu1' }, capabilities: [], packagePolicy: { version: 1 }, settingsVersion: 1 };
  const declaration = handMeshDeclaration(raw), owner = { owner: 'workspace:surface', sourceRoot, declaration };
  await f.write('user/plugins/surface/cpu1/worker.exe', 'neutral worker'); await f.write('user/plugins/surface/cpu1/LICENSE.txt', 'Supplier notices');
  await f.write(`${plugin}/xrb-mesh-payload.json`, { version: 2, notices: ['LICENSE.txt'], files: [{ from: 'runtime', include: ['**/*'], redistributable: true }], vendorPathExceptions: sidecar });
  f.options.mesh = { catalog: { selected: [{ key: owner.owner, sourceRoot, dependencyRoot, meta: { handMesh: declaration } }] } as any,
    choice: { version: 1, selected: { owner: owner.owner, id: declaration.id }, settings: {} }, userRoot: path.join(f.root, 'user') };
  f.options.handPolicy = 'native';
  const needs = packageDeliveryNeeds(f.options), lines: string[] = [];
  assert.equal(needs.mesh?.key, 'workspace:surface');
  const prepare = () => prepareDeliveryDependencies([...needs.owners, needs.mesh!], needs.use, { core: REPO, workspace, log: line => lines.push(line) });
  // Without the plugin's preparation, Build refuses before resolution, naming the plugin and its dependency.
  await f.write(`${plugin}/xrb-plugin.json`, { title: 'Surface', type: 'plugin', version: '1.0.0', handMesh: raw });
  await assert.rejects(prepare(), /^Error: workspace:surface: dependency cpu is not prepared \(surface-cpu\/python\/Lib\/module0\.pyd is missing\)/);
  await f.write(`${plugin}/xrb-plugin.json`, { title: 'Surface', type: 'plugin', version: '1.0.0', handMesh: raw, exports: { 'delivery-dependency-setup': './prepare-deps.mjs' } });
  await f.write(`${plugin}/prepare-deps.mjs`, `import fs from 'node:fs/promises'; import path from 'node:path';
export async function prepare(options) { await fs.cp(${JSON.stringify(path.join(f.root, 'supplier-archive'))}, path.join(options.dependencyRoot, options.dependency.dest), { recursive: true }); }`);
  await prepare();
  assert.deepEqual(lines, ['preparing dependency cpu of workspace:surface (surface-cpu/python/Lib/module0.pyd is missing)', 'prepared dependency cpu of workspace:surface']);
  await f.write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await meshRuntimeReceipt(owner, path.join(f.root, 'user/plugins/surface/cpu1')));
  const hashes = await zipHashes((await packager.build(f.options)).file);
  assert.equal(Object.keys(hashes).filter(name => /^hand-mesh\/python\/.+\.pyd$/.test(name)).length, 3);
});
