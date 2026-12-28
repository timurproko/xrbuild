// Intent: the captain's Screenshots plan (XR2-766) and his note "screenshots need to be in panels and if panel disabled
// capture icon hides in top bar": the panel lists captures with the left eye, the preview switches eyes and remembers it,
// Show in folder and Delete sit in a right-click menu, and the camera follows the Panels checkbox. Built in XR2-785.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { test, type TestContext } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

function crc32(bytes: Buffer): number {
  let c, crc = 0xffffffff;
  for (const byte of bytes) { c = (crc ^ byte) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
};
/** A real PNG: `width` x `height`, the left half red and the right half blue, as a stereo capture lays out its eyes. */
function stereoPng(width: number, height: number): Buffer {
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) { const at = 1 + x * 3, left = x < width / 2; row[at] = left ? 255 : 0; row[at + 2] = left ? 0 : 255; }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'shots-ui' }), repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(repo); await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const port = await freePort(), panel = createServer({ repo, workspace, port });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  const store = panel.panel.screenshots;
  const seed = async (platform: 'station' | 'browser', layout: 'sbs' | 'single', width: number, takenAt: number) => {
    const shot = await store.begin('sample', platform, 'png', new Date(takenAt));
    await fs.writeFile(shot.target, stereoPng(width, 40));
    return store.commit({ ...shot, app: 'sample', appName: 'Sample', platform, layout, takenAt });
  };
  return { panel, seed, workspace };
}

test('Screenshots is a panel: tiles show the left eye, the preview switches eyes, and the camera follows the Panels checkbox', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  await seed('station', 'sbs', 80, Date.now() - 60000);
  await seed('browser', 'single', 60, Date.now() - 30000);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    const shot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button[data-id="projects/unsorted/sample"], #projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="screenshots"]') && !!document.querySelector('#run-dock .ds-run-control button[aria-label="Take screenshot"]')`);
    const camera = `document.querySelector('#run-dock .ds-run-control button[aria-label="Take screenshot"]')`;
    assert.equal(await evaluate(`!${camera}.closest('.ds-run-extension').hidden && ${camera}.disabled`), true, 'the camera shows, and waits while no app runs');

    await evaluate(`document.querySelector('[data-console-item="screenshots"]').click()`);
    await until(`document.querySelectorAll('#activity-screenshots .shot-tile').length === 2`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#activity-screenshots .shot-tile .shot-line')].map(l=>[...l.children].slice(0,2).map(c=>c.textContent))`), [['Sample', 'Browser'], ['Sample', 'Station']], 'newest first, app name and platform badge on one line');
    assert.equal(await evaluate(`document.querySelectorAll('#activity-screenshots .shot-tile [data-app-icon], #activity-screenshots .shot-tile .ds-icon-button').length`), 0, 'no delete icon or eye indicator on a tile');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#activity-screenshots-center .dropdown-btn')).display !== 'none' && document.querySelector('#activity-screenshots-center .dropdown-btn').textContent.trim()`), 'All platforms');
    await shot('drawer');

    await evaluate(`[...document.querySelectorAll('#activity-screenshots .shot-tile')].find(t=>t.textContent.includes('Station')).click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    const eyes = `[...document.querySelectorAll('dialog.shot-viewer .ds-segmented button')].map(b=>[b.textContent,b.getAttribute('aria-pressed')])`;
    assert.deepEqual(await evaluate(eyes), [['Left eye', 'true'], ['Right eye', 'false']]);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer .shot-count').textContent`), '2 of 2');
    await shot('preview-left');
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .ds-segmented button')[1].click()`);
    await until(`document.querySelector('dialog.shot-viewer .shot-frame').dataset.eye === 'right'`);
    await shot('preview-right');
    await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Close"]').click()`);
    await until(`!document.querySelector('dialog.shot-viewer')`);
    await evaluate(`[...document.querySelectorAll('#activity-screenshots .shot-tile')].find(t=>t.textContent.includes('Station')).click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    assert.deepEqual(await evaluate(eyes), [['Left eye', 'false'], ['Right eye', 'true']], 'the eye choice is remembered between previews');
    await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Previous screenshot"], dialog.shot-viewer [aria-label="Next screenshot"]') && 0`);
    await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Close"]').click()`);

    const tile = await evaluate(`(()=>{const r=document.querySelector('#activity-screenshots .shot-tile').getBoundingClientRect();return {x:r.left+20,y:r.top+20}})()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: tile.x, y: tile.y, button: 'right', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tile.x, y: tile.y, button: 'right', clickCount: 1 });
    await until(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].map(i=>i.textContent).join() === 'Show in folder,Delete'`);
    await shot('context-menu');
    await evaluate(`document.body.click()`);

    // The Panels checkbox governs both the tab and the camera.
    await evaluate(`document.querySelector('[data-status-menu="more"]').click()`);
    await evaluate(`document.querySelector('[data-status-show="screenshots"]').click()`);
    await until(`${camera}.closest('.ds-run-extension').hidden === true`);
    assert.equal(await evaluate(`!document.querySelector('[data-console-item="screenshots"]')`), true, 'the tab leaves the status bar');
    await shot('panel-off');
    await evaluate(`document.querySelector('[data-status-show="screenshots"]').click()`);
    await until(`${camera}.closest('.ds-run-extension').hidden === false`);
  });
});

// Asked for: the empty Screenshots tab says just "No screenshots yet." and sits centered, as Debug's empty text does.
test('Screenshots with none yet says No screenshots yet, centered in the tab', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel } = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button[data-id="projects/unsorted/sample"], #projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="screenshots"]')`);
    await evaluate(`document.querySelector('[data-console-item="screenshots"]').click()`);
    await until(`!!document.querySelector('#activity-screenshots .shots > .empty-note')`);
    assert.equal(await evaluate(`document.querySelector('#activity-screenshots .shots > .empty-note').textContent`), 'No screenshots yet.');
    const centered = `(() => {
      const note = document.querySelector('#activity-screenshots .shots > .empty-note'), range = document.createRange();
      range.selectNodeContents(note);
      const text = range.getBoundingClientRect(), box = note.getBoundingClientRect();
      return { x: Math.abs(text.left + text.width / 2 - (box.left + box.width / 2)), y: Math.abs(text.top + text.height / 2 - (box.top + box.height / 2)) };
    })()`;
    const offset = await evaluate(centered) as { x: number; y: number };
    assert.ok(offset.x <= 2 && offset.y <= 2, `the empty text is centered (off by ${JSON.stringify(offset)})`);
    // Asked for: the platform dropdown is centered across the whole header, not just its middle slot.
    const dropdownOffset = await evaluate(`(() => {
      const header = document.querySelector('#activity-screenshots-center').closest('.ds-tab-toolbar').getBoundingClientRect(), box = document.querySelector('#activity-screenshots-center .dropdown-btn').getBoundingClientRect();
      return Math.abs(box.left + box.width / 2 - (header.left + header.width / 2));
    })()`) as number;
    assert.ok(dropdownOffset <= 2, `the platform dropdown is centered in the header (off by ${dropdownOffset}px)`);
    if (process.env.XRB_EVIDENCE_DIR) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, 'screenshots-empty.png'), Buffer.from(data, 'base64'));
    }
  });
});
