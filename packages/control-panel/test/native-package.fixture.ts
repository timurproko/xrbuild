// Explicit native lane only: package compiled host/CEF/provider bytes, without starting a host or device.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { REPO } from '../src/env.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { buildDelivery } from '../src/build-pipeline.ts';
import { DebugTools } from '../src/debug-tools.ts';
import { packager } from '../../desktop-package/src/packager.ts';

const workspace = process.env.XRB_TEST_NATIVE_WORKSPACE;
const enabled = process.platform === 'win32' && !!(workspace || process.env.XRB_TEST_HOST_RUNTIME && process.env.XRB_TEST_HAND_BIN);
test('real compiled host, CEF resources and a bundled provider pass the desktop delivery gates', { skip: !enabled, timeout: 360000 }, async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? os.tmpdir(); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'native-package-'));
  const debugTools = new DebugTools(REPO, path.join(root, 'workspace'));
  t.after(async () => { await debugTools.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5 }); });
  let runtimeDir = process.env.XRB_TEST_HOST_RUNTIME, binaryRoot = process.env.XRB_TEST_HAND_BIN, runtimeName = 'hand-tracking';
  if (workspace) {
    runtimeDir = (await resolvedHostPaths(REPO, workspace)).releaseDir;
    const catalog = await resolvePluginCatalog(workspace, REPO);
    const provider = catalog.selected.find(plugin => plugin.meta.handProviders?.some(provider => provider.transport === 'native' && provider.purpose === 'synthetic'));
    assert.ok(provider, 'native lane must build the bundled synthetic provider');
    binaryRoot = provider.binaryRoot;
    runtimeName = provider.meta.handProviders!.find(provider => provider.transport === 'native' && provider.purpose === 'synthetic')!.runtimeName;
  }
  assert.ok(runtimeDir && binaryRoot);
  // Checked native fixture layer: no Python, downloads, camera or author workspace dependencies.
  const sourceRoot = path.join(root, 'mesh-layer'), generation = path.join(root, 'mesh-user/plugins/surface/g1');
  await fs.mkdir(sourceRoot); await fs.mkdir(generation, { recursive: true });
  await fs.writeFile(path.join(sourceRoot, 'xrb-mesh-payload.json'), JSON.stringify({ version: 2, files: [{ from: 'runtime', include: ['worker.exe'], redistributable: true }] }));
  await fs.copyFile(path.join(runtimeDir, 'mesh-fixture.exe'), path.join(generation, 'worker.exe'));
  const declaration = handMeshDeclaration({ version: 2, id: 'surface', label: 'Fixture surface', program: 'worker.exe', runtime: { id: 'surface', generation: 'g1' }, capabilities: [], settingsVersion: 1, settings: [] });
  const owner = { key: 'workspace:surface', sourceRoot, dependencyRoot: root, meta: { handMesh: declaration } };
  await fs.writeFile(path.join(generation, MESH_RUNTIME_RECEIPT), JSON.stringify(await meshRuntimeReceipt({ owner: owner.key, sourceRoot, declaration }, generation)));
  const mesh = { catalog: { selected: [owner] } as any, userRoot: path.join(root, 'mesh-user'), choice: { version: 1, selected: { owner: owner.key, id: 'surface' }, settings: {} } };
  const lifecycle = execFileSync(path.join(runtimeDir, 'packaged-mesh-tests.exe'), [root], { encoding: 'utf8', timeout: 60000, windowsHide: true });
  assert.match(lifecycle, /PASS start, negotiation/);
  assert.match(lifecycle, /PASS replacement epochs, retired connects\/frames\/results/);
  assert.match(lifecycle, /PASS malformed and missing manifest fields/);
  assert.match(lifecycle, /PASS malformed negotiation and processor packets/);
  t.diagnostic(lifecycle.trim());
  const app = process.env.XRB_TEST_PACKAGE_APP ?? path.join(root, 'app');
  if (!process.env.XRB_TEST_PACKAGE_APP) {
    await fs.mkdir(app);
    // Neutral fallback isolates the native-payload check; an explicit real app exercises SDK compatibility too.
    await fs.writeFile(path.join(app, 'index.html'), '<!doctype html><html><head></head><body><script type="module" src="app.js"></script></body></html>');
    await fs.writeFile(path.join(app, 'app.js'), 'document.body.dataset.ready="true";');
  }
  const debug = await debugTools.packageSnapshot('cameras');
  assert.ok(debug, 'native package must exercise the bundled overlay closure');
  const selection = { input: runtimeName, inputs: [runtimeName], display: 'desktop', platform: '' };
  const staged = path.join(root, 'verified'), messages: string[] = [], title = process.env.XRB_TEST_PACKAGE_TITLE ?? 'Native smoke';
  const result = await buildDelivery(packager, { app, runtimeDir, pluginDirs: { [runtimeName]: binaryRoot }, plugins: [runtimeName], selection, debug, mesh, handPolicy: 'native',
    config: { ...selection, plugins: {} }, projectName: title, identity: { id: title, title, version: '1.0.0' },
    out: path.join(root, 'output'), workDir: path.join(root, 'work'), log: message => { messages.push(message); t.diagnostic(message); },
  }, staged);
  assert.ok(result.sizeBytes > 0);
  if (process.env.XRB_TEST_EXPECT_APP_WARNINGS === '1') assert.ok(messages.some(message => message.startsWith('warning: app/') && message.includes('neutral-app-runtime')), 'real SDK branding warnings must be visible in the package job');
  assert.equal((await fs.stat(result.file)).nlink, 1);
  if (process.env.XRB_TEST_PACKAGE_APP) {
    const scripts = (await fs.readdir(app, { recursive: true })).filter(file => file.endsWith('.js'));
    assert.ok(scripts.length > 0, 'real built app must supply scripts');
    for (const file of scripts) assert.deepEqual(await fs.readFile(path.join(staged, 'app', file)), await fs.readFile(path.join(app, file)), `authored script preserved: ${file}`);
    t.diagnostic(`real app scripts preserved: ${scripts.length}`);
  }
  if (process.env.XRB_TEST_PACKAGE_ARTIFACT) await fs.copyFile(result.file, process.env.XRB_TEST_PACKAGE_ARTIFACT);
  t.diagnostic(`Desktop ZIP: ${path.basename(result.file)} (${result.sizeBytes} bytes)`);
  for (const relative of ['runtime/xrb-host.exe', 'runtime/libcef.dll', 'runtime/chrome_elf.dll', 'runtime/resources.pak']) assert.ok((await fs.stat(path.join(staged, relative))).size > 0);
  const config = JSON.parse(await fs.readFile(path.join(staged, 'config.json'), 'utf8'));
  assert.deepEqual(config.handMesh, { version: 1, manifest: 'hand-mesh/mesh.json' });
  for (const file of ['runtime/mesh-supervisor.exe', 'runtime/hand-mesh/worker.exe', 'runtime/hand-mesh/mesh.json']) assert.ok((await fs.stat(path.join(staged, file))).size > 0);
  assert.equal(config.debug.module, './app-debug/cards.mjs');
  assert.equal(config.debug.charts, './app-debug/charts/index.js');
  for (const file of ['cards.mjs', 'client.mjs', 'charts/index.js']) assert.ok((await fs.stat(path.join(staged, 'app/app-debug', file))).size > 0);
  const providers = await fs.readdir(path.join(staged, 'plugins', runtimeName));
  assert.ok(providers.some(file => /^xrb_.*\.dll$/.test(file)));
});
