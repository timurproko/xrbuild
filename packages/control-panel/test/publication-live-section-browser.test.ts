import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

type State = 'published' | 'unpublished' | 'failed';

// The Publish tab's Live list: one row per publisher where the app is published now, whatever the form selects. A row
// names the publisher and how long ago it was published, links the address (new tab, keyboard, tooltip) and says
// whether it is served, with the reason when it is not. No list when the app is published nowhere; no address in the
// project header on any tab.
test('the Publish tab lists every publisher where the app is live, in place of the header address', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'publication-live-sect' });
  const project = path.join(workspace, 'projects/Apps/sample');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  const manifest = { name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr',
    publication: { enabled: true, publisher: 'alpha', id: '66666666-6666-4666-8666-666666666666', slug: 'sample' },
    plugins: { station: { id: 'com.example.sample' } } };
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify(manifest));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo: root, workspace, port });
  onTeardown(t, () => panel.close());
  panel.panel.awaitPublicationStatus = true;
  panel.panel.publicationStatusMaxAgeMs = 0;
  const states: Record<string, State> = { alpha: 'published', beta: 'failed', gamma: 'unpublished' };
  const urls: Record<string, string> = { alpha: 'https://alpha.example.test/apps/sample/', beta: 'https://beta.example.test/apps/sample/', gamma: 'https://gamma.example.test/apps/sample/' };
  const publishedMs = Date.now() - 2 * 3600_000;
  const refuse: Record<string, string> = {}, unpublished: string[] = [];
  const publisher = (name: string) => ({ dir: workspace, publisher: {
    name, origin: new URL(urls[name]).origin, routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: states[name], selectedUrl: urls[name], deployedSlug: 'sample',
      ...(states[name] !== 'unpublished' ? { deployedUrl: urls[name], publishedMs } : {}),
      ...(states[name] === 'failed' ? { error: 'The host did not answer' } : {}) }),
    publish: async () => ({}),
    unpublish: async () => { await sleep(600); if (refuse[name]) throw new Error(refuse[name]); states[name] = 'unpublished'; unpublished.push(name); return {}; },
  } });
  panel.panel.publishers = { found: [publisher('alpha'), publisher('beta'), publisher('gamma')], problems: [] } as any;
  // A Station packager, so the Build tab has a Builds list to compare a Live row with.
  panel.panel.packagers = { found: [{ dir: workspace, packager: { name: 'station', label: 'Station', needs: { built: true },
    identityFields: [{ key: 'id', label: 'Id', kind: 'text', required: true }], validate: () => [], build: async () => { throw new Error('fixture: no build'); } } as any }], problems: [] };
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ evaluate, navigate, send }) => {
      // One Station build in the Builds list, named as a real one: Name.zip · version · size.
      // The first page also meets the order a slow runner met: its startup plugins answer arrives after the publisher
      // save has answered and before the page has read the projects again, so the page draws the app afresh from the
      // project it read before the save. The projects read waits for the test, which looks at the form in between.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const realFetch = window.fetch, ordered = !sessionStorage.getItem('publication-live-ordered');
        let releasePlugins, pluginsHeld = false, saved = false;
        const pluginsGo = new Promise(resolve => { releasePlugins = resolve; }), projectsGo = new Promise(resolve => { window.__releaseProjects = resolve; });
        window.fetch = async (url, options) => {
          const method = options?.method ?? 'GET', route = new URL(String(url), location.href).pathname;
          if (route === '/api/packages' && method === 'GET')
            return new Response(JSON.stringify({ packages: [{ channel: 'station', id: 'com.example.sample', file: 'Sample.zip', folder: null, version: '0.1.5', sizeBytes: 1850000000 }] }), { status: 200, headers: { 'content-type': 'application/json' } });
          if (ordered && route === '/api/plugins' && !pluginsHeld) {
            pluginsHeld = true;
            const response = await realFetch(url, options);
            await pluginsGo;
            // The page applies an answer in the microtasks after reading it: a task later it has drawn the app from it.
            const read = response.json.bind(response);
            response.json = () => read().then(data => { setTimeout(() => { window.__pluginsDrawn = true; }); return data; });
            return response;
          }
          if (ordered && saved && pluginsHeld && route === '/api/projects') {
            releasePlugins();
            const response = await realFetch(url, options);
            await projectsGo;
            return response;
          }
          const response = await realFetch(url, options);
          if (method === 'PUT' && route.endsWith('/manifest')) { saved = true; sessionStorage.setItem('publication-live-ordered', '1'); }
          return response;
        };
      ` });
      const key = async (name: string, code = name, keyCode = 0) => {
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode: keyCode, ...(name === 'Enter' ? { text: '\r' } : {}) });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: keyCode });
      };
      const until = async (expression: string, what = expression) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(what + '\n' + await evaluate(`document.querySelector('#detail').innerText`)); };
      const show = async (surface: 'display' | 'publish') => {
        await navigate(panel.url, `!!document.querySelector('[data-id="sample"]') && !document.body.classList.contains('workspace-pending')`);
        await evaluate(`document.querySelector('[data-id="sample"]').click()`);
        await until(`document.querySelector('[data-id="sample"]')?.getAttribute('aria-current') === 'true'`, 'the sample app is selected');
        await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
        await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected') === 'true'`, `the ${surface} tab is shown`);
      };
      const rows = () => evaluate(`[...document.querySelectorAll('#publication-live-list .item')].map(row => { const a = row.querySelector('.publication-live-link');
        return { title: row.querySelector('.title').textContent.trim(), href: a.href, target: a.target, rel: a.rel, tooltip: a.dataset.tooltip ?? '', tab: a.tabIndex,
          served: row.classList.contains('tone-ok'), warn: row.classList.contains('tone-warn'), reason: row.dataset.tooltip ?? '',
          dots: row.querySelectorAll('.ds-status-dot').length, oneLine: !row.querySelector('.main .detail'), first: row.querySelector('.title').firstElementChild === a, text: a.textContent,
          underlined: getComputedStyle(a).textDecorationLine.includes('underline'), white: getComputedStyle(a).color === getComputedStyle(row.querySelector('.title')).color,
          asideOnly: [...row.querySelector('.aside').querySelectorAll('a, button')].map(e => e.classList.contains('publication-live-unpublish')).join() }; })`) as Promise<any[]>;
      // A row's look, to compare a Live row with a Builds row: height, the title's text style and its separator's width.
      const look = (list: string) => evaluate(`(() => { const row = document.querySelector('${list} .item'), title = row.querySelector('.title'), style = getComputedStyle(title);
        const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT); let text = null; while (!text && walker.nextNode()) if (walker.currentNode.textContent.includes(' · ')) text = walker.currentNode;
        const range = document.createRange(), at = text.textContent.indexOf(' · ');
        range.setStart(text, at); range.setEnd(text, at + 3);
        return { height: Math.round(row.getBoundingClientRect().height), font: style.fontFamily, size: style.fontSize, weight: style.fontWeight, color: style.color,
          separator: Math.round(range.getBoundingClientRect().width * 10) / 10 }; })()`) as Promise<Record<string, string | number>>;
      // Every address on the page sits in the Live list: the header shows none.
      const strayAddresses = () => evaluate(`[...document.querySelectorAll('a[href]')].filter(a => /(alpha|beta|gamma)\\.example\\.test/.test(a.href) && !a.closest('#publication-live-list')).length`);

      // Two publishers live at once, one served and one not; the form selects the served one.
      await show('publish');
      await until(`document.querySelectorAll('#publication-live-list .item').length === 2`, 'both live publishers are listed');
      assert.equal(await evaluate(`document.querySelector('#publication-live-title').textContent.replace(/\\s+/g, ' ').trim()`), 'Live 2', 'the heading is Live with its count');
      const first = await rows();
      assert.deepEqual(first.map(r => [r.href, r.target, r.rel, r.served, r.warn]), [
        [urls.alpha, '_blank', 'noopener', true, false],
        [urls.beta, '_blank', 'noopener', false, true],
      ], 'the selected publisher first, then the other; the unpublished one is not listed');
      assert.ok(first.every(r => r.oneLine && r.first && r.dots === 0 && r.asideOnly === 'true'), 'one line: the address first, no dot (the edge bar says whether it is served), and on the right only the Unpublish button');
      assert.deepEqual(first.map(r => r.text), ['alpha.example.test/apps/sample/', 'beta.example.test/apps/sample/'], 'the address without its scheme is the row\'s text');
      assert.ok(first.every(r => r.underlined && r.white), 'the address reads as a link in the row\'s main text colour');
      assert.match(first[0].title, /^alpha\.example\.test\/apps\/sample\/ · 2 ?h(ours?)? ago$/i, `the row is the address, then its age (${first[0].title})`);
      assert.ok(first.every(r => r.tab === 0), 'each address is keyboard reachable');
      assert.equal(first[0].tooltip, urls.alpha, 'its tooltip is the full address');
      assert.equal(first[1].reason, 'Not served right now. The host did not answer', 'a row that is not served gives the reason as its tooltip');
      assert.equal(first[0].reason, '', 'a served row has no tooltip of its own');
      await sleep(800);  // the Publish tab's height animation settles before measuring
      const liveLook = await look('#publication-live-list');
      // A long address shortens; the row keeps its height.
      await evaluate(`(a => { a.textContent = 'https://' + 'very-long-host-name.'.repeat(12) + 'example.test/apps/sample/'; })(document.querySelector('#publication-live-list .publication-live-link'))`);
      const long = await evaluate(`(() => { const a = document.querySelector('#publication-live-list .publication-live-link'), row = a.closest('.item');
        const tail = row.querySelector('.publication-live-tail');
        return { height: Math.round(row.getBoundingClientRect().height), clipped: a.scrollWidth > a.clientWidth, inside: row.getBoundingClientRect().right >= a.getBoundingClientRect().right,
          tailWhole: tail.scrollWidth <= tail.clientWidth + 1 && tail.getBoundingClientRect().left >= a.getBoundingClientRect().right - 1 }; })()`) as any;
      assert.deepEqual(long, { height: liveLook.height, clipped: true, inside: true, tailWhole: true }, 'a long address is cut short inside the row, never the age, and the row keeps its height');
      assert.equal(first[1].tooltip, `${urls.beta}\nNot served right now. The host did not answer`, 'and the reason is reachable with the keyboard, on its address');
      await evaluate(`document.querySelector('#publication-live-list .publication-live-link').focus()`);
      assert.equal(await evaluate(`document.activeElement?.classList.contains('publication-live-link')`), true, 'the address takes keyboard focus');
      assert.equal(await strayAddresses(), 0, 'no address in the header on Publish');

      // The form on the other publisher: the same list, in the same place.
      await evaluate(`document.querySelector('[name="publication.publisher"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
      await until(`[...document.querySelectorAll('.dropdown-list [role="option"]')].some(o => /beta/i.test(o.textContent))`, 'the beta option is listed');
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => /beta/i.test(o.textContent)).click()`);
      await until(`document.querySelector('[name="publication.publisher"]').value === 'beta'`, 'beta is chosen');
      await until(`window.__pluginsDrawn === true`, 'the save has answered and the page has drawn the app again before reading the projects');
      assert.deepEqual(await evaluate(`[document.querySelector('[name="publication.publisher"]').value, document.querySelector('#publication-live-list .publication-live-link').href]`),
        ['beta', urls.beta], 'a redraw from the project read before the save keeps the saved publisher, first in the list');
      await evaluate(`window.__releaseProjects()`);
      await until(`document.querySelectorAll('#publication-live-list .item').length === 2 && document.querySelector('#publication-live-list .publication-live-link').href === ${JSON.stringify(urls.beta)}`, 'the list follows every publisher, the selected one first');
      assert.deepEqual((await rows()).map(r => [r.href, r.served]), [[urls.beta, false], [urls.alpha, true]]);

      // Each row's delete button unpublishes from that row's publisher: the Builds row's button, shown on hover or focus.
      assert.equal(await evaluate(`!!document.querySelector('#act-unpublish')`), false, 'the form has no Unpublish');
      const alphaButton = `document.querySelector('#publication-live-list .publication-live-unpublish[data-publisher="alpha"]')`;
      assert.deepEqual(await evaluate(`(b => [b.classList.contains('ds-icon-button'), b.classList.contains('package-delete'), !!b.querySelector('svg'), b.textContent.trim(), b.dataset.tooltip, b.getAttribute('aria-label'), getComputedStyle(b).opacity])(${alphaButton})`),
        [true, true, true, '', 'Unpublish', 'Unpublish from alpha.example.test', '0'], 'the Builds delete button, an icon alone with the tooltip Unpublish, hidden at rest');
      await evaluate(`${alphaButton}.closest('.item').scrollIntoView({ block: 'center' })`); await sleep(300);
      const box = await evaluate(`(r => ({ x: r.left + 20, y: r.top + r.height / 2 }))(${alphaButton}.closest('.item').getBoundingClientRect())`) as { x: number; y: number };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
      await until(`getComputedStyle(${alphaButton}).opacity === '1'`, 'hovering the row shows its button');
      const buttonBox = await evaluate(`(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(${alphaButton}.getBoundingClientRect())`) as { x: number; y: number };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: buttonBox.x, y: buttonBox.y });
      await until(`getComputedStyle(${alphaButton}).color === getComputedStyle(document.documentElement).getPropertyValue('--err').trim() || /^rgb/.test(getComputedStyle(${alphaButton}).color) && getComputedStyle(${alphaButton}).color === (() => { const p = document.createElement('span'); p.style.color = 'var(--err)'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })()`, 'the button takes the danger tone on hover');
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
      // Tab from the address reaches the row's button.
      await evaluate(`document.querySelector('#publication-live-list .publication-live-unpublish[data-publisher="alpha"]').closest('.item').querySelector('.publication-live-link').focus()`);
      await key('Tab', 'Tab', 9);
      await until(`document.activeElement === ${alphaButton} && getComputedStyle(${alphaButton}).opacity === '1'`, 'Tab reaches the row button, and focus shows it');
      // A refusal keeps the row and says why.
      refuse.alpha = 'The host refused to unpublish';
      await evaluate(`${alphaButton}.click()`);
      await until(`document.querySelector('#ask').open && document.querySelector('#ask-title').textContent === 'Unpublish WebXR app?'`, 'the same confirmation as Unpublish had');
      assert.equal(await evaluate(`document.querySelector('#ask-ok').textContent.trim()`), 'Unpublish');
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(`${alphaButton}?.getAttribute('aria-busy') === 'true' && ${alphaButton}.disabled && !${alphaButton}.parentElement.querySelector('.ds-busy-after') && document.querySelector('[data-status-working]:not([hidden])')?.textContent.trim() === 'Publishing'`, 'the row is busy: its button disabled, and the status bar shows Publishing');
      assert.equal(await evaluate(`!!document.querySelector('.project-actions .ds-busy-after')`), false, 'the form and the row show no inline spinner for an unpublish');
      const failedToast = `document.querySelector('[data-toast-id="publication-failure-sample"]')`;
      await until(`${failedToast}?.textContent.includes('Not unpublished') && ${failedToast}.textContent.includes('Something went wrong while unpublishing.')`, 'the toast names the failed action');
      assert.equal(await evaluate(`${failedToast}.querySelector('.ds-toast-action').textContent.trim()`), 'Show log');
      await evaluate(`${failedToast}.querySelector('.ds-toast-action').click()`);
      await until(`document.querySelector('#ds-console:not([hidden]) details[data-job][open]')?.textContent.includes('The host refused to unpublish')`, 'Show log opens the failed job with the publisher’s reason');
      await evaluate(`document.querySelector('.ds-console-close').click()`);
      await until(`!!${alphaButton} && !${alphaButton}.disabled && !${alphaButton}.hasAttribute('aria-busy')`, 'the refused row stays, pressable again');
      assert.deepEqual(unpublished, []);
      // Unpublishing the publisher the form does not select (beta is selected) removes only that row.
      delete refuse.alpha;
      await evaluate(`${alphaButton}.click()`);
      await until(`document.querySelector('#ask').open`);
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(`!${alphaButton} && document.querySelectorAll('#publication-live-list .item').length === 1`, 'the unpublished row leaves');
      assert.deepEqual(unpublished, ['alpha'], 'only the publisher of that row was unpublished');
      assert.equal(await evaluate(`document.querySelector('[name="publication.publisher"]').value`), 'beta', 'the form keeps its publisher');
      states.alpha = 'published';

      // The section folds like Builds.
      await evaluate(`document.querySelector('.publication-live-section [data-collapse-heading] button').click()`);
      await until(`document.querySelector('.publication-live-section')?.hasAttribute('data-collapsed')`, 'the Live section folds');
      await evaluate(`document.querySelector('.publication-live-section [data-collapse-heading] button').click()`);
      await until(`!document.querySelector('.publication-live-section')?.hasAttribute('data-collapsed')`, 'and opens again');

      // Run shows no address anywhere.
      await show('display');
      await sleep(300);
      assert.equal(await strayAddresses(), 0, 'no address in the header on Run');
      assert.equal(await evaluate(`!!document.querySelector('#publication-live-list')`), false, 'the Live list is on Publish only');

      // Published nowhere: no Live section, as Builds has none without a build.
      states.alpha = 'unpublished'; states.beta = 'unpublished';
      await show('publish');
      await until(`!!document.querySelector('[name="publication.publisher"]') && !document.querySelector('.publication-live-section')`, 'the Live section is gone when the app is published nowhere');
      assert.equal(await strayAddresses(), 0);

      // A Builds row on Build (Station) looks exactly like a Live row: same height, text style and separator.
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      const station = `[...document.querySelectorAll('.platform-options [data-choice]')].find(b => b.textContent.trim() === 'Station')`;
      await until(`!!${station}`, 'Station is offered on Build');
      await evaluate(`${station}.click()`);
      await until(`document.querySelectorAll('#packages .item').length === 1`, 'the Builds list shows the build');
      assert.match(await evaluate(`document.querySelector('#packages .item .title').textContent.trim()`), /^Sample\.zip · 0\.1\.5 · /, 'the Builds row as the person sees it');
      await sleep(800);  // the Build tab's height animation settles before measuring
      assert.deepEqual(await look('#packages'), liveLook, 'a Live row and a Builds row share height, font, size, weight, colour and separator');
    });
  } finally { await panel.close(); }
});
