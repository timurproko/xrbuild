import assert from 'node:assert/strict';
import { PRESS_REVIEW_UPDATE } from './helpers/update-review.ts';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { remoteGit } from '../src/remote-updates.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { fixture, git } from './helpers/update-fixture.ts';

// OpenSpec (control-panel): Start immediately after successful Update must not restore the old offer.
test('Start does not bring back the applied Update offer when discovery is offline', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90_000 }, async t => {
  const f = await fixture(t), workspace = f.workspace.checkout;
  const project = path.join(workspace, 'projects/Apps/room-preview');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Room preview', kind: 'app', target: 'webxr', entry: 'dist', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Room preview</title><h1>Room preview</h1>');
  const applied = await f.workspace.publish('shared.txt', 'Updated room preview defaults\n');
  const server = createServer({ askOrigin: true, repo: f.core.checkout, workspace, port: await freePort() });
  const panel = server.panel;
  const releasePreview = Promise.withResolvers<void>();
  onTeardown(t, async () => { releasePreview.resolve(); await server.close(); });
  let offline = false, previewUrl = '';
  panel.remoteUpdates.git = (args, cwd, signal) => offline && args[0] === 'ls-remote' ? Promise.resolve({ code: 128, output: '' }) : remoteGit(args, cwd, signal);
  panel.updateDeps = { git: f.runner, outputsReady: async () => true };
  // Hold automatic restart to exercise the admitted Start path before restart, without a timing race.
  panel.restartActivities = () => ['Test holds the idle restart'];
  panel.launchBrowser = async (url, _port, _placement, _fullscreen, options) => {
    previewUrl = url;
    await releasePreview.promise;
    const child = spawn(process.execPath, ['-e', 'process.stdin.resume()'], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
    await once(child, 'spawn');
    options?.started?.(child);
    return child;
  };
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  await panel.remoteUpdates.check();
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const request = window.fetch;
      window.fetch = async (url, init) => {
        const route = new URL(url, location.href).pathname;
        if (route === '/api/host') return Response.json({exists: true, outdated: false, componentsNeedRebuild: false, appsNeedRebuild: []});
        if (route === '/api/host/setup') return Response.json({canBuild: true});
        const response = await request(url, init);
        if (route === '/api/update/available' && window.holdOffer) {
          window.holdOffer = false;
          await new Promise(resolve => { window.releaseOffer = resolve; });
        }
        return response;
      };
    }` });
    const update = `document.querySelector('[data-status-item="update"]')`;
    const start = `document.querySelector('#run-dock button.ds-run-button')`;
    const until = async (condition: string, label: string) => {
      assert.equal(await evaluate(`new Promise(resolve => {
        const end = performance.now() + 5000;
        const check = () => { if (${condition}) resolve(true); else if (performance.now() >= end) resolve(false); else requestAnimationFrame(check); };
        check();
      })`), true, label);
    };
    await navigate(server.url, `${update}?.checkVisibility() && !!document.querySelector('[data-id="room-preview"]')`);
    await evaluate(`document.querySelector('[data-id="room-preview"]').click()`);
    await until(`${start}?.disabled === false`, 'Start is available before updating');
    assert.equal((await (await fetch(new URL('/api/update/available', server.url))).json()).workspace.tip, applied);
    await evaluate('window.holdOffer = true; window.oldOfferSettled = false; void document.xrbStatusBar.refresh().then(() => { window.oldOfferSettled = true; });');
    await until('!!window.releaseOffer', 'an availability response from before Update is in flight');
    offline = true;
    const [[job]] = await Promise.all([
      once(panel.jobs, 'end', { signal: t.signal }),
      evaluate(`${update}.click()`).then(() => evaluate(PRESS_REVIEW_UPDATE)),
    ]);
    assert.equal(job.kind, 'update');
    assert.equal(job.state, 'done', job.lines.join('\n'));
    assert.equal(f.workspace.head(), applied);
    await until(`document.xrbConsole.jobs.get(${job.id})?.state === 'done' && !document.querySelector('[data-ds-rebuild-dialog][open]') && ${start}?.disabled === false`, 'Update finishes in the page and Start is available');
    await evaluate(`{
      const button = ${update};
      const recordOffer = () => { window.sawAppliedOffer ||= button.checkVisibility(); };
      window.sawAppliedOffer = false;
      window.watchAppliedOffer = new MutationObserver(recordOffer);
      window.watchAppliedOffer.observe(button, { attributes: true, attributeFilter: ['hidden'] });
      recordOffer();
      ${start}.click();
      window.releaseOffer();
    }`);
    await until(`window.oldOfferSettled && document.querySelector('#run-state .ds-run-status-text')?.textContent === 'Launching'`, 'the Run header shows Launching after the delayed offer read settles');
    if (process.env.XRB_PROOF_DIR) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
      await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, 'start-after-update.png'), Buffer.from(data, 'base64'));
    }
    assert.equal(await evaluate(`${update}.checkVisibility()`), false, 'the earlier Update offer stays hidden during Start');
    releasePreview.resolve();
    await until(`${start}?.getAttribute('aria-label') === 'Stop' && ${start}.disabled === false`, 'the app is running');
    assert.equal(new URL(previewUrl).pathname, '/preview/room-preview/');
    assert.match(await (await fetch(previewUrl)).text(), /<h1>Room preview<\/h1>/);
    await evaluate(`${start}.click()`);
    await until(`${start}?.getAttribute('aria-label') === 'Start' && ${start}.disabled === false`, 'Stop returns the app to idle');
    assert.equal(await evaluate('window.watchAppliedOffer.disconnect(); window.sawAppliedOffer'), false, 'the applied offer never became visible from Start through Stop');
    const next = await f.workspace.publish('other.txt', 'New room preview defaults\n');
    offline = false;
    await panel.remoteUpdates.check(true);
    await until(`${update}.checkVisibility()`, 'Update reappears for a genuinely new commit');
    assert.equal((await (await fetch(new URL('/api/update/available', server.url))).json()).workspace.tip, next);
    assert.equal(git(workspace, 'rev-parse', 'HEAD'), applied);
  });
});
