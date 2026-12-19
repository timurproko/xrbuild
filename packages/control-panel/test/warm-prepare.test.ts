import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('approved warm handoff discovers plugin code without creating its service until activation', async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-prepare' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const plugin = path.join(workspace, 'plugins', 'station'), marker = path.join(root, 'service-started');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
  await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(plugin, 'packager.mjs'), `import { writeFile } from 'node:fs/promises'; export async function createPackager() { await writeFile(${JSON.stringify(marker)}, 'started'); return { name:'station', identityFields:[], validate:()=>[], build:async()=>({}) }; }`);
  const server = createServer({ repo: core, workspace, port: await freePort() });
  onTeardown(t, () => server.close());
  await server.panel.prepareInitialServices();
  await assert.rejects(fs.stat(marker), { code: 'ENOENT' });
  await server.panel.loadInitialServices();
  assert.equal(await fs.readFile(marker, 'utf8'), 'started');
});
