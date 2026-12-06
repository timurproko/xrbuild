import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('a platform choice stays selected when projects reload while its save is still pending', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'platform-switch-'));
  const project = path.join(workspace, 'projects/Apps/switch-proof');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Switch proof', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Switch proof</title>');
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
      const pressed = `[...document.querySelectorAll('.platform-options [data-choice]')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.choice).join(',')`;
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      // A list read made while the save is held returns the old platform; the reload after it must not show that.
      const reloadWhilePending = async () => {
        const reads: any = await evaluate(`window.__listReads`);
        server.panel.hub.send('project', {});
        await until(`window.__listReads > ${reads} && window.__listRendered > ${reads}`);
      };
      const release = `{ const release = window.__releaseManifest; window.__releaseManifest = null; release(); }`;
      const saved = (platform: string) => `fetch('/api/projects').then(r => r.json()).then(data => (data.projects.find(p => p.id === 'switch-proof').manifest.platform ?? '') === '${platform}')`;
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      // Hold the manifest write at the browser transport boundary and count completed project list reads.
      await evaluate(`(() => { const original = window.fetch; window.__listReads = 0; window.__listRendered = 0;
        window.fetch = async (...args) => {
          const url = String(args[0]), method = args[1]?.method ?? 'GET';
          if (url.endsWith('/api/projects/switch-proof/manifest') && method === 'PUT' && window.__holdNextManifest) {
            window.__holdNextManifest = false; await new Promise(resolve => window.__releaseManifest = resolve);
          }
          const response = await original(...args);
          if (new URL(url, location.href).pathname === '/api/projects' && method === 'GET') { window.__listReads++; const n = window.__listReads; setTimeout(() => window.__listRendered = n, 50); }
          return response;
        }; })()`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Switch proof').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`${pressed} === 'host:'`);
      // The packager choices join the platform options once the plugin list has loaded, which can follow the first paint.
      await until(`!!document.querySelector('.platform-options [data-choice="host:station"]')`);

      await evaluate(`window.__holdNextManifest = true; document.querySelector('.platform-options [data-choice="host:station"]').click()`);
      await until(`!!window.__releaseManifest`);
      assert.equal(await evaluate(pressed), 'host:station', 'the click previews at once');
      await reloadWhilePending();
      assert.equal(await evaluate(pressed), 'host:station', 'a reload during the save keeps the chosen platform');
      assert.equal(await evaluate(saved('')), true, 'the server still holds the old platform at that moment');

      // A newer click while the first save is pending wins, also across another reload.
      await evaluate(`document.querySelector('.platform-options [data-choice="webxr:headset"]').click()`);
      await reloadWhilePending();
      assert.equal(await evaluate(pressed), 'webxr:headset', 'the newest pending choice is the one kept');
      await evaluate(release);
      await until(saved('headset'));
      await until(`${pressed} === 'webxr:headset' && !!document.querySelector('#act-embed:not(:disabled)')`);

      // A refused save still returns to what is saved.
      await evaluate(`(() => { const hooked = window.fetch; window.fetch = (...args) => String(args[0]).endsWith('/manifest') && args[1]?.method === 'PUT'
        ? Promise.resolve(Response.json({ error: 'Fixture refusal' }, { status: 500 })) : hooked(...args); })()`);
      await evaluate(`document.querySelector('.platform-options [data-choice="host:"]').click()`);
      await until(`${pressed} === 'webxr:headset'`);
      await reloadWhilePending();
      assert.equal(await evaluate(pressed), 'webxr:headset', 'no pending choice lingers after a failed save');
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
