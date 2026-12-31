// Intent: XR2-968 pc-capture and the final prototype: a video is a tile in the Recordings drawer with the Video camera top
// right, the Stereo icon bottom left and its length bottom right; its viewer shows one eye by default, switches eyes, offers
// each eye in the Save menu and plays the clip served by byte range; Delete in the tile menu removes it.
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

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');
const DRAWER = '#activity-plugin-bundled-hand-recorder-recordings';

test('a stereo video tile and viewer follow the prototype: left eye first, eyes switch, the Save menu offers each eye, Delete removes it', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'video-ui' }), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const profile = process.env.USERPROFILE; process.env.USERPROFILE = await temporaryDirectory(t, { prefix: 'video-profile' }); t.after(() => { process.env.USERPROFILE = profile; });
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  process.env.USERPROFILE = profile;
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  const store = panel.panel.screenshotService.video.store;
  const record = await store.begin({ app: 'sample', appName: 'Sample', platform: 'station', layout: 'sbs', width: 320, height: 120, takenAt: Date.now() - 60000 });
  await fs.copyFile(FIXTURE, store.filePath(record));
  await store.finish(record, { durationMs: 2000 });

  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    // The fixture's left eye is pure red and its right eye pure blue; the colour at the frame's outer edge says which eye shows.
    const edge = async (side: 'left' | 'right') => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      return await evaluate(`(async () => {
        const f = document.querySelector('dialog.shot-viewer .shot-frame').getBoundingClientRect();
        const image = new Image(); image.src = 'data:image/png;base64,${data}'; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const c = canvas.getContext('2d'); c.drawImage(image, 0, 0);
        const x = ${side === 'right' ? 'Math.floor(f.right) - 4' : 'Math.ceil(f.left) + 2'}, y = Math.floor(f.top + f.height / 2);
        return [...c.getImageData(x, y, 1, 1).data.slice(0, 3)];
      })()`) as number[];
    };
    const shoot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${DRAWER} .shot-tile').length === 1`);

    const tile = `${DRAWER} .shot-tile`;
    await sleep(500);
    await shoot('recordings-tiles');
    assert.equal(await evaluate(`!!document.querySelector('${tile} .rec-badge[data-corner="top-right"] svg')`), true, 'the Video camera sits top right');
    assert.equal(await evaluate(`document.querySelector('${tile} .rec-badge[data-corner="bottom-left"]').getAttribute('aria-label')`), 'Stereo', 'the Stereo icon sits bottom left');
    assert.equal(await evaluate(`document.querySelector('${tile} .rec-badge[data-corner="bottom-right"]').textContent`), '0:02', 'the length sits bottom right');
    assert.equal(await evaluate(`document.querySelector('${tile}').getAttribute('aria-label')`), 'Sample, Station, Video');

    await evaluate(`document.querySelector('${tile}').click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open] video')`);
    await sleep(600);
    const eyes = `[...document.querySelectorAll('dialog.shot-viewer .ds-segmented button')].map(b=>[b.textContent,b.getAttribute('aria-pressed')])`;
    assert.deepEqual(await evaluate(eyes), [['Left', 'true'], ['Right', 'false'], ['Compare', 'false']]);
    await until(`document.querySelector('dialog.shot-viewer video').readyState >= 2`);
    await shoot('viewer-left');
    const red = await edge('right');
    assert.ok(red[0] > 200 && red[2] < 40, `the left view shows only the left eye at its right edge: ${red}`);
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .ds-segmented button')[1].click()`);
    await until(`document.querySelector('dialog.shot-viewer .shot-frame').dataset.eye === 'right' && document.querySelector('dialog.shot-viewer video').readyState >= 2`);
    const blue = await edge('left');
    assert.ok(blue[0] < 40 && blue[2] > 200, `the right view shows only the right eye at its left edge: ${blue}`);

    // Compare keeps the one decoded <video> in place and draws the right eye from its frame, so both halves are one instant.
    await evaluate(`(window.__clip = document.querySelector('dialog.shot-viewer video'), true)`);
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .ds-segmented button')[2].click()`);
    await until(`document.querySelectorAll('dialog.shot-viewer .cp-wipe video').length === 1 && !!document.querySelector('dialog.shot-viewer canvas.cp-eye-canvas')`);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer video') === window.__clip`), true, 'switching to Compare does not reload the clip');
    await until(`(() => { const c = document.querySelector('dialog.shot-viewer canvas.cp-eye-canvas'); const d = c.getContext('2d').getImageData(c.width - 2, c.height / 2, 1, 1).data; return d[2] > 200 && d[0] < 40; })()`);
    await shoot('viewer-compare');
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .ds-segmented button')[0].click()`);
    await until(`!document.querySelector('dialog.shot-viewer canvas.cp-eye-canvas')`);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer video') === window.__clip`), true, 'leaving Compare does not reload the clip either');

    await evaluate(`[...document.querySelectorAll('dialog.shot-viewer button')].find(b => b.textContent.trim() === 'Play').click()`);
    await until(`document.querySelector('dialog.shot-viewer video').currentTime > 0.2`);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer video').duration > 1`), true, 'the clip loads by range and reports its length');

    const more = await evaluate(`(()=>{const r=document.querySelector('dialog.shot-viewer [aria-label="More actions"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: more.x, y: more.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: more.x, y: more.y, button: 'left', clickCount: 1 });
    await until(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].map(i=>i.textContent).join() === 'Save left eye,Save right eye'`);

    await evaluate(`document.body.click()`);
    await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Close"]').click()`);
    await until(`!document.querySelector('dialog.shot-viewer')`);

    const at = await evaluate(`(()=>{const r=document.querySelector('${tile}').getBoundingClientRect();return {x:r.left+20,y:r.top+20}})()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'right', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'right', clickCount: 1 });
    await until(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].map(i=>i.textContent).join() === 'Show in folder,Delete'`);
    await evaluate(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].find(i => i.textContent === 'Delete').click()`);
    await until(`!!document.querySelector('dialog.ask[open]')`);
    await evaluate(`[...document.querySelectorAll('dialog.ask[open] button')].find(b => b.textContent.trim() === 'Delete').click()`);
    await until(`document.querySelectorAll('${tile}').length === 0`);
    assert.deepEqual(await store.list(), [], 'the clip and its sidecar are gone');

    // A clip whose file cannot be read stays listed with one notice, in the tile and in the viewer; only playback is disabled.
    const broken = await store.begin({ app: 'sample', appName: 'Sample', platform: 'desktop', layout: 'single', width: 320, height: 120 });
    await fs.writeFile(store.filePath(broken), Buffer.alloc(4096, 7));
    await store.finish(broken, { durationMs: 1000 });
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${tile}').length === 1 && !!document.querySelector('${tile} .rec-unreadable')`);
    await evaluate(`document.querySelector('${tile}').click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .rec-note[role=status]')`);
    assert.equal(await evaluate(`[...document.querySelectorAll('dialog.shot-viewer button')].find(b => b.textContent.trim() === 'Play').disabled`), true);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Close"]').disabled`), false, 'closing stays possible');
    await shoot('viewer-unreadable');
  });
});
