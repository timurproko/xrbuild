import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error plain module of the development launcher
import { startPreparingPage } from '../../../tools/dev-panel/preparing.mjs';

const ui = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../ui');
const get = (port: number, pathname: string, headers: Record<string, string> = {}) => fetch(`http://127.0.0.1:${port}${pathname}`, { headers });

test('the preparing page answers every document path, its own assets and the progress, and nothing else', async t => {
  const page = await startPreparingPage({ port: 0, ui });
  t.after(() => page.close());
  for (const pathname of ['/', '/hands/', '/debug/index.html']) {
    const response = await get(page.port, pathname);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    assert.match(response.headers.get('content-security-policy') ?? '', /default-src 'self'; script-src 'self'/);
    assert.match(await response.text(), /xrb-loading-card[\s\S]*Preparing/);
  }
  assert.match(await (await get(page.port, '/design-system.css')).text(), /\.xrb-loading-card/);
  assert.equal((await get(page.port, '/preparing.js')).status, 200);
  assert.equal((await get(page.port, '/app.js')).status, 404);
  assert.equal((await get(page.port, '/api/ping')).status, 404);
  assert.equal((await fetch(`http://127.0.0.1:${page.port}/api/preparing`, { method: 'POST' })).status, 405);
  const shown = async () => (await (await get(page.port, '/api/preparing')).json() as { step: string }).step;
  assert.equal(await shown(), 'Getting the panel ready.');
  page.step('[dev-panel] Copying workspace to C:\\Users\\someone\\.dev\\snapshot.preparing-1 (Git and build caches excluded)…');
  assert.equal(await shown(), 'Copying your workspace.', 'one short sentence per stage; paths and details stay in the terminal');
  page.step('[dev-panel] WARNING: omitted dangling package-manager link: C:\\Users\\someone\\node_modules\\x');
  assert.equal(await shown(), 'Copying your workspace.', 'warnings stay in the terminal and keep the current stage');
  page.step('[dev-panel] Copying prepared runtime tracker-payload/rnd4-v2…');
  assert.equal(await shown(), 'Copying plugins.');
  page.step('[dev-panel] Snapshot ready: C:\\Users\\someone\\.dev\\snapshot. Settings are isolated; nothing syncs back.'); page.files(12);
  assert.deepEqual(await (await get(page.port, '/api/preparing')).json(), { preparing: true, step: 'Starting the panel.', files: 12, failed: null });
  page.step('[dev-panel] Reusing C:\\Users\\someone\\.dev\\snapshot; no asset copies. Development settings kept.');
  assert.equal(await shown(), 'Opening your workspace.');
});

test('closing the preparing page frees the port at once, also with a connection kept open', async () => {
  const page = await startPreparingPage({ port: 0, ui });
  const agent = new http.Agent({ keepAlive: true });
  await new Promise<void>((resolve, reject) => http.get({ host: '127.0.0.1', port: page.port, path: '/api/preparing', agent }, res => { res.resume(); res.on('end', resolve); }).on('error', reject));
  await page.close();
  const next = http.createServer((_req, res) => res.end('panel'));
  await new Promise<void>((resolve, reject) => { next.once('error', reject); next.listen(page.port, '127.0.0.1', resolve); });
  assert.equal(await (await get(page.port, '/')).text(), 'panel');
  agent.destroy(); await new Promise(resolve => next.close(resolve));
});

test('a failure stays up for a watching page until it was read, and no longer than the hold without one', async () => {
  const unwatched = await startPreparingPage({ port: 0, ui, failureHoldMs: 60_000 });
  const started = Date.now();
  await unwatched.fail('nobody is looking');
  assert.ok(Date.now() - started < 2000, 'no page polled, so nothing waits');

  const watched = await startPreparingPage({ port: 0, ui, failureHoldMs: 60_000 });
  await get(watched.port, '/api/preparing');
  let done = false;
  const failing = watched.fail('Snapshot is in use').then(() => { done = true; });
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(done, false, 'waits for the page to read the failure');
  const seen = await (await get(watched.port, '/api/preparing')).json() as { failed: string };
  assert.equal(seen.failed, 'Snapshot is in use');
  await failing;
  await assert.rejects(get(watched.port, '/api/preparing'));
});
