import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { pluginDiscoverySnapshot } from '../src/plugin-discovery.ts';

async function workspaceWithPlugin(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'plugin-deps' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (relative: string, data: unknown) => { const file = path.join(root, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof data === 'string' ? data : JSON.stringify(data)); };
  await write('user/plugins/station/xrb-plugin.json', { title: 'Station fixture', type: 'platform', version: '1.0.0' });
  await write('user/plugins/station/package.json', { name: 'station-fixture', type: 'module', dependencies: { 'fixture-dep': '1.0.0' }, xrBuild: { packager: './packager.mjs' } });
  await write('user/plugins/station/packager.mjs', `import 'fixture-dep'; export function createPackager(){ return {name:'station',label:'Station',identityFields:[],validate:()=>[],build:async()=>({})}; }`);
  await fs.mkdir(path.join(workspace, 'projects'), { recursive: true });
  const install = () => write('user/plugins/station/node_modules/fixture-dep/package.json', { name: 'fixture-dep', version: '1.0.0', type: 'module', exports: './index.js' })
    .then(() => write('user/plugins/station/node_modules/fixture-dep/index.js', 'export {};'));
  return { root, core, workspace, install };
}

test('installing a plugin dependency after discovery changes what discovery sees', async t => {
  const f = await workspaceWithPlugin(t);
  const before = await pluginDiscoverySnapshot(f.core, f.workspace);
  const key = [...before.code.keys()].find(file => file.endsWith(`package.json\0installed`));
  assert.ok(key, 'each plugin package records its installed dependencies');
  assert.equal(before.code.get(key), 'fixture-dep=missing');
  await f.install();
  const after = await pluginDiscoverySnapshot(f.core, f.workspace);
  assert.notEqual(after.revision, before.revision, 'the install is a discovery change');
  assert.notEqual(after.code.get(key), before.code.get(key), 'and a code change, which needs a restart');
});

test('a packager that failed for a missing dependency asks for a restart once the dependency is installed', async t => {
  const f = await workspaceWithPlugin(t);
  const port = await freePort(), server = createServer({ repo: f.core, workspace: f.workspace, port });
  onTeardown(t, () => server.close());
  server.panel.discoveryMaxAgeMs = 0;
  await server.panel.loadInitialServices();
  assert.equal(server.panel.packagers.found.some(item => item.packager.name === 'station'), false, 'the packager cannot load without its dependency');
  await f.install();
  await server.panel.synchronizePluginServices(true);
  assert.match(server.panel.pluginServiceStatus().problem ?? '', /restart/i, 'the panel asks for the restart that loads it');
});
