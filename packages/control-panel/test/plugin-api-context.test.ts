import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pluginApiPath, pluginEnvironment } from '../src/plugin-api-location.ts';
import { discoverPackagers } from '../src/packagers.ts';
import { REPO } from '../src/env.ts';

test('running core overrides stale shell values and supplies an importable plugin API', async () => {
  const env = pluginEnvironment(REPO, { XRB_CORE: 'stale', XRB_PLUGIN_API: 'stale', KEEP: 'value' });
  assert.equal(env.XRB_CORE, path.resolve(REPO));
  assert.equal(env.XRB_PLUGIN_API, pluginApiPath(REPO));
  assert.equal(env.KEEP, 'value');
  assert.equal((await import(pathToFileURL(env.XRB_PLUGIN_API!).href)).PLUGIN_API_VERSION, 1);
});
test('legacy and factory packagers receive the same plugin API context before build', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'plugin-api-context-'));
  t.after(() => fs.rm(root, { force: true, recursive: true }));
  for (const kind of ['legacy', 'factory']) {
    const dir = path.join(root, 'plugins', kind); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: kind, type: 'platform', version: '1.0.0' }));
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ xrBuild: { packager: './packager.mjs' } }));
    const service = `{name:'${kind}', identityFields:[], validate(){return []}, async build(){return this.context}}`;
    await fs.writeFile(path.join(dir, 'packager.mjs'), kind === 'legacy' ? `export const packager=${service};`
      : `export function createPackager(context){return {...${service},context};}`);
  }
  const result = await discoverPackagers(REPO, root);
  for (const kind of ['legacy', 'factory']) {
    const p = result.found.find(f => f.packager.name === kind)!.packager;
    assert.equal(p.context?.core, REPO);
    assert.equal(p.context?.workspace, root);
    assert.equal((await import(pathToFileURL(p.context!.pluginApi).href)).PLUGIN_API_VERSION, 1);
    assert.equal(await (p.build as any)(), p.context);
  }
});
