import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { readHandPreset, writeHandPresetState } from '../src/hands-presets-state.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';
import { CPU_PACKAGE_REASON } from '../src/hand-package-support.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { withReceipt } from './run-settings.client.ts';

test('Build alone is disabled with the shared reason; the Ready pill stays unchanged across preset mode and Embed changes', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'hand-build-browser' });
  const project = path.join(workspace, 'projects/Apps/cpu-example'), plugin = path.join(workspace, 'plugins/surface');
  await fs.mkdir(project, { recursive: true }); await fs.mkdir(path.join(plugin, 'runtime'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'CPU example', kind: 'app', entry: '.', display: 'desktop', inputs: ['hand'] }));
  await fs.writeFile(path.join(project, 'index.html'), '<title>CPU example</title>');
  await fs.writeFile(path.join(plugin, 'runtime/worker.mjs'), 'throw Error("must not execute")');
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Surface', type: 'plugin', version: '1.0.0', handMesh: { version: 2, id: 'surface', label: 'Surface', program: 'runtime/worker.mjs', args: [], capabilities: [], settingsVersion: 1,
    settings: [{ key: 'compute', label: 'Processor', type: 'select', default: 'threaded', options: [{ value: 'threaded', label: 'CPU' }, { value: 'accelerated', label: 'Other' }] }],
    packagePolicy: { version: 1, execution: { setting: 'compute', values: ['threaded'] } } } }));
  const server = createServer({ repo, workspace, port: await freePort() });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] }; server.panel.publishers = { found: [], problems: [] };
  server.panel.nativeProviders = async () => ({ providers: [{ name: 'desktop', role: 'display', builtin: true, path: null, version: '1', description: 'fixture' }, { name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'fixture' }], rejected: [], error: null });
  await saveHandsState(repo, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(repo, workspace)).revision);
  await new Promise<void>(r => server.server.listen(Number(new URL(server.url).port), '127.0.0.1', r));
  const request = async (route: string, method = 'GET', body?: unknown) => {
    const response = await fetch(new URL(route, server.url), { method, headers: { origin: server.url.replace(/\/$/, ''), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json(); assert.equal(response.ok, true, JSON.stringify(data)); return data;
  };
  try {
    const setMode = async (presetId: string, compute: string) => {
      const state = await request('/api/hands/postprocessing?presetId=' + presetId);
      assert.ok(state.plugins.find((p: any) => p.owner === 'workspace:surface')?.available, JSON.stringify(state));
      await request('/api/hands/postprocessing', 'PUT', { presetId, selected: { owner: 'workspace:surface', id: 'surface' }, enabled: true, values: { compute }, revision: state.revision, registryRevision: state.registryRevision });
    };
    await setMode('default', 'accelerated');
    const presets = await request('/api/hands/presets');
    const created = await request('/api/hands/presets', 'POST', { name: 'Chosen', revision: presets.revision });
    const id = created.selected;
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(60); } assert.fail(expression); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b=>b.textContent.trim()==='CPU example').click();document.querySelector('[data-surface="build"]').click()`);
      await until(`document.querySelector('[data-build-hand-guard]')?.dataset.tooltip===${JSON.stringify(CPU_PACKAGE_REASON)} && document.querySelector('[data-hands-preset-status]')?.textContent==='Ready'`);
      assert.equal(await evaluate(`document.querySelector('#act-package').disabled`), true);
      assert.equal(await evaluate(`document.querySelector('[data-build-hand-guard]').focus();document.activeElement.hasAttribute('data-build-hand-guard')`), true, 'disabled-Build guidance is keyboard accessible');
      assert.equal(await evaluate(`document.body.textContent.includes('Not supported')`), false);
      const refused = await fetch(new URL('/api/projects/cpu-example/package', server.url), { method: 'POST', headers: { origin: server.url.replace(/\/$/, ''), 'content-type': 'application/json' }, body: JSON.stringify(await withReceipt(server.url, 'POST', '/api/projects/cpu-example/package')) });
      assert.equal(refused.status, 409); assert.equal((await refused.json()).error, CPU_PACKAGE_REASON);
      await setMode(id, 'threaded');
      await until(`!!document.querySelector('#act-package:not(:disabled)')`);
      assert.equal(await evaluate(`document.querySelector('[data-hands-preset-status]').textContent`), 'Ready');
      const saved = await readHandPreset(repo, workspace, id);
      await writeHandPresetState(repo, workspace, id, saved.state.revision, () => ({ correction: { version: 1, selected: { owner: 'core', id: 'refiner' }, settings: {} } }));
      assert.equal((await request('/api/hands/postprocessing?presetId=' + id)).packageSupport.reason, null, 'correction does not disable Build');
      assert.equal(await evaluate(`document.querySelector('#act-package').disabled`), false);
      await evaluate(`document.querySelector('#act-embed').click()`);
      await until(`!!document.querySelector('[data-package-publication-text]') && !document.querySelector('[data-build-hand-guard]')`);
      assert.equal(await evaluate(`!!document.querySelector('#act-package')`), false, 'the publication notice replaces Build');
      assert.equal(await evaluate(`document.querySelector('[data-hands-preset-status]').textContent`), 'Ready');
      await setMode(id, 'accelerated');
      await until(`!document.querySelector('#act-embed').closest('label').hasAttribute('aria-busy')`);
      await evaluate(`document.querySelector('#act-embed').click()`);
      await until(`document.querySelector('[data-build-hand-guard]')?.dataset.tooltip===${JSON.stringify(CPU_PACKAGE_REASON)}`);
      await evaluate(`document.querySelector('[data-surface="display"]').click()`);
      await until(`document.querySelector('[data-surface="display"]').getAttribute('aria-selected')==='true'`);
      assert.equal(await evaluate(`!!document.querySelector('[data-build-hand-guard]')`), false, 'Run is not gated by package support');
    });
  } finally { await server.close(); }
});
