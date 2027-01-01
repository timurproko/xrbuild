import assert from 'node:assert/strict';
import { PRESS_REVIEW_UPDATE } from './helpers/update-review.ts';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { fixture, git } from './helpers/update-fixture.ts';

// OpenSpec (control-panel): Update pressed during a run is accepted and finishes by itself when the app stops.
test('Update pressed while an app runs shows Update waiting, then runs when Stop ends the app', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90_000 }, async t => {
  const f = await fixture(t), workspace = f.workspace.checkout;
  const project = path.join(workspace, 'projects/Apps/room-preview');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Room preview', kind: 'app', target: 'webxr', entry: 'dist', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Room preview</title><h1>Room preview</h1>');
  const before = f.workspace.head();
  const tip = await f.workspace.publish('shared.txt', 'Updated while the app runs\n');
  const server = createServer({ askOrigin: true, repo: f.core.checkout, workspace, port: await freePort() });
  const panel = server.panel;
  onTeardown(t, () => server.close());
  panel.updateDeps = { git: f.runner, outputsReady: async () => true };
  panel.restartActivities = () => ['Test holds the idle restart'];
  panel.launchBrowser = async (_url, _port, _placement, _fullscreen, options) => {
    const child = spawn(process.execPath, ['-e', 'process.stdin.resume()'], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
    await once(child, 'spawn');
    options?.started?.(child);
    return child;
  };
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  await panel.remoteUpdates.check();
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const request = window.fetch;
      window.fetch = async (url, init) => {
        const route = new URL(url, location.href).pathname;
        if (route === '/api/host') return Response.json({exists: true, outdated: false, componentsNeedRebuild: false, appsNeedRebuild: []});
        if (route === '/api/host/setup') return Response.json({canBuild: true});
        return request(url, init);
      };
    }` });
    const update = `document.querySelector('[data-status-item="update"]')`;
    const start = `document.querySelector('#run-dock button.ds-run-button')`;
    const working = `(() => { const l = document.querySelector('[data-status-working]'); return l && !l.hidden ? l.textContent.trim() : ''; })()`;
    const until = async (condition: string, label: string) => {
      assert.equal(await evaluate(`new Promise(resolve => {
        const end = performance.now() + 8000;
        const check = () => { if (${condition}) resolve(true); else if (performance.now() >= end) resolve(false); else requestAnimationFrame(check); };
        check();
      })`), true, label);
    };
    await navigate(server.url, `${update}?.checkVisibility() && !!document.querySelector('[data-id="room-preview"]')`);
    await evaluate(`document.querySelector('[data-id="room-preview"]').click()`);
    await until(`${start}?.disabled === false`, 'Start is available');
    await evaluate(`${start}.click()`);
    await until(`${start}?.getAttribute('aria-label') === 'Stop' && ${start}.disabled === false`, 'the app is running');

    const ended = once(panel.jobs, 'end', { signal: t.signal });
    // Update waiting arrives over the event stream, often before the press's own answer, so a dialog that opens and
    // closes around that answer is missed by a look at one moment. Every dialog the press opens is recorded instead.
    await evaluate(`(() => {
      window.updatePressDialogs = [];
      new MutationObserver(records => {
        for (const record of records) {
          // An added open attribute has no old value; the dialog may already be closed again when this runs.
          const opened = record.type === 'attributes' ? (record.oldValue === null ? [record.target] : [])
            : [...record.addedNodes].filter(node => node.nodeType === 1).flatMap(node => [node, ...node.querySelectorAll('dialog[open]')]).filter(node => node.hasAttribute('open'));
          // The Update dialog is known by its data attribute: its classes change with its size while it checks.
          for (const node of opened) if (node.localName === 'dialog') window.updatePressDialogs.push(node.hasAttribute('data-ds-rebuild-dialog') ? 'Update' : node.className);
        }
      }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'], attributeOldValue: true });
      ${update}.click();
    })()`);
    // The review comes first and closes itself when the person's Update is queued behind the running app.
    await evaluate(PRESS_REVIEW_UPDATE);
    await until(`${working} === 'Update waiting'`, 'the status bar says Update waits');
    const pressShown = `({ dialogs: window.updatePressDialogs.filter(name => name !== 'Update'), open: document.querySelectorAll('dialog[open]').length, notice: /could not start/i.test(document.body.textContent) })`;
    assert.deepEqual(await evaluate(pressShown), { dialogs: [], open: 0, notice: false }, 'no other dialog, none left open and no could-not-start notice');
    if (process.env.XRB_PROOF_DIR) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
      await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, 'update-waiting.png'), Buffer.from(data, 'base64'));
    }
    const fetchedTip = () => git(workspace, 'rev-parse', 'refs/remotes/origin/main');
    for (let tries = 0; tries < 50 && fetchedTip() !== tip; tries++) await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(fetchedTip(), tip, 'fetched while the app still runs');
    assert.equal(f.workspace.head(), before, 'nothing moved while the app runs');
    assert.deepEqual(await evaluate(pressShown), { dialogs: [], open: 0, notice: false }, 'still no dialog or notice while the app runs');

    await evaluate(`${start}.click()`);
    const [job] = await ended;
    assert.equal(job.kind, 'update');
    assert.equal(job.state, 'done', job.lines.join('\n'));
    assert.equal(f.workspace.head(), tip);
    await until(`${working} !== 'Update waiting'`, 'Update waiting clears once Update runs');
  });
});
