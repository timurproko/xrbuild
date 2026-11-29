// Explicit native lane only: package compiled host/CEF/provider bytes, without starting a host or device.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { buildDelivery } from '../src/build-pipeline.ts';
import { packager } from '../../desktop-package/src/packager.ts';

const workspace = process.env.XRB_TEST_NATIVE_WORKSPACE;
const enabled = process.platform === 'win32' && !!(workspace || process.env.XRB_TEST_HOST_RUNTIME && process.env.XRB_TEST_HAND_BIN);
test('real compiled host, CEF resources and a bundled provider pass the desktop delivery gates', { skip: !enabled, timeout: 360000 }, async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? os.tmpdir(); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'native-package-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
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
  const app = path.join(root, 'app'); await fs.mkdir(app);
  // Neutral build output isolates the real native-payload contract from SDK migration policy.
  await fs.writeFile(path.join(app, 'index.html'), '<!doctype html><html><head></head><body><script type="module" src="app.js"></script></body></html>');
  await fs.writeFile(path.join(app, 'app.js'), 'document.body.dataset.ready="true";');
  const selection = { input: runtimeName, inputs: [runtimeName], display: 'desktop', platform: '' };
  const staged = path.join(root, 'verified');
  const result = await buildDelivery(packager, { app, runtimeDir, pluginDirs: { [runtimeName]: binaryRoot }, plugins: [runtimeName], selection,
    config: { ...selection, plugins: {} }, projectName: 'Native smoke', identity: { id: 'native-smoke', title: 'Native smoke', version: '1.0.0' },
    out: path.join(root, 'output'), workDir: path.join(root, 'work'), log: message => t.diagnostic(message),
  }, staged);
  assert.ok(result.sizeBytes > 0);
  assert.equal((await fs.stat(result.file)).nlink, 1);
  for (const relative of ['runtime/xrb-host.exe', 'runtime/libcef.dll', 'runtime/chrome_elf.dll', 'runtime/resources.pak']) assert.ok((await fs.stat(path.join(staged, relative))).size > 0);
  const providers = await fs.readdir(path.join(staged, 'plugins', runtimeName));
  assert.ok(providers.some(file => /^xrb_.*\.dll$/.test(file)));
});
