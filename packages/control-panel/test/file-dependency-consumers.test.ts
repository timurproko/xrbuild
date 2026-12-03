import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { vendorBuildFixture, vendorPE } from './vendor-build.fixture.ts';
import { peFixture } from './pe.fixture.ts';
import { generateVendorPathReviews } from '../src/vendor-path-review-generator.ts';
import { scanDeliveryFile } from '../src/delivery-scan.ts';
import { summarizePathFindings } from '../src/vendor-path-reviews.ts';
import { buildDelivery, prepareDelivery } from '../src/build-pipeline.ts';
import { prepareSourceDelivery } from '../src/source-staging.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { inspectZip } from '../src/artifact-zip.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';

async function fixture(t: TestContext, sidecar = false) {
  const f = await vendorBuildFixture(t, sidecar), id = 'supplier.1.2.3';
  const dep = { id, kind: 'file', dest: 'supplier/library.dll' };
  await f.write('owner/deps.json', { sources: [dep] });
  f.manifest.files[1].from = `dependency:${id}`;
  const generated = await generateVendorPathReviews({ ...f.context, files: [{ dependency: id, dependencyPath: 'library.dll', path: 'library.dll' }], reason: 'Reviewed supplier build metadata' });
  Object.assign(f.review, generated.declaration!.files[0]);
  if (!sidecar) f.manifest.vendorPathExceptions = { version: 1, files: [f.review] };
  await f.save();
  return { ...f, dep, id };
}
async function zipHashes(file: string) {
  const hashes: Record<string, string> = {};
  await inspectZip(file, async (name, bytes) => { const hash = createHash('sha256'); for await (const chunk of bytes) hash.update(chunk); hashes[name] = hash.digest('hex'); });
  return hashes;
}

for (const sidecar of [false, true]) test(`generated file-kind reviews reach real Desktop Build and native-source staging (${sidecar ? 'sidecar' : 'inline'})`, async t => {
  const f = await fixture(t, sidecar);
  for (const embed of [true, false]) {
    const result = await packager.build({ ...f.options, embed, launchUrl: 'https://example.test/apps/sample/', out: path.join(f.root, `out-${embed}`), workDir: path.join(f.root, `work-${embed}`) });
    const hashes = await zipHashes(result.file);
    assert.equal(hashes['plugins/provider/library.dll'], f.hash);
    assert.equal(Object.keys(hashes).some(name => /review|audit/.test(name)), false);
  }
  const source = await prepareSourceDelivery(f.sourceOptions, path.join(f.root, 'source-stage'));
  assert.equal(source.files['native/plugins/provider/library.dll'], f.hash);
});

const failures = ['wrong-hash', 'extra-finding', 'missing-finding', 'count', 'digest', 'unused', 'author-path', 'raw-author-identity', 'credential', 'key-content', 'key-name', 'dot-file', 'wrong-file', 'other-dependency', 'child', 'directory', 'unreviewed-copy'] as const;
for (const kind of failures) test(`real Build refuses file-kind ${kind} before target entry and preserves output`, async t => {
  const f = await fixture(t);
  if (kind === 'wrong-hash') f.review.sha256 = '0'.repeat(64);
  if (kind === 'extra-finding') await f.replace(vendorPE(['R:/supplier/build/library.cpp', 'S:/extra/build/source.cpp']));
  if (kind === 'missing-finding') await f.replace(vendorPE([]));
  if (kind === 'count') f.review.findings.count++;
  if (kind === 'digest') f.review.findings.sha256 = '0'.repeat(64);
  if (kind === 'unused') f.review.path = 'missing.dll';
  if (['author-path', 'raw-author-identity', 'credential', 'key-content'].includes(kind)) {
    const text = kind === 'author-path' ? `${f.root.replaceAll('\\', '/')}/author/private/source.cpp`
      : kind === 'raw-author-identity' ? `opaque[]${path.basename(f.root)}!?opaque`
      : kind === 'credential' ? 'password=actual-secret-value' : '-----BEGIN PRIVATE KEY-----';
    await f.replace(vendorPE(['R:/supplier/build/library.cpp', text]));
    f.review.findings = summarizePathFindings((await scanDeliveryFile(f.source, 'library.dll', true, undefined, true)).paths);
  }
  if (kind === 'key-name' || kind === 'dot-file') {
    const name = kind === 'key-name' ? 'private.key' : '.hidden.dll';
    await f.write(`dependencies/supplier/${name}`, await fs.readFile(f.source));
    await f.write('owner/deps.json', [{ ...f.dep, dest: `supplier/${name}` }]);
    await f.write('owner/deps.lock.json', { [`supplier/${name}`]: f.hash });
    f.manifest.files[1].include = [name]; f.review.path = name; f.review.dependencyPath = name;
  }
  if (kind === 'wrong-file' || kind === 'child') {
    await f.write('dependencies/supplier/other.dll', await fs.readFile(f.source));
    f.review.dependencyPath = kind === 'child' ? 'library.dll/child.dll' : 'other.dll';
  }
  if (kind === 'other-dependency') {
    await f.write('dependencies/other/library.dll', await fs.readFile(f.source));
    await f.write('owner/deps.json', [f.dep, { id: 'other', kind: 'file', dest: 'other/library.dll' }]);
    await f.write('owner/deps.lock.json', { 'supplier/library.dll': f.hash, 'other/library.dll': f.hash });
    f.review.dependency = 'other';
  }
  if (kind === 'directory') { await fs.unlink(f.source); await fs.mkdir(f.source); await fs.writeFile(path.join(f.source, 'child.dll'), vendorPE()); }
  if (kind === 'unreviewed-copy') f.manifest.files.push({ ...f.manifest.files[1], to: 'engine' });
  await f.save(); await f.write('out/keep.txt', 'existing publication');
  let entered = false;
  await assert.rejects(buildDelivery({ name: 'must-not-enter', needs: { built: true }, async build() { entered = true; throw new Error('target entered'); } }, f.options, path.join(f.root, 'build-stage')), /pin|exact finding|Unused|protected author path|credential|private-key|forbidden|nonportable|mapping|regular|absolute author path|non-dependency/);
  assert.equal(entered, false);
  assert.deepEqual(await fs.readdir(f.options.out), ['keep.txt']);
  assert.equal(await fs.readFile(path.join(f.options.out, 'keep.txt'), 'utf8'), 'existing publication');
});

for (const change of ['changed', 'missing', 'unused'] as const) test(`a second exact file review remains mandatory when its copy is ${change}`, async t => {
  const f = await fixture(t), folder = path.join(f.root, 'build-stage');
  f.manifest.vendorPathExceptions.files.push({ ...f.review, path: 'engine/library.dll' });
  if (change !== 'unused') f.manifest.files.push({ ...f.manifest.files[1], to: 'engine' });
  await f.save(); await f.write('out/keep.txt', 'existing publication');
  if (change !== 'unused') f.options.log = message => {
    if (message !== 'pipeline: verify') return;
    const staged = path.join(folder, 'plugins/provider/engine/library.dll');
    if (change === 'changed') writeFileSync(staged, 'changed second copy'); else unlinkSync(staged);
  };
  let entered = false;
  await assert.rejects(buildDelivery({ name: 'must-not-enter', needs: { built: true }, async build() { entered = true; throw new Error('target entered'); } }, f.options, folder), change === 'unused' ? /Unused/ : /content changed|exact finding|missing declared|unused reviewed/);
  assert.equal(entered, false);
  assert.equal(await fs.readFile(path.join(f.options.out, 'keep.txt'), 'utf8'), 'existing publication');
});

for (const kind of ['file', 'dir'] as const) test(`ten pinned compiler-runtime DLLs pass in two loader locations using ${kind} pins and separate reviews`, async t => {
  const f = await fixture(t), sources: any[] = [f.dep], pins: Record<string, string> = { 'supplier/library.dll': f.hash }, inputs = [];
  await f.write('owner/bin/LICENSE.txt', 'Supplier runtime redistribution notice');
  f.manifest.files[0].include.push('LICENSE.txt'); f.manifest.notices = ['LICENSE.txt'];
  if (kind === 'dir') sources.push({ id: 'compiler-runtime.14.51', kind, dest: 'redist' });
  for (let n = 0; n < 10; n++) {
    // Neutral stand-ins for separately pinned redistributables; no machine-installed SDK discovery.
    const name = `support${n}.dll`, id = kind === 'file' ? `compiler-runtime.14.51.${n}` : 'compiler-runtime.14.51';
    const bytes = vendorPE([`R:/compiler-publisher/build/unit${n}.cpp`]);
    const hash = createHash('sha256').update(bytes).digest('hex'); pins[`redist/${name}`] = hash;
    await f.write(`dependencies/redist/${name}`, bytes);
    if (kind === 'file') sources.push({ id, kind, dest: `redist/${name}` });
    for (const to of ['.', 'engine']) {
      f.manifest.files.push({ from: `dependency:${id}`, include: [name], to, redistributable: true });
      inputs.push({ dependency: id, dependencyPath: name, path: to === '.' ? name : `${to}/${name}` });
    }
  }
  await f.write('owner/deps.json', { sources }); await f.write('owner/deps.lock.json', pins);
  const generated = await generateVendorPathReviews({ ...f.context, files: inputs, reason: 'Reviewed compiler runtime supplier paths' });
  assert.equal(generated.declaration!.files.length, 20);
  f.manifest.vendorPathExceptions = { version: 1, files: [f.review, ...generated.declaration!.files] }; await f.save();
  const result = await packager.build(f.options), hashes = await zipHashes(result.file);
  assert.equal(Object.keys(hashes).filter(name => /support\d+\.dll$/.test(name)).length, 20);
  for (let n = 0; n < 10; n++) for (const prefix of ['', 'engine/']) assert.equal(hashes[`plugins/provider/${prefix}support${n}.dll`], pins[`redist/support${n}.dll`]);
  const source = await prepareSourceDelivery(f.sourceOptions, path.join(f.root, 'source-stage'));
  assert.equal(Object.keys(source.files).filter(name => /support\d+\.dll$/.test(name)).length, 20);
  f.manifest.vendorPathExceptions.files.pop(); await f.save();
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'missing-review-stage')), /absolute author path/);
});

test('prepared file-kind copies retain independent pins through real Build and native-source consumers', async t => {
  const f = await fixture(t);
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'cpu1' }, capabilities: [], packagePolicy: { version: 1 }, settingsVersion: 1 });
  const runtime = path.join(f.root, 'user/plugins/surface/cpu1'), owner = { owner: 'workspace:surface', sourceRoot: f.context.sourceRoot, declaration };
  await f.write('user/plugins/surface/cpu1/worker.exe', peFixture(['kernel32.dll']));
  await f.write('user/plugins/surface/cpu1/library.dll', await fs.readFile(f.source));
  await f.write('user/plugins/surface/cpu1/LICENSE.txt', 'Supplier runtime notice');
  await f.write('owner/xrb-mesh-payload.json', { version: 2, notices: ['LICENSE.txt'], files: [{ from: 'runtime', include: ['worker.exe', 'library.dll', 'LICENSE.txt'], redistributable: true }], vendorPathExceptions: { version: 1, files: [f.review] } });
  await f.write(`user/plugins/surface/cpu1/${MESH_RUNTIME_RECEIPT}`, await meshRuntimeReceipt(owner, runtime));
  f.options.mesh = { catalog: { selected: [{ key: owner.owner, ...f.context, meta: { handMesh: declaration } }] } as any, choice: { version: 1, selected: { owner: owner.owner, id: declaration.id }, settings: {} }, userRoot: path.join(f.root, 'user') };
  f.options.handPolicy = 'native';
  const result = await packager.build(f.options);
  assert.equal((await zipHashes(result.file))['hand-mesh/library.dll'], f.hash);
  const tree = await prepareSourceDelivery(f.sourceOptions, path.join(f.root, 'source-stage'));
  assert.equal(tree.files['native/hand-mesh/library.dll'], f.hash);
  await f.write('owner/deps.lock.json', {});
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'missing-pin-stage')), /pin|changed/);
});
