import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { packager } from '@xr-build/desktop-package/testing';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { runSettingsClient } from './run-settings.client.ts';

test('Build uses the fresh receipt on the first press after a passive read fails', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'receipt-refresh' });
  const project = path.join(workspace, 'projects/Apps/receipt-refresh');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Receipt refresh', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Receipt refresh</title>');
  const server = createServer({ repo, workspace, port: await freePort() });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  const id = 'receipt-refresh', client = runSettingsClient(server.url);
  const previous = (await client.buildView(id)).receipt.revision;
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (condition: string, label: string) => {
      for (let i = 0; i < 120; i++) { if (await evaluate(condition)) return; await sleep(40); }
      assert.fail(label);
    };
    await navigate(server.url, `!!document.querySelector('[data-surface="build"]') && document.xrbConsole?.events?.readyState===1`);
    await evaluate(`[...document.querySelectorAll('nav button')].find(b=>b.textContent.trim()==='Receipt refresh').click();
      document.querySelector('[data-surface="build"]').click()`);
    const build = `document.querySelector('#act-package')`;
    // Build presents the Build view, which a change notice reloads only once it has been read: on the Build tab, Output
    // stops showing Refreshing when that view is in. Run's own read says nothing about it.
    const output = `document.querySelector('#component-settings [name="display"]')?.closest('.dropdown')?.querySelector('.dropdown-btn')`;
    await until(`${build}?.disabled===false && !!${output} && ${output}.textContent.trim()!=='Refreshing'`, 'Build has the selected app’s saved Build settings');
    await evaluate(`{
      const realFetch = window.fetch.bind(window);
      window.receiptReads = 0; window.buildReceipts = [];
      document.xrbConsole.events.addEventListener('run-settings-changed', event => {
        if (JSON.parse(event.data).projectId === ${JSON.stringify(id)}) window.refreshAnnounced = true;
      });
      window.fetch = async (url, init) => {
        const route = new URL(url, location.href).pathname;
        if (route === '/api/projects/receipt-refresh/portable-run/build' && init?.method === 'GET' && ++receiptReads === 1) {
          return new Promise((_, reject) => { window.failPassiveRead = () => reject(new Error('older passive read failed')); });
        }
        if (route === '/api/projects/receipt-refresh/package' && init?.method === 'POST') {
          buildReceipts.push(JSON.parse(init.body).receipt.revision);
          return Response.json({ error: 'Build captured by fixture' }, { status: 400 });
        }
        return realFetch(url, init);
      };
    }`);
    server.hub.send('hands-changed', {});
    await until(`!!window.failPassiveRead`, 'a passive GET for this app is held');
    await client.choose(id, { general: { perspective: false } });
    const { receipt } = await client.buildView(id);
    assert.notEqual(receipt.revision, previous, 'a saved Run change invalidates the first receipt');
    await until(`window.refreshAnnounced===true`, 'the server announces the edit while the passive read is held');
    await evaluate(`window.failPassiveRead(); ${build}.click()`);
    await until(`window.buildReceipts.length===1`, 'one press sends a Build request');
    assert.deepEqual(await evaluate('window.buildReceipts'), [receipt.revision], 'Build uses the receipt for the actual saved edit');
    assert.ok(await evaluate('window.receiptReads>=2'), 'a fresh GET replaced the failed one');
  });
});
