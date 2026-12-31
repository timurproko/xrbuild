import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 };

interface Seen { method: string; path: string; hidden: boolean; document: boolean; from: string }

// These tests guard that a section loaded out of sight holds its side effects until it is shown, and works normally then.
// The page Chrome loads out of sight sends `Sec-Purpose: prefetch;prerender` with every request it makes; a proxy in front
// of the panel records them. The panel accepts only its own Host and Origin, so the proxy presents them.
async function panelBehindProxy(t: Parameters<typeof temporaryDirectory>[0]) {
  const root = await temporaryDirectory(t, { prefix: 'section-prerender' }), workspace = path.join(root, 'workspace');
  await fs.mkdir(workspace);
  const port = await freePort();
  const app = createServer({ repo: REPO, workspace, port });
  await new Promise<void>(resolve => app.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => app.close());
  const seen: Seen[] = [], upstreams = new Set<http.ClientRequest>();
  const proxy = http.createServer((request, response) => {
    const headers = { ...request.headers, host: `127.0.0.1:${port}`, ...(request.headers.origin ? { origin: `http://127.0.0.1:${port}` } : {}) };
    const url = new URL(request.url ?? '/', 'http://proxy');
    seen.push({ method: request.method ?? 'GET', path: url.pathname, hidden: String(request.headers['sec-purpose'] ?? '').includes('prerender'), document: request.headers['sec-fetch-dest'] === 'document', from: new URL(String(request.headers.referer ?? 'http://none/'), 'http://proxy').pathname });
    const upstream = http.request({ host: '127.0.0.1', port, method: request.method, path: request.url, headers, agent: false }, reply => { response.writeHead(reply.statusCode ?? 502, reply.headers); reply.pipe(response); });
    upstreams.add(upstream); upstream.once('close', () => upstreams.delete(upstream));
    upstream.on('error', () => response.destroy());
    // A page that leaves mid-request (a prerender replaced by its activation) must not leave the panel a half-sent body
    // to wait on: the panel's close() never ends while such a connection stays open.
    response.once('close', () => upstream.destroy());
    request.pipe(upstream);
  });
  await new Promise<void>(resolve => proxy.listen(0, '127.0.0.1', () => resolve()));
  onTeardown(t, () => { proxy.closeAllConnections(); proxy.close(); for (const upstream of upstreams) upstream.destroy(); });
  return { seen, url: `http://127.0.0.1:${(proxy.address() as AddressInfo).port}/` };
}

const until = async (what: string, condition: () => boolean | Promise<boolean>, ms = 25000) => {
  for (const deadline = Date.now() + ms; Date.now() < deadline; await sleep(40)) { try { if (await condition()) return; } catch { /* The page in view is replaced meanwhile. */ } }
  assert.fail(`Did not reach: ${what}`);
};
const hiddenDocuments = (seen: Seen[]) => seen.filter(request => request.hidden && request.document).map(request => request.path);
const loaded = `!!document.xrbStatusBar && document.body.hasAttribute('data-panel-loaded')`;

test('the menu loads the other sections out of sight; a hidden Hands page starts no session, stream, poll or write; the shown page works', options, async t => {
  const { seen, url } = await panelBehindProxy(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(url, loaded);
    await evaluate(`document.querySelector('#panel-menu-button').click()`);
    await until('the sections loaded out of sight', () => ['/hands/', '/calibration/', '/debug/'].every(page => hiddenDocuments(seen).includes(page)));
    const rule = JSON.parse(await evaluate(`document.querySelector('script[data-section-prerender]').textContent`));
    const asked = rule.prerender[0].urls.map((href: string) => new URL(href).pathname);
    assert.ok(asked.length <= 4, 'within the limit');
    assert.ok(asked.includes('/hands/') && !asked.includes('/'), 'the other sections, never the page in view');

    // The hidden Hands page reads and draws; give its startup and a poll interval or two time to show what it does alone.
    await until('the hidden Hands page read its state', () => seen.some(request => request.hidden && request.path === '/api/hands'));
    await sleep(2500);
    const reads = () => seen.filter(request => request.hidden && request.path === '/api/hands').length;
    const before = reads();
    await sleep(2500);
    const hidden = seen.filter(request => request.hidden);
    assert.equal(reads(), before, 'no repeating /api/hands poll while hidden');
    assert.deepEqual(hidden.filter(request => !['GET', 'HEAD'].includes(request.method)), [], 'no write while hidden');
    assert.deepEqual(hidden.filter(request => request.path === '/api/events' || request.path.startsWith('/api/hands/session')), [], 'no event stream and no Hands session request while hidden');

    const mark = seen.length;
    await evaluate(`document.querySelector('[data-navigation="hands"]').click()`);
    await until('the hidden Hands page shown', async () => await evaluate(`location.pathname === '/hands/' && performance.getEntriesByType('navigation')[0].activationStart > 0`));
    assert.equal(await evaluate(`!document.body.hasAttribute('data-page-shell-pending') && (document.querySelector('[data-page-loading]')?.hidden ?? true)`), true, 'the page shows drawn, with no Loading card');
    // Shown, it works as an ordinary page: it opens its stream, asks the session routes and reads again.
    await until('the shown page woke up', () => {
      const later = seen.slice(mark).filter(request => !request.hidden);
      return later.some(request => request.path === '/api/events') && later.some(request => request.path === '/api/hands/session/bootstrap' && request.method === 'POST')
        && later.filter(request => request.path === '/api/hands').length >= 2;
    });
  }, { tab: true });
});

test('from Hands, a hidden Apps page holds its stream and writes until shown, and then shows without a Loading card', options, async t => {
  const { seen, url } = await panelBehindProxy(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/hands/', url).href, `!!document.body && !document.body.hasAttribute('data-page-shell-pending') && !!document.xrbStatusBar`);
    await evaluate(`document.querySelector('#hands-menu-button').click()`);
    await until('Apps loaded out of sight', () => hiddenDocuments(seen).includes('/'));
    await until('the hidden Apps page finished its startup reads', () => seen.some(request => request.hidden && request.from === '/' && request.path === '/api/host'));
    await sleep(2500);
    const hidden = seen.filter(request => request.hidden);
    assert.deepEqual(hidden.filter(request => !['GET', 'HEAD'].includes(request.method)), [], 'no write while hidden');
    assert.deepEqual(hidden.filter(request => request.path === '/api/events'), [], 'no event stream while hidden');
    assert.equal(hiddenDocuments(seen).filter(page => page === '/').length, 1, 'the Hands page posts its session status every second, which does not load Apps again');
    // A line sent while Apps waits hidden is a quiet write: Apps is not loaded again, so the shown page must read it itself.
    await evaluate(`fetch('/api/activity', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'hands', level: 'info', text: 'sent while hidden 7731' }) })`);
    const mark = seen.length;
    await evaluate(`document.querySelector('[data-navigation="projects"]').click()`);
    await until('the hidden Apps page shown', async () => await evaluate(`location.pathname === '/' && performance.getEntriesByType('navigation')[0].activationStart > 0`));
    assert.equal(await evaluate(`!document.body.hasAttribute('data-page-shell-pending') && (document.querySelector('[data-page-loading]')?.hidden ?? true)`), true, 'the page shows drawn, with no Loading card');
    await until('the shown page opened its stream', () => seen.slice(mark).some(request => !request.hidden && request.path === '/api/events'));
    await until('the shown page lists the line sent while it was hidden', async () => await evaluate(`document.querySelector('#activity-log').textContent.includes('sent while hidden 7731')`));
    assert.equal(await evaluate(`document.querySelector('#activity-log').textContent.split('sent while hidden 7731').length - 1`), 1, 'listed once');
  }, { tab: true });
});

test('a write in the page in view loads the sections again, so the next click shows what it changed', options, async t => {
  const { seen, url } = await panelBehindProxy(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(url, loaded);
    await evaluate(`document.querySelector('#panel-menu-button').click()`);
    const handsDocuments = () => hiddenDocuments(seen).filter(page => page === '/hands/').length;
    await until('the first load', () => handsDocuments() === 1);
    await sleep(1500);
    // Selecting the Hands preset that is already selected: a real write that leaves the workspace as it was.
    await evaluate(`fetch('/api/hands/presets', { cache: 'no-store' }).then(r => r.json()).then(list => fetch('/api/hands/presets/selected', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: list.selected, revision: list.revision }) }))`);
    await until('the sections loaded again after the write', () => handsDocuments() === 2);
  }, { tab: true });
});

test('where the browser cannot prerender, no rule is added and a section click is an ordinary load', options, async t => {
  const { seen, url } = await panelBehindProxy(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(url, loaded);
    await evaluate(`HTMLScriptElement.supports = () => false`);
    await evaluate(`document.querySelector('#panel-menu-button').click()`);
    await sleep(2000);
    assert.equal(await evaluate(`!!document.querySelector('script[data-section-prerender]')`), false);
    assert.deepEqual(hiddenDocuments(seen), [], 'nothing loaded out of sight');
    await evaluate(`document.querySelector('[data-navigation="hands"]').click()`);
    await until('the Hands page', async () => await evaluate(`location.pathname === '/hands/' && !document.body.hasAttribute('data-page-shell-pending')`));
    assert.equal(await evaluate(`performance.getEntriesByType('navigation')[0].activationStart`), 0);
  });
});
