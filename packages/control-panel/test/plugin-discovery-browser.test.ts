import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 };
const polled = `performance.getEntriesByName(location.origin+'/api/plugins/discovery').length > 0`;
const noProgress = `!window.__checkingPlugins && !document.querySelector('[data-plugin-discovery]')`;
const noErrorModal = `!window.__discoveryErrorModal && !document.querySelector('#ask[open], [data-ds-error-dialog][open]')`;
const projectsVisible = (name: string) => `(() => {
  const dashboard = document.querySelector('#dashboard');
  return !!dashboard && !dashboard.hidden && !dashboard.inert && getComputedStyle(dashboard).visibility === 'visible'
    && [...dashboard.querySelectorAll('.proj')].some(card => card.textContent.includes(${JSON.stringify(name)}));
})()`;

async function until(evaluate: (js: string) => Promise<unknown>, js: string) {
  for (let i = 0; i < 160; i++) { if (await evaluate(js)) return; await sleep(50); }
  assert.fail(js);
}

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'checking-plugins' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(repo);
  await fs.mkdir(project, { recursive: true });
  const rename = (name: string) => fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name, kind: 'app', entry: 'dist' }));
  await rename('Sample project');
  const panel = createServer({ repo, workspace, port: await freePort() });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  return { ...panel, rename };
}

// Catch short-lived progress notices too, including a toast that disappears before the next assertion.
const watchNotices = `new MutationObserver(records => {
  for (const record of records) {
    for (const node of record.type === 'characterData' ? [record.target] : record.addedNodes) {
      if (/checking plugins/i.test(node.textContent ?? '')) window.__checkingPlugins = true;
    }
  }
  if (document.querySelector('[data-ds-error-dialog][open] [data-error-title]')?.textContent === 'Something went wrong') window.__discoveryErrorModal = true;
}).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['open'] });`;

// Neither an SSE event nor a job ending is needed for the automatic refresh.
test('Apps loads during a slow plugin scan and refreshes in place when it settles, while Build is still running', options, async t => {
  const app = await fixture(t);
  const finish = Promise.withResolvers<void>(), finishBuild = Promise.withResolvers<void>();
  app.panel.discoveryTimeoutMs = 100;
  app.panel.discoverPluginServices = async (_repo, _workspace, stage) => {
    stage?.('runtime lookup');
    await finish.promise;
    return { revision: 'fixture', code: new Map(), roots: [], problem: null };
  };
  const build = app.panel.jobs.start('package', null, 'build and package', () => finishBuild.promise);
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: watchNotices });
      await navigate(app.url, `(${polled}) && ${projectsVisible('Sample project')}`);
      assert.equal(await evaluate(`${noProgress} && ${noErrorModal}`), true);
      assert.equal(build.state, 'running');
      await evaluate(`window.__sameDocument = true; document.querySelector('[data-console-item="jobs"]').click()`);
      await until(evaluate, `!document.querySelector('#ds-console').hidden && document.querySelector('#jobs').textContent.includes('build and package')`);
      await app.rename('Refreshed project');
      assert.equal(await evaluate(projectsVisible('Sample project')), true);
      finish.resolve();
      await until(evaluate, projectsVisible('Refreshed project'));
      assert.equal(await evaluate(`window.__sameDocument && ${noProgress} && ${noErrorModal}`), true);
      assert.equal(build.state, 'running');
    });
  } finally { finish.resolve(); finishBuild.resolve(); await app.panel.jobs.wait(build); }
});

test('Plugins raises no progress notice while the scan runs and no Rebuild toast when it fails, the background rebuild owns the retry', options, async t => {
  const app = await fixture(t);
  const dir = path.join(app.panel.workspace, 'plugins/example');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', title: 'Sample plugin', version: '0.1.0' }));
  const finish = Promise.withResolvers<void>();
  const inventory = `document.querySelector('#plugin-nav')?.innerText.includes('Sample plugin')`;
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: watchNotices });
      await navigate(app.url + 'plugins/', inventory);
      // Start the held scan on a view refresh. Starting it during shell startup can leave the probe queued behind
      // unrelated reads waiting for that very scan, which does not exercise the Plugins notification rule.
      await until(evaluate, `document.body.dataset.panelLoaded !== undefined`);
      const maxAge = app.panel.discoveryMaxAgeMs;
      app.panel.discoveryMaxAgeMs = 0;
      app.panel.discoverPluginServices = async () => { await finish.promise; throw new Error('Temporary metadata read error'); };
      await evaluate(`(async () => {
        const realFetch = window.fetch;
        window.fetch = async (input, init) => {
          const response = await realFetch(input, init);
          if (new URL(input, location.href).pathname === '/api/plugins/discovery' && response.ok) {
            window.__sawHeldScan ||= (await response.clone().json()).checking === true;
          }
          return response;
        };
        const { loadManagedPlugins } = await import('/features/plugins/plugin-manager.js');
        await loadManagedPlugins();
      })()`);
      app.panel.discoveryMaxAgeMs = maxAge;
      await until(evaluate, 'window.__sawHeldScan');
      assert.equal(await evaluate(`${inventory} && ${noProgress}`), true, 'the real inventory stays visible without a progress notice');
      finish.resolve();
      await evaluate(`new Promise(resolve => setTimeout(resolve, 1500))`);
      assert.equal(await evaluate(`!document.querySelector('[data-toast-id="plugin-services"], [data-toast-id="components-rebuild"]')`), true, 'a failed scan raises no Rebuild needed toast');
      assert.equal(await evaluate(noProgress), true);
    });
  } finally { finish.resolve(); }
});

test('legacy discovery-only 503 responses keep the current page rendered and retry reads with backoff', options, async t => {
  const app = await fixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(app.url, projectsVisible('Sample project'));
    await evaluate(`${watchNotices}
      window.__sameDocument = true; window.__discoveryRetries = []; window.__legacyBusy = true;
      const realFetch = window.fetch;
      window.fetch = (input, init) => {
        const route = new URL(input, location.href).pathname;
        if (window.__legacyBusy && ['/api/projects', '/api/packages'].includes(route) && init?.method === 'GET') {
          if (route === '/api/projects') window.__discoveryRetries.push(performance.now());
          return Promise.resolve(Response.json({ error: 'Plugin discovery is still running. Retry shortly or restart the panel.' }, { status: 503 }));
        }
        return realFetch(input, init);
      };`);
    for (let i = 0; i < 100 && !app.hub.size; i++) await sleep(20);
    assert.ok(app.hub.size, 'the Apps event stream is connected');
    app.hub.send('projects-changed', {});
    await until(evaluate, `window.__discoveryRetries.length >= 3`);
    assert.equal(await evaluate(`${noProgress} && ${projectsVisible('Sample project')} && ${noErrorModal}`), true);
    const [first, second, third] = await evaluate('window.__discoveryRetries.slice(0, 3)');
    assert.ok(second - first >= 400 && third - second >= 850, 'retry delays grow');
    await app.rename('Retried project');
    await evaluate('window.__legacyBusy = false');
    await until(evaluate, projectsVisible('Retried project'));
    assert.equal(await evaluate(`window.__sameDocument && ${noProgress} && ${noErrorModal}`), true);
  });
});
