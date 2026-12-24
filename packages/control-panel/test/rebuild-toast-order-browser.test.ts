// The Rebuild needed toast appears only after the status bar shows Rebuild, never before it: the owner asked for this
// after a Plugins page save showed the toast while the bar had no Rebuild yet.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { copyPanelRuntimeModules } from './component-settings.fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

/*
 * A plugin setting saved on the Plugins page makes the host need a rebuild. The page learns it from its host read, but it
 * tells the status bar only when a later project or plugin list read ends, and those are slow on a real panel (the
 * plugin list asks the native host for its providers). Here they wait for the test, the Apps detail redraws meanwhile
 * (a Hands in-use update from the panel), and then the bar's own status read shows Rebuild before they end.
 */
test('after a plugin setting save, the Rebuild needed toast appears only once the status bar shows Rebuild, and as soon as it does', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'rebuild-toast-order' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (relative: string, data: unknown) => { const file = path.join(root, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof data === 'string' ? data : JSON.stringify(data)); };
  await write('core/embedded/plugins/engine/xrb-plugin.json', { title: 'Engine', type: 'publisher', version: '1.0.0', config: [{ key: 'tensorrt', label: 'TensorRT engine', type: 'boolean', default: false }] });
  await write('core/embedded/plugins/engine/package.json', { name: 'engine-plugin', type: 'module', xrBuild: { publisher: './services.mjs' } });
  await write('core/embedded/plugins/engine/services.mjs', `export function createPublisher(){ return {name:'engine',label:'Engine',origin:'https://example.test',validate:()=>[],status:async()=>({state:'unpublished',selectedUrl:'',deployedSlug:'engine'}),publish:async()=>({})}; }`);
  await write('user/projects/unsorted/app/xrb-project.json', { name: 'App', kind: 'app', entry: '.' });
  await write('user/projects/unsorted/app/index.html', '<html><body>app</body></html>');
  await copyPanelRuntimeModules(core);
  const port = await freePort(), server = createServer({ repo: core, workspace, port });
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());

  await withBrowser(async ({ evaluate, navigate, send }) => {
    // The host stands in as built and current until the save; after it, the host needs a rebuild, as it does when a
    // setting changes which engine the host prepares. The project and plugin list reads after the save wait for the test.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      localStorage.setItem('panel.surface', 'build');
      let open; const lists = new Promise(resolve => { open = resolve; });
      window.__saved = false; window.__openLists = () => open(); window.__reads = { hostAnswered: false, pluginsAfterHost: 0, packages: 0, listsAnswered: false };
      const realFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const route = new URL(String(input instanceof Request ? input.url : input), location.href).pathname, method = init?.method ?? 'GET';
        if (method === 'PUT' && route.endsWith('/config')) window.__saved = true;
        if (window.__saved && route === '/api/packages') window.__reads.packages++;
        if (window.__saved && route === '/api/plugins' && window.__reads.hostAnswered) window.__reads.pluginsAfterHost++;
        if (window.__saved && (route === '/api/plugins' || route === '/api/projects')) {
          await lists;
          const response = await realFetch(input, init);
          window.__reads.listsAnswered = true;
          return response;
        }
        if (route !== '/api/host') return realFetch(input, init);
        const host = await (await realFetch(input, init)).json();
        if (window.__saved) window.__reads.hostAnswered = true;
        return Response.json({ ...host, exists: true, outdated: false, appsNeedRebuild: [], componentsNeedRebuild: window.__saved, rebuildReasons: window.__saved ? ['Engine'] : [] });
      };
      // Every moment the toast is up while the bar has no Rebuild, as the page draws it.
      window.__early = [];
      new MutationObserver(() => {
        const toast = document.querySelector('[data-toast-id="components-rebuild"]'), label = document.querySelector('[data-status-item="rebuild"]');
        if (toast && (!label || label.hidden)) window.__early.push(Math.round(performance.now()));
      }).observe(document, { subtree: true, childList: true, attributes: true });
    ` });
    const until = async (expression: string, message: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    const toastShown = `!!document.querySelector('[data-toast-id="components-rebuild"]')`;
    const rebuildShown = `(() => { const label = document.querySelector('[data-status-item="rebuild"]'); return !!label && !label.hidden; })()`;
    await navigate(new URL('/plugins/', server.url).href, `!!document.querySelector('form[data-plugin-config]') && document.body.dataset.panelLoaded !== undefined`);
    assert.equal(await evaluate(rebuildShown), false, 'nothing needs a rebuild before the save');

    const form = await evaluate(`document.querySelector('form[data-plugin-config]').id`);
    await evaluate(`document.querySelector('[form="${form}"][name="tensorrt"]').click(); document.querySelector('button[type="submit"][form="${form}"]').click()`);
    // The host read answers that a rebuild is needed; the page keeps it and starts its plugin list read.
    await until(`window.__reads.pluginsAfterHost > 0`, 'the plugin list read after the host read starts');
    // The Apps detail redraws; the panel's next event shows the page has handled it (events arrive in order).
    const packageReads = await evaluate(`window.__reads.packages`);
    server.hub.send('hands-in-use', { handsInUse: [] });
    server.hub.send('packages-changed', {});
    await until(`window.__reads.packages > ${packageReads}`, 'the page handled the redraw');
    assert.deepEqual(await evaluate(`window.__early`), [], 'the toast does not appear before the status bar shows Rebuild');

    // The bar's own status read (as its poll does) shows Rebuild while both lists still wait: the toast follows at once.
    await evaluate(`document.xrbStatusBar.refresh()`);
    await until(`${toastShown} && ${rebuildShown}`, 'the toast follows the status bar\'s Rebuild without another redraw');
    await evaluate(`window.__openLists()`);
    await until(`window.__reads.listsAnswered && !document.querySelector('.settings-saving')`, 'the list reads and the save end');
    assert.equal(await evaluate(`${toastShown} && ${rebuildShown}`), true, 'the toast and Rebuild stay');
    assert.deepEqual(await evaluate(`window.__early`), [], 'at no moment was the toast up while the status bar had no Rebuild');
  });
});
