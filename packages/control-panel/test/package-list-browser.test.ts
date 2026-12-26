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

test('builds list below the Build button; a package row is one plain line of file, version when the name lacks it, and size (no repeated app title), only a package built later animates in, and a deleted one slides out, also when removed outside the panel', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'package-list-browser' });
  const project = path.join(workspace, 'projects/Apps/demo-list');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Demo list', kind: 'app', entry: 'dist', display: 'desktop', inputs: [], plugins: { 'desktop-package': { id: 'DemoList' } } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Demo list</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
      // The package list comes from the page itself, so the test decides when a new build appears.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch;
        window.__packages = [{ channel: 'desktop', folder: '0.1.0', id: 'DemoList', file: 'DemoList.zip', version: '0.1.0', sizeBytes: 1.75e9 }];
        window.__packageReads = 0;
        window.fetch = async (...args) => {
          const url = String(args[0]), method = args[1]?.method ?? 'GET';
          if (url.endsWith('/api/packages') && method === 'GET') {
            window.__packageReads++;
            return new Response(JSON.stringify({ packages: window.__packages }), { headers: { 'content-type': 'application/json' } });
          }
          if (url.includes('/api/packages/desktop/') && method === 'DELETE') {
            await new Promise(r => setTimeout(r, 50));
            const parts = new URL(url, location.href).pathname.split('/').slice(4).map(decodeURIComponent);
            const file = parts.pop(), folder = parts[0] ?? '';
            (window.__deleted ??= []).push(new URL(url, location.href).pathname);
            window.__packages = window.__packages.filter(p => p.file !== file || (p.folder ?? '') !== folder);
            return new Response('{}', { headers: { 'content-type': 'application/json' } });
          }
          return originalFetch(...args);
        };
      ` });
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { const result = await evaluate(expression); if (result) return result; await sleep(50); } assert.fail(message); };
      const connectInventory = async () => {
        // XR2-739: the initial render does not prove that the browser can receive an inventory event.
        await until(`document.body.dataset.panelLoaded !== undefined`, 'the initial inventory reads finish');
        for (let i = 0; i < 100 && !server.hub.size; i++) await sleep(50);
        assert.ok(server.hub.size, 'the panel’s event stream is connected');
      };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Demo list').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`document.querySelectorAll('#packages .item').length === 1`, 'the existing package is listed');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#packages .item')].map(i => [i.querySelector('.title').textContent, !!i.querySelector('.main .detail'), getComputedStyle(i.querySelector('.title')).fontWeight])`),
        [['DemoList.zip · 0.1.0 · 1.75 GB', false, '400']], 'one plain line holds the file, its version and its size, as Station rows do; the app title is not repeated');
      assert.equal(await evaluate(`document.querySelectorAll('#packages .package-new').length`), 0, 'packages already there do not animate');
      const buildTop = () => evaluate(`document.querySelector('#act-package').getBoundingClientRect().top`);
      const before = await buildTop();
      assert.ok(await evaluate(`document.querySelector('#packages').getBoundingClientRect().top > document.querySelector('#act-package').getBoundingClientRect().bottom`), 'the builds list sits below the Build button');
      await connectInventory();
      const readsBeforeChange = await evaluate(`window.__packageReads`);
      await evaluate(`(() => {
        const firstDraw = new MutationObserver(() => {
          const rows = [...document.querySelectorAll('#packages .item')];
          if (rows.length !== 2) return;
          window.__newBuilds = rows.map(row => [row.querySelector('.title').textContent, row.classList.contains('package-new'), getComputedStyle(row).animationName]);
          firstDraw.disconnect();
        });
        firstDraw.observe(document.querySelector('#packages'), { childList: true, subtree: true });
        window.__packages = [{ channel: 'desktop', folder: '0.1.1', id: 'DemoList', file: 'DemoList.zip', version: '0.1.1', sizeBytes: 1.75e9 }, ...window.__packages];
      })()`);
      server.panel.hub.send('projects-changed', {});
      const added = await until(`window.__packageReads > ${readsBeforeChange} && window.__newBuilds`, 'the new build is listed after the event');
      assert.equal(await buildTop(), before, 'a new build does not move the Build button');
      assert.deepEqual(added, [['DemoList.zip · 0.1.1 · 1.75 GB', true, 'package-in'], ['DemoList.zip · 0.1.0 · 1.75 GB', false, 'none']], 'only the new build animates in');
      await until(`!document.querySelector('#packages .package-new')?.getAnimations().some(animation => animation.playState === 'running')`, 'the entrance animation ends');
      const readsBeforeRedraw = await evaluate(`window.__packageReads`);
      server.panel.hub.send('projects-changed', {});
      await until(`window.__packageReads > ${readsBeforeRedraw} && !document.querySelector('#packages .package-new')`, 'a later redraw does not animate it again');
      const opacity = `[...document.querySelectorAll('#packages .package-delete')].map(icon => getComputedStyle(icon).opacity).join(',')`;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
      await until(`${opacity} === '0,0'`, 'no delete icon until a row is hovered');
      await evaluate(`document.querySelector('#packages .item').scrollIntoView({ block: 'center', behavior: 'instant' })`);
      const row = await until(`(() => {
        const item = document.querySelector('#packages .item'), r = item.getBoundingClientRect();
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        return item.contains(document.elementFromPoint(x, y)) && { x, y };
      })()`, 'the first row is under the pointer');
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: row.x, y: row.y });
      await until(`document.querySelector('#packages .item').matches(':hover') && ${opacity} === '1,0'`, 'only the hovered row shows its delete icon');
      await evaluate(`document.querySelector('#packages .item .package-delete').click()`);
      await until(`document.querySelector('#ask')?.open`, 'deleting asks first');
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(`!!document.querySelector('#packages .package-out')`, 'the deleted row starts leaving');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#packages .item')].map(i => [i.querySelector('.title').textContent, i.classList.contains('package-out'), getComputedStyle(i).animationName])`),
        [['DemoList.zip · 0.1.1 · 1.75 GB', true, 'package-out'], ['DemoList.zip · 0.1.0 · 1.75 GB', false, 'none']], 'the deleted row slides out; the other stays');
      await until(`document.querySelectorAll('#packages .item').length === 1`, 'the deleted row is gone after it slid out');
      assert.equal(await evaluate(`document.querySelector('#packages .item .title').textContent`), 'DemoList.zip · 0.1.0 · 1.75 GB');
      // A package removed outside the panel (Explorer) slides out too, once the folder watch reports it.
      await evaluate(`window.__packages = []`);
      server.panel.hub.send('packages-changed', {});
      await until(`!!document.querySelector('#packages .package-out')`, 'a package removed outside the panel slides out');
      await until(`document.querySelectorAll('#packages .item').length === 0 && document.querySelector('.package-history').hidden`, 'then it is gone and the empty list hides');
      // A file named without its version (a Station archive) shows the version it carries after the name.
      await evaluate(`window.__packages = [{ channel: 'desktop', id: 'DemoList', file: 'Demo List.zip', version: '0.2.0', sizeBytes: 1.75e9 }]`);
      server.panel.hub.send('packages-changed', {});
      await until(`document.querySelectorAll('#packages .item').length === 1`, 'the versionless file is listed');
      assert.equal(await evaluate(`document.querySelector('#packages .item .title').textContent`), 'Demo List.zip · 0.2.0 · 1.75 GB');
      // Versions named alike in their own version folders beside the earlier flat one, and one whose identity cannot be
      // read: every row is listed, and Delete removes only the row it belongs to.
      await evaluate(`window.__packages = [
        { channel: 'desktop', folder: '0.2.2', id: null, file: 'Odd.zip', version: null, sizeBytes: 1e6, error: 'cannot read package.json: bad zip' },
        { channel: 'desktop', folder: '0.2.1', id: 'DemoList', file: 'Demo List.zip', version: '0.2.1', sizeBytes: 1.75e9 },
        { channel: 'desktop', folder: '', id: 'DemoList', file: 'Demo List.zip', version: '0.2.0', sizeBytes: 1.75e9 },
        { channel: 'desktop', folder: '0.9.0', id: 'Other', file: 'Other.zip', version: '0.9.0', sizeBytes: 1e6 }]`);
      server.panel.hub.send('packages-changed', {});
      await until(`document.querySelectorAll('#packages .item:not(.package-out)').length === 3`, 'both layouts and the unreadable package are listed');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#packages .item:not(.package-out) .title')].map(t => t.textContent)`),
        ['Odd.zip · 1.0 MB', 'Demo List.zip · 0.2.1 · 1.75 GB', 'Demo List.zip · 0.2.0 · 1.75 GB'], 'another app in the channel stays out');
      assert.match(await evaluate(`document.querySelector('#packages .item').textContent`) as string, /could not be read.*0\.2\.2 folder/);
      await evaluate(`window.__deleted = []`);
      await evaluate(`document.querySelectorAll('#packages .item .package-delete')[1].click()`);
      await until(`document.querySelector('#ask')?.open`, 'deleting asks first');
      assert.match(await evaluate(`document.querySelector('#ask').textContent`) as string, /Demo List\.zip \(version 0\.2\.1\)/);
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(`window.__deleted.length === 1`, 'the delete request goes out');
      assert.deepEqual(await evaluate(`window.__deleted`), ['/api/packages/desktop/0.2.1/Demo%20List.zip']);
      await until(`document.querySelectorAll('#packages .item').length === 2`, 'only that version leaves');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#packages .item .title')].map(t => t.textContent)`), ['Odd.zip · 1.0 MB', 'Demo List.zip · 0.2.0 · 1.75 GB']);
      // The list folds under its BUILDS header, as Settings does: the same chevron button, aria-expanded, a count badge,
      // and the choice survives a reload.
      const heading = `document.querySelector('.package-history [data-collapse-heading]')`, chevron = `document.querySelector('.package-history [data-collapse="builds"]')`;
      const sectionState = () => evaluate(`({ title: ${heading}.querySelector('h2').innerText.replace(/\\s+/g, ' ').trim(), expanded: ${chevron}.getAttribute('aria-expanded'), label: ${chevron}.getAttribute('aria-label'), listHidden: document.querySelector('#packages').hidden, collapsed: document.querySelector('.package-history').hasAttribute('data-collapsed'), sameChevron: !!${chevron}.querySelector('.card-chevron') && ${chevron}.classList.contains('card-collapse'), controls: ${chevron}.getAttribute('aria-controls') })`);
      const open = { title: 'BUILDS 2', expanded: 'true', label: 'Collapse builds', listHidden: false, collapsed: false, sameChevron: true, controls: 'packages' };
      const folded = { ...open, expanded: 'false', label: 'Expand builds', listHidden: true, collapsed: true };
      // The chevron sits on the header row, centred with the title, its right edge on the Settings chevron's line.
      const geometry = () => evaluate(`(() => { const box = e => e.getBoundingClientRect(), h = document.querySelector('.package-history'), title = box(h.querySelector('h2')), chevron = box(h.querySelector('[data-collapse]')), heading = box(h.querySelector('[data-collapse-heading]')), settings = box(document.querySelector('.component-settings-card [data-collapse]'));
        return { titleCentre: Math.round(title.top + title.height / 2), chevronCentre: Math.round(chevron.top + chevron.height / 2), chevronRight: Math.round(chevron.right), settingsRight: Math.round(settings.right), headingBottom: Math.round(heading.bottom), sectionBottom: Math.round(box(h).bottom) }; })()`) as Promise<any>;
      const sameRow = (g: any, state: string) => {
        assert.ok(Math.abs(g.titleCentre - g.chevronCentre) <= 1, `${state}: the chevron is centred on the BUILDS title's row (${g.titleCentre} vs ${g.chevronCentre})`);
        assert.equal(g.chevronRight, g.settingsRight, `${state}: the chevron's right edge lines up with the Settings chevron`);
      };
      sameRow(await geometry(), 'expanded');
      assert.deepEqual(await sectionState(), open, 'an uppercase BUILDS header with the count and the Settings chevron');
      await evaluate(`${chevron}.click()`);
      await until(`document.querySelector('#packages').hidden`, 'the chevron folds the list');
      assert.deepEqual(await sectionState(), folded);
      const foldedGeometry = await geometry();
      sameRow(foldedGeometry, 'collapsed');
      assert.equal(foldedGeometry.sectionBottom, foldedGeometry.headingBottom, 'collapsed, the section is its header row alone: no empty band under it');
      const openBuildTab = async () => {
        await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
        await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Demo list').click()`);
        await evaluate(`document.querySelector('[data-surface="build"]').click()`);
        // A reload lists the page's starting package again: one build.
        await until(`document.querySelector('#packages-count')?.textContent === '1'`, 'the list is back after the reload');
        await connectInventory();
      };
      await openBuildTab();
      assert.deepEqual(await sectionState(), { ...folded, title: 'BUILDS 1' }, 'still folded after a reload');
      // Only the chevron toggles: a click on the title or the empty header row does nothing, and the row shows no pointer.
      await evaluate(`${heading}.querySelector('h2').click()`); await evaluate(`${heading}.click()`); await sleep(300);
      assert.deepEqual(await sectionState(), { ...folded, title: 'BUILDS 1' }, 'the title and empty header space do not toggle');
      assert.equal(await evaluate(`getComputedStyle(${heading}).cursor`), 'auto');
      await evaluate(`${chevron}.click()`);
      await until(`!document.querySelector('#packages').hidden`, 'the chevron unfolds the list');
      await openBuildTab();
      assert.deepEqual(await sectionState(), { ...open, title: 'BUILDS 1' }, 'still open after a reload');
      // The keyboard works through the native button: Enter on the focused chevron folds it.
      await evaluate(`${chevron}.focus()`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await until(`document.querySelector('#packages').hidden`, 'Enter on the chevron folds the list');
      // No header without builds.
      await evaluate(`window.__packages = []`);
      server.panel.hub.send('packages-changed', {});
      await until(`document.querySelector('.package-history').hidden`, 'no header when the list is empty');
    });
  } finally { await server.close(); }
});
