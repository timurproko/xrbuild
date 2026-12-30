import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

test('Build preserves package mode across platform writes and offers Embedded then Published on Headset', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'embed-browser' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(repo);
  const project = path.join(workspace, 'projects/Apps/embed-proof');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Embed proof', kind: 'app', entry: 'dist', display: 'desktop', inputs: [], plugins: { headset: { keep: 'yes' } } }));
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
    await withBrowser(async ({ navigate, evaluate, send }) => {
      // Hold actual manifest requests at the browser transport boundary. This makes both
      // orderings deterministic without relying on a slow machine or adding settle delays.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch;
        window.__manifestWrites = [];
        window.fetch = async (...args) => {
          if (String(args[0]).endsWith('/api/projects/embed-proof/manifest') && args[1]?.method === 'PUT') {
            window.__manifestWrites.push(JSON.parse(args[1].body).manifest);
            if (window.__holdNextManifest) {
              window.__holdNextManifest = false;
              await new Promise(resolve => window.__releaseManifest = resolve);
            }
          }
          return originalFetch(...args);
        };
      ` });
      const until = async (expression: string) => { for (let i=0;i<100;i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      // Project row markup is not part of this test's contract: select by its accessible text.
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Embed proof').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      for (const [choice, platform] of [['host:', 'desktop-package'], ['host:station', 'station']]) {
        const switching = choice !== 'host:';
        const beforeWrites: any = await evaluate(`window.__manifestWrites.length`);
        await evaluate(`window.__holdNextManifest = ${switching}; document.querySelector('[data-choice="${choice}"]').click()`);
        if (switching) {
          await until(`!!window.__releaseManifest`);
          assert.equal(await evaluate(`document.querySelector('#act-embed').disabled`), false, 'Embed stays usable while the platform PUT is pending');
          await evaluate(`document.querySelector('#act-embed').click()`);
          assert.equal(await evaluate(`document.querySelector('#act-embed').checked`), false, 'the choice made during the platform save stays shown');
          assert.equal(await evaluate(`window.__manifestWrites.length`), beforeWrites + 1, 'the Embed write waits for the held platform request');
          await evaluate(`{ const release = window.__releaseManifest; window.__releaseManifest = null; release(); }`);
          await until(`!!document.querySelector('[data-choice="${choice}"][aria-pressed="true"]') && !!document.querySelector('#act-embed:not(:checked)')`);
        } else {
          await until(`!!document.querySelector('[data-choice="${choice}"][aria-pressed="true"]') && !!document.querySelector('#act-embed:checked')`);
          await evaluate(`document.querySelector('#act-embed').click()`);
        }
        await until(`!!document.querySelector('[data-package-publication-text]')`);
        const label = platform === 'desktop-package' ? 'Desktop' : 'Station';
        assert.equal(await evaluate(`document.querySelector('[data-package-publication-text] .item-message').textContent`), `Publish this app before building for ${label}.`, 'the notice names the selected platform');
        assert.equal(await evaluate(`!!document.querySelector('#act-package')`), false, 'unpublished online mode shows the notice');
        await until(`fetch('/api/projects').then(r=>r.json()).then(data=>data.projects.find(p=>p.id==='embed-proof')?.manifest.plugins?.['${platform}']?.embed === 'false')`);
        // The page's own save ends after the server write (it reloads the projects): a press during it is undone by
        // design, so the next platform's Embed press waits until the toggle is no longer busy.
        await until(`!document.querySelector('#act-embed')?.closest('label')?.hasAttribute('aria-busy')`);
      }
      // The requested Cable-style pill lists Embedded first and remembers the named mode after reload.
      const headsetMode = `document.querySelector('button#act-embed')`;
      const headsetLabel = `${headsetMode}?.querySelector('.ds-option-label')?.textContent`;
      const openModeMenu = async () => {
        await until(`${headsetMode} && !${headsetMode}.disabled`);
        await evaluate(`${headsetMode}.click()`);
        await until(`!!document.querySelector('.dropdown-list [role="option"]')`);
      };
      const chooseMode = (label: string) => evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.trim() === ${JSON.stringify(label)}).click()`);
      const openHeadsetBuild = () => evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
      await openHeadsetBuild();
      await until(`${headsetLabel} === 'Embedded'`);
      assert.equal(await evaluate(`!!document.querySelector('[data-package-publication-text]')`), false, 'default Embedded does not require publishing');
      await openModeMenu();
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(o => [o.textContent.trim(), o.getAttribute('aria-selected')])`),
        [['Embedded', 'true'], ['Published', 'false']]);
      await chooseMode('Published');
      await until(`${headsetLabel} === 'Published' && !!document.querySelector('[data-package-publication-text]')`);
      assert.equal(await evaluate(`document.querySelector('[data-package-publication-text] .item-message').textContent`), 'Publish this app before building for Headset.');
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>{ const m=data.projects.find(p=>p.id==='embed-proof').manifest; return m.platform==='headset' && m.plugins.headset.embed==='false' && m.plugins.headset.keep==='yes' && m.plugins.station.embed==='false' && m.plugins['desktop-package'].embed==='false'; })`);
      await navigate(server.url, `!!document.querySelector('[data-package-publication-text]')`);
      assert.equal(await evaluate(headsetLabel), 'Published', 'the Headset choice survives reload');
      await evaluate(`document.querySelector('[data-choice="host:station"]').click()`);
      await until(`!!document.querySelector('[data-choice="host:station"][aria-pressed="true"]') && !!document.querySelector('#act-embed')`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>data.projects.find(p=>p.id==='embed-proof').manifest.platform === 'station')`);
      await navigate(server.url, `!!document.querySelector('#act-embed')`);
      assert.equal(await evaluate(`document.querySelector('#act-embed').checked`), false);
      await until(`document.querySelector('[data-package-publication-text] .item-message')?.textContent === 'Publish this app before building for Station.'`);
      assert.equal(await evaluate(`document.querySelector('[data-package-publication-text] .item-message').textContent`), 'Publish this app before building for Station.');
      assert.equal(await evaluate(`!!document.querySelector('#detail .field-error:not(:empty)')`), false);
      const response: any = await evaluate(`fetch('/api/projects/embed-proof/portable-run/build').then(r=>r.json()).then(({receipt})=>fetch('/api/projects/embed-proof/package',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({receipt})})).then(async r=>({status:r.status,text:await r.text()}))`);
      assert.equal(response.status, 409); assert.match(response.text, /Publish the app first/);
      // Reverse ordering: on Desktop, hold an Embed write, then select Station. The platform request
      // must not start until SettingsWriter completes, and must preserve its saved fields.
      await evaluate(`document.querySelector('[data-choice="host:"]').click()`);
      await until(`!!document.querySelector('[data-choice="host:"][aria-pressed="true"]') && !!document.querySelector('#act-embed:not(:checked)') && !document.querySelector('#act-embed').closest('label').hasAttribute('aria-busy')`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>data.projects.find(p=>p.id==='embed-proof').manifest.platform === undefined || data.projects.find(p=>p.id==='embed-proof').manifest.platform === '')`);
      const beforeWrites: any = await evaluate(`window.__manifestWrites.length`);
      await evaluate(`window.__holdNextManifest = true; document.querySelector('#act-embed').click()`);
      await until(`!!window.__releaseManifest`);
      await evaluate(`document.querySelector('[data-choice="host:station"]').click()`);
      assert.equal(await evaluate(`document.querySelector('#act-embed').disabled`), false);
      assert.equal(await evaluate(`window.__manifestWrites.length`), beforeWrites + 1, 'the platform writer must wait for the pending Embed request');
      await evaluate(`{ const release = window.__releaseManifest; window.__releaseManifest = null; release(); }`);
      await until(`!!document.querySelector('[data-choice="host:station"][aria-pressed="true"]') && !!document.querySelector('#act-embed:not(:disabled)')`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>{ const m=data.projects.find(p=>p.id==='embed-proof').manifest; return m.platform==='station' && m.plugins.headset.embed==='false' && !Object.hasOwn(m.plugins['desktop-package'],'embed') && m.plugins.station.embed==='false'; })`);
      await navigate(server.url, `!!document.querySelector('#act-embed')`);
      assert.equal(await evaluate(`document.querySelector('#act-embed').checked`), false, 'Station keeps its saved online mode after the overlapping Desktop save and reload');
      await openHeadsetBuild();
      await until(`${headsetLabel} === 'Published'`);
      await openModeMenu();
      await chooseMode('Embedded');
      await until(`${headsetLabel} === 'Embedded' && !document.querySelector('[data-package-publication-text]')`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>{ const p=data.projects.find(p=>p.id==='embed-proof'); return p.manifest.platform==='headset' && p.manifest.plugins.headset.keep==='yes' && !Object.hasOwn(p.manifest.plugins.headset, 'embed'); })`);
      await navigate(server.url, `${headsetLabel} === 'Embedded'`);
    });
  } finally { await server.close(); }
});
