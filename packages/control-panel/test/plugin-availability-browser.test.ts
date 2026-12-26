import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { sleep, withBrowser } from './browser-fixture.ts';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 };
async function fixture(t: TestContext) {
  const workspace = await temporaryDirectory(t, { prefix: 'plugin-availability' });
  for (const id of ['sample-service', 'passive']) {
    const dir = path.join(workspace, 'plugins', id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', version: '1.0.0',
      title: id === 'passive' ? 'Passive plugin' : 'A service plugin with a deliberately long sidebar name',
      description: 'Description stays visible.', config: [{ key: 'name', label: 'Name', type: 'text', default: 'Saved' }] }));
  }
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  return server;
}

const script = `(() => {
  const real = window.fetch.bind(window);
  localStorage.setItem('panel.managedPlugin', 'sample-service');
  window.__pluginOps = 0;
  window.fetch = async (input, init) => {
    const url = new URL(String(input?.url ?? input), location.origin);
    if (url.pathname.startsWith('/api/plugins/manage/sample-service/') && init?.method && init.method !== 'GET') window.__pluginOps++;
    if (url.pathname !== '/api/plugins/manage') return real(input, init);
    const answer = await real(input, init);
    const inventory = await answer.json();
    const plugin = inventory.plugins.find(p => p.id === 'sample-service');
    plugin.availability = window.__availability ?? { state: 'ready' };
    return new Response(JSON.stringify(inventory), { status: answer.status, headers: { 'content-type': 'application/json' } });
  };
})()`;
const pluginRow = `document.querySelector('[data-plugin="sample-service"]')`;
const badge = `${pluginRow}?.querySelector('.published')`;
const field = `document.querySelector('#plugin-detail input[name="name"]')`;
const content = `document.querySelector('#plugin-detail [data-plugin-content]')`;
const unavailable = { state: 'unavailable', recovery: null, reason: 'Reconnecting.' };

async function waitFor(evaluate: (js: string) => Promise<any>, js: string) {
  for (let i = 0; i < 350; i++) { if (await evaluate(js)) return; await sleep(30); }
  assert.fail(js);
}

test('Plugins pauses immediately, then shows one sidebar badge and greys the same form until recovery', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: script });
    await navigate(`${server.url}plugins/?plugin=sample-service`, `!!${field}`);
    await evaluate(`${field}.value = 'Uncommitted text'; window.__beforeField = ${field}; window.__availability = ${JSON.stringify(unavailable)};`);
    await waitFor(evaluate, `${content}?.inert`);
    assert.deepEqual(await evaluate(`[${content}.dataset.pluginContent, !!${badge}, ${field}.value, ${field} === window.__beforeField]`), ['paused', false, 'Uncommitted text', true]);
    await evaluate(`${field}.focus(); ${field}.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))`);
    assert.deepEqual(await evaluate(`[document.activeElement === ${field}, window.__pluginOps]`), [false, 0]);
    await waitFor(evaluate, `!!${badge}`);
    assert.deepEqual(await evaluate(`[${badge}.textContent.trim(), ${badge}.firstElementChild.dataset.tooltip, ${content}.dataset.pluginContent, !!document.querySelector('[data-plugin="passive"] .published')]`), ['Unavailable', 'Reconnecting.', 'unavailable', false]);
    assert.equal(await evaluate(`(() => { const name = ${pluginRow}.querySelector('.name').getBoundingClientRect(); return name.right <= ${badge}.getBoundingClientRect().left; })()`), true);
    assert.match(await evaluate(`${pluginRow}.getAttribute('aria-label')`), /Unavailable\. Reconnecting\./);
    assert.equal(await evaluate(`!document.querySelector('.plugin-enable').disabled && /Description stays visible/.test(document.querySelector('#plugin-detail').textContent)`), true);
    assert.doesNotMatch(await evaluate(`document.querySelector('#plugin-detail').textContent`), /Reconnecting|Checking|Extension unavailable|Restart the panel to use this plugin/);
    await evaluate(`window.__availability = { state: 'unavailable', recovery: 'restart', reason: 'Restart the panel to use this plugin.' };`);
    await waitFor(evaluate, `${badge}?.firstElementChild.dataset.tooltip === 'Restart the panel to use this plugin.'`);
    await evaluate(`window.__availability = { state: 'ready' };`);
    await waitFor(evaluate, `!${badge} && !${content}.inert`);
    assert.deepEqual(await evaluate(`[${field}.value, ${field} === window.__beforeField, window.__pluginOps]`), ['Uncommitted text', true, 0]);
  });
});

test('When plugin content has never loaded, its cards contain only their titles', options, async t => {
  const server = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__availability = ${JSON.stringify(unavailable)};` + script });
    await navigate(`${server.url}plugins/?plugin=sample-service`, `!!${content} && ${content}.inert`);
    assert.deepEqual(await evaluate(`[${content}.innerText.trim().toLowerCase(), !!${field}, !!${badge}]`), ['settings', false, false]);
    await evaluate(`window.__availability = { state: 'ready' };`);
    await waitFor(evaluate, `!!${field} && !${content}.inert`);
    assert.equal(await evaluate(`!!${badge}`), false, 'short gap does not flash Unavailable');
  });
});
