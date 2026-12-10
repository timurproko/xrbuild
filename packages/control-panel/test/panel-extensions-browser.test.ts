import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('owned contributions mount on every page, after Pause, and share console lifecycle', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const base = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(base, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(base, 'extension-browser-')), plugin = path.join(workspace, 'plugins/example');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', title: 'Example', version: '0.1.0', exports: { 'panel-extension': './server.mjs' } }));
  await fs.writeFile(path.join(plugin, 'server.mjs'), `export function createPanelExtension(){return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},request(){return {}}}}`);
  await fs.writeFile(path.join(plugin, 'browser.mjs'), `export const version=1;export function mount(host){const tab=host.consoleTabs.register({id:'example',label:'Example'});tab.body.innerHTML='<div class="empty-note">No examples yet.</div>';tab.strip.textContent='Fixed strip';host.runControls.register(({element})=>{const b=element.ownerDocument.createElement('button');b.textContent='Example control';element.append(b);return ()=>b.remove()});}`);
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
  t.after(async () => { await server.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 5 }); });
  await withBrowser(async ({ navigate, evaluate }) => {
    for (const page of ['/', '/hands/']) {
      await navigate(new URL(page, server.url).href, '!!document.xrbConsole');
      for (let i = 0; i < 150 && !await evaluate('!!document.querySelector("[data-console-item=plugin-workspace-example-example]")'); i++) await sleep(40);
      assert.equal(await evaluate('!!document.querySelector("[data-console-item=plugin-workspace-example-example]")'), true);
      await evaluate('document.querySelector("[data-console-item=plugin-workspace-example-example]").click()');
      assert.equal(await evaluate('document.xrbConsole.tab'), 'plugin-workspace-example-example');
      assert.equal(await evaluate('document.querySelector("#activity-plugin-workspace-example-example .empty-note").textContent'), 'No examples yet.');
      assert.equal(await evaluate('Math.round(document.xrbConsole.element.getBoundingClientRect().height)'), 320);
      assert.equal(await evaluate('document.querySelector("[data-panel-run-control] [data-run-pause], [data-panel-run-control] .xrb-run-pause").nextElementSibling.className'), 'xrb-run-extension');
      await evaluate('document.xrbConsole.hide()');
      assert.equal(await evaluate('document.xrbConsole.open'), false);
    }
  });
});
