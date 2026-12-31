// Intent: XR2-968 pc-capture, the captain's ask ("right click on the screenshot the top bar icon ... context menu where can select
// whether is taking image or video"): the real capture button of the header takes a photo on a left click, offers Video in its
// context menu, keeps the same glyph pressed red while recording and saves on the second press, starts the next run on Photo,
// and says why Video is off on Browser while Photo stays selectable. The run and the display host are stand-ins; the panel,
// its routes, the store and the page are real.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import type { ScreenshotRun } from '../src/features/screenshots/service.ts';
import type { VideoHostPort } from '../src/features/screenshots/video-service.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const CAMERA = '[data-panel-run-control] .shot-camera';

test('the capture button takes a photo, offers Video, records with the same glyph pressed red, saves on the second press and starts the next run on Photo', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'capture-slot' }), workspace = path.join(root, 'workspace');
  await fs.mkdir(workspace, { recursive: true });
  const profile = process.env.USERPROFILE; process.env.USERPROFILE = await temporaryDirectory(t, { prefix: 'capture-profile' }); t.after(() => { process.env.USERPROFILE = profile; });
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  process.env.USERPROFILE = profile;
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  panel.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());

  const run = { phase: 'running', projectId: 'bundled:cube', projectName: 'Cube', platform: 'station' } as ScreenshotRun;
  const host = {} as object;
  const fake: VideoHostPort = {
    owner: () => host,
    writerPid: () => process.pid,
    availability: () => null,
    start: async file => { await fs.copyFile(FIXTURE, file); return { width: 320, height: 120, stereo: true, bitrate: 2_000_000 }; },
    stop: async () => ({ ok: true, durationMs: 2000, width: 320, height: 120, stereo: true }),
    onStopped: () => () => {},
    onRunEnded: () => () => {},
  };
  const service = panel.panel.screenshotService as unknown as { ports: { run(): ScreenshotRun; captureHostPage(file: string): Promise<{ stereo: boolean }> }; video: { ports: { run(): ScreenshotRun; host: VideoHostPort } }; store: { list(): Promise<unknown[]> } };
  service.ports.run = () => run;
  service.ports.captureHostPage = async file => { await fs.writeFile(file, PNG); return { stereo: true }; };
  service.video.ports.run = () => run;
  service.video.ports.host = fake;
  const video = panel.panel.screenshotService.video;

  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(message); };
    const shoot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    };
    // The run header is a stand-in here: the panel names a run on the run control host and announces each change the way the run bars do.
    let runGeneration = 0;
    const newRun = (id: string) => evaluate(`document.querySelectorAll('[data-panel-run-control]').forEach(h => { h.xrbRunTarget = { id: '${id}', generation: ${++runGeneration}, active: true }; h.dispatchEvent(new CustomEvent('ds-run-target-changed', { bubbles: true })); })`);
    // The run bars rebuild their slot when a run changes, which closes an open menu, so a menu that closed is opened again until the reason shows.
    const menuWithReason = async (message: string, open: () => Promise<unknown> = () => rightClick()) => { for (let i = 0; i < 200; i++) { if (await evaluate(`!!document.querySelector('[role=menu]:not([hidden]) [role=note]')`)) return; if (!(await evaluate(`!!document.querySelector('[role=menu]:not([hidden])')`))) await open(); await sleep(40); } assert.fail(message); };
    const choose = async (name: string) => { for (let i = 0; i < 200; i++) { if (!(await evaluate(`!!document.querySelector('[role=menu]:not([hidden])')`))) await rightClick(); else if (await evaluate(`(()=>{const i=${menuItems}.find(i => i.textContent === '${name}');if(!i||i.disabled||i.getAttribute('aria-disabled')==='true')return false;i.click();return true})()`)) return; await sleep(40); } assert.fail(`${name} could not be chosen`); };
    const label = () => evaluate(`document.querySelector('${CAMERA}').getAttribute('aria-label')`);
    const glyph = () => evaluate(`document.querySelector('${CAMERA} svg').outerHTML`);
    const menuItems = `[...document.querySelectorAll('[role=menu]:not([hidden]) [role^=menuitem]')]`;
    const rightClick = async () => {
      const at = await evaluate(`(()=>{const r=document.querySelector('${CAMERA}').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as { x: number; y: number };
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'right', clickCount: 1 });
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/hands/', panel.url).href, `!!document.querySelector('${CAMERA}')`);
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-label') === 'Take photo' && !document.querySelector('${CAMERA}').disabled`);
    await shoot('slot-ready-photo');

    await evaluate(`document.querySelector('${CAMERA}').click()`);
    await until(`!!document.querySelector('${CAMERA}')`);
    for (let i = 0; i < 100 && (await service.store.list()).length < 1; i++) await sleep(40);
    assert.equal((await service.store.list()).length, 1, 'a left click takes one photo');

    await rightClick();
    await until(`${menuItems}.map(i => i.textContent).join() === 'Photo,Video,Hands'`);
    assert.equal(await evaluate(`${menuItems}.find(i => i.textContent === 'Video').getAttribute('aria-disabled') !== 'true' && !${menuItems}.find(i => i.textContent === 'Video').disabled`), true, 'Video is offered on Station');
    await shoot('slot-menu');
    await evaluate(`${menuItems}.find(i => i.textContent === 'Video').click()`);
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-label') === 'Record video' && !document.querySelector('${CAMERA}').disabled && !document.querySelector('[role=menu]:not([hidden])')`, 'Video is chosen, the menu closes and the button is ready');
    const ready = await glyph();
    await shoot('slot-ready-video');

    await evaluate(`document.querySelector('${CAMERA}').click()`);
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-pressed') === 'true'`);
    assert.equal(await label(), 'Stop recording');
    assert.equal(await glyph(), ready, 'the same glyph stays in the button, pressed red, not a square');
    assert.equal(await evaluate(`document.querySelector('${CAMERA}').classList.contains('recorder-record')`), true);
    assert.equal(video.status().phase, 'recording');
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 400 });
    await sleep(2500);
    await shoot('slot-pressed-video');

    await evaluate(`document.querySelector('${CAMERA}').click()`);
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-pressed') === 'false'`);
    const kept = await video.list();
    assert.deepEqual(kept.map(r => [r.state, r.layout]), [['complete', 'sbs']], 'the second press saved the clip');

    run.phase = 'idle'; run.projectId = null as unknown as string;
    await until(`document.querySelector('${CAMERA}').disabled`);
    Object.assign(run, { phase: 'running', projectId: 'bundled:cube', platform: 'station' });
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-label') === 'Record video' && !document.querySelector('${CAMERA}').disabled`, 'the same run keeps the chosen mode');
    await newRun('run-2');
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-label') === 'Take photo' && !document.querySelector('${CAMERA}').disabled`, 'the next run starts on Photo, not on the last mode');

    run.platform = 'browser';
    await until(`!!document.querySelector('${CAMERA}') && !document.querySelector('${CAMERA}').disabled`);
    await rightClick();
    await until(`${menuItems}.length === 3`);
    await menuWithReason('the page learns that Browser video is off and says why');
    assert.equal(await evaluate(`${menuItems}.find(i => i.textContent === 'Video').getAttribute('aria-disabled') === 'true' || ${menuItems}.find(i => i.textContent === 'Video').disabled`), true, 'Video stays off on Browser');
    assert.equal(await evaluate(`${menuItems}.find(i => i.textContent === 'Photo').disabled`), false, 'Photo stays selectable');
    assert.match(await evaluate(`document.querySelector('[role=menu]:not([hidden]) [role=note]')?.textContent ?? ''`) as string, /Browser video is off until/);
    await shoot('slot-menu-browser-off');
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);

    // Video chosen on Station, then the run moves to Browser: the button stays reachable by keyboard, names the reason and takes nothing.
    run.platform = 'station';
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-label') === 'Take photo' && !document.querySelector('${CAMERA}').disabled`);
    await choose('Video');
    run.platform = 'browser';
    await until(`document.querySelector('${CAMERA}').getAttribute('data-video-unavailable') === 'true'`, 'Video chosen, then unavailable');
    assert.equal(await evaluate(`document.querySelector('${CAMERA}').disabled`), false, 'the button stays focusable so the mode menu is reachable');
    const before = (await service.store.list()).length, clips = (await video.list()).length;
    await menuWithReason('the menu key opens the menu with the reason', () => evaluate(`(()=>{const b=document.querySelector('${CAMERA}');b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:'ContextMenu',bubbles:true}))})()`));
    assert.equal(await evaluate(`${menuItems}.find(i => i.textContent === 'Photo').disabled`), false);
    assert.equal((await service.store.list()).length, before, 'no photo was taken');
    assert.equal((await video.list()).length, clips, 'no clip was started');
  });
});
