import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('real Apps load renders cards and icons, and Open JSON uses each selected manifest', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'app-panel-load' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(core);
  for (const [id, file] of [['legacy', 'xrb-project.json'], ['modern', 'app.json']]) {
    const dir = path.join(workspace, 'projects/unsorted', id); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, file), JSON.stringify({ name: id, kind: 'app', entry: 'dist', inputs: ['mouse'] }));
  }
  const server = createServer({ repo: core, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'globalThis.__errors=[];addEventListener("error",e=>__errors.push(e.message));addEventListener("unhandledrejection",e=>__errors.push(String(e.reason)));' });
    await navigate(server.url, `document.querySelectorAll('#projects .proj').length===2`);
    assert.equal(await evaluate(`document.body.classList.contains('workspace-pending')`), false);
    assert.ok(await evaluate(`document.querySelectorAll('[data-app-icon] svg').length>0`));
    for (const [id, file] of [['legacy', 'xrb-project.json'], ['modern', 'app.json']]) {
      const meta = await (await fetch(`${server.url}api/projects/${id}`)).json() as { manifestFile: string };
      assert.equal(meta.manifestFile, file);
      await evaluate(`document.querySelector('#projects .proj[data-id="${id}"]').click()`);
      for (let i = 0; i < 100 && !await evaluate(`!!document.querySelector('#project-tools')`); i++) await sleep(30);
      await evaluate(`document.querySelector('#project-tools').click()`);
      for (let i = 0; i < 100 && !await evaluate(`document.querySelector('#open-manifest')?.getAttribute('href')?.endsWith('/${file}')`); i++) await sleep(30);
      assert.ok(await evaluate(`decodeURIComponent(document.querySelector('#open-manifest').href).endsWith('/${file}')`));
    }
    await evaluate(`{const box=document.createElement('div');box.innerHTML='<span id="nested-icon" data-app-icon="play"></span><span id="old-icon" data-xrb-icon="folder"></span>';document.body.append(box);const direct=document.createElement('span');direct.id='direct-icon';direct.dataset.appIcon='code';document.body.append(direct);}`);
    for (let i = 0; i < 100 && !await evaluate(`['nested-icon','old-icon','direct-icon'].every(id=>document.getElementById(id).querySelector('svg'))`); i++) await sleep(20);
    assert.ok(await evaluate(`['nested-icon','old-icon','direct-icon'].every(id=>document.getElementById(id).querySelector('svg'))`));
    assert.deepEqual(await evaluate('globalThis.__errors'), []);
  });
});
