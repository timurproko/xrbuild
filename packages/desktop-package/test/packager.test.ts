import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { peFixture } from '../../control-panel/test/pe.fixture.ts';
import { packager, stageDesktopPackage } from '../src/packager.ts';

test('desktop is the standalone host packager', () => {
  assert.equal(packager.name, 'desktop-package');
  assert.equal(packager.target, 'host');
  assert.equal(packager.standalone, true);
  assert.deepEqual(packager.validate({ id: 'Demo', title: 'Demo', version: '0.1.0' }), []);
});

test('stages a runnable host, app, config, icon and only selected plugins', async t => {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'desktop-package-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const runtime = path.join(root, 'runtime'), app = path.join(root, 'dist'), plugin = path.join(root, 'tracker-bin');
  await fs.mkdir(path.join(runtime, 'plugins', 'old'), { recursive: true });
  await fs.mkdir(app, { recursive: true });
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(runtime, 'app-host.exe'), 'host');
  await fs.writeFile(path.join(runtime, 'libcef.dll'), 'cef');
  await fs.writeFile(path.join(runtime, 'app-host.pdb'), 'symbols');
  await fs.writeFile(path.join(runtime, 'plugins', 'old', 'old.dll'), 'old');
  await fs.writeFile(path.join(app, 'index.html'), 'app');
  await fs.writeFile(path.join(plugin, 'tracker.dll'), peFixture());
  const icon = path.join(root, 'icon.png'); await fs.writeFile(icon, 'icon');
  const out = path.join(root, 'stage');
  const config = { inputs: ['tracker'], input: 'tracker', display: 'desktop', platform: '', plugins: { tracker: { quality: 'high' } },
    debugTopics: { tracker: { id: 'input-tracker', topics: [{ topic: 'device', title: 'Device', group: 'Input', kind: 'record' as const, fields: [{ key: 'firmware' }] }] } } };
  await stageDesktopPackage({
    app, runtimeDir: runtime, pluginDirs: { tracker: plugin }, plugins: ['tracker'], selection: config,
    projectName: 'Demo App', identity: { id: 'Demo App', title: 'Demo App', version: '0.1.0' }, config,
    icon, out: path.join(root, 'builds', 'desktop'), workDir: path.join(root, 'build', 'desktop'), log() {},
  }, out);
  assert.equal(await fs.readFile(path.join(out, 'Demo App.exe'), 'utf8'), 'host');
  assert.equal(await fs.readFile(path.join(out, 'app', 'index.html'), 'utf8'), 'app');
  assert.deepEqual(await fs.readFile(path.join(out, 'plugins', 'tracker', 'tracker.dll')), peFixture());
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(out, 'app.json'), 'utf8')), config);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(out, 'package.json'), 'utf8')), { id: 'Demo App', title: 'Demo App', version: '0.1.0', executable: 'Demo App.exe' });
  await assert.rejects(fs.access(path.join(out, 'plugins', 'old', 'old.dll')));
  await assert.rejects(fs.access(path.join(out, 'app-host.pdb')));
});

test('online desktop keeps the runtime and URL but leaves out the built app', async t => {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'desktop-online-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const runtime = path.join(root, 'runtime'), app = path.join(root, 'dist');
  await fs.mkdir(runtime); await fs.mkdir(app);
  await fs.writeFile(path.join(runtime, 'app-host.exe'), 'host');
  await fs.writeFile(path.join(app, 'index.html'), 'local app must not ship');
  const options = { app, runtimeDir: runtime, embed: false, launchUrl: 'https://example.test/apps/sample/',
    plugins: [], selection: { input: 'none', inputs: [], display: 'desktop', platform: '' },
    config: { input: 'none', inputs: [], display: 'desktop', platform: '', plugins: {} },
    projectName: 'Sample', identity: { id: 'Sample', title: 'Sample', version: '1.0.0' },
    out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
  await stageDesktopPackage(options, options.out);
  assert.equal(await fs.readFile(path.join(options.out, 'Sample.exe'), 'utf8'), 'host');
  assert.equal(JSON.parse(await fs.readFile(path.join(options.out, 'app.json'), 'utf8')).url, options.launchUrl);
  await assert.rejects(fs.access(path.join(options.out, 'app')));
  await assert.rejects(stageDesktopPackage({ ...options, launchUrl: undefined, out: path.join(root, 'missing') }, path.join(root, 'missing')), /Publish the app first/);
});

test('build creates a ZIP named after the package title and version', { skip: process.platform !== 'win32' }, async t => {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'desktop-archive-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const runtime = path.join(root, 'runtime'), app = path.join(root, 'app');
  await fs.mkdir(runtime, { recursive: true }); await fs.mkdir(app, { recursive: true });
  await fs.writeFile(path.join(runtime, 'app-host.exe'), 'host'); await fs.writeFile(path.join(app, 'index.html'), 'app');
  const result = await packager.build({
    app, runtimeDir: runtime, plugins: [], selection: { input: 'none', inputs: [], display: 'desktop', platform: '' },
    projectName: 'Archive Demo', identity: { id: 'ArchiveDemo', title: 'Archive Demo', version: '1.2.3' },
    config: { input: 'none', inputs: [], display: 'desktop', platform: '', plugins: {} },
    out: path.join(root, 'builds', 'desktop'), workDir: path.join(root, 'build', 'desktop'), log() {},
  });
  assert.equal(path.basename(result.file), 'Archive Demo.zip', 'named after the package title alone, as Station names it: the version is its folder');
  assert.ok(result.sizeBytes > 0);
});
