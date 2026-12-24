import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

// An isolated development snapshot can never Update (the panel refuses it), so it never offers Update: the panel's
// background check may still push "new commits" over the live events, and the status bar stays without Update. The same
// push on a normal panel shows Update, so the push does reach the page.
// Two Chrome starts, each with its own startup allowance: a normal panel, then the snapshot.
test('an isolated development snapshot never offers Update, even when a live event says core moved', { skip: !process.env.XRB_TEST_BROWSER, timeout: 2 * BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const moved = { available: true, core: { available: true, branch: 'main', checkedMs: Date.now() }, workspace: null };
  for (const devSnapshot of [false, true]) {
    const workspace = await temporaryDirectory(t, { prefix: 'dev-snapshot-update' }), port = await freePort();
    const panel = createServer({ repo: root, workspace, port, developerMode: true, devSnapshot });
    // No Git reads: the only "new commits" news is the push below.
    panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
    await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
    try {
      await withBrowser(async ({ send, navigate, evaluate }) => {
        await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.updateCalls = []; const realFetch = fetch; window.fetch = (input, options = {}) => {
          const route = new URL(input, location.href).pathname;
          if (route === '/api/update' && options.method === 'POST') { updateCalls.push(route); return Promise.resolve(Response.json({ error: 'Fixture: update not executed' }, { status: 409 })); }
          if (route === '/api/panel') return Promise.resolve(Response.json({ outdated: false }));
          if (route === '/api/host') return Promise.resolve(Response.json({ exists: true }));
          return realFetch(input, options); };` });
        const update = `document.querySelector('.xrb-status-bar [data-status-item="update"]')`;
        await navigate(panel.url, `!!${update}`, { loading: true });
        const offered = () => evaluate(`(() => { const b = ${update}; return !b.hidden && b.dataset.needed === 'true'; })()`) as Promise<boolean>;
        if (!devSnapshot) {
          // A normal panel: the push shows Update (pushed until the page's live events are connected).
          for (let n = 0; n < 100 && !(await offered()); n++) { panel.panel.hub.send('remote-update', moved); await sleep(100); }
          assert.equal(await offered(), true, 'a normal panel offers Update when core moved');
          return;
        }
        // The snapshot: its own answer says devSnapshot; pushes while and after the page loads never bring Update.
        await sleep(1000);
        for (let n = 0; n < 20; n++) {
          panel.panel.hub.send('remote-update', moved); await sleep(100);
          assert.equal(await offered(), false, `no Update in the snapshot (push ${n + 1})`);
        }
        assert.equal(await evaluate(`${update}.hidden`), true, 'the Update item is not shown at all');
        await evaluate(`${update}.click()`);
        await sleep(300);
        assert.deepEqual(await evaluate('updateCalls'), [], 'nothing leads to the refused Update');
      });
    } finally { await panel.close(); }
  }
});
