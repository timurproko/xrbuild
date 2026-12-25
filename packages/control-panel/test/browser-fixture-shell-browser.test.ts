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

// The bug fixed with this test: on a loaded runner the Hands page was still its static shell (body[data-page-shell-pending],
// an empty #hands-app) while its modules loaded. navigate read the ready expression there, PROVIDER_CHOICES threw on the
// missing #hands-provider, and the nightly native lane's live session browser check failed before the page had drawn.
test('navigate reads a ready expression only once the page has revealed its static shell', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'fixture-shell' }), port = await freePort();
  await saveHandsState(REPO, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(REPO, workspace)).revision);
  const app = createServer({ repo: REPO, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [{ role: 'input', name: 'simulated', builtin: true, version: '1', description: 'existing Synthetic', path: null }], rejected: [], error: null });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  try {
    await withBrowser(async ({ navigate, evaluate, send, on }) => {
      // boot.tsx mounts the page's React content, so holding it keeps the page its static shell.
      let stop = () => {};
      const held = new Promise<string>(resolve => { stop = on<{ requestId: string }>('Fetch.requestPaused', ({ requestId }) => { stop(); resolve(requestId); }); });
      await send('Fetch.enable', { patterns: [{ urlPattern: '*/features/hands/boot.tsx*', requestStage: 'Request' }] });
      try {
        const ready = navigate(app.url + 'hands/', `${PROVIDER_CHOICES}.length > 1`);
        const requestId = await Promise.race([held, ready.then(() => assert.fail('navigate was ready before the page requested its boot module'))]);
        // A second spans about ten of navigate's readiness reads, which run every 100 ms.
        await Promise.race([sleep(1000), ready]);
        assert.deepEqual(await evaluate(`({ shell: document.body.hasAttribute('data-page-shell-pending'), content: document.querySelector('#hands-app').childElementCount, pending: !!document.querySelector('[data-page-pending]') })`),
          { shell: true, content: 0, pending: false }, 'the held page is the static shell, which has no [data-page-pending] element');
        await send('Fetch.continueRequest', { requestId });
        await ready;
        assert.equal(await evaluate(`document.body.hasAttribute('data-page-shell-pending')`), false);
      } finally {
        stop();
        await send('Fetch.disable');
      }
    });
  } finally { await app.close(); }
});
