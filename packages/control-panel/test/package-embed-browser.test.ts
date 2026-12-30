import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { choosePackageMode, PACKAGE_MODE, PACKAGE_MODE_LABEL, PACKAGE_MODE_READY } from './package-mode.fixture.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

test('Build preserves package mode across platform writes and offers Embedded then Published on every platform', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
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
    await withBrowser(async ({ navigate, evaluate, send, on: listen }) => {
      // The page's web fonts are its only https requests. One that stalls holds the page's load event, and the page stays
      // pending past navigate's wait, so they fail at once. Interception, not the Network domain, sends an event only for
      // each request it blocks.
      listen<{ requestId: string }>('Fetch.requestPaused', ({ requestId }) => void send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }));
      await send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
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
          // Set before a reload, so the page's first plugins read is held on the page that reads it.
          if (String(args[0]).endsWith('/api/plugins') && sessionStorage.getItem('holdPlugins')) {
            sessionStorage.removeItem('holdPlugins');
            await new Promise(resolve => window.__releasePlugins = resolve);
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
        let offered;
        if (switching) {
          await until(`!!window.__releaseManifest`);
          assert.equal(await evaluate(PACKAGE_MODE_READY), true, 'the package mode stays usable while the platform PUT is pending');
          offered = await choosePackageMode(evaluate, 'Published');
          assert.equal(await evaluate(PACKAGE_MODE_LABEL), 'Published', 'the choice made during the platform save stays shown');
          assert.equal(await evaluate(`window.__manifestWrites.length`), beforeWrites + 1, 'the package mode write waits for the held platform request');
          await evaluate(`{ const release = window.__releaseManifest; window.__releaseManifest = null; release(); }`);
          await until(`!!document.querySelector('[data-choice="${choice}"][aria-pressed="true"]') && ${PACKAGE_MODE_LABEL} === 'Published'`);
        } else {
          await until(`!!document.querySelector('[data-choice="${choice}"][aria-pressed="true"]') && ${PACKAGE_MODE_LABEL} === 'Embedded'`);
          offered = await choosePackageMode(evaluate, 'Published');
        }
        const label = platform === 'desktop-package' ? 'Desktop' : 'Station';
        assert.deepEqual(offered, [['Embedded', 'true'], ['Published', 'false']], `${label} offers Embedded first, selected when nothing is saved, then Published`);
        await until(`!!document.querySelector('[data-package-publication-text]')`);
        assert.equal(await evaluate(`document.querySelector('[data-package-publication-text] .item-message').textContent`), `Publish this app before building for ${label}.`, 'the notice names the selected platform');
        assert.equal(await evaluate(`!!document.querySelector('#act-package')`), false, 'unpublished online mode shows the notice');
        await until(`fetch('/api/projects').then(r=>r.json()).then(data=>data.projects.find(p=>p.id==='embed-proof')?.manifest.plugins?.['${platform}']?.embed === 'false')`);
        // The page's own save ends after the server write (it reloads the projects): the dropdown takes the next
        // platform's choice once it is no longer busy.
        await until(PACKAGE_MODE_READY);
      }
      const openHeadsetBuild = () => evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
      await openHeadsetBuild();
      await until(`${PACKAGE_MODE_LABEL} === 'Embedded'`);
      assert.equal(await evaluate(`!!document.querySelector('[data-package-publication-text]')`), false, 'default Embedded does not require publishing');
      await until(PACKAGE_MODE_READY);
      assert.deepEqual(await choosePackageMode(evaluate, 'Published'), [['Embedded', 'true'], ['Published', 'false']]);
      await until(`${PACKAGE_MODE_LABEL} === 'Published' && !!document.querySelector('[data-package-publication-text]')`);
      assert.equal(await evaluate(`document.querySelector('[data-package-publication-text] .item-message').textContent`), 'Publish this app before building for Headset.');
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>{ const m=data.projects.find(p=>p.id==='embed-proof').manifest; return m.platform==='headset' && m.plugins.headset.embed==='false' && m.plugins.headset.keep==='yes' && m.plugins.station.embed==='false' && m.plugins['desktop-package'].embed==='false'; })`);
      await navigate(server.url, `!!document.querySelector('[data-package-publication-text]')`);
      assert.equal(await evaluate(PACKAGE_MODE_LABEL), 'Published', 'the Headset choice survives reload');
      await evaluate(`document.querySelector('[data-choice="host:station"]').click()`);
      await until(`!!document.querySelector('[data-choice="host:station"][aria-pressed="true"]') && !!${PACKAGE_MODE}`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>data.projects.find(p=>p.id==='embed-proof').manifest.platform === 'station')`);
      // The notice is read while the reloaded page's /api/plugins is held: plugin labels have not arrived, which is when
      // it once named the packager by its raw id ('station') beside the Station platform button.
      await evaluate(`sessionStorage.setItem('holdPlugins', '1')`);
      await navigate(server.url, `!!${PACKAGE_MODE} && !!window.__releasePlugins && !!document.querySelector('[data-package-publication-text] .item-message')`);
      assert.equal(await evaluate(PACKAGE_MODE_LABEL), 'Published', 'Station shows its saved choice after reload');
      assert.equal(await evaluate(`document.querySelector('[data-package-publication-text] .item-message').textContent`), 'Publish this app before building for Station.', 'the notice names Station as its platform button does before plugin labels load');
      await evaluate(`window.__releasePlugins()`);
      assert.equal(await evaluate(`!!document.querySelector('#detail .field-error:not(:empty)')`), false);
      const response: any = await evaluate(`fetch('/api/projects/embed-proof/portable-run/build').then(r=>r.json()).then(({receipt})=>fetch('/api/projects/embed-proof/package',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({receipt})})).then(async r=>({status:r.status,text:await r.text()}))`);
      assert.equal(response.status, 409); assert.match(response.text, /Publish the app first/);
      // Reverse ordering: on Desktop, hold a package mode write, then select Station. The platform request
      // must not start until SettingsWriter completes, and must preserve its saved fields.
      await evaluate(`document.querySelector('[data-choice="host:"]').click()`);
      await until(`!!document.querySelector('[data-choice="host:"][aria-pressed="true"]') && ${PACKAGE_MODE_LABEL} === 'Published' && ${PACKAGE_MODE_READY}`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>data.projects.find(p=>p.id==='embed-proof').manifest.platform === undefined || data.projects.find(p=>p.id==='embed-proof').manifest.platform === '')`);
      const beforeWrites: any = await evaluate(`window.__manifestWrites.length`);
      await evaluate(`window.__holdNextManifest = true`);
      await choosePackageMode(evaluate, 'Embedded');
      await until(`!!window.__releaseManifest`);
      await evaluate(`document.querySelector('[data-choice="host:station"]').click()`);
      assert.equal(await evaluate(PACKAGE_MODE_READY), true, 'Station\'s choice is not held by the Desktop save');
      assert.equal(await evaluate(`window.__manifestWrites.length`), beforeWrites + 1, 'the platform writer must wait for the pending package mode request');
      await evaluate(`{ const release = window.__releaseManifest; window.__releaseManifest = null; release(); }`);
      await until(`!!document.querySelector('[data-choice="host:station"][aria-pressed="true"]') && ${PACKAGE_MODE_READY}`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>{ const m=data.projects.find(p=>p.id==='embed-proof').manifest; return m.platform==='station' && m.plugins.headset.embed==='false' && !Object.hasOwn(m.plugins['desktop-package'],'embed') && m.plugins.station.embed==='false'; })`);
      await navigate(server.url, `!!${PACKAGE_MODE}`);
      assert.equal(await evaluate(PACKAGE_MODE_LABEL), 'Published', 'Station keeps its saved online mode after the overlapping Desktop save and reload');
      await openHeadsetBuild();
      await until(`${PACKAGE_MODE_LABEL} === 'Published' && ${PACKAGE_MODE_READY}`);
      await choosePackageMode(evaluate, 'Embedded');
      await until(`${PACKAGE_MODE_LABEL} === 'Embedded' && !document.querySelector('[data-package-publication-text]')`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(data=>{ const p=data.projects.find(p=>p.id==='embed-proof'); return p.manifest.platform==='headset' && p.manifest.plugins.headset.keep==='yes' && !Object.hasOwn(p.manifest.plugins.headset, 'embed'); })`);
      await navigate(server.url, `${PACKAGE_MODE_LABEL} === 'Embedded'`);
    });
  } finally { await server.close(); }
});
