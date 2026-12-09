import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { buildInventory, componentFingerprint, componentPackages, embeddedInputs, inputHash, packageFingerprint, rebuildScope, type InputPackage } from '../src/embedded-inputs.ts';
import { embeddedWorkspacePlan } from '../src/embedded-workspace.ts';
import { canonicalFuturePath } from '../src/plugin-artifacts.ts';
import { containedPath } from '../src/extension-catalog.ts';
import { REPO } from '../src/env.ts';

/** The one fingerprint as it was computed before per-package fingerprints, kept here to hold `whole` to it. */
async function legacyFingerprint(core: string, excluded: string | string[] = []) {
  const tree = await buildInventory(await containedPath(canonicalFuturePath(core), 'embedded'), true, excluded), sdk: string[] = [];
  for (const relative of ['packages/runtime/src', 'packages/sdk/src', 'packages/ui-kit/src', 'packages/app-icon/src', 'packages/react/src']) {
    const source = await containedPath(canonicalFuturePath(core), relative).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    sdk.push(source ? (await buildInventory(source)).fingerprint : 'missing');
  }
  for (const relative of ['packages/runtime/package.json', 'packages/control-panel/src/app-runtime.ts', 'package.json', 'pnpm-lock.yaml', 'tools/fetch-deps/deps.lock.json', 'packages/sdk/package.json', 'packages/ui-kit/package.json', 'packages/react/package.json', 'packages/control-panel/package.json', 'packages/control-panel/src/browser-build.ts', 'packages/control-panel/src/project-build.ts', 'packages/control-panel/src/embedded-inputs.ts', 'packages/control-panel/src/embedded-workspace.ts', 'packages/control-panel/src/embedded-project-state.ts', 'packages/control-panel/src/embedded-source-refresh.ts', 'packages/control-panel/src/embedded-project-output.ts', 'packages/control-panel/src/service-artifacts.ts', 'packages/control-panel/src/component-resolver.ts', 'packages/control-panel/src/plugin-manager.ts']) {
    const file = await containedPath(canonicalFuturePath(core), relative).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    sdk.push(file ? inputHash(await fs.readFile(file, 'utf8')) : 'missing');
  }
  return inputHash([tree.fingerprint, ...sdk].join('\0'));
}

const PACKAGES: InputPackage[] = [
  { name: '@app/runtime', relative: '.app-runtime', dependencies: [] },
  { name: '@app/ui-components', relative: 'projects/core/ui-kit', dependencies: ['@app/runtime'] },
  { name: '@app-runtime/launcher', relative: 'projects/core/launcher', dependencies: ['@app/runtime', '@app/ui-components'] },
  { name: '@app-runtime/hello-cube', relative: 'projects/archive/hello-cube', dependencies: ['@app/runtime'] },
  { name: '@xr-build/headset-pack', relative: 'plugins/platform-headset/packager', dependencies: [] },
  { name: 'xrb-publisher', relative: 'plugins/publisher-webxr', dependencies: [] },
];

async function fixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const core = await fs.mkdtemp(path.join(scratch, 'rebuild-scope-'));
  t.after(() => fs.rm(core, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const write = async (relative: string, text: string) => { const file = path.join(core, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, text); };
  for (const [relative, text] of Object.entries({
    'embedded/package.json': '{"private":true}', 'embedded/pnpm-lock.yaml': 'lockfileVersion: 9.0\n', 'embedded/README.md': '# Embedded\n',
    'embedded/projects/core/ui-kit/src/index.ts': 'export const ui = 1;\n', 'embedded/projects/core/launcher/src/main.ts': 'export const launcher = 1;\n',
    'embedded/projects/archive/hello-cube/src/main.ts': 'export const cube = 1;\n', 'embedded/projects/archive/eyes-check/app.json': '{}',
    'embedded/plugins/platform-headset/plugin.json': '{}', 'embedded/plugins/platform-headset/packager/index.mjs': 'export {};\n',
    'embedded/plugins/platform-headset/packager/toolchain/index.mjs': 'export {};\n', 'embedded/plugins/publisher-webxr/publisher.mjs': 'export {};\n',
    'packages/runtime/src/index.ts': 'export const runtime = 1;\n', 'packages/runtime/package.json': '{"name":"@app/runtime"}', 'packages/sdk/src/index.ts': 'export const sdk = 1;\n',
    'packages/control-panel/src/project-build.ts': '// recipe\n', 'packages/control-panel/src/app-runtime.ts': '// runtime copy\n', 'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
  })) await write(relative, text);
  const read = () => embeddedInputs(core, [], PACKAGES, 'units');
  return { core, write, read, append: (relative: string) => fs.appendFile(path.join(core, relative), '// changed\n') };
}
/** Names whose fingerprint differs between two results. */
function changed(before: Awaited<ReturnType<typeof embeddedInputs>>, after: Awaited<ReturnType<typeof embeddedInputs>>) {
  return { shared: before.shared !== after.shared, units: PACKAGES.filter(pkg => before.units[pkg.name] !== after.units[pkg.name]).map(pkg => pkg.name).sort() };
}

test('a package file changes that package and the packages depending on it, nothing else', async t => {
  const f = await fixture(t), before = await f.read();
  await f.append('embedded/projects/core/ui-kit/src/index.ts');
  const after = await f.read();
  assert.deepEqual(changed(before, after), { shared: false, units: ['@app-runtime/launcher', '@app/ui-components'] });
  assert.notEqual(after.fingerprint, before.fingerprint, 'the whole fingerprint still covers every file');
  await f.append('embedded/projects/archive/hello-cube/src/main.ts');
  assert.deepEqual(changed(after, await f.read()), { shared: false, units: ['@app-runtime/hello-cube'] });
});

test('a file in a folder below a package belongs to the deepest package that holds it', async t => {
  const f = await fixture(t), before = await f.read();
  await f.append('embedded/plugins/platform-headset/packager/toolchain/index.mjs');
  assert.deepEqual(changed(before, await f.read()), { shared: false, units: ['@xr-build/headset-pack'] });
});

test('a file of no package, a core package source and the lock file are shared and change every package', async t => {
  const all = PACKAGES.map(pkg => pkg.name).sort();
  for (const relative of ['embedded/README.md', 'embedded/plugins/platform-headset/plugin.json', 'embedded/projects/archive/eyes-check/app.json', 'embedded/pnpm-lock.yaml', 'packages/sdk/src/index.ts', 'pnpm-lock.yaml']) {
    const f = await fixture(t), before = await f.read();
    await f.append(relative);
    assert.deepEqual(changed(before, await f.read()), { shared: true, units: all }, relative);
  }
});

test('the managed runtime sources and their copier change the runtime and the packages depending on it', async t => {
  for (const relative of ['packages/runtime/src/index.ts', 'packages/runtime/package.json', 'packages/control-panel/src/app-runtime.ts']) {
    const f = await fixture(t), before = await f.read();
    await f.append(relative);
    assert.deepEqual(changed(before, await f.read()), { shared: false, units: ['@app-runtime/hello-cube', '@app-runtime/launcher', '@app/runtime', '@app/ui-components'] }, relative);
  }
});

test('a build recipe file changes the whole fingerprint only: per-package fingerprints carry the recipe version', async t => {
  const f = await fixture(t), before = await f.read();
  await f.append('packages/control-panel/src/project-build.ts');
  const after = await f.read();
  assert.deepEqual(changed(before, after), { shared: false, units: [] });
  assert.notEqual(after.fingerprint, before.fingerprint);
});

test('components follow plugin packages and the shared part; an app follows its own package', async t => {
  const f = await fixture(t), before = await f.read();
  assert.deepEqual(componentPackages(PACKAGES).map(pkg => pkg.name), ['@xr-build/headset-pack', 'xrb-publisher']);
  await f.append('embedded/projects/core/launcher/src/main.ts');
  const app = await f.read();
  assert.equal(componentFingerprint(app, PACKAGES), componentFingerprint(before, PACKAGES), 'an app change leaves components current');
  assert.notEqual(packageFingerprint(app, PACKAGES, 'projects/core/launcher'), packageFingerprint(before, PACKAGES, 'projects/core/launcher'));
  assert.equal(packageFingerprint(app, PACKAGES, 'projects/archive/hello-cube'), packageFingerprint(before, PACKAGES, 'projects/archive/hello-cube'));
  assert.equal(packageFingerprint(app, PACKAGES, 'projects/archive/eyes-check'), app.shared, 'an app without a package follows the shared part');
  await f.append('embedded/plugins/publisher-webxr/publisher.mjs');
  const plugin = await f.read();
  assert.notEqual(componentFingerprint(plugin, PACKAGES), componentFingerprint(app, PACKAGES), 'a plugin change makes components stale');
  for (const relative of ['projects/core/launcher', 'projects/archive/hello-cube', 'projects/core/ui-kit']) assert.equal(packageFingerprint(plugin, PACKAGES, relative), packageFingerprint(app, PACKAGES, relative), relative);
  // A plugin package that depends on an app package is rebuilt with it.
  const linked = PACKAGES.map(pkg => pkg.name === 'xrb-publisher' ? { ...pkg, dependencies: ['@app/ui-components'] } : pkg);
  assert.deepEqual(componentPackages(linked).map(pkg => pkg.name), ['@app/runtime', '@app/ui-components', '@xr-build/headset-pack', 'xrb-publisher']);
});

test('whole scope reproduces the one fingerprint of before for every package, the components and the shared part', async t => {
  const f = await fixture(t), whole = await embeddedInputs(f.core, [], PACKAGES, 'whole');
  assert.equal(whole.fingerprint, await legacyFingerprint(f.core));
  assert.equal(whole.shared, whole.fingerprint);
  for (const pkg of PACKAGES) assert.equal(whole.units[pkg.name], whole.fingerprint);
  assert.equal(componentFingerprint(whole, PACKAGES), whole.fingerprint);
  assert.equal(packageFingerprint(whole, PACKAGES, 'projects/core/launcher'), whole.fingerprint);
  assert.equal(packageFingerprint(whole, PACKAGES, 'projects/archive/eyes-check'), whole.fingerprint);
  assert.equal((await f.read()).fingerprint, whole.fingerprint, 'the whole fingerprint does not depend on the scope');
  // The product's own embedded workspace, as Rebuild reads it.
  const plan = await embeddedWorkspacePlan(REPO), product = await embeddedInputs(REPO, plan.excluded, plan.packages, 'whole');
  assert.equal(product.fingerprint, await legacyFingerprint(REPO, plan.excluded));
  assert.ok(plan.packages.length > 0 && plan.packages.every(pkg => product.units[pkg.name] === product.fingerprint));
});

test('XRB_REBUILD_SCOPE selects the scope; without it the development panel uses units and the user panel whole', () => {
  assert.equal(rebuildScope({}), 'whole');
  assert.equal(rebuildScope({ XRB_DEV_SNAPSHOT: 'C:/dev' }), 'units');
  assert.equal(rebuildScope({ XRB_DEV_SNAPSHOT: 'C:/dev', XRB_REBUILD_SCOPE: 'whole' }), 'whole');
  assert.equal(rebuildScope({ XRB_REBUILD_SCOPE: 'units' }), 'units');
  assert.equal(rebuildScope({ XRB_REBUILD_SCOPE: ' Whole ' }), 'whole');
  assert.equal(rebuildScope({ XRB_REBUILD_SCOPE: 'other' }), 'whole');
});
