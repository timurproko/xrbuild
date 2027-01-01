import assert from 'node:assert/strict';
import path from 'node:path';
import { PRESS_REVIEW_UPDATE } from './helpers/update-review.ts';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// OpenSpec (control-panel): Passive remote updates share maintenance indicators.
test('every page offers Update for new remote commits and sends one Update request when clicked', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'remote-ui' });
  const port = await freePort();
  const panel = createServer({ repo: root, workspace, port, developerMode: true });
  onTeardown(t, () => panel.close());
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  await withBrowser(async ({ send, navigate, evaluate }) => {
    // Rebuild takes priority over Update. A fresh host keeps this journey independent of local build outputs.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const realFetch = window.fetch;
      window.updateCalls = [];
      let observedRequest;
      window.updateRequested = new Promise(resolve => { observedRequest = resolve; });
      window.fetch = (input, options) => {
        const route = new URL(input instanceof Request ? input.url : input, location.href).pathname;
        const method = options?.method ?? (input instanceof Request ? input.method : 'GET');
        if (route === '/api/host') return Promise.resolve(Response.json({ exists: true, outdated: false, componentsNeedRebuild: false, appsNeedRebuild: [] }));
        if (route === '/api/update/available') return Promise.resolve(Response.json({ available: true, core: { available: true, branch: 'main', checkedMs: Date.now() } }));
        if (route === '/api/host/setup') return Promise.resolve(Response.json({ canBuild: true }));
        if (route === '/api/update/incoming') return Promise.resolve(Response.json({ ready: true, checkedMs: Date.now(), repositories: [{ role: 'core', roles: ['core', 'workspace'], state: 'ok', error: null, defaultBranch: 'main',
          tip: 'a'.repeat(40), unfinished: false, changes: [{ sha: 'a'.repeat(40), name: 'Fix the panel header', body: '', at: new Date().toISOString(), pull: 12 }] }] }));
        if (route === '/api/update' && method === 'POST') {
          window.updateCalls.push(method + ' ' + route);
          observedRequest();
          return Promise.resolve(Response.json({ error: 'Fixture: update not executed' }, { status: 409 }));
        }
        return realFetch(input, options);
      };
    }` });
    const update = `document.querySelector('.ds-status-bar [data-status-item="update"]')`;
    for (const route of ['', 'plugins/', 'settings/', 'hands/', 'calibration/', 'design']) {
      const page = route || 'Apps';
      // Update's tooltip is its dialog's header, once the list that dialog opens with is read.
      await navigate(panel.url + route, `${update}?.dataset.needed === 'true' && ${update}.checkVisibility() && ${update}.getAttribute('aria-disabled') === 'false' && ${update}.dataset.tooltip !== 'Checking for updates'`, { loading: true });
      const actual = await evaluate(`(() => { const c = ${update}; return { text: c.textContent, tag: c.tagName, reason: c.dataset.tooltip, order: [...c.parentElement.querySelectorAll('[data-status-item]')].map(item => item.dataset.statusItem) }; })()`);
      assert.deepEqual(actual, { text: 'Update', tag: 'BUTTON', reason: '1 new change', order: ['update'] }, page);
      assert.equal(await evaluate(`!!document.querySelector('[data-maintenance], #panel-update, #panel-update-dot, [role=menu] [data-navigation="update"]')`), false, `${page}: no header or menu Update`);
      assert.deepEqual(await evaluate('window.updateCalls'), [], `${page}: Update does not start on load`);
      await evaluate(`${update}.click()`);
      await evaluate(PRESS_REVIEW_UPDATE);
      await evaluate(`new Promise(resolve => {
        const deadline = setTimeout(resolve, 3000);
        window.updateRequested.then(() => { clearTimeout(deadline); resolve(); });
      })`);
      const requests = await evaluate('window.updateCalls');
      assert.deepEqual(requests, ['POST /api/update'], `${page}: clicking Update requests one update`);
      await evaluate(`document.querySelector('[data-ds-rebuild-dialog]')?.close()`);
      await evaluate(`import('/features/shell/navigation.js').then(({ renderRemoteUpdate }) => renderRemoteUpdate(document.querySelector('#panel-menu') || document.querySelector('[role=menu]'), { available: true, workspace: { available: true, branch: 'release', checkedMs: Date.now() } }))`);
      assert.equal(await evaluate(`new Promise(resolve => { const started = Date.now(), look = () => ${update}.dataset.tooltip !== 'Checking for updates' || Date.now() - started > 3000 ? resolve(${update}.dataset.tooltip) : setTimeout(look, 50); look(); })`), '1 new change', page);
      await evaluate(`import('/features/shell/navigation.js').then(({ renderRemoteUpdate }) => renderRemoteUpdate(document.querySelector('#panel-menu') || document.querySelector('[role=menu]'), { available: false }))`);
      assert.equal(await evaluate(`${update}.hidden`), true, `${page}: no notice hides Update`);
    }
    assert.equal(panel.panel.jobs.list().length, 0, 'browser fixtures never run Update');
  });
});
