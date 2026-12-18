import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: 60_000 };
const noticeSelector = '[data-plugin-discovery], [data-toast-id*="discovery"], [data-toast-id="action-not-started"]';
const silent = `!window.__discoveryNotice && !document.querySelector('${noticeSelector}')`;
const polled = `performance.getEntriesByName(location.origin+'/api/plugins/discovery').length > 0`;
const noErrorModal = `!window.__discoveryErrorModal && !document.querySelector('#ask[open], [data-xrb-error-dialog][open]')`;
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

// Catch even notices that disappear before the next assertion, including live regions and short-lived toasts.
const watchNotices = `new MutationObserver(records => {
  for (const record of records) {
    for (const node of record.type === 'characterData' ? [record.target] : record.addedNodes) {
      if (/checking plugins|plugin discovery|plugin services are refreshing|refreshing plugins/i.test(node.textContent ?? '') ||
          node.matches?.('${noticeSelector}')) window.__discoveryNotice = true;
    }
  }
  if (document.querySelector('[data-xrb-error-dialog][open] [data-error-title]')?.textContent === 'Something went wrong') window.__discoveryErrorModal = true;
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
      assert.equal(await evaluate(`${silent} && ${noErrorModal}`), true);
      assert.equal(build.state, 'running');
      await evaluate(`window.__sameDocument = true; document.querySelector('[data-console-item="jobs"]').click()`);
      await until(evaluate, `!document.querySelector('#xrb-console').hidden && document.querySelector('#jobs').textContent.includes('build and package')`);
      await app.rename('Refreshed project');
      assert.equal(await evaluate(projectsVisible('Sample project')), true);
      finish.resolve();
      await until(evaluate, projectsVisible('Refreshed project'));
      assert.equal(await evaluate(`window.__sameDocument && ${silent} && ${noErrorModal}`), true);
      assert.equal(build.state, 'running');
    });
  } finally { finish.resolve(); finishBuild.resolve(); await app.panel.jobs.wait(build); }
});

test('the plugin inventory refreshes silently and does not suggest a rebuild for a deferred scan', options, async t => {
  const app = await fixture(t);
  const finish = Promise.withResolvers<void>();
  app.panel.discoverPluginServices = async () => {
    await finish.promise;
    return { revision: 'fixture', code: new Map(), roots: [], problem: null };
  };
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `${watchNotices}
        const realFetch = window.fetch;
        window.fetch = async (input, init) => {
          const response = await realFetch(input, init), url = new URL(input, location.href);
          if (url.pathname !== '/api/plugins/manage') return response;
          const refreshed = url.searchParams.has('afterDiscovery');
          const plugin = { id:'workspace:example', name:'example', title:refreshed?'Updated sample':'Sample', providers:[], enabled:true, built:true };
          const problem = refreshed ? null : 'Plugin discovery changed; wait for running work to finish';
          return Response.json({plugins:[plugin], services:{pending:!refreshed,problem}}, {headers:response.headers});
        };` });
      await navigate(app.url + 'plugins/', `${polled} && !!document.querySelector('#plugin-nav [data-plugin]')`);
      assert.equal(await evaluate(`${silent} && ${noErrorModal} && !document.querySelector('[data-toast-id="plugin-services"]')`), true);
      finish.resolve();
      await until(evaluate, `document.querySelector('#plugin-nav').innerText.includes('Updated sample')`);
      assert.equal(await evaluate(`${silent} && ${noErrorModal}`), true);
    });
  } finally { finish.resolve(); }
});

test('a failed background metadata scan stays silent, gates actions and recovers on retry', options, async t => {
  const app = await fixture(t);
  const dir = path.join(app.panel.workspace, 'plugins/example');
  await fs.mkdir(dir, { recursive: true });
  const describe = (title: string) => fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', title, version: '0.1.0' }));
  await describe('Sample plugin');
  const discover = app.panel.discoverPluginServices, finish = Promise.withResolvers<void>();
  app.panel.discoverPluginServices = async () => { await finish.promise; throw new Error('Temporary metadata read error'); };
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: watchNotices });
      await navigate(app.url + 'plugins/', `${polled} && document.querySelector('#plugin-nav').innerText.includes('Sample plugin')`);
      await describe('Updated plugin');
      finish.resolve();
      await until(evaluate, `document.querySelector('#plugin-nav').innerText.includes('Updated plugin')`);
      assert.equal(await evaluate(`${silent} && ${noErrorModal} && !document.querySelector('[data-toast-id="plugin-services"]')`), true);
      assert.deepEqual(app.panel.pluginServiceStatus(), { pending: true, problem: null });
      const projects = await (await fetch(app.url + 'api/projects?afterDiscovery=1')).json();
      assert.equal(projects.projects[0].componentsNeedRebuild, false, 'the project must not raise a separate Rebuild notice');
      const denied = await fetch(app.url + 'api/projects/sample/package', { method: 'POST', headers: { origin: new URL(app.url).origin } });
      assert.equal(denied.status, 503);
      const body = await denied.json();
      assert.equal(body.details.code, 'plugin-discovery-pending');
      assert.match(body.error, /not started.*wait.*retry/i);
      app.panel.discoverPluginServices = discover;
      await app.panel.synchronizePluginServices(true);
      assert.deepEqual(app.panel.pluginServiceStatus(), { pending: false, problem: null });
      assert.equal(app.panel.jobs.active().length, 0);
    });
  } finally { finish.resolve(); }
});

test('an unchanged revision reloads services discarded by a read error once work is idle', async t => {
  const { panel } = await fixture(t);
  panel.discoveryMaxAgeMs = 0;
  await panel.loadInitialServices();
  const discover = panel.discoverPluginServices;
  panel.discoverPluginServices = async () => { throw new Error('Temporary metadata read error'); };
  await panel.readPluginServices();
  assert.deepEqual(panel.pluginServiceStatus(), { pending: true, problem: null });
  panel.discoverPluginServices = discover;
  const finish = Promise.withResolvers<void>();
  const build = panel.jobs.start('package', null, 'build and package', () => finish.promise);
  try {
    await panel.readPluginServices();
    assert.deepEqual(panel.pluginServiceStatus(), { pending: true, problem: null });
    assert.equal(panel.pluginServicesNeedRebuild(), false);
  } finally { finish.resolve(); await panel.jobs.wait(build); }
  await panel.readPluginServices();
  assert.deepEqual(panel.pluginServiceStatus(), { pending: false, problem: null });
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
    assert.equal(await evaluate(`${silent} && ${projectsVisible('Sample project')} && ${noErrorModal}`), true);
    const [first, second, third] = await evaluate('window.__discoveryRetries.slice(0, 3)');
    assert.ok(second - first >= 400 && third - second >= 850, 'retry delays grow');
    await app.rename('Retried project');
    await evaluate('window.__legacyBusy = false');
    await until(evaluate, projectsVisible('Retried project'));
    assert.equal(await evaluate(`window.__sameDocument && ${silent} && ${noErrorModal}`), true);
  });
});
