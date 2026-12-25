import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error plain module of the development launcher
import { LOG_LINES, failureReason, startPreparingPage } from '@xr-build/dev-panel/preparing';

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
    // The card itself is the shared preparation card, mounted by the page script.
    assert.match(await response.text(), /<script type="module" src="\/preparing.js">/);
  }
  assert.match(await (await get(page.port, '/design-system/design-system.css')).text(), /\.xrb-loading-card/);
  assert.equal((await get(page.port, '/preparing.js')).status, 200);
  assert.equal((await get(page.port, '/design-system/enhancers/job-log.js')).status, 200, 'the shared card\'s Copy log module');
  assert.equal((await get(page.port, '/pages/app.js')).status, 404);
  assert.equal((await get(page.port, '/api/ping')).status, 404);
  const refused = await fetch(`http://127.0.0.1:${page.port}/api/restart`, { method: 'POST' });
  assert.equal(refused.status, 503);
  assert.deepEqual(await refused.json(), { error: 'The panel is still being prepared', preparing: true }, 'a change during preparation is a preparing answer, not a failure');
  const shown = async () => (await (await get(page.port, '/api/preparing')).json() as { step: string }).step;
  // The quick check is part of step 1 of 4, not a step of its own a person never sees.
  assert.deepEqual(await (await get(page.port, '/api/preparing')).json(), { preparing: true, at: 1, total: 4, step: 'Checking workspace.', files: 0, failed: null });
  page.phase(1);
  assert.equal(await shown(), 'Copying workspace.', 'one named step; paths and details stay in the terminal');
  page.step('[dev-panel] WARNING: omitted dangling package-manager link');
  assert.equal(await shown(), 'Copying workspace.', 'warnings do not invent or advance a stage');
  page.phase(2);
  assert.equal(await shown(), 'Copying prepared runtimes.');
  page.phase(1, 'Checking workspace.');
  assert.equal(await shown(), 'Checking workspace.', 'a reusing start names its first step for what it does');
  page.phase(3); page.step('Rebuild: compile the host and selected plugins…');
  assert.equal(await shown(), 'Compile the host and selected plugins.');
  page.phase(4); page.files(12);
  assert.deepEqual(await (await get(page.port, '/api/preparing')).json(), { preparing: true, at: 4, total: 4, step: 'Starting panel.', files: 12, failed: null });
  for (const asset of ['/design-system/enhancers/preparation-progress.js', '/design-system/design-system.js', '/design-system/enhancers/range-control.js']) assert.equal((await get(page.port, asset)).status, 200);
  assert.throws(() => page.phase(5), /Invalid preparation phase/);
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

test('a failed preparation names its real error instead of the generic exit line', () => {
  const cmake = ['-- Detecting CXX compile features - done', 'CMake Error at CMakeLists.txt:12 (message):', '  CEF not found in', '  C:/checkout/third_party/cef -',
    '  run `pnpm fetch-deps` at the repo root', '-- Configuring incomplete, errors occurred!', 'host configure: 3.5 s', 'host: 3.8 s', 'Command exited with 1', 'Command exited with 1'];
  assert.equal(failureReason(cmake), 'CMake Error at CMakeLists.txt:12 (message): CEF not found in C:/checkout/third_party/cef - run `pnpm fetch-deps` at the repo root');
  assert.equal(failureReason(['Copying…', 'Native dependency state is blocked']), 'Native dependency state is blocked', 'a plain last reason stays as it is');
  assert.equal(failureReason(['compiling', 'Command exited with 2']), 'compiling', 'without an error line, the last meaningful line');
  assert.equal(failureReason([], 'Workspace runtime preparation failed (1)'), 'Workspace runtime preparation failed (1)');
  assert.ok(failureReason([`error: ${'x'.repeat(600)}`]).length <= 400, 'long reasons are cut for the card');
});

test('the preparation output reaches the page only with a failure, bounded to its latest lines', async t => {
  const page = await startPreparingPage({ port: 0, ui, failureHoldMs: 5000 });
  t.after(() => page.close());
  for (let i = 0; i < LOG_LINES + 5; i++) page.step(`line ${i}`);
  const progress = await (await get(page.port, '/api/preparing')).json() as Record<string, unknown>;
  assert.equal('log' in progress, false, 'progress polls carry no output');
  const failing = page.fail('CEF not found');
  const failed = await (await get(page.port, '/api/preparing')).json() as { failed: string; log: string };
  await failing;
  const lines = failed.log.split('\n');
  assert.equal(failed.failed, 'CEF not found');
  assert.equal(lines.length, LOG_LINES); assert.equal(lines[0], 'line 5'); assert.equal(lines.at(-1), `line ${LOG_LINES + 4}`);
});
