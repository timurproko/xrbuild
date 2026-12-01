import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('Build saves Embed independently and blocks unpublished online packages on all platforms', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'embed-browser-'));
  const project = path.join(workspace, 'projects/Apps/embed-proof');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Embed proof', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Embed proof</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }, ...(['station', 'headset'] as const).map(name => ({ dir: repo, packager: {
    ...packager, name, label: name === 'station' ? 'Station' : 'Headset', target: name === 'headset' ? 'webxr' as const : 'host' as const, standalone: false, validate: () => [],
  } }))], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string) => { for (let i=0;i<100;i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      // Project row markup is not part of this test's contract: select by its accessible text.
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Embed proof').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      for (const [choice, platform] of [['host:', 'desktop-package'], ['host:station', 'station'], ['webxr:headset', 'headset']]) {
        await evaluate(`document.querySelector('[data-choice="${choice}"]').click()`);
        await until(`!!document.querySelector('[data-choice="${choice}"][aria-pressed="true"]') && !!document.querySelector('#act-embed:checked')`);
        await evaluate(`document.querySelector('#act-embed').click()`);
        await until(`!!document.querySelector('[data-package-publication]') && document.querySelector('#act-package').disabled`);
        await until(`fetch('/api/projects').then(r=>r.json()).then(data=>data.projects.find(p=>p.id==='embed-proof')?.manifest.plugins?.['${platform}']?.embed === 'false')`);
      }
      await navigate(server.url, `!!document.querySelector('#act-embed')`);
      assert.equal(await evaluate(`document.querySelector('#act-embed').checked`), false);
      const response: any = await evaluate(`fetch('/api/projects/embed-proof/package',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(async r=>({status:r.status,text:await r.text()}))`);
      assert.equal(response.status, 409); assert.match(response.text, /Publish the app first/);
      await evaluate(`document.querySelector('#act-embed').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>!Object.hasOwn(data.projects.find(p=>p.id==='embed-proof').manifest.plugins.headset, 'embed'))`);
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
