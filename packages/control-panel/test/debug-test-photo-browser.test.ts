// Intent: the request to take photos while a Debug test runs and copy them at once. While the test asks its question,
// the header camera photographs the test's app; the status bar and the Recordings drawer opened from it are neither
// dimmed nor locked, and the dialog stays clear of the drawer's controls in a small window; the new photo shows there
// without a reload and Copy image puts it on the clipboard; Escape closes the viewer, then the drawer, never the test,
// whose question waits throughout; the rest of the page stays locked and hidden behind an opaque layer that nothing
// shows through, also above the open drawer; and the photo stays after the test removes its copy of the app.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { executeCheck, type LaunchReadings } from '@xr-build/pc-checks/engine';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { monitorNames } from '../src/monitors.ts';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { backdropPixels } from './helpers/backdrop-pixels.ts';

// A real PNG stands in for the preview page the browser would have drawn: UI Kit's 512 x 512 icon.
const PAGE = path.join(REPO, 'embedded/projects/core/ui-kit/icon.png');
const QUESTION = 'Is the newly opened app visible and drawing?';
// The App launch test reads the PC before it asks: elevation, the screens, leftover app processes and the app's window,
// and the panel lists the screens too. Each read starts PowerShell, and on a busy hosted runner they held the question
// for 7 s, past the page's readiness limit. One PC's answers stand in for them (launch-readings.test.mjs has their
// shapes); this test is about the photo, not the readings.
const SCREEN = { index: 0, device: '\\\\.\\DISPLAY1', name: 'Generic PnP Monitor', primary: true, width: 1920, height: 1080 };
const READINGS: LaunchReadings = {
  readElevation: async () => ({ admin: false, elevationType: 'limited' }),
  readMonitorList: async () => [SCREEN],
  readLeftovers: async () => [],
  readWindows: async pids => pids.map(pid => ({ pid, device: SCREEN.device })),
};

test('while a Debug test asks its question, the header camera takes a photo, the status bar and Recordings stay undimmed and usable, Copy image copies it, Escape never reaches the test, and the photo outlives the test copy', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'debug-test-photo' }), workspace = path.join(root, 'workspace');
  const source = path.join(workspace, 'projects', 'Apps', 'preview-source');
  await fs.mkdir(path.join(source, 'dist'), { recursive: true });
  await fs.writeFile(path.join(source, 'xrb-project.json'), JSON.stringify({ name: 'Preview source', kind: 'app', target: 'host', entry: 'dist', display: 'desktop', inputs: ['mouse'] }));
  await fs.writeFile(path.join(source, 'dist', 'index.html'), '<!doctype html><title>Preview source</title>');
  // New photos and the Recorder's Hands takes go to a disposable recordings root, so Recordings lists only this test's photo.
  const app = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(root, 'diagnostics'), port: await freePort(), recordingsRoot: path.join(root, 'profile'),
    debugTestRunner: (options, io) => executeCheck(options, { ...io, launchReadings: READINGS }) });
  app.panel.monitors = async () => monitorNames([{ ...SCREEN, devicePath: '\\\\?\\DISPLAY#MSH062E#5&1a097cd8&0&UID5527112#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}' }]);
  app.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  app.panel.headsetStatus = async () => ({ tools: true, quest: null, reason: 'No Quest is connected over USB.', problem: false });
  await new Promise<void>(resolve => app.server.listen(app.port, '127.0.0.1', resolve));
  onTeardown(t, () => app.close());
  // The preview browser is a stand-in, as a real window would cover the screen; its page reads back as the PNG above.
  let preview: (EventEmitter & { pid: number; exitCode: number | null }) | null = null;
  app.panel.launchBrowser = async () => (preview = Object.assign(new EventEmitter(), { pid: 43212, exitCode: null })) as any;
  const runner = app.panel.runner as any;
  runner.kill = async () => { if (preview) { preview.exitCode = 0; preview.emit('close', 0); } };
  runner.capturePreviewPage = () => fs.readFile(PAGE);
  // The test's copy goes from this fixture, not through the system Recycle Bin.
  let copy = '';
  app.panel.deleteProject = async project => { copy = project.dir; await fs.rm(project.dir, { recursive: true }); };
  const png = await fs.readFile(PAGE), size = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const api = async (route: string, body?: object) => {
    const response = await fetch(app.url + 'api/' + route, body ? { method: 'POST', headers: { origin: new URL(app.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
    assert.ok(response.ok, `${route}: HTTP ${response.status} ${await response.clone().text()}`);
    return response.json() as Promise<any>;
  };
  const { id } = await api('debug/tests/start', { check: 'launch', part: 'open', platform: 'browser', app: 'preview-source' });

  await withBrowser(async ({ navigate, evaluate, send }) => {
    const frame = () => evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))');
    const until = async (expression: string) => { for (let i = 0; i < 250; i++) { if (await evaluate(expression)) return; await sleep(40); } assert.fail(expression); };
    const centre = (selector: string) => evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as Promise<{ x: number; y: number }>;
    /** What the pointer would reach at the centre of `selector`: that element itself, or what lies over it. */
    const reaches = async (selector: string) => { const { x, y } = await centre(selector); return evaluate(`document.elementFromPoint(${x},${y})?.closest(${JSON.stringify(selector)}) === document.querySelector(${JSON.stringify(selector)})`); };
    const press = async (selector: string) => {
      const { x, y } = await centre(selector);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await frame();
    };
    const escape = async () => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await frame();
    };
    const shot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    };
    const dialog = 'dialog[aria-labelledby="test-run-title"]', camera = '#test-run-controls button[aria-label="Take photo"]';
    const status = 'footer.ds-status-bar', recordings = `${status} [data-console-item="plugin-bundled-hand-recorder-recordings"]`;
    const drawer = '#ds-console', close = '#ds-console .ds-console-close', tile = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card';
    const viewer = 'dialog.shot-viewer', copyImage = 'dialog.shot-viewer [aria-label="Copy image"]';
    const asking = `!!document.querySelector('${dialog}[open]')?.querySelector('.ds-dialog-instruction')?.textContent.includes('Can you see the app?')`;
    // The scrim's top and bottom edges on screen, the top of the status bar or open drawer below it, and the dialog's box.
    const layout = () => evaluate(`(()=>{const d=document.querySelector('${dialog}'),b=getComputedStyle(d,'::backdrop'),r=e=>e.getBoundingClientRect(),open=document.querySelector('${drawer}:not([hidden])');
      return {scrimTop:parseFloat(b.top),scrimBottom:innerHeight-parseFloat(b.bottom),floor:open?r(open).top:r(document.querySelector('${status}')).top,header:r(document.querySelector('header.ds-app-bar')).bottom,dialogTop:r(d).top,dialogBottom:r(d).bottom};})()`) as Promise<Record<string, number>>;
    const question = async () => (await api('debug/tests')).active?.prompt as { id: string; question: string } | undefined;

    const origin = new URL(app.url).origin;
    await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await navigate(app.url + 'debug/#test', asking);
    const asked = await question();
    assert.equal(asked?.question, QUESTION);
    // The test's app is running, so the camera takes a photo as in a normal run.
    await until(`!!document.querySelector('${camera}') && !document.querySelector('${camera}').disabled`);
    await frame();
    await shot('debug-test-photo-1-question');

    // The status bar stays live and undimmed below the scrim, while the page between the header and it stays locked.
    let box = await layout();
    assert.ok(Math.abs(box.scrimTop - box.header) < 1 && Math.abs(box.scrimBottom - box.floor) < 1, `the scrim runs from the header down to the status bar: ${JSON.stringify(box)}`);
    assert.deepEqual(await evaluate(`[!!document.querySelector('${status}').closest('[inert]'),!!document.querySelector('[aria-label="Case catalog"]').closest('[inert]')]`), [false, true], 'the status bar is live; the page above it is inert');
    assert.equal(await reaches(recordings), true, 'the pointer reaches Recordings in the status bar');

    // Recordings opens from the status bar with a real press, undimmed, and the photo taken now shows in it at once.
    await press(recordings);
    await until(`!!document.querySelector('${drawer}:not([hidden])') && !!document.querySelector('#activity-plugin-bundled-hand-recorder-recordings')`);
    await press(camera);
    await until(`document.querySelectorAll('${tile}').length === 1`);
    await frame();
    box = await layout();
    assert.ok(Math.abs(box.scrimBottom - box.floor) < 1 && box.dialogBottom <= box.floor, `the scrim and the dialog end at the drawer's top: ${JSON.stringify(box)}`);
    assert.deepEqual(await evaluate(`[!!document.querySelector('${drawer}').closest('[inert]'),${asking}]`), [false, true], 'the drawer is live, and the test still asks its question');
    assert.equal(await reaches(close), true, 'the pointer reaches the drawer\'s Hide button');
    const seen = await backdropPixels(evaluate, send, dialog);
    assert.ok(seen.sampled > 50 && !seen.off.length, `nothing of the page shows through above the drawer: ${JSON.stringify({ ...seen, off: seen.off.slice(0, 8), offCount: seen.off.length })}`);
    const shots = await api('screenshots/list') as { screenshots: { id: string; app: string; file: string; width: number; height: number }[] };
    assert.deepEqual(shots.screenshots.map(s => [s.width, s.height]), [size], 'one photo of the running app, at its size');
    await shot('debug-test-photo-2-recordings');

    // The photo opens in the viewer and Copy image puts it on the clipboard at full size.
    await press(tile);
    await until(`!!document.querySelector('${viewer}[open] .shot-frame')`);
    await press(copyImage);
    await until(`document.querySelector('${viewer} .ds-copy-pill.is-shown')?.textContent === 'Copied'`);
    assert.deepEqual(await evaluate(`(async()=>{const [item]=await navigator.clipboard.read();const image=await createImageBitmap(await item.getType('image/png'));return [image.width,image.height];})()`), size, 'the clipboard holds the photo at full size');
    await shot('debug-test-photo-3-copied');

    // Escape closes the viewer, then the drawer; it never reaches the test, which keeps the focus out of its dialog.
    await escape();
    await until(`!document.querySelector('${viewer}[open]')`);
    assert.deepEqual(await evaluate(`[!document.querySelector('${drawer}').hidden,${asking}]`), [true, true], 'the first Escape closes only the viewer');
    await escape();
    await until(`document.querySelector('${drawer}').hidden`);
    assert.deepEqual(await evaluate(`[${asking},!!document.activeElement?.closest('${dialog}')]`), [true, false], 'the second Escape closes the drawer and leaves the test asking, without moving focus into it');

    // In a small window the dialog keeps above the drawer, clear of its controls, and below the header.
    await send('Emulation.setDeviceMetricsOverride', { width: 520, height: 600, deviceScaleFactor: 1, mobile: false });
    await press(recordings);
    await until(`!!document.querySelector('${drawer}:not([hidden])')`);
    await until(`(()=>{const d=document.querySelector('${dialog}').getBoundingClientRect(),f=document.querySelector('${drawer}').getBoundingClientRect();return d.bottom<=f.top && d.height>0;})()`);
    box = await layout();
    assert.ok(box.dialogTop >= box.header && box.dialogBottom <= box.floor && Math.abs(box.scrimBottom - box.floor) < 1, `between the header and the drawer: ${JSON.stringify(box)}`);
    assert.deepEqual([await reaches(close), await reaches('#ds-console .ds-console-title'), await reaches(tile)], [true, true, true], 'the drawer\'s controls and its photo are not covered');
    await frame();
    await shot('debug-test-photo-4-small-window');
    await press(close);
    await until(`document.querySelector('${drawer}').hidden`);
    assert.equal((await question())?.id, asked!.id, 'the test still waits on the same question');

    // Answered, the test ends and removes its copy of the app; the photo stays in Recordings.
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await api('debug/tests/answer', { run: id, prompt: asked!.id, answer: 'Visible' });
    for (const end = Date.now() + 20000; (await api('debug/tests')).active;) { assert.ok(Date.now() < end, 'the test ends'); await sleep(50); }
    assert.ok(copy && !(await fs.stat(copy).catch(() => null)), `the test removed its copy: ${copy}`);
    await navigate(app.url + 'debug/?after=1#test', `!!document.querySelector('${recordings}')`);
    await press(recordings);
    await until(`document.querySelectorAll('${tile}').length === 1`);
    assert.deepEqual((await api('screenshots/list')).screenshots.map((s: { id: string }) => s.id), shots.screenshots.map(s => s.id), 'the photo is still listed');
  });
});
