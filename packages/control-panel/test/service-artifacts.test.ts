import http from 'node:http';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { runProcess, type JobContext } from '../src/jobs.ts';
import { setupEmbeddedServices, embeddedServiceRuntime, embeddedServiceReadiness, serviceStateRoot, installedFingerprint, SERVICE_RECEIPT, SERVICE_LOCK } from '../src/service-artifacts.ts';
import { pluginDiscoverySnapshot } from '../src/plugin-discovery.ts';
import { discoverPublishers, discoverPublishersWithCatalog } from '../src/publishers.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { resolvePluginModule } from '../src/component-resolver.ts';
import { buildInventory } from '../src/embedded-inputs.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { canonicalFuturePath } from '../src/plugin-artifacts.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'service-runtime' }), core = path.join(root, 'core'), user = path.join(root, 'user'), embedded = path.join(core, 'embedded');
  const write = async (relative: string, value: unknown) => { const file = path.join(root, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); return file; };
  await write('core/embedded/package.json', { name: 'service-fixture', private: true, packageManager: 'pnpm@9.15.9' });
  await write('core/embedded/pnpm-workspace.yaml', "packages:\n  - 'projects/*/*'\n  - 'plugins/*'\n");
  await write('core/embedded/plugins/library/xrb-plugin.json', { title: 'Library', type: 'plugin', version: '1.0.0', exports: { helper: './dist/index.mjs', tool: './tool.mjs' } });
  await write('core/embedded/plugins/library/package.json', { name: '@fixture/library', type: 'module', version: '1.0.0', exports: './dist/index.mjs', scripts: { build: 'node build.mjs' } });
  await write('core/embedded/plugins/library/tool.mjs', `export function createWorkspaceTool(context){return {handle(_req,res){res.setHeader('content-type','application/json');res.end(JSON.stringify({runtime:context.runtimeRoot,owner:context.plugin.key}));}};}`);
  await write('core/embedded/plugins/library/build.mjs', `import fs from 'node:fs/promises';await fs.mkdir('dist');await fs.writeFile('dist/index.mjs','export const label="installed-public-dependency";');`);
  await write('core/embedded/plugins/publisher/xrb-plugin.json', { title: 'Publisher', type: 'publisher', version: '1.0.0', references: { helper: { plugin: 'bundled:library', export: 'helper' }, tool: { plugin: 'bundled:library', export: 'tool' } }, panel: { tools: [{ id: 'service-fixture', label: 'Service fixture', route: '/service-fixture/', module: '#tool' }] } });
  await write('core/embedded/plugins/publisher/package.json', { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs' } });
  const module = `import {label} from '@fixture/library';export const publisher={name:'fixture',label,origin:'https://example.test',validate:()=>[],status:async()=>({state:'unpublished',selectedUrl:''}),publish:async()=>({}),unpublish:async()=>({})};`;
  await write('core/embedded/plugins/publisher/build.mjs', `import fs from 'node:fs/promises';await fs.mkdir('dist');await fs.writeFile('dist/publisher.mjs',${JSON.stringify(module)});`);
  await write('core/embedded/pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  plugins/library: {}\n  plugins/publisher:\n    dependencies:\n      '@fixture/library':\n        specifier: workspace:*\n        version: link:../library\n");
  await write('user/projects/.keep', '');
  const lines: string[] = [], ctx: JobContext = { line(line) { lines.push(line); }, async run(command, args, options) {
    assert.ok(String(options?.cwd).startsWith(path.join(user, 'build/embedded')));
    const code = await runProcess(command, args, line => lines.push(line), options); assert.equal(code, 0, lines.join('\n'));
  } };
  return { root, core, user, embedded, write, ctx, lines };
}

test('batched installed inventory keeps the existing receipt bytes and rejects changed or escaping entries', async t => {
  const root = await temporaryDirectory(t,{prefix:'installed-fingerprint'}), tree=path.join(root,'tree');
  await fs.mkdir(path.join(tree,'first'),{recursive:true});
  await fs.writeFile(path.join(tree,'first','leaf.js'),'one');
  await fs.writeFile(path.join(tree,'first.js'),'two');
  await fs.symlink(path.join(tree,'first'),path.join(tree,'linked'),process.platform === 'win32' ? 'junction' : 'dir');
  const baseline = createHash('sha256');
  for(const name of ['', 'first', 'first/leaf.js', 'first.js', 'linked']) {
    const stat=await fs.lstat(path.join(tree,name));
    baseline.update(`${name}\0${stat.size}:${stat.mtimeMs}:${stat.ino}\0`);
    if(stat.isSymbolicLink()) baseline.update('l:first\0');
  }
  const saved=baseline.digest('hex');
  assert.equal(await installedFingerprint(tree),saved);
  await fs.writeFile(path.join(tree,'first','leaf.js'),'changed length');
  assert.notEqual(await installedFingerprint(tree),saved);
  await fs.symlink(root,path.join(tree,'outside'),process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(installedFingerprint(tree),/escapes its generation/);
});

test('source inventory batching preserves exact raw-byte digest and the source containment guard', async t => {
  const root = await temporaryDirectory(t,{prefix:'source-fingerprint'});
  const tree = path.join(root,'tree'); await fs.mkdir(path.join(tree,'nested'),{recursive:true});
  const leaves = new Map([
    ['a',Buffer.from([0,1,2])], ['b',Buffer.from('other')], ['nested/large',Buffer.alloc(270*1024,113)], ['z',Buffer.from('end')],
  ]);
  for(const [name,bytes] of leaves) await fs.writeFile(path.join(tree,name),bytes);
  const exact = createHash('sha256');
  for(const name of ['a','b','nested','nested/large','z']) {
    const bytes=leaves.get(name);
    exact.update(`${name}\0${bytes?'f':'d'}\0${bytes?.length??0}\0`);
    if(bytes) exact.update(bytes);
  }
  const saved=exact.digest('hex');
  const scanned=await buildInventory(tree);
  assert.equal(scanned.fingerprint,saved);
  assert.deepEqual(scanned.files,[...leaves.keys()]);
  await fs.writeFile(path.join(tree,'a'),Buffer.from([0,1,3]));
  assert.notEqual((await buildInventory(tree)).fingerprint,saved);
  await fs.symlink(root,path.join(tree,'outside'),process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(buildInventory(tree),/symbolic link|junction/);
});

test('explicit service setup activates installed dependencies/builds without product writes or discovery installs', { timeout: 60000 }, async t => {
  const f = await fixture(t), before = (await buildInventory(f.core)).fingerprint;
  const initial = await discoverPublishers(f.user, f.core); assert.equal(initial.found.length, 0);
  await assert.rejects(fs.access(serviceStateRoot(f.core, f.user)));
  await fs.chmod(path.join(f.embedded, 'package.json'), 0o444);
  const first = await setupEmbeddedServices(f.core, f.user, f.ctx);
  assert.equal((await embeddedServiceRuntime(f.core, f.user)).root, first.runtime);
  const publishers = await discoverPublishers(f.user, f.core);
  assert.deepEqual(publishers.problems, []); assert.equal(publishers.found[0].publisher.label, 'installed-public-dependency');
  assert.equal(publishers.found[0].plugin!.sourceRoot, path.join(f.embedded, 'plugins/publisher'));
  const plugin = (await resolvePluginCatalog(f.user, f.core)).selected.find(p => p.id === 'publisher')!;
  const helper = await resolvePluginModule(plugin, plugin.sourceRoot, '#helper', f.user, f.core);
  assert.ok(helper.file.startsWith(first.runtime)); assert.equal(helper.owner.id, 'library');
  assert.equal((await buildInventory(f.core)).fingerprint, before);
  await assert.rejects(fs.access(path.join(f.embedded, 'node_modules')));
  const old = (await buildInventory(path.join(first.runtime, 'plugins/publisher/dist'))).fingerprint;
  const second = await setupEmbeddedServices(f.core, f.user, f.ctx); assert.notEqual(first.runtime, second.runtime);
  assert.equal((await buildInventory(path.join(first.runtime, 'plugins/publisher/dist'))).fingerprint, old);
});

test('failed, changed, linked and foreign installed service state never falls back to product modules', { timeout: 60000 }, async t => {
  const f = await fixture(t), first = await setupEmbeddedServices(f.core, f.user, f.ctx), state = serviceStateRoot(f.core, f.user), record = path.join(state, SERVICE_RECEIPT);
  const original = await fs.readFile(record, 'utf8');
  await fs.writeFile(path.join(state, SERVICE_LOCK), 'foreign');
  await assert.rejects(embeddedServiceRuntime(f.core, f.user), /choose Rebuild/);
  await assert.rejects(setupEmbeddedServices(f.core, f.user, f.ctx), /lock/);
  assert.equal(await fs.readFile(path.join(state, SERVICE_LOCK), 'utf8'), 'foreign'); await fs.unlink(path.join(state, SERVICE_LOCK));
  for (const invalid of ['{bad', 'x'.repeat(65537), JSON.stringify({ ...JSON.parse(original), core: 'foreign' }), JSON.stringify({ ...JSON.parse(original), runtime: '../escape' })]) {
    await fs.writeFile(record, invalid); assert.equal((await discoverPublishers(f.user, f.core)).found.length, 0);
  }
  await fs.writeFile(record, original);
  await fs.writeFile(path.join(first.runtime, 'plugins/publisher/dist/publisher.mjs'), 'changed');
  await assert.rejects(embeddedServiceRuntime(f.core, f.user), /changed|unsafe/);
  assert.equal((await discoverPublishers(f.user, f.core)).found.length, 0);
  await assert.rejects(setupEmbeddedServices(f.core, f.user, { line() {}, async run() { throw new Error('fixture failure'); } }), /fixture failure/);
  await assert.rejects(embeddedServiceRuntime(f.core, f.user), /failed/);
});

test('installed bundled tools use declared components without user-package installs and failed snapshots leave recovery UI available', { timeout: 60000 }, async t => {
  const f = await fixture(t), first = await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  let userInstalls = 0;
  server.panel.prepareManagedTools = async () => { userInstalls++; throw new Error('User/private installation must not run for a bundled tool'); };
  await server.panel.loadInitialServices(); await server.managedTools.prepareConfigured();
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  try {
    const response = await fetch(server.url + 'service-fixture/'); assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { runtime: first.runtime, owner: 'bundled:publisher' }); assert.equal(userInstalls, 0);
    await fs.writeFile(path.join(serviceStateRoot(f.core, f.user), SERVICE_RECEIPT), '{malformed');
    server.panel.discoveryMaxAgeMs = 0;
    const stale = await fetch(server.url + 'service-fixture/', { redirect: 'manual' });
    assert.equal(stale.status, 303); assert.equal(stale.headers.get('location'), '/pages/tool-recovery.html?tool=service-fixture');
    assert.equal(await stale.text(), '', 'failed snapshots never serve the previously loaded implementation');
    assert.equal((await fetch(server.url + 'api/tools/service-fixture/status').then(response => response.json())).restartRequired, true);
    assert.equal((await fetch(server.url + 'api/ping')).status, 200);
    assert.equal(userInstalls, 0);
  } finally { await server.close(); }
  const recovery = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  await recovery.panel.loadInitialServices(); // Invalid cache must not prevent the panel/recovery controls from starting.
  assert.equal(recovery.panel.pluginServiceStatus().pending, true);
  await recovery.close();
});

test('Debug uses current checked sources despite missing, stale, failed, malformed or locked service caches', async t => {
  const f = await fixture(t);
  await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(f.embedded, 'plugins/debug'), { recursive: true });
  await fs.cp(path.join(REPO, 'packages/charts/src'), path.join(f.core, 'packages/charts/src'), { recursive: true });
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  try {
    const state = serviceStateRoot(f.core, f.user), record = path.join(state, SERVICE_RECEIPT);
    const available = async () => {
      const response = await fetch(server.url + 'api/debug').then(r => r.json());
      assert.equal(response.available, true, response.reason);
      assert.equal((await fetch(server.url + 'api/debug/presets')).status, 200);
      assert.equal((await fetch(server.url + 'debug/')).status, 200);
      assert.match(await fetch(new URL(response.cards, server.url)).then(r => r.text()), /current-source-fixture/);
    };
    await fs.appendFile(path.join(f.embedded, 'plugins/debug/browser/cards.mjs'), '\n// current-source-fixture\n');
    await available();
    await assert.rejects(fs.access(state), /ENOENT/, 'opening Debug never creates a service generation');
    await fs.mkdir(state, { recursive: true });
    const runtime = path.join(f.user, 'build/embedded', path.basename(state), 'w-fixture/workspace');
    await fs.mkdir(runtime, { recursive: true });
    const receipt = { version: 1, core: canonicalFuturePath(f.core), source: canonicalFuturePath(f.embedded), inputs: '0'.repeat(64),
      status: 'complete', runtime: path.relative(f.user, runtime).split(path.sep).join('/'), output: await installedFingerprint(runtime) };
    const catalog = await resolvePluginCatalog(f.user, f.core), ordinary = catalog.selected.find(p => p.id === 'library')!;
    for (const mode of ['stale', 'failed', 'malformed', 'locked']) {
      const text = mode === 'malformed' ? '{bad' : JSON.stringify({ ...receipt, ...(mode === 'failed' ? { status: 'failed' } : {}) });
      await fs.writeFile(record, text);
      if (mode === 'locked') await fs.writeFile(path.join(state, SERVICE_LOCK), 'fixture-lock');
      await assert.rejects(resolvePluginModule(ordinary, ordinary.sourceRoot, './tool.mjs', f.user, f.core), undefined, `ordinary installed resolution stays blocked for ${mode} state`);
      await available();
      assert.equal(await fs.readFile(record, 'utf8'), text, 'Debug does not rewrite or repair shared cache state');
      if (mode === 'locked') { assert.equal(await fs.readFile(path.join(state, SERVICE_LOCK), 'utf8'), 'fixture-lock'); await fs.unlink(path.join(state, SERVICE_LOCK)); }
    }
    await fs.appendFile(path.join(f.embedded, 'plugins/debug/browser/cards.mjs'), '\n// updated-live-source\n');
    assert.match(await fetch(server.url + 'debug/tools/cards.mjs').then(r => r.text()), /updated-live-source/, 'browser edits are served without rebuilding');
    await assert.rejects(fs.access(path.join(f.user, 'config')), /ENOENT/, 'reads create no preset/config files');
    assert.equal(server.panel.jobs.list().length, 0);
    assert.equal(server.panel.runner.busy, false);
    await f.write('user/xrb-plugins.json', { disabled: ['debug'], settings: {} });
    assert.equal((await fetch(server.url + 'api/debug').then(r => r.json())).available, false, 'disabled-owner selection is still respected');
  } finally { await server.close(); }
});

test('declared components reject undeclared aliases, disabled owners and traversal for both origins', async t => {
  const f = await fixture(t);
  for (const owner of ['core/embedded', 'user']) {
    await f.write(`${owner}/plugins/component/xrb-plugin.json`, { title: 'Component', type: 'plugin', version: '1.0.0', exports: { module: './module.mjs' } });
    await f.write(`${owner}/plugins/component/module.mjs`, 'export const fixture = true;');
  }
  // Resolve the explicit source, never choose a duplicate by directory order.
  await f.write('user/xrb-plugins.json', { disabled: [], settings: {}, panelSettings: {}, origins: { component: 'workspace' } });
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', { title: 'Publisher', type: 'publisher', version: '1.0.0', references: { component: { plugin: 'workspace:component', export: 'module' } } });
  const catalog = await resolvePluginCatalog(f.user, f.core), plugin = catalog.selected.find(p => p.id === 'publisher')!;
  assert.equal((await resolvePluginModule(plugin, plugin.sourceRoot, '#component', f.user, f.core)).owner.key, 'workspace:component');
  await assert.rejects(resolvePluginModule(plugin, plugin.sourceRoot, '#unknown', f.user, f.core), /not declared/);
  await assert.rejects(resolvePluginModule(plugin, plugin.sourceRoot, '../component/module.mjs', f.user, f.core), /contained/);
  await assert.rejects(resolvePluginModule(plugin, plugin.sourceRoot, '../component/module.mjs', f.user, f.core, catalog, { runtime: 'source' }), /contained/);
  await assert.rejects(resolvePluginModule(plugin, plugin.sourceRoot, '#unknown', f.user, f.core, catalog, { runtime: 'source' }), /not declared/);
  await f.write('user/xrb-plugins.json', { disabled: ['workspace:component'], settings: {}, panelSettings: {}, origins: { component: 'workspace' } });
  await assert.rejects(resolvePluginModule(plugin, plugin.sourceRoot, '#component', f.user, f.core), /unavailable/);
  await assert.rejects(resolvePluginModule(plugin, plugin.sourceRoot, '#component', f.user, f.core, undefined, { runtime: 'source' }), /unavailable/);
  await f.write('user/xrb-plugins.json', { disabled: [], settings: {}, panelSettings: {}, origins: { component: 'workspace' } });
  await f.write('user/plugins/component/xrb-plugin.json', { title: 'Component', type: 'plugin', version: '1.0.0', exports: { module: './linked/module.mjs' } });
  await fs.symlink(path.join(f.embedded, 'plugins/component'), path.join(f.user, 'plugins/component/linked'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(resolvePluginModule(plugin, plugin.sourceRoot, '#component', f.user, f.core), /symbolic|junction/);
  await assert.rejects(resolvePluginModule(plugin, plugin.sourceRoot, '#component', f.user, f.core, undefined, { runtime: 'source' }), /symbolic|junction/);
});

test('a lock left by an interrupted rebuild is recovered by Rebuild; a live or unreadable lock explains what to do', { timeout: 60000 }, async t => {
  const f = await fixture(t);
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const state = serviceStateRoot(f.core, f.user), lock = path.join(state, SERVICE_LOCK);
  // A process that has already exited: its lock is a leftover.
  const { spawnSync, spawn } = await import('node:child_process');
  const gone = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' });
  await fs.writeFile(lock, JSON.stringify({ pid: Number(gone.stdout.trim()), started: new Date().toISOString() }));
  await assert.rejects(embeddedServiceRuntime(f.core, f.user), /choose Rebuild/, 'readers ask for Rebuild instead of failing on the leftover');
  assert.ok(await fs.readFile(lock, 'utf8'), 'reading never removes it');
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  await assert.rejects(fs.access(lock), 'Rebuild removed the leftover and finished');
  assert.ok(f.lines.some(line => /Removed a leftover lock .* is no longer running/.test(line)), 'the output says it was removed');
  // A running process still owns its lock.
  const live = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)']); onTeardown(t, () => live.kill());
  await fs.writeFile(lock, JSON.stringify({ pid: live.pid, started: new Date().toISOString() }));
  await assert.rejects(setupEmbeddedServices(f.core, f.user, f.ctx), /Another XR Build panel is rebuilding; wait, then choose Retry$/);
  // An unreadable lock is left alone and named, with what to do.
  await fs.writeFile(lock, 'foreign');
  await assert.rejects(setupEmbeddedServices(f.core, f.user, f.ctx), /An unreadable lock blocks Rebuild; the output says what to do$/);
  assert.ok(f.lines.some(line => line.includes(lock) && /delete .* then choose Retry/.test(line)), 'the output names the file and what to do');
  assert.equal(await fs.readFile(lock, 'utf8'), 'foreign');
  await fs.unlink(lock);
});

// Intent (captain, XR2-763 part d-plugins-available): XR Build's own plugins stay listed from the last good built copy while
// components are out of date, rebuilding, failed or cancelled; Build, Publish and Run still wait for a fresh build.
type Fixture = Awaited<ReturnType<typeof fixture>>;
const GOOD = 'installed-public-dependency';
const failingRun: JobContext = { line() {}, async run() { throw new Error('fixture failure'); } };
async function listed(f: Fixture) {
  // As the panel lists them: from the catalog its discovery snapshot offers, which is the built copy's while out of date.
  const publishers = await discoverPublishersWithCatalog(f.user, f.core, (await pluginDiscoverySnapshot(f.core, f.user)).catalog);
  return { labels: publishers.found.map(item => item.publisher.label), problems: publishers.problems, loadedFrom: publishers.found.map(item => item.loaded?.runtimeRoot) };
}
const changeSource = (f: Fixture, n: number) => f.write('core/embedded/plugins/library/changed.mjs', `export const changed = ${n};`);

test('changed sources keep the last good copy listed and loaded while Build, Publish and Run still need a rebuild', { timeout: 60000 }, async t => {
  const f = await fixture(t), first = await setupEmbeddedServices(f.core, f.user, f.ctx);
  const before = await pluginDiscoverySnapshot(f.core, f.user);
  await changeSource(f, 1);
  const readiness = await embeddedServiceReadiness(f.core, f.user);
  assert.deepEqual([readiness.needsBuild, readiness.usable], [true, first.runtime]);
  await assert.rejects(embeddedServiceRuntime(f.core, f.user), /choose Rebuild/);
  assert.equal((await embeddedServiceRuntime(f.core, f.user, undefined, { stale: 'allow' })).root, first.runtime);
  assert.deepEqual(await listed(f), { labels: [GOOD], problems: [], loadedFrom: [first.runtime] });
  const snapshot = await pluginDiscoverySnapshot(f.core, f.user);
  assert.equal(snapshot.problem, null);
  assert.equal((await pluginDiscoverySnapshot(f.core, f.user)).revision, snapshot.revision, 'the revision holds until a new copy is complete');
  assert.equal(snapshot.outdated, true);
  assert.equal(before.outdated, undefined);
  assert.equal(snapshot.revision, before.revision, 'an edit of the sources moves no listing revision: the list is judged by the copy until a new one is complete');
  // Declarations and metadata edited in the sources stay out of the listing until the copy that has them is complete.
  const declared = JSON.parse(await fs.readFile(path.join(f.embedded, 'plugins/publisher/package.json'), 'utf8'));
  await f.write('core/embedded/plugins/publisher/package.json', { ...declared, xrBuild: { ...declared.xrBuild, publisher: './dist/renamed.mjs' } });
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', { title: 'Renamed in sources', type: 'publisher', version: '2.0.0' });
  assert.equal((await pluginDiscoverySnapshot(f.core, f.user)).revision, snapshot.revision, 'edited declarations move no listing revision');
  assert.deepEqual(await listed(f), { labels: [GOOD], problems: [], loadedFrom: [first.runtime] }, 'the renamed module is not looked for until its copy exists');
  // A bundled plugin renamed in the sources is still listed under its old name from the copy.
  await fs.rename(path.join(f.embedded, 'plugins/publisher'), path.join(f.embedded, 'plugins/publisher-renamed'));
  assert.deepEqual(await listed(f), { labels: [GOOD], problems: [], loadedFrom: [first.runtime] }, 'the copy still has the plugin the sources renamed');
  await fs.rename(path.join(f.embedded, 'plugins/publisher-renamed'), path.join(f.embedded, 'plugins/publisher'));
  // A bundled declaration the sources cannot supply (here oversized) is answered by the copy; it never empties the list.
  await f.write('core/embedded/plugins/publisher/package.json', { ...declared, padding: 'x'.repeat(5 * 1024 * 1024) });
  assert.deepEqual(await listed(f), { labels: [GOOD], problems: [], loadedFrom: [first.runtime] }, 'an unreadable live declaration leaves the copy listed');
  await f.write('core/embedded/plugins/publisher/package.json', declared);
  // A plugin added to the sources after the copy was built is not in the copy: it must not fail the others.
  await f.write('core/embedded/plugins/added/xrb-plugin.json', { title: 'Added', type: 'publisher', version: '1.0.0' });
  const withAdded = await pluginDiscoverySnapshot(f.core, f.user);
  assert.equal(withAdded.problem, null, 'a plugin missing from the copy is not a discovery problem');
  assert.deepEqual(withAdded.catalog!.selected.map(plugin => plugin.id).includes('added'), false);
  assert.deepEqual(await listed(f), { labels: [GOOD], problems: [], loadedFrom: [first.runtime] });
});

test('a rebuild that is running, failed or cancelled leaves the last good copy listed, and a failure keeps naming it', { timeout: 120000 }, async t => {
  const f = await fixture(t), first = await setupEmbeddedServices(f.core, f.user, f.ctx), state = serviceStateRoot(f.core, f.user), lock = path.join(state, SERVICE_LOCK);
  const expected = { labels: [GOOD], problems: [], loadedFrom: [first.runtime] };
  await changeSource(f, 1);
  const { spawn } = await import('node:child_process');
  const live = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']); onTeardown(t, () => live.kill());
  await fs.writeFile(lock, JSON.stringify({ pid: live.pid, started: new Date().toISOString() }));
  const running = await embeddedServiceReadiness(f.core, f.user);
  assert.deepEqual([running.needsBuild, running.usable], [true, first.runtime]);
  assert.deepEqual(await listed(f), expected);
  await fs.unlink(lock);
  const cancel = new AbortController();
  await assert.rejects(setupEmbeddedServices(f.core, f.user, { signal: cancel.signal, line() {}, async run() { cancel.abort(); throw new Error('cancelled'); } }));
  assert.equal((await embeddedServiceReadiness(f.core, f.user)).usable, first.runtime);
  assert.deepEqual(await listed(f), expected);
  for (let attempt = 0; attempt < 2; attempt++) await assert.rejects(setupEmbeddedServices(f.core, f.user, failingRun), /fixture failure/);
  const failed = JSON.parse(await fs.readFile(path.join(state, SERVICE_RECEIPT), 'utf8'));
  assert.equal(failed.status, 'failed');
  assert.equal(path.join(f.user, failed.lastGood.runtime), first.runtime, 'a second failure still names the generation that works');
  assert.deepEqual(await listed(f), expected);
  delete failed.lastGood; await fs.writeFile(path.join(state, SERVICE_RECEIPT), JSON.stringify(failed));
  assert.equal((await embeddedServiceReadiness(f.core, f.user)).usable, null, 'a failed receipt without the pointer trusts no generation, not even a complete marker');
  await fs.writeFile(path.join(state, SERVICE_RECEIPT), JSON.stringify({ ...failed, lastGood: { runtime: path.relative(f.user, first.runtime).split(path.sep).join('/'), output: await installedFingerprint(first.runtime) }, core: path.join(f.user, 'elsewhere') }));
  await assert.rejects(embeddedServiceReadiness(f.core, f.user), /belongs to another source/, 'a receipt of another source is not followed');
  const held = path.join(state, SERVICE_LOCK);
  await fs.writeFile(held, JSON.stringify({ pid: process.pid, started: new Date().toISOString() }));
  assert.equal((await embeddedServiceReadiness(f.core, f.user)).usable, null, 'a foreign receipt is not followed while a rebuild holds the lock either');
  await fs.unlink(held);
  await fs.writeFile(path.join(state, SERVICE_RECEIPT), JSON.stringify(failed));
  await assert.rejects(embeddedServiceRuntime(f.core, f.user), /failed/, 'the strict reader behind Build and Publish still refuses');
});

test('a copy whose files changed, or no copy at all, is never used; a new complete copy replaces the old one', { timeout: 120000 }, async t => {
  const f = await fixture(t), state = serviceStateRoot(f.core, f.user);
  assert.equal((await embeddedServiceReadiness(f.core, f.user)).usable ?? null, null);
  const first = await setupEmbeddedServices(f.core, f.user, f.ctx);
  await assert.rejects(setupEmbeddedServices(f.core, f.user, failingRun), /fixture failure/);
  await fs.writeFile(path.join(first.runtime, 'plugins/publisher/dist/publisher.mjs'), 'changed after the build');
  assert.equal((await embeddedServiceReadiness(f.core, f.user)).usable, null, 'integrity is still checked against what the build recorded');
  assert.equal((await listed(f)).labels.length, 0);
  await assert.rejects(embeddedServiceRuntime(f.core, f.user, undefined, { stale: 'allow' }), /choose Rebuild/);
  const second = await setupEmbeddedServices(f.core, f.user, f.ctx);
  assert.notEqual(second.runtime, first.runtime);
  assert.deepEqual(await listed(f), { labels: [GOOD], problems: [], loadedFrom: [second.runtime] });
  assert.equal((await embeddedServiceReadiness(f.core, f.user)).root, second.runtime);
  await fs.rm(state, { recursive: true });
  assert.equal((await embeddedServiceReadiness(f.core, f.user)).usable ?? null, null, 'a missing state directory has no copy');
});

test('a panel keeps listing its plugins through every out-of-date state and swaps to the new copy in one step', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await f.write('core/embedded/plugins/publisher/package.json', { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs', reload: 'in-place' } });
  const first = await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  await server.panel.loadInitialServices();
  const state = () => ({ labels: server.panel.publishers.found.map(item => item.publisher.label), absent: server.panel.pluginServicesAbsent(), problem: server.panel.pluginServiceStatus().problem });
  try {
    assert.deepEqual(state(), { labels: [GOOD], absent: false, problem: null });
    server.panel.discoveryMaxAgeMs = 0;
    await changeSource(f, 1);
    await server.panel.synchronizePluginServices(true);
    assert.deepEqual(state(), { labels: [GOOD], absent: false, problem: null }, 'out of date alone is no problem');
    await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
    const manage = await fetch(server.url + 'api/plugins/manage').then(response => response.json()) as { plugins: Array<{ key: string; problem: string | null; availability?: unknown }>; services: { problem: string | null; recovery: string | null } };
    const plugin = manage.plugins.find(item => item.key === 'bundled:publisher')!;
    assert.deepEqual([plugin.problem, plugin.availability, manage.services.problem, manage.services.recovery], [null, { state: 'ready' }, null, null], 'the Plugins page reads a ready plugin while out of date');
    assert.equal((await fetch(server.url + 'api/plugins').then(response => response.json()) as { servicesAbsent: boolean }).servicesAbsent, false);
    assert.equal((await fetch(server.url + 'api/plugins/runtime').then(response => response.json()) as { available: boolean }).available, false, 'the rebuild hint still reads components as out of date');
    await assert.rejects((server.panel as any).withPluginServices(async () => 'ran'), (error: any) => error.status === 409 && error.details?.needsRebuild === true && /choose Rebuild/.test(error.message), 'Publish and the other plugin actions still refuse outdated components');
    assert.equal(await (server.panel as any).preparationNeeded({ action: 'browser' }), true, 'Run still waits for a rebuild');
    assert.equal(await (server.panel as any).preparationNeeded({ action: 'package' }), true, 'Build and Publish still wait for a rebuild');
    server.panel.discoveryMaxAgeMs = 1e9;
    // Read in process: HTTP reads wait for a discovery that is running, so they cannot be answered while the swap is held.
    const versionShown = async () => (await server.panel.managedPlugins()).find(item => item.key === 'bundled:publisher')?.version;
    assert.equal(await versionShown(), '1.0.0');
    await f.write('core/embedded/plugins/publisher/xrb-plugin.json', { title: 'Publisher', type: 'publisher', version: '2.0.0' });
    assert.equal(await versionShown(), '1.0.0', 'an edit of the sources is not shown before its copy is complete');
    // The swap is held at the last step before it commits, so every read below is answered in the middle of it. Pending components
    // are scanned every second, so the panel starts the swap by itself once the new copy is complete.
    let release!: () => void, reached = false;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const extensions = (server.panel as any).extensions, refresh = extensions.refresh.bind(extensions);
    extensions.refresh = async (...args: unknown[]) => { reached = true; await gate; return refresh(...args); };
    const second = await setupEmbeddedServices(f.core, f.user, f.ctx);
    const scanning = server.panel.synchronizePluginServices(true).catch(() => {});
    for (let waited = 0; !reached && waited < 200; waited++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(reached, true, 'the panel swapped to the finished copy by itself');
    assert.equal(server.panel.publishers.found[0]?.loaded?.runtimeRoot, second.runtime, 'the new copy is loaded');
    assert.equal(await versionShown(), '1.0.0', 'the Plugins page still shows the previous copy');
    assert.equal(server.panel.pluginServicesAbsent(), false);
    assert.deepEqual((await server.panel.publicationOf(null, true)).publishers.map(item => item.label), [GOOD]);
    assert.equal((server.panel as any).shownPublishers.found[0]?.loaded?.runtimeRoot, first.runtime, 'reads come from the previous copy until the commit');
    release();
    await scanning;
    for (let waited = 0; await versionShown() !== '2.0.0' && waited < 200; waited++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(await versionShown(), '2.0.0', 'the new copy shows in one step');
    assert.equal((server.panel as any).shownPublishers.found[0]?.loaded?.runtimeRoot, second.runtime);
    assert.equal((await fetch(server.url + 'api/plugins').then(response => response.json()) as { servicesAbsent: boolean }).servicesAbsent, false);
    assert.deepEqual(state(), { labels: [GOOD], absent: false, problem: null });
    assert.notEqual(first.runtime, second.runtime);
  } finally { await server.close(); }
});

test('a panel that starts after a failed rebuild uses the old copy; with none it still reports the rebuild it needs', { timeout: 120000 }, async t => {
  const f = await fixture(t), first = await setupEmbeddedServices(f.core, f.user, f.ctx);
  await assert.rejects(setupEmbeddedServices(f.core, f.user, failingRun), /fixture failure/);
  const old = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  try {
    assert.equal((await old.panel.prepareInitialServices()).problem, null);
    await old.panel.loadInitialServices();
    assert.deepEqual(old.panel.publishers.found.map(item => item.loaded?.runtimeRoot), [first.runtime]);
    assert.equal(old.panel.pluginServiceStatus().problem, null);
  } finally { await old.close(); }
  const nothing = await fixture(t);
  await assert.rejects(setupEmbeddedServices(nothing.core, nothing.user, failingRun), /fixture failure/);
  const none = createServer({ repo: nothing.core, workspace: nothing.user, port: await freePort() });
  try {
    await assert.rejects(none.panel.prepareInitialServices(), /choose Rebuild/);
    await none.panel.loadInitialServices();
    assert.equal(none.panel.publishers.found.length, 0);
    const pending = await (none.panel as any).preparations.pending({ action: 'rebuild', native: false });
    assert.ok(pending.some((item: { entry: { id: string } }) => item.entry.id === 'services'), 'the background keeper sees components to build');
    none.panel.failWarmPreparation('The replacement panel could not prepare', 'rebuild-required');
    for (let i = 0; i < 50 && !none.panel.jobs.list().some(job => job.kind === 'host-rebuild'); i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(none.panel.jobs.list().some(job => job.kind === 'host-rebuild'), 'a refused warm restart starts the components rebuild');
  } finally { await none.close(); }
});

test('one plugin whose module fails to load never removes the others while components are out of date', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await f.write('core/embedded/plugins/second/xrb-plugin.json', { title: 'Second', type: 'publisher', version: '1.0.0' });
  await f.write('core/embedded/plugins/second/package.json', { name: '@fixture/second', type: 'module', version: '1.0.0', scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/second.mjs' } });
  await f.write('core/embedded/plugins/second/build.mjs', `import fs from 'node:fs/promises';await fs.mkdir('dist');await fs.writeFile('dist/second.mjs','throw new Error("second plugin is broken");');`);
  await f.write('core/embedded/pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  plugins/library: {}\n  plugins/second: {}\n  plugins/publisher:\n    dependencies:\n      '@fixture/library':\n        specifier: workspace:*\n        version: link:../library\n");
  const first = await setupEmbeddedServices(f.core, f.user, f.ctx);
  await changeSource(f, 1);
  const found = await discoverPublishers(f.user, f.core);
  assert.deepEqual(found.found.map(item => [item.publisher.label, item.loaded?.runtimeRoot]), [[GOOD, first.runtime]]);
  assert.equal(found.problems.length, 1);
  assert.match(found.problems[0], /second/i);
});

test('a panel that cold-starts with no usable copy starts the one rebuild it needs, with no keeper running', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await assert.rejects(setupEmbeddedServices(f.core, f.user, failingRun), /fixture failure/);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  try {
    await assert.rejects(server.panel.prepareInitialServices(), /choose Rebuild/);
    await server.panel.loadInitialServices();
    for (let i = 0; i < 200 && !server.panel.jobs.list().some(job => job.kind === 'host-rebuild'); i++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(server.panel.jobs.list().some(job => job.kind === 'host-rebuild'), 'startup queued the components rebuild by itself');
  } finally { await server.close(); }
});

test('a cold start with a foreign receipt is never rebuilt by itself, and the Plugins list survives an oversized live declaration', { timeout: 120000 }, async t => {
  const f = await fixture(t), first = await setupEmbeddedServices(f.core, f.user, f.ctx), record = path.join(serviceStateRoot(f.core, f.user), SERVICE_RECEIPT);
  const declared = JSON.parse(await fs.readFile(path.join(f.embedded, 'plugins/publisher/package.json'), 'utf8'));
  await f.write('core/embedded/plugins/publisher/package.json', { ...declared, padding: 'x'.repeat(5 * 1024 * 1024) });
  await f.write('core/embedded/plugins/library/changed.mjs', 'export const changed = 1;');
  const live = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  try {
    await live.panel.prepareInitialServices(); await live.panel.loadInitialServices();
    await new Promise<void>(resolve => live.server.listen(live.port, '127.0.0.1', resolve));
    const response = await fetch(live.url + 'api/plugins/manage');
    assert.equal(response.status, 200, 'the sources cannot supply the declaration; the copy still answers the list');
    assert.ok((await response.json()).plugins.some((plugin: { logicalId: string }) => plugin.logicalId === 'publisher'));
  } finally { await live.close(); }
  await f.write('core/embedded/plugins/publisher/package.json', declared);
  const original = await fs.readFile(record, 'utf8');
  await fs.writeFile(record, JSON.stringify({ ...JSON.parse(original), core: 'foreign' }));
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  try {
    await server.panel.loadInitialServices();
    await new Promise(resolve => setTimeout(resolve, 3500));
    assert.equal(server.panel.jobs.list().some(job => job.kind === 'host-rebuild'), false, 'state that is not the product\'s own is preserved for recovery');
    assert.equal(await fs.readFile(record, 'utf8'), JSON.stringify({ ...JSON.parse(original), core: 'foreign' }));
  } finally { await server.close(); }
  assert.ok(first.runtime);
});

test('a leftover rebuild lock lets the panel recover its own receipt by itself, and never a foreign one', { timeout: 120000 }, async t => {
  for (const variant of ['own', 'foreign', 'malformed', 'live'] as const) {
    const foreign = variant === 'foreign' || variant === 'malformed';
    const f = await fixture(t);
    await assert.rejects(setupEmbeddedServices(f.core, f.user, failingRun), /fixture failure/);
    const state = serviceStateRoot(f.core, f.user), record = path.join(state, SERVICE_RECEIPT), saved = JSON.parse(await fs.readFile(record, 'utf8'));
    if (variant === 'foreign') await fs.writeFile(record, JSON.stringify({ ...saved, core: 'foreign' }));
    if (variant === 'malformed') await fs.writeFile(record, JSON.stringify({ ...saved, status: 'unknown-status' }));
    const lockFile = path.join(state, SERVICE_LOCK);
    await fs.writeFile(lockFile, JSON.stringify({ pid: variant === 'live' ? process.pid : 2147483646 }));
    const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
    try {
      await server.panel.loadInitialServices();
      const started = () => server.panel.jobs.list().some(job => job.kind === 'host-rebuild');
      for (let i = 0; i < 100 && !started(); i++) await new Promise(resolve => setTimeout(resolve, 50));
      if (variant === 'live') {
        assert.equal(started(), false, 'another producer holds the lock: recovery waits');
        await fs.unlink(lockFile);
        for (let i = 0; i < 500 && !started(); i++) await new Promise(resolve => setTimeout(resolve, 50));
        assert.equal(started(), true, 'when that producer ends with no copy left, recovery looks again by itself');
        continue;
      }
      assert.equal(started(), !foreign, foreign ? 'a receipt that is not the product\'s own stays preserved under a stale lock' : 'an interrupted rebuild of its own receipt is recovered');
    } finally { await server.close(); }
  }
});

test('a complete receipt whose output is damaged is preserved under a stale lock, and a copy finished by another producer is loaded', { timeout: 120000 }, async t => {
  const damaged = await fixture(t), first = await setupEmbeddedServices(damaged.core, damaged.user, damaged.ctx), state = serviceStateRoot(damaged.core, damaged.user);
  await fs.writeFile(path.join(first.runtime, 'plugins/publisher/dist/publisher.mjs'), 'changed');
  await fs.writeFile(path.join(state, SERVICE_LOCK), JSON.stringify({ pid: 2147483646 }));
  const keeper = createServer({ repo: damaged.core, workspace: damaged.user, port: await freePort() });
  try {
    await keeper.panel.loadInitialServices();
    await new Promise(resolve => setTimeout(resolve, 3500));
    assert.equal(keeper.panel.jobs.list().some(job => job.kind === 'host-rebuild'), false, 'damaged output is kept for inspection, never rebuilt over');
  } finally { await keeper.close(); }
  const f = await fixture(t);
  await assert.rejects(setupEmbeddedServices(f.core, f.user, failingRun), /fixture failure/);
  const lockFile = path.join(serviceStateRoot(f.core, f.user), SERVICE_LOCK);
  await fs.writeFile(lockFile, JSON.stringify({ pid: process.pid }));
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  try {
    await server.panel.loadInitialServices();
    assert.equal(server.panel.publishers.found.length, 0);
    await fs.unlink(lockFile);
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    for (let i = 0; i < 100 && !server.panel.publishers.found.length; i++) { await server.panel.synchronizePluginServices(true); await new Promise(resolve => setTimeout(resolve, 100)); }
    assert.equal(server.panel.publishers.found.length, 1, 'the copy another producer finished is loaded without a restart or manual rebuild');
  } finally { await server.close(); }
});

test('a warm replacement whose copy another producer already finished continues to the idle restart', { timeout: 60000 }, async t => {
  const f = await fixture(t);
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  let restarts = 0;
  server.panel.onRestart = () => { restarts++; };
  try {
    await server.panel.loadInitialServices();
    server.panel.failWarmPreparation('The replacement panel could not prepare', 'rebuild-required');
    for (let i = 0; i < 100 && !restarts; i++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(restarts, 1, 'the ready copy is handed over by one idle restart, with nothing rebuilt');
    assert.equal(server.panel.jobs.list().some(job => job.kind === 'host-rebuild'), false);
  } finally { await server.close(); }
});


test('an owed handoff restart waits out a live producer lock and restarts by itself when its copy is ready', { timeout: 90000 }, async t => {
  const f = await fixture(t);
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  let restarts = 0;
  server.panel.onRestart = () => { restarts++; };
  const lockFile = path.join(serviceStateRoot(f.core, f.user), SERVICE_LOCK);
  try {
    await server.panel.loadInitialServices();
    await fs.writeFile(lockFile, JSON.stringify({ pid: process.pid }));
    const owed = server.panel as any;
    owed.restartOwed = true; owed.restartIgnoresActivation = true; owed.restartNeedsReadyCopy = true;
    await owed.startOwedRestart();
    assert.equal(restarts, 0, 'a producer holds the lock: the copy is not ready yet');
    assert.equal(owed.restartOwed, true, 'the handoff stays owed while it waits');
    await fs.unlink(lockFile);
    for (let i = 0; i < 500 && !restarts; i++) await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(restarts, 1, 'once the copy is ready the restart happens without a new request');
    assert.equal(owed.restartIgnoresActivation, false, 'the activation override ends with its handoff');
  } finally { await server.close(); }
});

test('automatic recovery rewrites only a receipt it still finds owned and undamaged once it holds the producer lock', { timeout: 120000 }, async t => {
  const f = await fixture(t), first = await setupEmbeddedServices(f.core, f.user, f.ctx), record = path.join(serviceStateRoot(f.core, f.user), SERVICE_RECEIPT);
  const original = JSON.parse(await fs.readFile(record, 'utf8'));
  // The panel authorized recovery from an owned failed receipt; another producer then replaced it before this rebuild took the lock.
  const foreign = JSON.stringify({ ...original, status: 'failed', core: 'foreign' });
  await fs.writeFile(record, foreign);
  await assert.rejects(setupEmbeddedServices(f.core, f.user, f.ctx, { recovery: 'missing-copy' }), /record changed before automatic recovery/);
  assert.equal(await fs.readFile(record, 'utf8'), foreign, 'the receipt it did not own is left as found');
  assert.equal(await fs.access(path.join(serviceStateRoot(f.core, f.user), SERVICE_LOCK)).then(() => true, () => false), false, 'the refused rebuild releases its lock');
  // Still owned and failed: recovery goes ahead, as does an explicit Rebuild over any receipt.
  await fs.writeFile(record, JSON.stringify({ ...original, status: 'failed' }));
  assert.ok((await setupEmbeddedServices(f.core, f.user, f.ctx, { recovery: 'missing-copy' })).runtime);
  await fs.writeFile(record, foreign);
  assert.ok((await setupEmbeddedServices(f.core, f.user, f.ctx)).runtime, 'an explicit Rebuild replaces a receipt the person chose to rebuild');
  assert.ok(first.runtime);
});

test('plugin settings follow the fields the Plugins list shows until the replacement copy is ready', { timeout: 120000 }, async t => {
  const f = await fixture(t), meta = path.join(f.embedded, 'plugins/publisher/xrb-plugin.json');
  const declared = JSON.parse(await fs.readFile(meta, 'utf8'));
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', { ...declared, settings: [{ key: 'mode', label: 'Mode', type: 'boolean', default: true }] });
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  // The sources rename the setting before the copy that has the rename is complete.
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', { ...declared, settings: [{ key: 'renamed', label: 'Mode', type: 'boolean', default: true }] });
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  try {
    await server.panel.prepareInitialServices(); await server.panel.loadInitialServices();
    await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
    const url = `${server.url}api/plugins/manage/publisher`;
    const shown = await (await fetch(`${url}/settings`)).json();
    assert.deepEqual(Object.keys(shown.runtime), ['mode'], 'the settings read offers the field the list shows');
    const saved = await fetch(url, { method: 'PUT', headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify({ settings: { mode: false } }) });
    assert.equal(saved.status, 200, await saved.clone().text());
    assert.equal((await (await fetch(`${url}/settings`)).json()).runtime.mode, false, 'the shown field saved and reads back');
  } finally { await server.close(); }
});

test('a swap to a copy whose plugin no longer declares its publisher on purpose needs no restart', { timeout: 120000 }, async t => {
  const f = await fixture(t), manifest = JSON.parse(await fs.readFile(path.join(f.embedded, 'plugins/publisher/package.json'), 'utf8'));
  await f.write('core/embedded/plugins/publisher/package.json', { ...manifest, xrBuild: { ...manifest.xrBuild, reload: 'in-place' } });
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  await server.panel.loadInitialServices();
  try {
    assert.equal(server.panel.publishers.found.length, 1);
    server.panel.discoveryMaxAgeMs = 0;
    const declared = JSON.parse(await fs.readFile(path.join(f.embedded, 'plugins/publisher/package.json'), 'utf8'));
    await f.write('core/embedded/plugins/publisher/package.json', { ...declared, xrBuild: { reload: 'in-place' } });
    const second = await setupEmbeddedServices(f.core, f.user, f.ctx);
    await server.panel.synchronizePluginServices(true).catch(() => {});
    assert.equal(server.panel.publishers.found.length, 0, 'the service the new copy no longer declares is gone');
    assert.equal(server.panel.pluginServiceStatus().problem, null, 'a removal on purpose is not a fault');
    assert.equal((server.panel as any).reloadFallback, null, 'no restart is asked for');
    assert.equal((await embeddedServiceReadiness(f.core, f.user)).root, second.runtime);
  } finally { await server.close(); }
});

test('the background keeper rebuilds a first, stale or owned copy, and never replaces a record that is not the product\'s own', { timeout: 120000 }, async t => {
  const f = await fixture(t), record = path.join(serviceStateRoot(f.core, f.user), SERVICE_RECEIPT);
  // First copy: no record exists yet, so there is nothing to protect.
  const first = await setupEmbeddedServices(f.core, f.user, f.ctx, { recovery: 'automatic' });
  assert.ok(first.runtime, 'a first copy is built');
  const original = JSON.parse(await fs.readFile(record, 'utf8'));
  // A stale copy: a complete owned record is rebuilt although its output is intact.
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', { ...JSON.parse(await fs.readFile(path.join(f.embedded, 'plugins/publisher/xrb-plugin.json'), 'utf8')), description: 'changed after the first copy' });
  assert.ok((await setupEmbeddedServices(f.core, f.user, f.ctx, { recovery: 'automatic' })).runtime, 'a stale copy is rebuilt');
  // Another producer replaced the record between the keeper's reading and its lock.
  const foreign = JSON.stringify({ ...original, status: 'complete', core: 'foreign' });
  await fs.writeFile(record, foreign);
  await assert.rejects(setupEmbeddedServices(f.core, f.user, f.ctx, { recovery: 'automatic' }), /record changed before automatic recovery/);
  assert.equal(await fs.readFile(record, 'utf8'), foreign, 'the foreign record is left as found');
  await fs.writeFile(record, '{ not json');
  await assert.rejects(setupEmbeddedServices(f.core, f.user, f.ctx, { recovery: 'automatic' }), /record changed before automatic recovery/);
  assert.equal(await fs.readFile(record, 'utf8'), '{ not json', 'a malformed record is left as found');
  // A complete record whose output is there but no longer matches what its build recorded is kept for inspection.
  await fs.writeFile(record, JSON.stringify(original));
  await fs.writeFile(path.join(first.runtime, 'damage.txt'), 'changed after the build');
  await assert.rejects(setupEmbeddedServices(f.core, f.user, f.ctx, { recovery: 'automatic' }), /record changed before automatic recovery/);
  assert.equal(await fs.readFile(record, 'utf8'), JSON.stringify(original), 'a record over damaged output is left as found');
});

test('a save made from fields the Plugins list no longer shows is refused before it writes', { timeout: 120000 }, async t => {
  const f = await fixture(t), meta = path.join(f.embedded, 'plugins/publisher/xrb-plugin.json');
  const declared = JSON.parse(await fs.readFile(meta, 'utf8'));
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', { ...declared, settings: [{ key: 'mode', label: 'Mode', type: 'boolean', default: true }] });
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  try {
    await server.panel.prepareInitialServices(); await server.panel.loadInitialServices();
    await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
    const url = `${server.url}api/plugins/manage/publisher`, headers = { origin: new URL(server.url).origin, 'content-type': 'application/json' };
    const listed = (await (await fetch(`${server.url}api/plugins/manage`)).json()).plugins.find((plugin: { id: string; key: string }) => plugin.id === 'publisher' || plugin.key.endsWith(':publisher'));
    assert.match(listed.schemaRevision, /^[a-f0-9]{64}$/, 'the list names the fields it shows');
    const stale = await fetch(url, { method: 'PUT', headers, body: JSON.stringify({ settings: { mode: false }, schema: '0'.repeat(64) }) });
    assert.equal(stale.status, 409, 'fields other than the shown ones are refused');
    assert.equal((await (await fetch(`${url}/settings`)).json()).runtime.mode, true, 'the refused save wrote nothing');
    const current = await fetch(url, { method: 'PUT', headers, body: JSON.stringify({ settings: { mode: false }, schema: listed.schemaRevision }) });
    assert.equal(current.status, 200, await current.clone().text());
    assert.equal((await (await fetch(`${url}/settings`)).json()).runtime.mode, false, 'the save made from the shown fields lands');
  } finally { await server.close(); }
});

test('an invalid packager declaration beside a publisher removed on purpose does not turn the removal into a fault', { timeout: 120000 }, async t => {
  const f = await fixture(t), manifest = JSON.parse(await fs.readFile(path.join(f.embedded, 'plugins/publisher/package.json'), 'utf8'));
  await f.write('core/embedded/plugins/publisher/package.json', { ...manifest, xrBuild: { ...manifest.xrBuild, reload: 'in-place' } });
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  await server.panel.loadInitialServices();
  try {
    assert.equal(server.panel.publishers.found.length, 1);
    server.panel.discoveryMaxAgeMs = 0;
    // The new copy drops the publisher and carries a packager declaration that cannot load: the second says nothing about the first.
    await f.write('core/embedded/plugins/publisher/package.json', { ...manifest, xrBuild: { packager: 42, reload: 'in-place' } });
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    await server.panel.synchronizePluginServices(true).catch(() => {});
    assert.equal(server.panel.publishers.found.length, 0, 'the publisher the new copy no longer declares is gone');
    assert.equal((server.panel as any).reloadFallback, null, 'a removal on purpose asks for no restart, whatever its folder-mate declares');
  } finally { await server.close(); }
});

test('a panel whose copy is current keeps listing that copy when the sources change before it has scanned again', { timeout: 120000 }, async t => {
  const f = await fixture(t), meta = path.join(f.embedded, 'plugins/publisher/xrb-plugin.json');
  const declared = JSON.parse(await fs.readFile(meta, 'utf8'));
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', { ...declared, settings: [{ key: 'mode', label: 'Mode', type: 'boolean', default: true }] });
  const built = await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  try {
    await server.panel.prepareInitialServices(); await server.panel.loadInitialServices();
    await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
    assert.equal((server.panel as any).servicesRuntime, built.runtime, 'the copy it loaded is the one it lists from, though it is current');
    // A Rebuild starts: the sources already say something else while no scan has run.
    await f.write('core/embedded/plugins/publisher/xrb-plugin.json', { ...declared, settings: [{ key: 'renamed', label: 'Mode', type: 'boolean', default: true }] });
    const listed = (await (await fetch(`${server.url}api/plugins/manage`)).json()).plugins.find((plugin: { id: string; key: string }) => plugin.id === 'publisher' || plugin.key.endsWith(':publisher'));
    assert.deepEqual(listed.settings.map((field: { key: string }) => field.key), ['mode'], 'the list shows the fields of the services it runs');
  } finally { await server.close(); }
});

test('a Headset read that reaches its callback after the packager was retired never calls it', { timeout: 60000 }, async t => {
  const f = await fixture(t), server = createServer({ repo: f.core, workspace: f.user, port: await freePort() }), panel = server.panel as any;
  try {
    const captured = panel.headsetFence;
    let calls = 0;
    await panel.headsetPackagerCall(captured, async () => { calls++; });
    panel.closeHeadsetFence();
    await assert.rejects(panel.headsetPackagerCall(captured, async () => { calls++; }), /replaced/);
    assert.equal(calls, 1, 'the callback admitted before the swap ran; the one after it did not');
    assert.equal(await panel.headsetPackagerCall(panel.headsetFence, async () => 7), 7, 'the next generation is admitted');
  } finally { await server.close(); }
});

test('a Headset poll cut off by a swap keeps the last verified runtime status of the same device session of the same generation only', { timeout: 60000 }, async t => {
  const f = await fixture(t), server = createServer({ repo: f.core, workspace: f.user, port: await freePort() }), panel = server.panel as any;
  try {
    let serial = 'device-a', identity: string | null = 'device-a', release: () => void = () => {}, entered: () => void = () => {}, cut = false;
    panel.headsetRuntime = () => ({ termsUrl: 'https://example.invalid/terms' });
    panel.headsetToolsStep = async () => undefined;
    let installedNow = true;
    panel.headsetRuntimeOn = async () => ({ identity: installedNow ? { version: 1 } : null, remote: 'remote' });
    panel.headsetAdb = async () => ({
      runtimeVersion: async () => null,
      status: async (_connection: unknown, callback?: (serial: string, identity: string | null) => Promise<any>) => {
        const found: any = { tools: true, reason: null, problem: false, quest: { name: 'Quest 3', transport: 'usb' } };
        if (!cut) return { ...found, runtime: await callback!(serial, identity) };
        await new Promise<void>(resolve => { release = resolve; entered(); });
        await callback!(serial, identity).catch(() => {});
        return found;
      },
    });
    const connection = { mode: 'usb' } as any;
    const verify = async () => { cut = false; panel.headsetStatusRead = null; return panel.headsetStatus(connection); };
    const cutPoll = async (swaps = 1) => {
      cut = true; panel.headsetStatusRead = null;
      const waiting = new Promise<void>(resolve => { entered = resolve; });
      const poll = panel.headsetStatus(connection);
      await waiting; for (let i = 0; i < swaps; i++) panel.closeHeadsetFence(); release();
      return poll;
    };
    assert.equal((await verify()).runtime.installed, true);
    assert.equal((await cutPoll()).runtime?.installed, true, 'the same adb device keeps what was verified for it');
    serial = identity = 'device-b';
    assert.equal((await cutPoll()).runtime, undefined, 'a second headset of the same model never inherits it');
    // A result of the generation that was just replaced is not a later swap's last status.
    serial = identity = 'device-a'; await verify(); panel.closeHeadsetFence();
    assert.equal((await cutPoll()).runtime, undefined, 'what a closed generation verified is not carried by the next one');
    // Over Wi-Fi the address alone is no identity: the transport session decides, and none known declines.
    serial = '10.0.0.5:5555'; identity = '10.0.0.5:5555#4'; await verify();
    identity = '10.0.0.5:5555#9';
    assert.equal((await cutPoll()).runtime, undefined, 'a new session on a reused address never inherits it');
    identity = null; await verify();
    assert.equal((await cutPoll()).runtime, undefined, 'an unknown session declines');
    identity = '10.0.0.5:5555#4'; await verify();
    assert.equal((await cutPoll()).runtime?.installed, true, 'the same session keeps it');
    // A newer generation's poll that completes before the delayed old one resumes leaves the old poll's last status in place.
    await verify();
    cut = true; panel.headsetStatusRead = null;
    const waiting = new Promise<void>(resolve => { entered = resolve; });
    const oldPoll = panel.headsetStatus(connection);
    await waiting; const resume = release; panel.closeHeadsetFence();
    installedNow = false;
    assert.equal((await verify()).runtime.installed, false, 'the newer generation reads its own, different, status');
    await verify();
    resume();
    assert.equal((await oldPoll).runtime?.installed, true, 'the old poll keeps what its own generation verified, not what the newer one did');
  } finally { await server.close(); }
});

test('a current verified copy is still listed from when every plugin that declares services is disabled', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  const built = await setupEmbeddedServices(f.core, f.user, f.ctx);
  const ids = (await fs.readdir(path.join(f.embedded, 'plugins'))).filter(name => !name.startsWith('.'));
  await f.write('user/xrb-plugins.json', { disabled: ids, settings: {}, panelSettings: {} });
  const snapshot = await pluginDiscoverySnapshot(f.core, f.user);
  assert.equal(snapshot.runtime, built.runtime, 'their names and settings still come from the verified copy, not the sources that may be mid-edit');
});

test('a plugin that loaded in the old copy and fails only in the replacement is named, never removes the healthy one, and stays so after a rescan', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await f.write('core/embedded/plugins/second/xrb-plugin.json', { title: 'Second', type: 'publisher', version: '1.0.0' });
  await f.write('core/embedded/plugins/second/package.json', { name: '@fixture/second', type: 'module', version: '1.0.0', scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/second.mjs', reload: 'in-place' } });
  await f.write('core/embedded/plugins/second/build.mjs', `import fs from 'node:fs/promises';await fs.mkdir('dist');await fs.writeFile('dist/second.mjs','export const publisher={name:"second",label:"second-label",origin:"https://example.test",validate:()=>[],status:async()=>({state:"unpublished",selectedUrl:""}),publish:async()=>({}),unpublish:async()=>({})};');`);
  await f.write('core/embedded/plugins/publisher/package.json', { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs', reload: 'in-place' } });
  await f.write('core/embedded/pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  plugins/library: {}\n  plugins/second: {}\n  plugins/publisher:\n    dependencies:\n      '@fixture/library':\n        specifier: workspace:*\n        version: link:../library\n");
  const first = await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  const panel = server.panel as any;
  const shown = () => ({ labels: panel.publishers.found.map((item: any) => item.publisher.label), loadedFrom: panel.publishers.found.map((item: any) => item.loaded?.runtimeRoot) });
  try {
    await panel.loadInitialServices();
    assert.deepEqual(shown().labels.sort(), [GOOD, 'second-label'].sort(), 'both load from the old copy');
    panel.discoveryMaxAgeMs = 0;
    // The second plugin still declares its publisher, but the replacement's module throws on load.
    await f.write('core/embedded/plugins/second/build.mjs', `import fs from 'node:fs/promises';await fs.mkdir('dist');await fs.writeFile('dist/second.mjs','throw new Error("second plugin is broken");');`);
    const second = await setupEmbeddedServices(f.core, f.user, f.ctx);
    assert.notEqual(second.runtime, first.runtime);
    await panel.synchronizePluginServices(true).catch(() => {});
    assert.deepEqual(shown(), { labels: [GOOD], loadedFrom: [second.runtime] }, 'the degraded swap keeps the healthy plugin, loaded from the new copy');
    assert.match(JSON.stringify(panel.publishers.problems), /second/i, 'the broken plugin is named');
    const restartStatus = () => { const status = panel.pluginServiceStatus(); return [status.recovery, /publisher second did not load from the new generation/.test(status.problem ?? '')]; };
    assert.deepEqual(restartStatus(), ['restart', true], 'the load failure of a still-declared service asks for a restart');
    await panel.synchronizePluginServices(true).catch(() => {});
    assert.deepEqual(shown(), { labels: [GOOD], loadedFrom: [second.runtime] }, 'a rescan after the degraded swap still lists it');
    assert.match(JSON.stringify(panel.publishers.problems), /second/i, 'and still names the broken one');
    assert.deepEqual(restartStatus(), ['restart', true], 'and the rescan keeps asking for it');
    // A later discovery problem is one more scan of a state only a restart ends: the healthy row stays listed and the warning is unchanged.
    const warning = panel.pluginServiceStatus().problem, discover = panel.discoverPluginServices.bind(panel);
    panel.discoverPluginServices = async (...args: unknown[]) => ({ ...(await discover(...args)), problem: 'Metadata is unreadable' });
    await panel.synchronizePluginServices(true).catch(() => {});
    assert.deepEqual(shown(), { labels: [GOOD], loadedFrom: [second.runtime] }, 'a later discovery problem never hides the healthy plugin');
    assert.equal(panel.pluginServiceStatus().problem, warning);
  } finally { await server.close(); }
});

test('a ready restart deferred by activity is dropped when the sources change before it is admitted', { timeout: 90000 }, async t => {
  const f = await fixture(t);
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  const panel = server.panel as any;
  let restarts = 0;
  panel.beginRestart = () => { restarts++; };
  try {
    await panel.loadInitialServices();
    panel.restartOwed = true; panel.restartIgnoresActivation = true; panel.restartNeedsReadyCopy = true;
    const idle = panel.backgroundIdle.bind(panel);
    panel.backgroundIdle = async () => false;
    await panel.startOwedRestart();
    assert.equal(restarts, 0, 'work is running, so the restart waits');
    assert.equal(panel.restartOwed, true);
    await changeSource(f, 7);
    panel.backgroundIdle = idle;
    await panel.startOwedRestart();
    assert.equal(restarts, 0, 'the copy is out of date again, so the panel does not restart into it');
    assert.equal(panel.restartNeedsReadyCopy, false, 'the debt ends with a rebuild still to be done');
  } finally { await server.close(); }
});

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

test('a ready restart held back by a real running job is checked again after the sources change and then not taken', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  const panel = server.panel as any;
  let restarts = 0;
  panel.onRestart = () => { restarts++; };
  let finish!: () => void;
  const busy = panel.jobs.start('cache-cleanup', null, 'a person\'s running job', () => new Promise<void>(resolve => { finish = resolve; }));
  try {
    await panel.loadInitialServices();
    await panel.resumeReadyHandoff(); await sleep(150);
    assert.equal(restarts, 0, 'a running job holds the ready restart back');
    assert.equal(panel.restartOwed, true, 'and it stays owed');
    await changeSource(f, 9);
    finish(); await panel.jobs.wait(busy);
    await panel.startOwedRestart(); await sleep(150);
    assert.equal(restarts, 0, 'the copy went out of date while the job ran, so the restart is not taken');
    assert.equal(panel.restartNeedsReadyCopy, false);
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    await panel.resumeReadyHandoff(); await sleep(150);
    assert.equal(restarts, 1, 'a ready copy and nothing running restart by themselves');
  } finally { await server.close(); }
});

test('a Rebuild that leaves newer panel code, finished while a real job runs, owes its restart and takes it once the job ends', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  const panel = server.panel as any;
  let restarts = 0, finish!: () => void;
  panel.onRestart = () => { restarts++; };
  const busy = panel.jobs.start('web-build', null, 'a person\'s running job', () => new Promise<void>(resolve => { finish = resolve; }));
  t.after(() => finish());
  try {
    await panel.loadInitialServices();
    const source = path.join(f.core, 'packages/control-panel/src');
    await fs.mkdir(source, { recursive: true });
    await fs.writeFile(path.join(source, 'newer.ts'), 'export {};');
    assert.equal(panel.panelCodeOutdated(), true, 'the panel code on disk is newer than the running panel');
    await panel.jobs.wait(panel.jobs.start('host-rebuild', null, 'Rebuild', async () => ({})));
    await sleep(150);
    assert.equal(restarts, 0, 'the running job holds the restart back');
    assert.equal(panel.restartOwed, true, 'the Rebuild owes the restart');
    assert.notEqual(panel.owedRetry, null, 'and the panel tries it again by itself');
    finish(); await panel.jobs.wait(busy);
    for (let i = 0; i < 250 && !restarts; i++) await sleep(100);
    assert.equal(restarts, 1, 'the retry takes the restart once nothing runs');
  } finally { await server.close(); }
});

test('a scan that failed and is followed by one of the same sources lists the plugins again', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await f.write('core/embedded/plugins/publisher/package.json', { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs', reload: 'in-place' } });
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() }), panel = server.panel as any;
  try {
    await panel.loadInitialServices();
    panel.discoveryMaxAgeMs = 0;
    const discover = panel.discoverPluginServices.bind(panel);
    const loaded = panel.publishers.found[0], retained = [...panel.retainedServices.values()];
    panel.discoverPluginServices = async () => { throw new Error('Temporary metadata read error'); };
    await panel.synchronizePluginServices(true);
    assert.equal(panel.publishers.found.length, 0, 'the failed scan empties the lists');
    assert.match(panel.pluginServiceStatus().problem, /Temporary metadata read error/);
    panel.discoverPluginServices = discover;
    await panel.synchronizePluginServices(true);
    assert.deepEqual(panel.publishers.found.map((item: any) => item.publisher.label), [GOOD], 'the next scan lists them again though the sources did not change');
    assert.equal(panel.publishers.found[0], loaded, 'the same loaded instance is listed again, not a second one');
    assert.deepEqual([...panel.retainedServices.values()], retained, 'the services a shutdown closes are still the original instances');
    assert.equal(panel.pluginServiceStatus().problem, null);
    assert.equal(panel.pluginServicesAbsent(), false);
    // The common state: out of date and listed when the scan fails.
    await changeSource(f, 2);
    await panel.synchronizePluginServices(true);
    assert.deepEqual(panel.publishers.found.map((item: any) => item.publisher.label), [GOOD], 'out of date alone keeps the plugins listed');
    panel.discoverPluginServices = async () => { throw new Error('Temporary metadata read error'); };
    await panel.synchronizePluginServices(true);
    assert.equal(panel.publishers.found.length, 0);
    panel.discoverPluginServices = discover;
    await panel.synchronizePluginServices(true);
    assert.deepEqual(panel.publishers.found.map((item: any) => item.publisher.label), [GOOD], 'listed again while still out of date');
    assert.equal(panel.pluginServiceStatus().problem, null);
    assert.equal(panel.publishers.found[0], loaded, 'and again while out of date');
    assert.deepEqual([...panel.retainedServices.values()], retained);
  } finally { await server.close(); }
});

test('a save already past its first check is refused when the displayed fields change before it writes', { timeout: 180000 }, async t => {
  const f = await fixture(t);
  const manifest = { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs', reload: 'in-place' } };
  const meta = (version: string, key: string) => ({ title: 'Publisher', type: 'publisher', version, settings: [{ key, label: key, type: 'boolean', default: true }] });
  await f.write('core/embedded/plugins/publisher/package.json', manifest);
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('1.0.0', 'first'));
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() }), panel = server.panel as any;
  let release!: () => void, arrived!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; }), reached = new Promise<void>(resolve => { arrived = resolve; });
  t.after(() => release());
  try {
    await panel.loadInitialServices();
    await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
    const url = `${server.url}api/plugins/manage/publisher`, headers = { origin: new URL(server.url).origin, 'content-type': 'application/json' };
    const rowOf = async () => ((await (await fetch(`${server.url}api/plugins/manage`)).json()) as any).plugins.find((plugin: any) => plugin.key.endsWith(':publisher'));
    const row = await rowOf();
    // The save has passed its arrival check when it asks for the write lock; it is held there while a swap commits.
    const mutation = panel.withPluginMutation.bind(panel);
    let armed = true;
    panel.withPluginMutation = async (work: any) => { if (armed) { armed = false; arrived(); await gate; } return mutation(work); };
    const saving = fetch(url, { method: 'PUT', headers, body: JSON.stringify({ settings: { first: false }, schema: row.schemaRevision }) });
    await Promise.race([reached, saving.then(response => { throw new Error(`the save answered ${response.status} before it reached its gate`); })]);
    await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('2.0.0', 'second'));
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    panel.discoveryMaxAgeMs = 0;
    await panel.synchronizePluginServices(true);
    assert.notEqual((await rowOf()).schemaRevision, row.schemaRevision, 'the swap committed other fields while the save waited');
    release();
    assert.equal((await saving).status, 409, 'the save made from the previous fields is refused');
    const settings = await (await fetch(`${url}/settings`)).json() as any;
    assert.deepEqual(Object.keys(settings.runtime), ['second'], 'nothing of the refused save was stored');
  } finally { release(); await server.close(); }
});

test('a panel-settings write paused after its in-lock check is refused when the display commits before it writes, whatever the internal revision says', { timeout: 180000 }, async t => {
  const f = await fixture(t);
  const manifest = { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs', reload: 'in-place' } };
  const meta = (version: string, key: string) => ({ title: 'Publisher', type: 'publisher', version, panel: { settings: [{ key, label: key, type: 'boolean', default: true }] } });
  await f.write('core/embedded/plugins/publisher/package.json', manifest);
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('1.0.0', 'first'));
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() }), panel = server.panel as any;
  let releaseSwap!: () => void, releaseWrite!: () => void, swapHeld!: () => void, writeHeld!: () => void;
  const swapGate = new Promise<void>(resolve => { releaseSwap = resolve; }), swapReached = new Promise<void>(resolve => { swapHeld = resolve; });
  const writeGate = new Promise<void>(resolve => { releaseWrite = resolve; }), writeReached = new Promise<void>(resolve => { writeHeld = resolve; });
  const extensions = panel.extensions, refresh = extensions.refresh.bind(extensions), lstat = fs.lstat.bind(fs);
  let scanning: Promise<unknown> = Promise.resolve();
  try {
    await panel.loadInitialServices();
    await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
    const url = `${server.url}api/plugins/manage/publisher`, headers = { origin: new URL(server.url).origin, 'content-type': 'application/json' };
    const rowOf = async () => ((await (await fetch(`${server.url}api/plugins/manage`)).json()) as any).plugins.find((plugin: any) => plugin.key.endsWith(':publisher'));
    const row = await rowOf();
    // The swap is held at its last step: the internal revision already names the new copy while the page still shows the old one.
    await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('2.0.0', 'second'));
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    extensions.refresh = async (...args: unknown[]) => { swapHeld(); await swapGate; return refresh(...args); };
    panel.discoveryMaxAgeMs = 0;
    scanning = panel.synchronizePluginServices(true).catch(() => {});
    await swapReached;
    assert.equal((await rowOf()).schemaRevision, row.schemaRevision, 'the old copy is still displayed');
    // The write starts now, passes both checks against the displayed fields, and is held at its next read of the preferences file.
    const listed = panel.listedCatalog.bind(panel);
    let calls = 0, armed = true, checked = false, preferences = '';
    panel.listedCatalog = async (...args: unknown[]) => { const answer = await listed(...args); if (armed && ++calls === 2) checked = true; return answer; };
    fs.lstat = (async (file: any, ...rest: any[]) => {
      if (checked && String(file).endsWith('xrb-plugins.json')) { checked = false; preferences = String(file); writeHeld(); await writeGate; }
      return (lstat as any)(file, ...rest);
    }) as typeof fs.lstat;
    const saving = fetch(url, { method: 'PUT', headers, body: JSON.stringify({ panelSettings: { first: false }, schema: row.schemaRevision }) });
    await Promise.race([writeReached, saving.then(response => { throw new Error(`the write answered ${response.status} before it reached its gate`); })]);
    armed = false;
    const bytes = () => fs.readFile(preferences, 'utf8').catch(() => null);
    const stored = await bytes();
    releaseSwap(); await scanning;
    assert.notEqual((await rowOf()).schemaRevision, row.schemaRevision, 'the display committed other fields while the write waited');
    releaseWrite();
    assert.equal((await saving).status, 409, 'the write made from the previous fields is refused at its commit');
    assert.equal(await bytes(), stored, 'the preferences file holds the same bytes as before the write');
    const settings = await (await fetch(`${url}/settings`)).json() as any;
    assert.deepEqual(Object.keys(settings.panel), ['second']);
  } finally { fs.lstat = lstat; releaseWrite(); releaseSwap(); await scanning; await server.close(); }
});

test('a failed swap and the recovery after it never put services the swap closed back on the page', { timeout: 180000 }, async t => {
  const f = await fixture(t);
  const manifest = { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs', reload: 'in-place' } };
  const meta = (version: string) => ({ title: 'Publisher', type: 'publisher', version });
  await f.write('core/embedded/plugins/publisher/package.json', manifest);
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('1.0.0'));
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() }), panel = server.panel as any;
  try {
    await panel.loadInitialServices();
    panel.discoveryMaxAgeMs = 0;
    const loaded = panel.publishers.found[0], discover = panel.discoverPluginServices.bind(panel);
    // A failed scan backs the loaded lists up; the swap that follows closes those services and then fails on its own discovery.
    panel.discoverPluginServices = async () => { throw new Error('Temporary metadata read error'); };
    await panel.synchronizePluginServices(true);
    assert.equal(panel.publishers.found.length, 0);
    panel.discoverPluginServices = discover;
    await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('2.0.0'));
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    let calls = 0;
    panel.discoverPluginServices = async (...args: unknown[]) => {
      const snapshot = await discover(...args);
      return ++calls === 2 ? { ...snapshot, problem: 'The replacement could not be read' } : snapshot;
    };
    await panel.synchronizePluginServices(true).catch(() => {});
    assert.match(panel.pluginServiceStatus().problem ?? '', /replacement could not be read/, 'the swap failed after closing the previous services');
    // The sources return to what the closed services were loaded from: the scan reads the revision they were loaded under.
    const stillLoaded = panel.servicesRevision;
    panel.discoverPluginServices = async (...args: unknown[]) => ({ ...(await discover(...args)), revision: stillLoaded });
    await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('1.0.0'));
    // Work keeps the reload deferred, and a second failed scan comes between: neither may leave the warning cleared with nothing loaded.
    let finish!: () => void;
    const busy = panel.jobs.start('cache-cleanup', null, 'a person\'s running job', () => new Promise<void>(resolve => { finish = resolve; }));
    t.after(() => finish());
    await panel.synchronizePluginServices(true).catch(() => {});
    assert.equal(panel.publishers.found.length, 0, 'the reload waits for the running job');
    assert.notEqual(panel.pluginServiceStatus().problem, null, 'a deferred reload keeps the warning');
    const stubbed = panel.discoverPluginServices;
    panel.discoverPluginServices = async () => { throw new Error('Second metadata read error'); };
    await panel.synchronizePluginServices(true).catch(() => {});
    panel.discoverPluginServices = stubbed;
    await panel.synchronizePluginServices(true).catch(() => {});
    assert.equal(panel.publishers.found.length, 0, 'a second failure does not bring the empty lists back as a view');
    assert.notEqual(panel.pluginServiceStatus().problem, null, 'and the warning still stands');
    finish(); await panel.jobs.wait(busy);
    await panel.synchronizePluginServices(true).catch(() => {});
    assert.equal(panel.publishers.found.includes(loaded), false, 'a service the swap closed is not listed again');
    assert.equal(panel.publishers.found.length > 0 || panel.pluginServiceStatus().problem !== null, true, 'the warning stays until the plugins are listed again by a reload');
    assert.equal(panel.publishers.found.length > 0, true, 'the unchanged scan reloads them');
  } finally { await server.close(); }
});

test('a newer valid scan never ends the recovery warning while the lists a failed scan hid are still empty', { timeout: 180000 }, async t => {
  const f = await fixture(t);
  const manifest = { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs', reload: 'in-place' } };
  const meta = (version: string) => ({ title: 'Publisher', type: 'publisher', version });
  await f.write('core/embedded/plugins/publisher/package.json', manifest);
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('1.0.0'));
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() }), panel = server.panel as any;
  let finish!: () => void;
  try {
    await panel.loadInitialServices();
    panel.discoveryMaxAgeMs = 0;
    const discover = panel.discoverPluginServices.bind(panel);
    const busy = panel.jobs.start('cache-cleanup', null, 'a person\'s running job', () => new Promise<void>(resolve => { finish = resolve; }));
    // A failed scan hides the loaded lists; a newer valid scan cannot restore them and the running job defers its reload.
    panel.discoverPluginServices = async () => { throw new Error('Temporary metadata read error'); };
    await panel.synchronizePluginServices(true);
    panel.discoverPluginServices = discover;
    await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('2.0.0'));
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    await panel.synchronizePluginServices(true).catch(() => {});
    assert.equal(panel.publishers.found.length, 0, 'the reload waits for the running job');
    assert.notEqual(panel.pluginServiceStatus().problem, null, 'a newer valid scan does not clear the warning for lists that are still empty');
    assert.equal(panel.pluginServicesAbsent(), true, 'the page is told the lists are absent, so it keeps drawing the last known platforms and tabs');
    finish(); await panel.jobs.wait(busy);
    await panel.synchronizePluginServices(true).catch(() => {});
    assert.equal(panel.publishers.found.length > 0, true, 'once the work ends the reload lists the plugins');
  } finally { finish?.(); await server.close(); }
});

test('a restart-only refusal keeps its warning and its open services through every later scan', { timeout: 180000 }, async t => {
  const f = await fixture(t);
  const manifest = { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs', reload: 'in-place' } };
  await f.write('core/embedded/plugins/publisher/package.json', manifest);
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', { title: 'Publisher', type: 'publisher', version: '1.0.0' });
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() }), panel = server.panel as any;
  let finish!: () => void;
  try {
    await panel.loadInitialServices();
    panel.discoveryMaxAgeMs = 0;
    const discover = panel.discoverPluginServices.bind(panel), codeChanged = panel.codeChanged.bind(panel);
    const loadedRevision = panel.servicesRevision, open = [...panel.retainedServices.values()];
    assert.equal(open.length > 0, true);
    const busy = panel.jobs.start('cache-cleanup', null, 'a person\'s running job', () => new Promise<void>(resolve => { finish = resolve; }));
    const scan = async (snapshot: (value: any) => any, changed = false) => {
      panel.codeChanged = changed ? () => true : codeChanged;
      panel.discoverPluginServices = async (...args: unknown[]) => snapshot(await discover(...args));
      await panel.synchronizePluginServices(true).catch(() => {});
    };
    // Sources moved on and the loaded code cannot follow: only a restart ends this.
    await scan(value => ({ ...value, revision: 'moved-on' }), true);
    assert.equal(panel.publishers.found.length, 0);
    assert.equal(panel.pluginServiceStatus().recovery, 'restart');
    assert.equal(panel.pluginServicesAbsent(), true, 'a restart-only refusal is answered as absent, so the page keeps drawing the last known platforms and tabs');
    const warning = panel.pluginServiceStatus().problem;
    // Workspace creation loads both lists through these two calls: under the refusal neither builds a service.
    await Promise.all([panel.loadPackagers(), panel.loadPublishers()]);
    assert.deepEqual([panel.packagers.found.length, panel.publishers.found.length], [0, 0], 'workspace creation builds no service while a restart is owed');
    // A scan of the loaded sources that no longer finds them out of date ends neither the action gate nor the warning.
    panel.servicesOutdated = 'Plugin code is out of date';
    await scan(value => ({ ...value, revision: loadedRevision, outdated: null }));
    assert.deepEqual([panel.servicesPending, panel.servicesOutdated], [true, 'Plugin code is out of date'], 'the action gate stays closed with the refusal');
    // A failed scan, a second valid scan of other sources and a scan of the loaded sources change neither the warning nor the services.
    await scan(value => ({ ...value, revision: loadedRevision, problem: 'Metadata is unreadable' }));
    await scan(value => ({ ...value, revision: 'moved-on-again' }));
    await scan(value => ({ ...value, revision: loadedRevision }));
    finish(); await panel.jobs.wait(busy);
    await scan(value => ({ ...value, revision: loadedRevision }));
    await scan(value => ({ ...value, revision: 'moved-on-again' }));
    assert.deepEqual([panel.pluginServiceStatus().problem, panel.pluginServiceStatus().recovery], [warning, 'restart'], 'only a restart clears the warning');
    assert.equal(panel.publishers.found.length, 0, 'the lists stay off until the restart');
    assert.deepEqual([...panel.retainedServices.values()], open, 'the open services are still the ones the panel closes at shutdown: none was built beside them');
  } finally { finish?.(); await server.close(); }
});

test('a panel that cold-starts with no usable copy rebuilds it by itself and then lists its plugins', { timeout: 180000 }, async t => {
  const f = await fixture(t);
  await assert.rejects(setupEmbeddedServices(f.core, f.user, failingRun), /fixture failure/);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  const panel = server.panel as any;
  try {
    await assert.rejects(panel.prepareInitialServices(), /choose Rebuild/);
    await panel.loadInitialServices();
    const rebuildJob = () => panel.jobs.list().find((job: any) => job.kind === 'host-rebuild')?.state;
    for (let i = 0; i < 1500 && (panel.publishers.found.length === 0 || rebuildJob() !== 'done'); i++) await sleep(100);
    assert.deepEqual(panel.publishers.found.map((item: any) => item.publisher.label), [GOOD], 'the rebuilt copy is loaded without a restart or another Rebuild');
    assert.equal(panel.jobs.list().find((job: any) => job.kind === 'host-rebuild')?.state, 'done');
    // Nothing in this test built a copy: the Rebuild job left a verified one on disk.
    const readiness = await embeddedServiceReadiness(f.core, f.user);
    assert.equal(readiness.needsBuild, false, 'the job\'s own output is a complete, verified copy');
    assert.equal(panel.pluginServiceStatus().problem, null);
  } finally { await server.close(); }
});

test('a warm replacement with no usable copy rebuilds it and then hands over with a restart', { timeout: 180000 }, async t => {
  const f = await fixture(t);
  await assert.rejects(setupEmbeddedServices(f.core, f.user, failingRun), /fixture failure/);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  const panel = server.panel as any;
  // The worker's `restart` message is the only thing replaced: it asks the supervisor for a replacement panel.
  let restarts = 0;
  panel.warmRestartEnabled = true;
  panel.onRestart = () => { restarts++; };
  try {
    // A finished Update that needs a restart queues its own activation, as the Update job does.
    const update = panel.jobs.start('update', null, 'Update', async () => ({ state: 'updated', restartRequired: true, repositories: [] }));
    await panel.jobs.wait(update);
    for (let i = 0; i < 100 && restarts < 1; i++) await sleep(100);
    assert.equal(restarts, 1, 'the Update asked for its replacement panel');
    panel.failWarmPreparation('The replacement panel could not prepare', 'rebuild-required');
    for (let i = 0; i < 1500 && restarts < 2; i++) await sleep(100);
    assert.equal(restarts, 2, 'the copy was rebuilt and the pending Update was handed over again');
    assert.equal(panel.jobs.list().find((job: any) => job.kind === 'host-rebuild')?.state, 'done');
    assert.equal(panel.restartIgnoresActivation, false, 'the handoff ends with its restart');
    // The replacement panel starts on the copy that Rebuild left and answers requests with the plugins listed, with no rebuild of its own.
    const next = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
    try {
      await next.panel.loadInitialServices();
      await new Promise<void>(resolve => next.server.listen(next.port, '127.0.0.1', resolve));
      const manage = await fetch(`${next.url}api/plugins/manage`).then(response => response.json()) as any;
      assert.equal(manage.plugins.some((plugin: any) => plugin.availability?.state === 'ready'), true, 'the replacement lists ready plugins');
      assert.equal(manage.services.problem, null);
      assert.equal(next.panel.jobs.list().some((job: any) => job.kind === 'host-rebuild'), false, 'the replacement started no rebuild');
    } finally { await next.close(); }
  } finally { await server.close(); }
});

test('the keeper forwards its recovery mode to the rebuild it starts', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  await changeSource(f, 3);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  const panel = server.panel as any, seen: unknown[] = [];
  try {
    await panel.loadInitialServices();
    panel.rebuildDeps = { ...panel.rebuildDeps, setupServices: async (_repo: string, _workspace: string, _ctx: unknown, options: unknown) => { seen.push(options); return {}; } };
    const piece = { label: 'application components', key: 'services', areas: ['core', 'workspace'] };
    await panel.rebuildInBackground(piece, {});
    await panel.rebuildInBackground(piece, { recovery: true });
    assert.deepEqual(seen, [{ recovery: 'automatic' }, { recovery: 'missing-copy' }], 'a stale copy is rebuilt under the locked ownership check, a missing one under its own');
  } finally { await server.close(); }
});

test('Plugins, platforms and saves keep the shown copy until its replacement commits, then follow it', { timeout: 180000 }, async t => {
  const f = await fixture(t);
  const manifest = { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs', packager: './packager.mjs', reload: 'in-place' } };
  const meta = (version: string, key: string) => ({ title: 'Publisher', type: 'publisher', version, settings: [{ key, label: key, type: 'boolean', default: true }] });
  const packager = (name: string) => `export const packager={name:'${name}',label:'${name} label',target:'webxr',standalone:false,identityFields:[],validate:()=>[],build:async()=>({})};`;
  await f.write('core/embedded/plugins/publisher/package.json', manifest);
  await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('1.0.0', 'first'));
  await f.write('core/embedded/plugins/publisher/packager.mjs', packager('demo-old'));
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const server = createServer({ repo: f.core, workspace: f.user, port: await freePort() }), panel = server.panel as any;
  let release!: () => void, reached = false, resumeRead: () => void = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  const extensions = panel.extensions, refresh = extensions.refresh.bind(extensions);
  try {
    await panel.loadInitialServices();
    await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
    const origin = new URL(server.url).origin, headers = { origin, 'content-type': 'application/json' }, url = `${server.url}api/plugins/manage/publisher`;
    const get = async (route: string) => { const response = await fetch(`${server.url}${route}`, { signal: AbortSignal.timeout(20000) }); return { json: await response.json() as any, checking: response.headers.get('x-ds-plugin-discovery') }; };
    const shown = async () => {
      const { json, checking } = await get('api/plugins/manage');
      const row = json.plugins.find((plugin: any) => plugin.key.endsWith(':publisher'));
      return { checking, view: { version: row.version, fields: (row.settings ?? []).map((field: any) => field.key), revision: row.schemaRevision as string, problem: json.services.problem } };
    };
    const platforms = async () => { const { json } = await get('api/plugins'); return { names: json.headsetPlatforms as string[], labels: json.packagerLabels as Record<string, string> }; };
    const before = (await shown()).view, oldPlatforms = await platforms();
    assert.deepEqual([before.version, before.fields, before.problem, oldPlatforms.names], ['1.0.0', ['first'], null, ['demo-old']]);
    await f.write('core/embedded/plugins/publisher/xrb-plugin.json', meta('2.0.0', 'second'));
    await f.write('core/embedded/plugins/publisher/packager.mjs', packager('demo-new'));
    extensions.refresh = async (...args: unknown[]) => { reached = true; await gate; return refresh(...args); };
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    panel.discoveryMaxAgeMs = 0;
    const scanning = panel.synchronizePluginServices(true).catch(() => {});
    for (let i = 0; i < 200 && !reached; i++) await sleep(50);
    assert.equal(reached, true, 'the swap is held at its last step');
    // A save whose route started before the swap commits: its body arrives after it.
    const admitted = await new Promise<{ send: (body: string) => Promise<number> }>(resolve => {
      const request = http.request(url, { method: 'PUT', headers });
      const done = new Promise<number>(settled => request.on('response', response => { response.resume(); settled(response.statusCode ?? 0); }));
      request.write('{"settings":{"second":false},');
      resolve({ send: async rest => { request.end(rest); return done; } });
    });
    await sleep(300);
    const during = await shown();
    assert.equal(during.checking, 'checking', 'the Plugins list answers from the loaded copy while the scan runs');
    assert.deepEqual(during.view, before, 'every public value is still the previous copy\'s in the middle of the swap');
    // A Plugins read that has pinned the previous copy and is still running when the swap commits answers entirely from it.
    const listedCatalog = panel.listedCatalog.bind(panel);
    let holdRead = true, readReached!: () => void;
    const readIn = new Promise<void>(resolve => { readReached = resolve; }), readOn = new Promise<void>(resolve => { resumeRead = resolve; });
    panel.listedCatalog = async (...args: unknown[]) => { if (holdRead) { holdRead = false; readReached(); await readOn; } return listedCatalog(...args); };
    const spanning = get('api/plugins/manage');
    await Promise.race([readIn, sleep(20000)]);
    assert.equal(holdRead, false, 'the Plugins read is held after it pinned the previous copy');
    release(); await sleep(300);
    resumeRead();
    const spannedRow = (await spanning).json.plugins.find((plugin: any) => plugin.key.endsWith(':publisher'));
    await scanning;
    assert.deepEqual([spannedRow.version, (spannedRow.settings ?? []).map((field: any) => field.key), spannedRow.schemaRevision], [before.version, before.fields, before.revision], 'a read that spans the commit answers from the copy it pinned, never half of each');
    panel.discoveryMaxAgeMs = 3_600_000;
    const after = (await shown()).view, newPlatforms = await platforms();
    assert.deepEqual([after.version, after.fields, newPlatforms.names], ['2.0.0', ['second'], ['demo-new']], 'after the commit every public value is the new copy\'s');
    assert.equal(newPlatforms.labels['demo-new'], 'demo-new label');
    assert.equal(newPlatforms.labels['demo-old'], undefined, 'no label of the previous copy is left beside the new platform');
    assert.notEqual(after.revision, before.revision);
    assert.equal(await admitted.send(`"schema":"${before.revision}"}`), 409, 'a save admitted before the commit is refused once the new copy shows other fields');
    const late = await fetch(url, { method: 'PUT', headers, body: JSON.stringify({ settings: { first: true }, schema: before.revision }) });
    assert.equal(late.status, 409, 'a save made from the fields the old copy showed is refused once the new copy shows others');
    const fresh = await fetch(url, { method: 'PUT', headers, body: JSON.stringify({ settings: { second: false }, schema: after.revision }) });
    assert.equal(fresh.status, 200, 'a save made from the fields now shown lands');
  } finally { release(); resumeRead(); await server.close(); }
});
