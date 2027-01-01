import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { test } from 'node:test';
import { browserArguments, browserStartupBudget, waitForBrowserPort, BROWSER_STARTUP_MS, BROWSER_STDERR_BYTES } from './browser-launch.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const alive = () => ({ exitCode: null, signalCode: null });
const ready = '4567\n/devtools/browser/fixture-owned\n';
function clock() {
  let value = 0;
  return { now: () => value, wait: async (ms: number) => { value += ms; }, elapsed: () => value };
}

test('isolated browser arguments retain process ownership on elevated Windows runners', () => {
  const args = browserArguments('C:/test owner/profile');
  assert.ok(args.includes('--do-not-de-elevate'));
  assert.ok(args.includes('--remote-debugging-port=0'));
  assert.equal(args.filter(arg => arg.startsWith('--user-data-dir=')).length, 1);
  assert.ok(args.includes('--user-data-dir=C:/test owner/profile'));
});

// Bug: on hosted Windows Server 2025 runners Chrome's random local port for a loopback connect sometimes fails with
// net::ERR_NO_BUFFER_SPACE, and the panel page never finishes loading its modules.
test('test Chrome lets Windows choose its local TCP ports, with no later switch turning that back on', () => {
  const args = browserArguments('C:/profile', { initialUrl: 'http://127.0.0.1:4000/', logToStderr: true, deviceScaleFactor: 2 });
  const disabled = args.filter(arg => arg.startsWith('--disable-features='));
  assert.equal(disabled.length, 1);
  assert.ok(disabled[0].slice('--disable-features='.length).split(',').includes('TcpPortRandomizationWin'));
});

test('cold browser readiness can arrive after the previous thirty-second cutoff', async () => {
  const time = clock(); let reads = 0;
  const port = await waitForBrowserPort({ ...time, state: alive, stderr: () => '', readPort: async () => {
    reads++; if (time.elapsed() < 35000) throw Object.assign(new Error('not ready'), { code: 'ENOENT' });
    return ready;
  } });
  assert.equal(port, '4567'); assert.equal(time.elapsed(), 35000); assert.equal(reads, 351);
});

test('empty, partial and malformed endpoint files never count as a started browser', async () => {
  const time = clock(), files = ['', '4567\n', '0\n/devtools/browser/id', '65536\n/devtools/browser/id', '4567\nhttp://foreign.invalid/id', ready];
  let reads = 0;
  const port = await waitForBrowserPort({ ...time, state: alive, stderr: () => '', readPort: async () => files[reads++] });
  assert.equal(port, '4567'); assert.equal(reads, files.length); assert.equal(time.elapsed(), 500);
});

test('browser startup has one finite deadline, even when endpoint publication keeps changing', async () => {
  const time = clock(); let reads = 0;
  await assert.rejects(waitForBrowserPort({ ...time, state: alive, stderr: () => '', readPort: async () => `${1000 + reads++}\n` }), /not ready within 60000 ms.*incomplete or invalid/);
  assert.equal(time.elapsed(), BROWSER_STARTUP_MS);
});

test('early browser exit is reported immediately with bounded stderr instead of a generic timeout', async () => {
  const time = clock(); let reads = 0;
  await assert.rejects(waitForBrowserPort({ ...time, state: () => ({ exitCode: 17, signalCode: null }),
    stderr: () => 'discarded-prefix'.repeat(10000) + '\nfatal startup detail', readPort: async () => { reads++; return ready; },
  }), (error: Error) => {
    assert.match(error.message, /exited before readiness \(code 17/);
    assert.match(error.message, /fatal startup detail/);
    assert.ok(Buffer.byteLength(error.message) <= BROWSER_STDERR_BYTES + 300);
    return true;
  });
  assert.equal(reads, 0); assert.equal(time.elapsed(), 0);
});

test('an exit while the endpoint is read cannot turn a stale file into readiness', async () => {
  const time = clock(); let exited = false;
  await assert.rejects(waitForBrowserPort({ ...time, stderr: () => 'exited during publication',
    state: () => ({ exitCode: exited ? 23 : null, signalCode: null }),
    readPort: async () => { exited = true; return ready; },
  }), /code 23.*\n.*exited during publication/s);
  assert.equal(time.elapsed(), 0);
});

test('an endpoint arriving after the absolute startup deadline is not admitted', async () => {
  const time = clock();
  await assert.rejects(waitForBrowserPort({ ...time, state: alive, stderr: () => '',
    readPort: async () => { await time.wait(BROWSER_STARTUP_MS + 1); return ready; },
  }), /not ready within 60000 ms/);
});

test('port, slow target creation and connection share one absolute startup deadline', async () => {
  const time = clock(), budget = browserStartupBudget(time);
  await time.wait(2000); // Process spawn/setup already spends part of the allowance.
  const port = await waitForBrowserPort({ ...time, deadlineMs: budget.deadlineMs, state: alive, stderr: () => '', readPort: async () => {
    if (time.elapsed() < 35000) throw Object.assign(new Error('cold browser'), { code: 'ENOENT' });
    return ready;
  } });
  assert.equal(port, '4567'); assert.equal(budget.remaining('target creation'), 25000);
  await time.wait(8000); // A healthy cold target need not finish within the old five-second fetch cap.
  assert.equal(budget.remaining('debugging connection'), 17000);
  await time.wait(2000); assert.equal(budget.remaining('Page.enable'), 15000);
  await time.wait(15000);
  assert.throws(() => budget.remaining('Page.enable'), /Page.enable exceeded the shared 60000 ms deadline/);
  assert.equal(time.elapsed(), BROWSER_STARTUP_MS);
});

test('port polling cannot restart the startup allowance after slow process setup', async () => {
  const time = clock(), budget = browserStartupBudget(time);
  await time.wait(BROWSER_STARTUP_MS - 1000);
  await assert.rejects(waitForBrowserPort({ ...time, deadlineMs: budget.deadlineMs, state: alive, stderr: () => '', readPort: async () => '' }), /not ready within 60000 ms/);
  assert.equal(time.elapsed(), BROWSER_STARTUP_MS);
});

test('spawn errors and signals fail promptly without restarting or accepting stale port files', async () => {
  for (const state of [
    { error: new Error('fixture executable missing'), exitCode: null, signalCode: null },
    { exitCode: null, signalCode: 'SIGTERM' },
  ]) {
    const time = clock();
    await assert.rejects(waitForBrowserPort({ ...time, state: () => state, stderr: () => '', readPort: async () => { assert.fail('dead browser port must not be read'); } }), /fixture executable missing|signal SIGTERM/);
    assert.equal(time.elapsed(), 0);
  }
});

// Hosted Windows runners stalled the first test navigation of a fresh profile past its 10 s command limit while Chrome
// finished one-time network setup; the launch tab's first page now pays that inside the startup deadline.
test('a fixture browser has already loaded a loopback page when the test starts', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  await withBrowser(async browser => {
    const { targetInfos } = await browser.send('Target.getTargets') as { targetInfos: { type: string; url: string }[] };
    const pages = targetInfos.filter(target => target.type === 'page');
    assert.ok(pages.some(target => /^http:\/\/127\.0\.0\.1:\d+\/$/.test(target.url)), JSON.stringify(pages));
  });
});

// Browser tests count requests from Resource Timing (the Debug overlay writes, plugin discovery polls, portable-run reads).
// Chrome keeps 250 entries by default and drops later ones, and on slow CI runners a counted request came past that.
test('a fixture page keeps every Resource Timing entry past Chrome\'s 250-entry default', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  const server = http.createServer((request, response) => response.end(request.url === '/' ? '<!doctype html><title>Requests</title>' : 'ok'));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`http://127.0.0.1:${(server.address() as { port: number }).port}/`, `document.title === 'Requests'`);
      await evaluate(`Promise.all(Array.from({ length: 300 }, (_, i) => fetch('/request/' + i).then(response => response.text())))`);
      // Chrome adds an entry when its network stack reports the load finished, which can come after the body has resolved.
      const counted = `performance.getEntriesByType('resource').filter(entry => new URL(entry.name).pathname.startsWith('/request/')).length`;
      for (const deadline = Date.now() + 5000; await evaluate(counted) < 300 && Date.now() < deadline;) await sleep(50);
      assert.equal(await evaluate(counted), 300);
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

// Bug: a panel page's Google Fonts stylesheet that hung held the page's load event, which the page waits for before it
// shows its content, and navigate failed with 'Page not ready'. The hung host is a local server that never answers,
// named fonts.localhost: Chrome finds that name on this machine without DNS, so only the fixture's own rule stops it.
test('a fixture page fails a request to an outside host at once, so a host that never answers cannot hold its load', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  let reached = 0, page = '';
  const silent = http.createServer(() => undefined).on('connection', () => { reached++; });
  const server = http.createServer((request, response) => {
    if (request.url === '/local.js') { response.writeHead(200, { 'content-type': 'text/javascript' }); response.end('window.localServed = true'); return; }
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(page);
  });
  await Promise.all([silent, server].map(each => new Promise<void>(resolve => each.listen(0, '127.0.0.1', resolve))));
  // Written once while both servers listen: Chrome's favicon request can reach the page server after the silent server
  // has closed, when its address is null.
  const [silentPort, serverPort] = [silent, server].map(each => (each.address() as { port: number }).port);
  page = `<!doctype html><title>Outside</title><link rel="stylesheet" href="http://fonts.localhost:${silentPort}/css2" onerror="window.outsideFailed = true"><script src="http://localhost:${serverPort}/local.js"></script>`;
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`http://127.0.0.1:${serverPort}/`, `document.readyState === 'complete'`);
      assert.equal(await evaluate('window.localServed'), true, 'a test server reached as localhost answers');
      assert.equal(await evaluate('window.outsideFailed'), true, 'the outside stylesheet failed');
      assert.equal(reached, 0, 'the outside request never left Chrome');
    });
  } finally {
    silent.closeAllConnections();
    await Promise.all([silent, server].map(each => new Promise(resolve => each.close(resolve))));
  }
});

// Test Chrome blocks the outside host the panel pages load their web fonts from, and layout checks measure text in those
// fonts: with the system font in their place two of them failed. The fixture serves the vendored fonts instead.
test('a fixture page draws every font face the panel pages link, with no outside host', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  const href = /data-ds-fonts href="([^"]+)"/.exec(await readFile(new URL('../ui/pages/index.html', import.meta.url), 'utf8'))?.[1];
  assert.ok(href, 'the Apps page links its web fonts');
  const faces = new URL(href).searchParams.getAll('family').flatMap(family => {
    const [name, axes] = family.split(':wght@');
    return axes.split(';').map(weight => `${weight} 16px "${name}"`);
  });
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(`<!doctype html><title>Fonts</title><link rel="stylesheet" href="${href}">`);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`http://127.0.0.1:${(server.address() as { port: number }).port}/`, `document.readyState === 'complete'`);
      const loaded = await evaluate(`Promise.all(${JSON.stringify(faces)}.map(face => document.fonts.load(face).then(found => found.filter(f => f.status === 'loaded').length)))`);
      assert.deepEqual(Object.fromEntries(faces.map((face, i) => [face, loaded[i]])), Object.fromEntries(faces.map(face => [face, 1])));
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

// Source: a Debug page that had drawn and settled failed 'Page not ready' on a hosted runner while it waited for the
// test's question, and the failure named only the address. It now names what the page still waited for: here the page's
// own content, then the test's ready condition.
test('a page that is not ready in time names what it still waits for', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(request.url === '/pending' ? '<!doctype html><title>Pending</title><main id="workspace" data-page-pending></main>' : '<!doctype html><title>Drawn</title><main id="workspace"></main>');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    await withBrowser(async ({ navigate }) => {
      await assert.rejects(navigate(`${origin}/pending`, 'true'), { message: `Page not ready: ${origin}/pending\nStill waiting for main#workspace[data-page-pending]` });
      await assert.rejects(navigate(`${origin}/drawn`, `document.title === 'Asked'`), { message: `Page not ready: ${origin}/drawn\nStill waiting for the ready condition: document.title === 'Asked'` });
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
