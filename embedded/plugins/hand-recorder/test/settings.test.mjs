import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPanelExtension } from '../server.mjs';

const apiFile = process.env.XRB_PLUGIN_API;
test('standard plugin config uses defaults passively and reads a revision-checked saved duration', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href);
  const base = process.env.XRB_TEST_ROOT; if (!base) throw new Error('Tests require XRB_TEST_ROOT');
  await fs.mkdir(base, { recursive: true }); const home = await fs.mkdtemp(path.join(base, 'recorder-config-'));
  t.after(() => fs.rm(home, { recursive: true, force: true, maxRetries: 5 }));
  const meta = JSON.parse(await fs.readFile(new URL('../xrb-plugin.json', import.meta.url), 'utf8'));
  assert.equal(meta.config[0].default, 120); assert.equal(meta.config[0].min, 5); assert.equal(meta.config[0].max, 600); assert.equal(meta.config[0].step, 1);
  const ctl = new AbortController();
  const service = await createPanelExtension({ version: 1, signal: ctl.signal, capabilities: {}, pluginApi: apiFile, workspace: home, plugin: { id: 'hand-recorder', meta } });
  t.after(() => service.close());
  const initial = await service.request('state', 'GET', null);
  assert.equal(initial.maxClipDurationSeconds, 120); assert.equal(initial.available, false); assert.deepEqual(initial.entries, []);
  await assert.rejects(fs.stat(path.join(home, 'config')), { code: 'ENOENT' });
  const current = await api.readUserPluginConfigState(home, 'hand-recorder', meta.config);
  await api.writeUserPluginConfig(home, 'hand-recorder', meta.config, { maxClipDurationSeconds: 30 }, current.revision);
  assert.equal((await service.request('state', 'GET', null)).maxClipDurationSeconds, 30);
  await assert.rejects(api.writeUserPluginConfig(home, 'hand-recorder', meta.config, { maxClipDurationSeconds: 25 }, current.revision), /changed|revision/i);
  await assert.rejects(service.request('record', 'POST', {}), /unavailable/);
});
