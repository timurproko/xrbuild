import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { HeadsetLink } from '../src/headset-adb.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// XR2-933: the camera must save and list a screenshot while an embedded app runs on Headset.
test('the camera saves and lists Headset screenshots for UI Kit and Launcher', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'bundled-shots' });
  const profile = process.env.USERPROFILE; process.env.USERPROFILE = await temporaryDirectory(t, { prefix: 'shots-profile' }); t.after(() => { process.env.USERPROFILE = profile; });
  const port = await freePort(), server = createServer({ repo: REPO, workspace, port });
  process.env.USERPROFILE = profile; // The panel read the temporary profile above; Chrome cannot start without the real one.
  onTeardown(t, () => server.close());
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  server.server.listen(port, '127.0.0.1');
  await once(server.server, 'listening');

  const runner = server.panel.runner, idle = runner.state();
  const link = new HeadsetLink({ run: null, wifi: { read: async () => null, write: async () => assert.fail('Wi-Fi setup is not part of this test') } });
  server.panel['headsetShot'] = { link, serial: 'fixture' };
  let png: Buffer;
  // Use Chrome to encode each bundled icon twice side by side as a real PNG, in place of the headset page's two eyes.
  t.mock.method(server.panel.headsetEyes, 'request', async () => ({ bytes: png, mode: 'mr' as const, separationMm: 63, width: 0, height: 0 }));

  const proof = process.env.XRB_PROOF_DIR;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1900, deviceScaleFactor: 1, mobile: false });
    if (proof) {
      await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `localStorage.setItem('panel.theme', 'dark'); localStorage.setItem('panel.activityHeight', '480');`,
      });
    }
    const camera = `document.querySelector('#run-dock button[aria-label="Take photo"]')`;
    const drawer = `document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`;
    const failure = `document.querySelector('[data-toast-id="screenshots-error"]')`;
    const until = async (condition: () => Promise<boolean>, message: string) => {
      for (let i = 0; i < 100; ++i) {
        if (await condition()) return;
        await sleep(100);
      }
      assert.fail(message);
    };
    for (const [slug, name] of [['ui-kit', 'UI Kit'], ['launcher', 'Launcher']]) {
      const projectId = `bundled:${slug}`, source = path.join(REPO, 'embedded/projects/core', slug);
      const { name: projectName } = JSON.parse(await fs.readFile(path.join(source, 'app.json'), 'utf8'));
      const run = { ...idle, projectId, projectName, platform: 'headset' as const, phase: 'running' as const, mode: 'dev' as const,
        startedMs: Date.now(), headset: { stage: 'immersive' as const, pageLoaded: true, frameReady: true } };
      const running = t.mock.method(runner, 'state', () => run);
      try {
        const project = `document.querySelector('#projects .proj[data-id="${projectId}"]')`;
        await navigate(server.url, `${project} && ${drawer}`);
        await evaluate(`if (${project}.getAttribute('aria-current') !== 'true') ${project}.click()`);
        await until(() => evaluate(`Boolean(${camera}?.getClientRects().length && !${camera}.disabled && document.querySelector('#run-dock button[aria-label="Stop"]'))`), `${name} run camera is enabled`);
        const icon = await fs.readFile(path.join(source, 'icon.png'), 'base64');
        png = Buffer.from(await evaluate(`(async () => {
          const image = new Image(); image.src = 'data:image/png;base64,${icon}'; await image.decode();
          const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth * 2; canvas.height = image.naturalHeight;
          const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); context.drawImage(image, image.naturalWidth, 0); return canvas.toDataURL('image/png').split(',')[1];
        })()`), 'base64');
        await evaluate(`if (${drawer}.getAttribute('aria-selected') !== 'true') ${drawer}.click(); ${camera}.click()`);
        const tile = `[...document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings .shot-tile')].find(tile => tile.querySelector('.shot-name').textContent === ${JSON.stringify(name)})`;
        await until(async () => {
          const error = await evaluate(`${failure}?.textContent ?? null`);
          assert.equal(error, null, error ?? undefined);
          return evaluate(`Boolean((${tile})?.querySelector('img')?.naturalWidth)`);
        }, `${name} screenshot thumbnail did not load`);
        assert.equal(await evaluate(`(${tile}).querySelector('.shot-line .state').textContent`), 'Headset');
        const shot = (await server.panel.screenshots.list()).find(shot => shot.appName === name);
        assert.ok(shot, `${name} screenshot was saved in the workspace`);
        assert.deepEqual(await fs.readFile(server.panel.screenshots.imagePath(shot)), png);
        assert.deepEqual([shot.layout, shot.scene, shot.mode], ['sbs', 'app', 'mr']);
        if (proof) {
          await fs.mkdir(proof, { recursive: true });
          const { data } = await send('Page.captureScreenshot', { format: 'png' });
          await fs.writeFile(path.join(proof, `bundled-screenshot-${slug}.png`), Buffer.from(data, 'base64'));
        }
      } finally { running.mock.restore(); }
    }
  });
});
