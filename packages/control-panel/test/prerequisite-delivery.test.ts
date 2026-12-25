import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { prepareDelivery, buildDelivery } from '../src/build-pipeline.ts';
import { resolveMeshPackage } from '../src/hand-mesh-package.ts';
import { digest } from '../src/package-content.ts';
import { bindPrerequisiteResources, buildPrerequisiteResources, resourceHash, SETUP_RESOURCE_PREFIX } from '../src/prerequisite-resources.ts';
import { prerequisiteHostMetadata, assertPrerequisiteHost, assertPrerequisiteTarget } from '../src/prerequisite-support.ts';
import { verifyDelivery } from '../src/delivery-gates.ts';
import { artifactInventory, reconcileArtifact, inspectInstalledFolder } from '../src/hosted-artifact.ts';
import { desktopArtifact, stageDesktopPackage } from '@xr-build/desktop-package/testing';
import { prerequisitePackageFixture, stagePrerequisiteFixture } from './prerequisite-package.fixture.ts';

test('closure contains inventoried converter/resources, not provisioned user data or author inputs, for both Embed values', async t => {
  const f = await prerequisitePackageFixture(t), manifests: string[] = [];
  const helpLink = { text: 'Download here', url: 'https://example.org/models' };
  f.declaration.packagePolicy!.prerequisite!.helpLink = helpLink; await f.receipt();
  for (const embed of [true, false]) {
    const { staged } = await stagePrerequisiteFixture(f, path.join(f.root, `staged-${embed}`), embed);
    const manifest = await fs.readFile(path.join(staged.runtimeDir, 'hand-mesh/mesh.json'), 'utf8'); manifests.push(manifest);
    assert.equal(JSON.parse(manifest).prerequisite.check.program, 'engine/tool.exe');
    assert.equal(JSON.parse(manifest).prerequisite.store.child, 'SurfaceData');
    assert.deepEqual(JSON.parse(manifest).prerequisite.helpLink, helpLink, 'only declared help metadata survives the checked closure');
    assert.equal('helpLink' in (staged.config?.handMesh?.prerequisite ?? {}), false, 'host config remains a manifest/view reference, not a second help declaration');
    assert.equal(Object.keys(staged.stagedTree!.files).filter(p => p.startsWith(SETUP_RESOURCE_PREFIX)).length, 6);
    assert.equal(Object.isFrozen(staged.config?.handMesh?.prerequisite), true);
    const all = await Promise.all(Object.keys(staged.stagedTree!.files).map(p => fs.readFile(path.join(staged.stagedTree!.root, p), 'utf8')));
    assert.doesNotMatch(all.join('\n'), /USER DATA MUST NEVER SHIP|SOURCE ARCHIVE MUST NEVER SHIP|mesh-runtime-receipt|local-data|archive.zip/);
    assert.equal(all.join('\n').includes(f.root), false);
    assert.equal(all.join('\n').includes(resourceHash('USER DATA MUST NEVER SHIP')), false, 'no user data digest leaks');
    assert.equal(staged.mesh, undefined, 'author catalog/paths are not target metadata');
  }
  assert.equal(manifests[0], manifests[1]);
});
test('program/cwd operands missing from actual CPU payload and unsupported native exports refuse', async t => {
  const f = await prerequisitePackageFixture(t);
  f.declaration.packagePolicy!.prerequisite!.install.program = 'engine/absent.exe'; await f.receipt();
  await assert.rejects(resolveMeshPackage(f.options.mesh, f.options.runtimeDir), /not in the checked package inventory/);
  f.declaration.packagePolicy!.prerequisite!.install.program = 'engine/tool.exe'; await f.receipt();
  await assert.rejects(resolveMeshPackage(f.options.mesh, f.options.runtimeDir, { owners: [], use: { hand: true, mesh: true, context: 'desktop-export', settings: {} } }), /updated native export/);
});
test('real builds refuse unsupported hosts and targets; valid-looking metadata cannot fabricate native capability', async t => {
  const f = await prerequisitePackageFixture(t), bundle = await buildPrerequisiteResources();
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'blocked')), /Update the host and target/);
  const files = { 'app-host.exe': await digest(path.join(f.root, 'host/app-host.exe')), 'mesh-supervisor.exe': await digest(path.join(f.root, 'host/mesh-supervisor.exe')) };
  const metadata = { version: 1, capabilities: ['user-prerequisite-v1'], files, resources: bundle.hashes };
  assert.deepEqual(prerequisiteHostMetadata(metadata, files, bundle.hashes), metadata, 'consistency parser is not an authority grant');
  await f.write('host/host-prerequisites.json', metadata);
  await assert.rejects(assertPrerequisiteHost(f.options.runtimeDir, bundle.hashes), /reviewed native artifacts and target enrollment are required/);
  for (const value of [{ ...metadata, extra: true }, { ...metadata, version: 2 }, { ...metadata, files: { ...files, 'app-host.exe': 'a'.repeat(64) } }, { ...metadata, resources: {} }]) assert.throws(() => prerequisiteHostMetadata(value, files, bundle.hashes));
  const target = { name: 'station', needs: { built: true as const }, async build() { throw new Error('must not run'); } };
  await assert.rejects(buildDelivery(target, f.options, path.join(f.root, 'target-blocked')), /Target station: Update/);
  assert.throws(() => assertPrerequisiteTarget({ ...target, prerequisites: { version: 1 } }), /Update/);
  const capableContract = { ...target, prerequisites: { version: 1 as const }, artifact: desktopArtifact };
  assert.doesNotThrow(() => assertPrerequisiteTarget(capableContract));
  await assert.rejects(buildDelivery(capableContract, f.options, path.join(f.root, 'host-blocked')), /reviewed native artifacts and target enrollment are required/);
  assert.throws(() => assertPrerequisiteTarget({ ...capableContract, needs: { built: true, source: true } }), /Update/);
  await assert.rejects(fs.access(f.options.out));
});
test('only resolver-proven exact first-party resources pass internal-name admission', async t => {
  const f = await prerequisitePackageFixture(t), { staged, mesh, resourceContext } = await stagePrerequisiteFixture(f, path.join(f.root, 'checked'));
  const tree = staged.stagedTree!;
  // The shipped resources carry no markers now, so a marker must come from a file the tree does not prove.
  await fs.writeFile(path.join(tree.root, 'app/xrb-leftover.js'), '/* xrb-leftover */');
  await assert.rejects(verifyDelivery(tree.root, { ...tree.files, 'app/xrb-leftover.js': resourceHash('/* xrb-leftover */') }), /build-tool marker/);
  await fs.rm(path.join(tree.root, 'app/xrb-leftover.js'));
  await verifyDelivery(tree.root, tree.files, () => {}, 'package', undefined, undefined, resourceContext);
  await assert.rejects(verifyDelivery(tree.root, tree.files, () => {}, 'source', undefined, undefined, resourceContext), /not valid for source exports/);
  await assert.rejects(bindPrerequisiteResources({ ...mesh.resources! }, tree.root, tree.files), /Unproven/);
  await assert.rejects(verifyDelivery(tree.root, tree.files, () => {}, 'package', undefined, undefined, {}), /authority/);
  const file = 'runtime/prerequisites/setup.mjs', original = await fs.readFile(path.join(tree.root, file), 'utf8');
  for (const added of ['document.title="XR Build";', 'console.log("C:\\\\Users\\\\author\\\\workspace");', '/* extra ds-marker */']) {
    await fs.writeFile(path.join(tree.root, file), original + added);
    await assert.rejects(verifyDelivery(tree.root, { ...tree.files, [file]: resourceHash(original + added) }, () => {}, 'package', undefined, undefined, resourceContext), /hash or destination changed/);
  }
  await fs.writeFile(path.join(tree.root, file), original);
  // The resources carry no markers now, so the exact copy is refused by its name, as a leftover of an earlier build.
  await f.write('checked/plugins/copied/xrb-setup.mjs', original);
  const copied = { ...tree.files, 'plugins/copied/xrb-setup.mjs': resourceHash(original) };
  await assert.rejects(verifyDelivery(tree.root, copied, () => {}, 'package', undefined, undefined, resourceContext), /build-tool marker/);
  const remapped = { ...tree.files }; delete remapped[file]; remapped['runtime/elsewhere/setup.mjs'] = resourceHash(original);
  await assert.rejects(bindPrerequisiteResources(mesh.resources!, tree.root, remapped), /mapping changed/);
});
test('Desktop and neutral station reconstruction keep resources/configuration and reject changed installed bytes', async t => {
  const f = await prerequisitePackageFixture(t), { staged } = await stagePrerequisiteFixture(f, path.join(f.root, 'verified'));
  const input = { built: staged.stagedTree!, project: { ...staged }, out: staged.out, log() {} };
  const plan = await desktopArtifact.plan(input), expected = artifactInventory(input, plan);
  await stageDesktopPackage(staged, path.join(f.root, 'desktop'));
  assert.deepEqual(await fs.readFile(path.join(f.root, 'desktop/app.json')), await fs.readFile(path.join(input.built.root, 'config.json')));
  const stationPlan = { version: 1 as const, paths: Object.fromEntries(Object.entries(plan.paths).map(([from, to]) => [from, `host/${to}`])) };
  const stationExpected = artifactInventory(input, stationPlan);
  assert.ok(stationExpected['host/prerequisites/setup.mjs']);
  for (const [source, installed] of Object.entries(stationPlan.paths)) {
    const destination = path.join(f.root, 'station', installed); await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(path.join(input.built.root, source), destination);
  }
  await reconcileArtifact(path.join(f.root, 'station'), stationExpected, inspectInstalledFolder);
  await fs.unlink(path.join(f.root, 'station/host/prerequisites/index.html'));
  await assert.rejects(reconcileArtifact(path.join(f.root, 'station'), stationExpected, inspectInstalledFolder), /Missing installed path/);
  for (const name of ['runtime/prerequisites/setup.mjs', 'runtime/hand-mesh/mesh.json', 'config.json']) {
    const dropped = { ...plan, paths: { ...plan.paths } }; delete dropped.paths[name]; assert.throws(() => artifactInventory(input, dropped), /drops|changes/);
  }
  const remapped = { ...plan, paths: { ...plan.paths, 'runtime/prerequisites/setup.mjs': 'elsewhere/setup.mjs' } };
  assert.throws(() => artifactInventory(input, remapped), /host-relative path/);
  for (const name of ['prerequisites/setup.mjs', 'hand-mesh/engine/tool.exe', 'app.json']) {
    const file = path.join(f.root, 'desktop', name), before = await fs.readFile(file);
    await fs.writeFile(file, 'changed'); await assert.rejects(reconcileArtifact(path.join(f.root, 'desktop'), expected, inspectInstalledFolder), /mismatch/); await fs.writeFile(file, before);
  }
  await f.write('desktop/prerequisites/extra.txt', 'extra');
  await assert.rejects(reconcileArtifact(path.join(f.root, 'desktop'), expected, inspectInstalledFolder), /Unexpected installed/);
});
