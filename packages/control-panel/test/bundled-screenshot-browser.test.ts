import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { HeadsetLink } from '../src/headset-adb.ts';
import { EyeFallbackError } from '../src/headset-eye-capture.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// XR2-933: the camera must save and list a screenshot while an embedded app runs on Headset.
test('the camera saves and lists Headset screenshots for UI Kit and Launcher', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'bundled-shots' });
  const port = await freePort(), server = createServer({ repo: REPO, workspace, port, recordingsRoot: await temporaryDirectory(t, { prefix: 'shots-profile' }) });
  onTeardown(t, () => server.close());
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  server.server.listen(port, '127.0.0.1');
  await once(server.server, 'listening');

  const runner = server.panel.runner, idle = runner.state();
  const link = new HeadsetLink({ run: null, wifi: { read: async () => null, write: async () => assert.fail('Wi-Fi setup is not part of this test') } });
  server.panel['headsetShot'] = { link, serial: 'fixture' };
  let png: Buffer;
  // Use Chrome to encode each bundled icon twice side by side as a real PNG, in place of the headset page's two eyes.
  const twoEyes = async () => ({ bytes: png, mode: 'vr' as const, separationMm: 63, width: 0, height: 0 });
  const eyes = t.mock.method(server.panel.headsetEyes, 'request', twoEyes);
  let jpg: Buffer;
  // The system photo the panel took before two eyes existed, in place of the Quest's own capture over adb.
  t.mock.method(link, 'captureScreenshot', async (_serial: string, target: string) => { await fs.writeFile(target, jpg); });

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
    const hover = async (element: string) => {
      const { x, y } = await evaluate(`(() => { const r = (${element}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`) as { x: number; y: number };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    };
    // A message given as a function is read at the timeout, so it shows the page as it was when the wait gave up.
    const until = async (condition: () => Promise<boolean>, message: string | (() => Promise<string>)) => {
      for (let i = 0; i < 100; ++i) {
        if (await condition()) return;
        await sleep(100);
      }
      assert.fail(typeof message === 'string' ? message : await message());
    };
    // The camera stays disabled until its last press has listed the new photo, and the drawer's own 2-second refresh can show
    // that photo first: a click then would do nothing. Each later photo is pressed the moment the camera takes presses again.
    const press = (photo: string) => until(() => evaluate(`(camera => Boolean(camera && !camera.disabled && (camera.click(), true)))(${camera})`), `the camera takes the ${photo}`);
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
        const tile = `[...document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card')].find(tile => tile.querySelector('.ds-media-card-name').textContent === ${JSON.stringify(name)})`;
        await until(async () => {
          const error = await evaluate(`${failure}?.textContent ?? null`);
          assert.equal(error, null, error ?? undefined);
          return evaluate(`Boolean((${tile})?.querySelector('img')?.naturalWidth)`);
        }, `${name} screenshot thumbnail did not load`);
        assert.equal(await evaluate(`(${tile}).querySelector('.ds-media-card-meta').textContent`), 'Headset');
        const shot = (await server.panel.screenshots.list()).find(shot => shot.appName === name);
        assert.ok(shot, `${name} screenshot was saved in the workspace`);
        assert.deepEqual(await fs.readFile(server.panel.screenshots.imagePath(shot)), png);
        assert.deepEqual([shot.layout, shot.scene, shot.mode], ['sbs', 'app', 'vr']);
        // Intent (captain, XR2-980): when the app cannot give two eyes the photo still works, as mono with the case and no Stereo mark.
        jpg = Buffer.from(await evaluate(`(async () => {
          const image = new Image(); image.src = 'data:image/png;base64,${icon}'; await image.decode();
          const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
          canvas.getContext('2d').drawImage(image, 0, 0); return canvas.toDataURL('image/jpeg').split(',')[1];
        })()`), 'base64');
        eyes.mock.mockImplementation(async () => { throw new EyeFallbackError('old-app'); });
        await press(`${name} mono photo`);
        await until(async () => (await server.panel.screenshots.list()).some(entry => entry.appName === name && entry.mono), `${name} mono photo was saved`);
        const mono = (await server.panel.screenshots.list()).find(entry => entry.appName === name && entry.mono)!;
        assert.deepEqual([mono.layout, mono.scene, mono.mode, path.extname(mono.file), mono.mono], ['single', undefined, undefined, '.jpg', 'The app on the headset is older than this panel and cannot give two eyes']);
        assert.deepEqual(await fs.readFile(server.panel.screenshots.imagePath(mono)), jpg);
        const details = `[...document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card[data-tooltip*="Mono"]')].filter(tile => tile.getAttribute('aria-label').startsWith(${JSON.stringify(name + ',')}))`;
        await until(() => evaluate(`${details}.length === 1`), async () => `${name} mono tile says why it is mono: ${await evaluate("JSON.stringify([...document.querySelectorAll('.ds-media-card')].map(t => [t.dataset.tooltip, t.getAttribute('aria-label')]))")}`);
        // The hint opens with when the photo was made, which screenshots-browser.test.ts owns; the rest says why it is mono.
        const why = ' · Mono · The app on the headset is older than this panel and cannot give two eyes';
        const hint: string = await evaluate(`${details}[0].dataset.tooltip.replace(/\\s/g, ' ')`);
        assert.equal(hint.slice(hint.indexOf(' · ')), why);
        await hover(`${details}[0]`);
        await until(() => evaluate(`[...document.querySelectorAll('.ds-tooltip')].some(t => t.checkVisibility() && t.textContent.replace(/\\s/g, ' ').endsWith(${JSON.stringify(why)}))`), `${name} mono tile's tooltip shows why it is mono on hover`);
        assert.equal(await evaluate(`${details}[0].querySelector('[aria-label="Stereo"]')`), null);
        assert.equal(await evaluate(`[...document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card')].filter(tile => tile.getAttribute('aria-label').startsWith(${JSON.stringify(name + ',')}) && tile.querySelector('[aria-label="Stereo"]')).length`), 1);
        // Intent (captain, XR2-1116): in MR the photo is the headset's own picture with the room: one picture, with no Stereo mark
        // and no words that call it a fallback.
        eyes.mock.mockImplementation(async () => 'room' as const);
        await press(`${name} MR photo`);
        await until(async () => (await server.panel.screenshots.list()).some(entry => entry.appName === name && entry.mode === 'mr'), `${name} MR photo was saved`);
        const room = (await server.panel.screenshots.list()).find(entry => entry.appName === name && entry.mode === 'mr')!;
        assert.deepEqual([room.layout, room.scene, room.mono, path.extname(room.file)], ['single', undefined, undefined, '.jpg']);
        assert.deepEqual(await fs.readFile(server.panel.screenshots.imagePath(room)), jpg);
        const tiles = `[...document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card')].filter(tile => tile.getAttribute('aria-label').startsWith(${JSON.stringify(name + ',')}))`;
        await until(() => evaluate(`${tiles}.length === 3`), `${name} MR photo tile is listed`);
        // The MR tile's hint is only when it was made, with no fact after it, so no words call it a fallback.
        assert.deepEqual(JSON.parse(await evaluate(`JSON.stringify(${tiles}.map(tile => [tile.dataset.tooltip, Boolean(tile.querySelector('[aria-label="Stereo"]'))]))`))
          .filter(([hint]: [string]) => !/Mono|App scene/.test(hint)).map(([hint, stereo]: [string, boolean]) => [hint.split(' · ').slice(1), stereo]), [[[], false]]);
        eyes.mock.mockImplementation(twoEyes);
        if (proof) {
          await fs.mkdir(proof, { recursive: true });
          const { data } = await send('Page.captureScreenshot', { format: 'png' });
          await fs.writeFile(path.join(proof, `bundled-screenshot-${slug}.png`), Buffer.from(data, 'base64'));
        }
      } finally { running.mock.restore(); }
    }
  });
});
