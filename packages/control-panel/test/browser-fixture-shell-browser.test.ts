import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { PROVIDER_CHOICES } from './helpers/hands-provider.ts';

// The bug fixed with this test: on a loaded runner navigate read the Hands page's ready expression before the page had
// drawn, PROVIDER_CHOICES threw on the missing #hands-provider, and the nightly native lane's live session browser check
// failed at once. The page has no [data-page-pending] element while its head's theme.js loads (no body yet) nor while
// its boot module loads (a static shell under body[data-page-shell-pending]); the test holds each script in turn.
test('navigate reads a ready expression only once the page has a body and has revealed its static shell', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'fixture-shell' }), port = await freePort();
  await saveHandsState(REPO, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(REPO, workspace)).revision);
  const app = createServer({ repo: REPO, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [{ role: 'input', name: 'simulated', builtin: true, version: '1', description: 'existing Synthetic', path: null }], rejected: [], error: null });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  try {
    await withBrowser(async ({ navigate, evaluate, send, on }) => {
      // Chrome's preload scanner may request boot.tsx while theme.js still blocks the parser, so requests are told apart
      // by address, not by order.
      const paused = new Map<string, PromiseWithResolvers<string>>([['/design-system/theme.js', Promise.withResolvers()], ['/features/hands/boot.tsx', Promise.withResolvers()]]);
      const held = new Set<string>();
      const stop = on<{ requestId: string; request: { url: string } }>('Fetch.requestPaused', ({ requestId, request }) => {
        const file = new URL(request.url).pathname.replace(/^\/rev\/[^/]+/, '');
        // Only a script's first request is held; a later one (another frame's) goes on at once.
        if (held.has(file) || !paused.has(file)) { void send('Fetch.continueRequest', { requestId }); return; }
        held.add(file); paused.get(file)!.resolve(requestId);
      });
      await send('Fetch.enable', { patterns: [...paused.keys()].map(file => ({ urlPattern: `*${file}*`, requestStage: 'Request' })) });
      try {
        let holding = true;
        const ready = navigate(app.url + 'hands/', `${PROVIDER_CHOICES}.length > 1`);
        const early = ready.then(() => { if (holding) assert.fail('navigate was ready while a page script was held'); });
        // A second spans about ten of navigate's readiness reads, which run every 100 ms.
        const hold = async (file: string, state: string, expected: object, message: string) => {
          const requestId = await Promise.race([paused.get(file)!.promise, early]);
          await Promise.race([sleep(1000), early]);
          assert.deepEqual(await evaluate(state), expected, message);
          await send('Fetch.continueRequest', { requestId });
        };
        await hold('/design-system/theme.js', `({ body: !!document.body, pending: !!document.querySelector('[data-page-pending]') })`,
          { body: false, pending: false }, 'while the head script is held the parser has not reached the body');
        await hold('/features/hands/boot.tsx', `({ shell: document.body.hasAttribute('data-page-shell-pending'), content: document.querySelector('#hands-app').childElementCount, pending: !!document.querySelector('[data-page-pending]') })`,
          { shell: true, content: 0, pending: false }, 'while the boot module is held the page is its static shell');
        holding = false;
        await ready;
        assert.equal(await evaluate(`document.body.hasAttribute('data-page-shell-pending')`), false);
      } finally {
        stop();
        await send('Fetch.disable');
      }
    });
  } finally { await app.close(); }
});
