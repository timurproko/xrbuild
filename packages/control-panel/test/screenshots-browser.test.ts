// Intent: the Screenshots plan and the request "screenshots need to be in panels and if panel disabled capture icon hides
// in top bar": the panel lists captures with the left eye, the preview switches eyes and remembers it, Show in folder and
// Delete sit in a right-click menu, and the camera follows the Panels checkbox.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { EYE_FALLBACKS } from '../src/headset-eye-capture.ts';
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

async function fixture(t: TestContext, manifest: object = { name: 'Sample', kind: 'app', entry: 'dist' }) {
  const root = await temporaryDirectory(t, { prefix: 'shots-ui' }), repo = REPO, workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify(manifest));
  const profile = process.env.USERPROFILE; process.env.USERPROFILE = await temporaryDirectory(t, { prefix: 'shots-profile' }); t.after(() => { process.env.USERPROFILE = profile; });
  const port = await freePort(), panel = createServer({ repo, workspace, port });
  process.env.USERPROFILE = profile; // The panel read the temporary profile above; Chrome cannot start without the real one.
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  const store = panel.panel.screenshots;
  const seed = async (platform: 'station' | 'browser' | 'headset', layout: 'sbs' | 'single', width: number, takenAt: number, facts: { mono?: string; scene?: 'app' } = {}) => {
    const shot = await store.begin('sample', platform, 'png', new Date(takenAt));
    await fs.writeFile(shot.target, stereoPng(width, 40));
    return store.commit({ ...shot, app: 'sample', appName: 'Sample', platform, layout, takenAt, ...facts });
  };
  return { panel, seed, workspace, project };
}

type Session = { evaluate(expression: string): Promise<any>; send(method: string, params?: object): Promise<any> };
/** Real presses and keys through the browser's input pipeline, each followed by two painted frames, a wait on a page condition, and a picture of the page into XRB_EVIDENCE_DIR when it is set. */
function realInput({ evaluate, send }: Session) {
  const frame = () => evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))');
  return {
    frame,
    until: async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); },
    press: async (selector: string) => {
      const { x, y } = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as { x: number; y: number };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await frame();
    },
    key: async (name: 'ArrowLeft' | 'ArrowRight' | 'Enter' | 'Escape' | 'Tab') => {
      const code = { ArrowLeft: 37, ArrowRight: 39, Enter: 13, Escape: 27, Tab: 9 }[name];
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: code, ...(name === 'Enter' ? { text: '\r' } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: code });
      await frame();
    },
    shot: async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    },
  };
}

/** A page script standing in for the Recorder's state and skeleton routes: one two-second Hands take named Pinch, taken at `takenAt`. */
const handsStandIn = (takenAt: number) => `
  const nativeFetch = window.fetch;
  const json = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
  window.fetch = async (...args) => {
    const route = new URL(args[0], location.href).pathname;
    if (route.endsWith('hand-recorder/state')) return json({ entries: [{ id: 'take-1', name: 'Pinch', duration: 2, in: 0, out: 2, revision: 'r1', createdUtc: new Date(${takenAt}).toISOString(), kinds: ['hands'], platform: 'desktop', origin: 'user' }], capture: { busy: false, phase: 'idle', targets: [], take: null }, playback: { busy: false, phase: 'idle', revision: 1, selected: null }, playbackAvailable: false });
    if (route.endsWith('hand-recorder/skeleton')) return json({ durationMs: 2000, bones: [[0, 1]], frames: [{ t: 0, hands: [{ handedness: 'right', k: [[0, 0, 0], [0.05, 0.05, 0]], s: 1 }] }], poster: 0 });
    return nativeFetch(...args);
  };`;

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
    // Colour of the picture's three inner columns at one side of the frame, read from a real screenshot: the fixture's left eye is
    // pure red and its right eye pure blue, so any blue in the left view (or red in the right) is the other eye showing.
    const edge = async (side: 'left' | 'right') => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      return await evaluate(`(async () => {
        const f = document.querySelector('dialog.shot-viewer .shot-frame').getBoundingClientRect();
        const image = new Image(); image.src = 'data:image/png;base64,${data}'; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const c = canvas.getContext('2d'); c.drawImage(image, 0, 0);
        const x0 = ${side === 'right' ? 'Math.floor(f.right) - 4' : 'Math.ceil(f.left) + 1'}, y = Math.floor(f.top + f.height / 2);
        return [0, 1, 2].map(i => [...c.getImageData(x0 + i, y, 1, 1).data.slice(0, 3)]);
      })()`) as number[][];
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button[data-id="projects/unsorted/sample"], #projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]') && !!document.querySelector('#run-dock .ds-run-control button[aria-label="Take photo"]')`);
    const camera = `document.querySelector('#run-dock .ds-run-control button[aria-label="Take photo"]')`;
    assert.equal(await evaluate(`!${camera}.closest('.ds-run-extension').hidden && ${camera}.disabled`), true, 'the camera shows, and waits while no app runs');

    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card').length === 2`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card .ds-media-card-line')].map(l=>[...l.children].slice(0,2).map(c=>c.textContent))`), [['Sample', 'Browser'], ['Sample', 'Station']], 'newest first, the app name and its platform on one line');
    assert.equal(await evaluate(`document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card [data-app-icon], #activity-plugin-bundled-hand-recorder-recordings .ds-media-card .ds-icon-button').length`), 0, 'no delete icon or eye indicator on a tile');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#activity-plugin-bundled-hand-recorder-recordings-center .dropdown-btn')).display !== 'none' && document.querySelector('#activity-plugin-bundled-hand-recorder-recordings-center .dropdown-btn').textContent.trim()`), 'All platforms');
    await shot('drawer');

    await evaluate(`[...document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card')].find(t=>t.textContent.includes('Station')).click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    const eyes = `[...document.querySelectorAll('dialog.shot-viewer .ds-segmented button')].map(b=>[b.textContent,b.getAttribute('aria-pressed')])`;
    assert.deepEqual(await evaluate(eyes), [['Left', 'true'], ['Right', 'false'], ['Compare', 'false']]);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer .shot-count').textContent`), '2 of 2');
    await shot('preview-left');
    for (const [r, , b] of await edge('right')) assert.ok(b < 40 && r > 200, `the left-eye view shows only the left eye at its right edge: ${r},${b}`);
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .ds-segmented button')[1].click()`);
    await until(`document.querySelector('dialog.shot-viewer .shot-frame').dataset.eye === 'right'`);
    await shot('preview-right');
    for (const [r, , b] of await edge('left')) assert.ok(r < 40 && b > 200, `the right-eye view shows only the right eye at its left edge: ${r},${b}`);
    // Compare lays both eyes over each other behind one divider, each with its label.
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .ds-segmented button')[2].click()`);
    await until(`document.querySelectorAll('dialog.shot-viewer .cp-wipe .shot-frame').length === 2`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog.shot-viewer .cp-wipe-tag')].map(t => t.textContent)`), ['Left eye', 'Right eye']);
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .ds-segmented button')[1].click()`);
    await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Close"]').click()`);
    await until(`!document.querySelector('dialog.shot-viewer')`);
    await evaluate(`[...document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card')].find(t=>t.textContent.includes('Station')).click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    assert.deepEqual(await evaluate(eyes), [['Left', 'false'], ['Right', 'true'], ['Compare', 'false']], 'the eye choice is remembered between previews');
    await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Close"]').click()`);

    const tile = await evaluate(`(()=>{const r=document.querySelector('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card').getBoundingClientRect();return {x:r.left+20,y:r.top+20}})()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: tile.x, y: tile.y, button: 'right', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tile.x, y: tile.y, button: 'right', clickCount: 1 });
    await until(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].map(i=>i.textContent).join() === 'Show in folder,Delete'`);
    await shot('context-menu');
    await evaluate(`document.body.click()`);

    // The Panels checkbox governs both the tab and the camera.
    await evaluate(`document.querySelector('[data-status-menu="more"]').click()`);
    await evaluate(`document.querySelector('[data-status-show="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`${camera}.closest('.ds-run-extension').hidden === true`);
    assert.equal(await evaluate(`!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`), true, 'the tab leaves the status bar');
    await shot('panel-off');
    await evaluate(`document.querySelector('[data-status-show="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`${camera}.closest('.ds-run-extension').hidden === false`);
  });
});

// Reported: "when i click more options menu not opens". Real presses and keys, since a menu drawn under the modal viewer
// or closed by the click that opened it is still in the page: the menu must be the top element where it is drawn.
test('More options in the full-screen viewer opens its menu above the viewer at a wide and a narrow window, Save works, and Escape closes the menu before the viewer', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  await seed('station', 'sbs', 80, Date.now() - 60000);
  const downloads = await temporaryDirectory(t, { prefix: 'shots-downloads' });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { until, press, key, shot, frame } = realInput({ evaluate, send });
    const menu = '[role="menu"][aria-label="Viewer actions"]', more = 'dialog.shot-viewer [aria-label="More actions"]';
    const rows = `[...document.querySelectorAll('${menu} [role="menuitem"]')].map(i => i.textContent).join()`;
    // Every row of the open menu is the element drawn at its own centre, and the whole menu is inside the window.
    const onTop = `(() => { const m = document.querySelector('${menu}'); if (!m || m.hidden) return false; const box = m.getBoundingClientRect();
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) return false;
      return [...m.querySelectorAll('[role="menuitem"]')].every(i => { const r = i.getBoundingClientRect(); return i.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }); })()`;
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    const tile = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card';
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`!!document.querySelector('${tile}')`);
    for (const [width, height] of [[1280, 760], [520, 720]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await frame();
      await press(tile);
      await until(`!!document.querySelector('dialog.shot-viewer[open]')`);

      await press(more);
      assert.equal(await evaluate(onTop), true, `at ${width} px the menu opens on the press and is drawn above the viewer`);
      assert.equal(await evaluate(rows), 'Save left eye,Save right eye');
      await shot(`viewer-menu-${width}`);
      await press(more);
      assert.equal(await evaluate(`document.querySelector('${menu}').hidden`), true, 'a second press on More options closes the menu');

      // Keyboard: Enter opens the menu on its first row; Escape closes the menu and returns to the button, then closes the viewer.
      await evaluate(`document.querySelector('${more}').focus()`);
      await key('Enter');
      assert.equal(await evaluate(onTop), true, `at ${width} px Enter opens the menu above the viewer`);
      assert.equal(await evaluate(`document.activeElement.textContent`), 'Save left eye');
      await key('Escape');
      assert.equal(await evaluate(`document.querySelector('${menu}').hidden && !!document.querySelector('dialog.shot-viewer[open]') && document.activeElement === document.querySelector('${more}')`), true, 'the first Escape closes only the menu');
      await key('Escape');
      await until(`!document.querySelector('dialog.shot-viewer')`);
    }

    await press(tile);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    await press(more);
    await press(`${menu} [role="menuitem"]:nth-child(2)`);
    await until(`!!document.querySelector('${menu}').hidden`);
    let saved = '';
    for (let i = 0; i < 150 && !saved; i++) { saved = (await fs.readdir(downloads)).find(name => name.endsWith('.png')) ?? ''; if (!saved) await sleep(40); }
    assert.equal(saved, 'Sample-right.png', 'Save right eye downloads the right eye');
    // The fixture's right eye is pure blue and 40 x 40: the saved picture is that half at full resolution.
    const picture = (await fs.readFile(path.join(downloads, saved))).toString('base64');
    assert.deepEqual(await evaluate(`(async () => { const image = new Image(); image.src = 'data:image/png;base64,${picture}'; await image.decode();
      const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const g = c.getContext('2d'); g.drawImage(image, 0, 0);
      return [image.width, image.height, ...g.getImageData(image.width / 2, image.height / 2, 1, 1).data.slice(0, 3)]; })()`), [40, 40, 0, 0, 255]);
  });
});

// Reported: "it shows 3 of 7 bnut i dont see navigation arrows". The arrows sit beside the count in their own row under the
// stage, so they never cover a stereo photo's compare divider or the Hands transport. The Recorder's state is a stand-in
// listing one Hands take between the two photos, so the arrows cross from a photo to a take and back.
test('the viewer has previous and next arrows beside the count that step across photos and Hands, are off at the first and last recording, and Left and Right do the same', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  const now = Date.now();
  await seed('station', 'sbs', 80, now - 60000);
  await seed('browser', 'single', 60, now - 30000);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { until, press, key, shot, frame } = realInput({ evaluate, send });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: handsStandIn(now - 45000) });
    const tile = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card';
    const previous = 'dialog.shot-viewer [aria-label="Previous recording"]', next = 'dialog.shot-viewer [aria-label="Next recording"]';
    // The count, whether Previous and Next are on, the open recording's platform or Hands, and the focused control.
    const where = `(() => { const v = document.querySelector('dialog.shot-viewer[open]'); if (!v) return null;
      return [v.querySelector('.shot-count').textContent, !v.querySelector('[aria-label="Previous recording"]').disabled, !v.querySelector('[aria-label="Next recording"]').disabled,
        v.querySelector('.rec-hands') ? 'hands' : v.querySelector('.shot-title .state').textContent, document.activeElement?.getAttribute('aria-label') ?? null]; })()`;
    // Both arrows are the element drawn at their own centre, inside the window, wholly below the stage, clear of the
    // picture, its compare divider and the Hands transport, and within 16 px of the count on its own side.
    const clear = `(() => { const v = document.querySelector('dialog.shot-viewer[open]'), stage = v.querySelector('.shot-stage').getBoundingClientRect();
      const guarded = [...v.querySelectorAll('.cp-wipe-line, .rec-transport, .shot-stage > .shot-frame')].map(e => e.getBoundingClientRect());
      const count = v.querySelector('.shot-count').getBoundingClientRect(), [back, ahead] = [...v.querySelectorAll('.shot-nav button')].map(b => b.getBoundingClientRect());
      if (!(count.left - back.right >= 0 && count.left - back.right <= 16 && ahead.left - count.right >= 0 && ahead.left - count.right <= 16)) return false;
      return [...v.querySelectorAll('.shot-nav button')].every(b => { const r = b.getBoundingClientRect();
        return r.width > 0 && r.top >= stage.bottom && r.bottom <= innerHeight && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
          && guarded.every(g => r.top >= g.bottom || r.bottom <= g.top || r.left >= g.right || r.right <= g.left); }); })()`;
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${tile}').length === 3`);

    await press(tile);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    assert.deepEqual((await evaluate(where) as unknown[]).slice(0, 4), ['1 of 3', false, true, 'Browser'], 'the newest recording is first: Previous is off and Next is on');
    assert.equal(await evaluate(clear), true, 'the arrows are drawn on top and below the picture');
    await shot('viewer-arrows-first');
    await press(next);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .rec-hands')`);
    assert.deepEqual(await evaluate(where), ['2 of 3', true, true, 'hands', 'Next recording'], 'Next opens the Hands take and keeps focus on Next');
    assert.equal(await evaluate(clear), true, 'the arrows stay below the Hands transport');
    await shot('viewer-arrows-hands');
    // Keyboard on the focused arrow: Enter steps to the last recording, where Next turns off and focus moves to Previous.
    await key('Enter');
    await until(`document.querySelector('dialog.shot-viewer[open] .shot-count')?.textContent === '3 of 3'`);
    assert.deepEqual(await evaluate(where), ['3 of 3', true, false, 'Station', 'Previous recording'], 'the last recording turns Next off');
    await press('dialog.shot-viewer .ds-segmented button:nth-child(3)');
    await until(`!!document.querySelector('dialog.shot-viewer .cp-wipe-line')`);
    assert.equal(await evaluate(clear), true, 'the arrows stay off the compare divider');
    await shot('viewer-arrows-last-compare');
    await key('ArrowRight');
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer[open] .shot-count').textContent`), '3 of 3', 'Right at the last recording stays there');
    await key('ArrowLeft');
    await until(`!!document.querySelector('dialog.shot-viewer[open] .rec-hands')`);
    await key('ArrowLeft');
    await until(`document.querySelector('dialog.shot-viewer[open] .shot-count')?.textContent === '1 of 3'`);
    await key('ArrowLeft');
    assert.deepEqual((await evaluate(where) as unknown[]).slice(0, 4), ['1 of 3', false, true, 'Browser'], 'Left at the first recording stays there');
    await press(previous);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer[open] .shot-count').textContent`), '1 of 3', 'the Previous arrow is off at the first recording');

    await send('Emulation.setDeviceMetricsOverride', { width: 520, height: 720, deviceScaleFactor: 1, mobile: false });
    await frame();
    assert.equal(await evaluate(clear), true, 'at 520 px the arrows stay on screen and below the picture');
    await press(next);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .rec-hands')`);
    assert.equal(await evaluate(clear), true, 'at 520 px the arrows stay below the Hands transport');
    await shot('viewer-arrows-hands-520');
  });
});

// Reported: "also i need button to copy image in clipboard similar to this", pointing at a code block's copy button and
// its Copied notice. The picture read back from the clipboard is the eye on screen at full resolution: the fixture's eyes
// are 40 x 40, the left pure red and the right pure blue, and Compare copies the left eye.
test('Copy image beside More options copies the eye on screen at full resolution and says Copied, says Copy failed when the clipboard refuses, and a Hands take has no copy button', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  const now = Date.now();
  await seed('station', 'sbs', 80, now - 60000);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { until, press, shot, frame } = realInput({ evaluate, send });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: handsStandIn(now - 30000) });
    const origin = new URL(panel.url).origin;
    await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin });
    const tile = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card', copy = 'dialog.shot-viewer [aria-label="Copy image"]';
    const pasted = `(async () => { const [item] = await navigator.clipboard.read(); const image = await createImageBitmap(await item.getType('image/png'));
      const c = new OffscreenCanvas(image.width, image.height).getContext('2d'); c.drawImage(image, 0, 0);
      return [image.width, image.height, ...c.getImageData(image.width / 2, image.height / 2, 1, 1).data.slice(0, 3)]; })()`;
    // The shown notice's words, and whether it sits just left of the button on its centre line and inside the window.
    const notice = `(() => { const p = document.querySelector('dialog.shot-viewer .ds-copy-pill.is-shown'); if (!p) return null;
      const r = p.getBoundingClientRect(), b = document.querySelector('${copy}').getBoundingClientRect();
      return [p.textContent, r.left >= 0 && r.right <= b.left && b.left - r.right <= 12 && Math.abs(r.top + r.height / 2 - (b.top + b.height / 2)) <= 2]; })()`;
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${tile}').length === 2`);

    await press(tile);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .rec-hands')`);
    assert.equal(await evaluate(`!!document.querySelector('${copy}')`), false, 'a Hands take has no copy button');
    await press('dialog.shot-viewer [aria-label="Next recording"]');
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-frame[data-eye]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog.shot-viewer .shot-actions button[aria-label]')].map(b => b.getAttribute('aria-label'))`), ['Copy image', 'More actions', 'Close'], 'Copy image sits just before More options');

    await press('dialog.shot-viewer .ds-segmented button:nth-child(2)');
    await press(copy);
    await until(`${notice}?.[0] === 'Copied'`);
    assert.deepEqual(await evaluate(notice), ['Copied', true], 'Copied shows just before the button');
    assert.deepEqual(await evaluate(pasted), [40, 40, 0, 0, 255], 'the right eye on screen is copied whole');
    await shot('viewer-copy-1280');
    await press('dialog.shot-viewer .ds-segmented button:nth-child(3)');
    await until(`!!document.querySelector('dialog.shot-viewer .cp-wipe-line')`);
    await press(copy);
    await until(`(${pasted}).then(p => p[2] === 255)`);
    assert.deepEqual(await evaluate(pasted), [40, 40, 255, 0, 0], 'Compare copies the left eye');

    await send('Emulation.setDeviceMetricsOverride', { width: 520, height: 720, deviceScaleFactor: 1, mobile: false });
    await frame();
    await press(copy);
    await until(`${notice}?.[0] === 'Copied'`);
    assert.deepEqual(await evaluate(notice), ['Copied', true], 'at 520 px Copied stays inside the window, before the button');
    await shot('viewer-copy-520');

    await send('Browser.setPermission', { permission: { name: 'clipboard-read' }, setting: 'denied', origin });
    await send('Browser.setPermission', { permission: { name: 'clipboard-write' }, setting: 'denied', origin });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await frame();
    await press(copy);
    await until(`${notice}?.[0] === 'Copy failed'`);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer .ds-copy-pill').classList.contains('err')`), true, 'Copy failed is drawn in the error tone');
    await shot('viewer-copy-failed');
  });
});

// Reported in review: "i dont need this Photo description" under the app's name in the viewer, and the same word for
// Hands. With nothing else to say the header is one line; a real fact (why a photo has one eye, App scene only) stays.
test('the viewer header is the name and platform on one line, and only a one-eye reason or App scene only goes under it, never Photo or Hands', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  const now = Date.now();
  await seed('browser', 'single', 60, now - 60000);
  await seed('headset', 'single', 60, now - 50000, { mono: EYE_FALLBACKS['no-session'] });
  await seed('headset', 'sbs', 80, now - 40000, { scene: 'app' });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { until, press, shot } = realInput({ evaluate, send });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: handsStandIn(now - 30000) });
    const tile = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card', next = 'dialog.shot-viewer [aria-label="Next recording"]';
    // The header's lines from the top, and whether the name block is exactly as tall as its first line.
    const header = `(() => { const title = document.querySelector('dialog.shot-viewer[open] .shot-title'); if (!title) return null;
      return [[...title.children].map(line => line.textContent), title.getBoundingClientRect().height === title.firstElementChild.getBoundingClientRect().height]; })()`;
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${tile}').length === 4`);

    await press(tile);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .rec-hands')`);
    assert.deepEqual(await evaluate(header), [['PinchDesktop'], true], 'a Hands take shows its name and platform alone');
    await press(next);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-frame[data-layout="sbs"]')`);
    assert.deepEqual(await evaluate(header), [['SampleHeadset', 'App scene only'], false], 'App scene only is the only words under the name');
    await press(next);
    await until(`${header}?.[0][0] === 'SampleHeadset' && !document.querySelector('dialog.shot-viewer[open] .shot-frame[data-layout="sbs"]')`);
    assert.deepEqual(await evaluate(header), [['SampleHeadset', `Mono · ${EYE_FALLBACKS['no-session']}`], false], 'a one-eye photo says only why');
    await shot('viewer-header-mono');
    await press(next);
    await until(`${header}?.[0][0] === 'SampleBrowser'`);
    assert.deepEqual(await evaluate(header), [['SampleBrowser'], true], 'a photo with nothing more to say is one line');
    await shot('viewer-header-photo');
  });
});

// Reported on a Headset run: the camera kept disappearing from the run bar while the app launched and ran, and its icon
// was too big and should be 10% smaller. The camera used to move into the header's run control, hidden on the Apps page,
// whenever either control redrew for a new run state. The Headset stages below are the ones a real Headset run reports.
test('the run bar camera stays on screen on every frame while an app launches and runs, at 90% of the run bar icon size', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, project } = await fixture(t, { name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr', display: 'desktop', inputs: ['mouse'] });
  await fs.mkdir(path.join(project, 'dist'));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<h1>Sample</h1>');
  // The preview browser is a stand-in: this test is about the panel page, and a real browser window would cover the screen.
  let preview: (EventEmitter & { pid: number; exitCode: number | null }) | null = null;
  panel.panel.launchBrowser = async () => (preview = Object.assign(new EventEmitter(), { pid: 43210, exitCode: null })) as any;
  const runner = panel.panel.runner as any;
  runner.kill = async () => { if (preview) { preview.exitCode = 0; preview.emit('close', 0); } };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 250; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    const shot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    // A slow runner delivers the Recordings stylesheet after the page has drawn the camera, as it did when this test read
    // 24 px beside 24 px; holding the sheet back 1.5 s makes that happen on every run.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{const real = Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype, 'href');
      Object.defineProperty(HTMLLinkElement.prototype, 'href', { ...real, set(value) { if (String(value).endsWith('/recordings.css')) setTimeout(() => real.set.call(this, value), 1500); else real.set.call(this, value); } });}` });
    await navigate(new URL('/', panel.url).href, `!!([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample')))`);
    await evaluate(`([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample'))).click()`);
    const camera = `document.querySelector('#run-dock .ds-run-control button[aria-label="Take photo"]')`;
    const start = `document.querySelector('#run-dock button.ds-run-button[aria-label="Start"]')`;
    await until(`!!${camera} && !!${start} && !${start}.disabled`);
    const size = (button: string) => `${button}.querySelector('svg').getBoundingClientRect().width`;
    const pause = `document.querySelector('#run-dock .ds-run-control .ds-run-pause, #run-dock .ds-run-control [data-run-pause]')`;
    const [cameraIcon, pauseIcon] = [await evaluate(size(camera)) as number, await evaluate(size(pause)) as number];
    // Layout rounds sizes to 1/64 px.
    assert.ok(Math.abs(cameraIcon - 0.9 * pauseIcon) < 1 / 32, `the camera icon is 10% smaller than the other run bar icons: ${cameraIcon} px beside ${pauseIcon} px`);
    // Counts painted frames on which the run bar shows no camera, from before Start until Stop.
    await evaluate(`(()=>{window.cameraGone=[];const look=()=>{const c=${camera},r=c?.getBoundingClientRect();if(!c||!r.width||c.closest('[hidden]'))window.cameraGone.push(document.querySelector('#run-dock .ds-run-status')?.textContent);window.cameraLook=requestAnimationFrame(look)};look()})()`);
    const header = `document.querySelector('.top [data-app-run-header]')`;
    // Each step waits until the run bar shows `status` and, for a step that starts or stops the app's frames, until the
    // header's run control has redrawn for it too, from its own once-a-second read of the run.
    const step = async (readiness: object | null, status: string, redraws = true) => {
      const before = await evaluate(`${header}.dataset.panelRunGeneration`);
      if (readiness) runner.headsetReadiness(preview, readiness);
      await until(`document.querySelector('#run-dock .ds-run-status').textContent.trim() === ${JSON.stringify(status)}${redraws ? ` && ${header}.dataset.panelRunGeneration !== ${JSON.stringify(before)}` : ''}`);
      await evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))');
    };
    await shot('run-bar-ready');
    await evaluate(`${start}.click()`);
    await step(null, 'Running');
    await until(`!!${camera} && !${camera}.disabled`);
    await shot('run-bar-running-browser');
    await step({ stage: 'opening', pageLoaded: false, frameReady: false }, 'Launching');
    await shot('run-bar-launching');
    await step({ stage: 'enter', pageLoaded: true, frameReady: false }, 'Running', false);
    await step({ stage: 'session', pageLoaded: true, frameReady: true }, 'Running');
    await step({ stage: 'immersive', pageLoaded: true, frameReady: true }, 'Running', false);
    await shot('run-bar-running');
    // Leaving immersive and entering it again, as a Headset run does when the person takes the headset off and on.
    await step({ stage: 'enter', pageLoaded: true, frameReady: false }, 'Running');
    await step({ stage: 'immersive', pageLoaded: true, frameReady: true }, 'Running');
    assert.deepEqual(await evaluate('cancelAnimationFrame(window.cameraLook), window.cameraGone'), [], 'no painted frame lacks the camera');
    await evaluate(`document.querySelector('#run-dock button.ds-run-button[aria-label="Stop"]').click()`);
    await until(`!!${start}`);
    await until(`${camera}.disabled`);
  });
});

// Intent: "scroll in recordings drawer need to be fixed and placed on rigth as main scrollbar". The drawer's own tab
// panel scrolls, as Jobs and Logs do: its scrollbar sits at the window's right edge with the page scrollbar's inset,
// never over a tile, the tiles span from the drawer title to the Hide chevron, and they scroll up to the toolbar line and
// down to the status bar instead of being cut short inside the padding.
test('the Recordings drawer scrolls as one panel with its scrollbar at the window edge like the page scrollbar, never over a tile', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  for (let i = 0; i < 14; i++) await seed('browser', 'single', 320, Date.parse('2026-12-30T10:00:00Z') + i * 60000);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { until, frame, shot } = realInput({ evaluate, send });
    await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    const id = 'activity-plugin-bundled-hand-recorder-recordings', tiles = `[...document.getElementById('${id}').querySelectorAll('.shots button[aria-label^="Sample"]')]`;
    await until(`${tiles}.length === 14`);
    await frame();
    await shot('recordings-drawer-scroll-top');
    await until(`!!document.querySelector('.ds-scrollbar-y[aria-controls="${id}"]:not([hidden])')`);
    await frame();
    const x = await evaluate(`(() => {
      const box = e => e.getBoundingClientRect(), list = document.getElementById('${id}'), bar = box(document.querySelector('.ds-scrollbar-y[aria-controls="${id}"]'));
      const shown = ${tiles}.map(box), root = getComputedStyle(document.documentElement);
      return { inset: parseFloat(root.getPropertyValue('--ds-scrollbar-inset')), size: parseFloat(root.getPropertyValue('--ds-scrollbar-size')),
        barEnd: innerWidth - bar.right, barWidth: bar.width, barLeft: bar.left, tilesRight: Math.max(...shown.map(r => r.right)), tilesLeft: Math.min(...shown.map(r => r.left)),
        title: box(document.querySelector('.ds-console-title')).left, chevron: box(document.querySelector('.ds-console-close')).right,
        listTop: box(list).top, listBottom: box(list).bottom, toolbarBottom: box(document.querySelector('.ds-console > .ds-tab-toolbar')).bottom, drawerBottom: box(document.querySelector('.ds-console')).bottom,
        scrollers: [...list.querySelectorAll('*')].filter(e => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight).length };
    })()`) as Record<string, number>;
    const near = (a: number, b: number, what: string, slack = 1) => assert.ok(Math.abs(a - b) <= slack, `${what} ${JSON.stringify(x)}`);
    assert.equal(x.scrollers, 0, `nothing inside the tab panel scrolls on its own ${JSON.stringify(x)}`);
    near(x.barEnd, x.inset, 'the drawer scrollbar sits at the window right edge with the page scrollbar inset');
    near(x.barWidth, x.size, 'the drawer scrollbar is the page scrollbar size');
    assert.ok(x.tilesRight <= x.barLeft, `no tile runs under the drawer scrollbar ${JSON.stringify(x)}`);
    near(x.tilesLeft, x.title, 'the tiles start at the Recordings title', 2);
    near(x.tilesRight, x.chevron, 'the tiles end at the Hide chevron', 2);
    near(x.listTop, x.toolbarBottom, 'the scrolled body starts at the toolbar line');
    near(x.listBottom, x.drawerBottom, 'the scrolled body reaches the drawer bottom');
    await evaluate(`document.getElementById('${id}').scrollTop = 1e6`);
    await frame();
    const end = await evaluate(`(() => { const list = document.getElementById('${id}'), pad = parseFloat(getComputedStyle(list).paddingBottom);
      return { gap: list.getBoundingClientRect().bottom - Math.max(...${tiles}.map(e => e.getBoundingClientRect().bottom)), pad }; })()`) as { gap: number; pad: number };
    assert.ok(end.pad > 0 && Math.abs(end.gap - end.pad) <= 1, `scrolled to the end, the last tiles sit one padding above the drawer bottom, uncut (${JSON.stringify(end)})`);
    await shot('recordings-drawer-scroll-end');
  });
});

// Intent: the approved Recordings card. The captain: "need to be card where it is preview and metadata currently it kind of
// separate things", "lets show icons video photo stere together top right" and "selected need to be not this but bigger
// outline like here so it more prominent on different previews". Each recording is one card, its picture edge to edge under
// the card's border and its name and platform in one row below; stereo and the kind icon share one backing 6 px from the
// top right corner, the kind icon in the corner; the recording opened last keeps a 2 px edge in the interactive colour over
// its picture, also under the pointer, and the viewer's arrows move it; keyboard focus is the button ring outside the card;
// a photo whose file cannot be read says Cannot be shown and keeps its kind icon.
test('each recording is one card: picture edge to edge, marks together top right, a 2 px selected edge the arrows move, the focus ring outside, Cannot be shown for a broken photo', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  const now = Date.now();
  await seed('station', 'sbs', 80, now - 60000);
  const broken = await seed('browser', 'single', 60, now - 40000);
  await fs.writeFile(panel.panel.screenshots.imagePath(broken), 'not a picture');
  await seed('headset', 'single', 60, now - 20000);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { until, press, key, shot, frame } = realInput({ evaluate, send });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: handsStandIn(now - 50000) });
    const tile = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card', cards = `[...document.querySelectorAll('${tile}')]`;
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`${cards}.length === 4 && !!document.querySelector('${tile} .ds-media-empty') && !!document.querySelector('${tile} .rec-skeleton') && ${cards}.filter(c => c.querySelector('img')?.complete).length === 2`);
    await frame();
    await shot('recordings-card-drawer');

    // Newest first: the Headset photo, the broken Browser photo, the Hands take, the Station stereo photo.
    const cardsNow = await evaluate(`${cards}.map(card => { const b = e => e.getBoundingClientRect(), c = b(card), p = b(card.querySelector('.ds-media-card-picture')), l = b(card.querySelector('.ds-media-card-line'));
      const meta = card.querySelector('.ds-media-card-meta'), marks = [...card.querySelectorAll('.ds-media-card-mark')];
      return { text: [card.querySelector('.ds-media-card-name').textContent, meta.textContent],
        edges: [p.left - c.left, c.right - p.right, p.top - c.top, l.top - p.bottom, c.bottom - l.bottom].map(Math.round), metaEnd: Math.round(l.right - b(meta).right),
        pills: card.querySelectorAll('.state').length, rounded: parseFloat(getComputedStyle(card).borderTopLeftRadius) > 0,
        marks: marks.map(m => [m.dataset.corner, [...m.children].map(i => i.getAttribute('aria-label') ?? 'kind')]),
        markAt: marks.map(m => [Math.round(p.right - b(m).right), Math.round(b(m).top - p.top), Math.round(b(m).height)]),
        markOnTop: marks.every(m => { const r = b(m); return m.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }),
        kind: marks[0]?.lastElementChild.innerHTML, empty: card.querySelector('.ds-media-empty')?.textContent ?? null }; })`) as { text: string[]; edges: number[]; metaEnd: number; pills: number; rounded: boolean; marks: unknown[]; markAt: number[][]; markOnTop: boolean; kind: string; empty: string | null }[];
    assert.deepEqual(cardsNow.map(c => c.text), [['Sample', 'Headset'], ['Sample', 'Browser'], ['Pinch', 'Desktop'], ['Sample', 'Station']], 'each card names its recording and then its platform');
    for (const c of cardsNow) {
      assert.deepEqual(c.edges, [1, 1, 1, 0, 1], `the picture runs edge to edge under the card's 1 px border and the name row sits right under it: ${JSON.stringify(c)}`);
      assert.ok(c.metaEnd === 12 && c.pills === 0 && c.rounded, `the platform is plain words at the row's end, no pill, on a rounded card: ${JSON.stringify(c)}`);
      assert.deepEqual(c.markAt, [[6, 6, 22]], `one 22 px backing 6 px from the picture's top right corner: ${JSON.stringify(c)}`);
      assert.ok(c.markOnTop, `the marks are drawn over the picture: ${JSON.stringify(c)}`);
    }
    assert.deepEqual(cardsNow.map(c => c.marks), [[['top-right', ['kind']]], [['top-right', ['kind']]], [['top-right', ['kind']]], [['top-right', ['Stereo', 'kind']]]], 'stereo and the kind icon share the top right backing, the kind icon in the corner, nothing in another corner');
    assert.ok(cardsNow[0].kind === cardsNow[1].kind && cardsNow[0].kind === cardsNow[3].kind && cardsNow[2].kind !== cardsNow[0].kind, 'photos share one kind icon and Hands has its own');
    assert.deepEqual(cardsNow.map(c => c.empty), [null, 'Cannot be shown', null, null], 'only the photo whose file cannot be read says Cannot be shown');

    const colour = (name: string) => evaluate(`(() => { const s = document.createElement('span'); s.style.color = 'var(${name})'; document.body.append(s); const c = getComputedStyle(s).color.match(/[\\d.]+/g).slice(0, 3).map(Number); s.remove(); return c; })()`) as Promise<number[]>;
    const blue = await colour('--ds-interactive'), line = await colour('--ds-border-default');
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 12);
    // Pixels of a picture of the page at the given points.
    const pixels = async (points: number[][]) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      return evaluate(`(async () => { const image = new Image(); image.src = 'data:image/png;base64,${data}'; await image.decode();
        const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const g = c.getContext('2d'); g.drawImage(image, 0, 0);
        return ${JSON.stringify(points)}.map(([x, y]) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)]); })()`) as Promise<number[][]>;
    };
    // From each side of the Station card inward, three pixels: across the middle of the picture for the left, top and right
    // sides, across the name row for the bottom.
    const box = await evaluate(`(() => { const r = document.querySelectorAll('${tile}')[3].getBoundingClientRect(), p = document.querySelectorAll('${tile}')[3].querySelector('.ds-media-card-picture').getBoundingClientRect();
      return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), Math.round(p.top + p.height / 2), Math.round(r.left + r.width / 2)]; })()`) as number[];
    const [left, top, right, bottom, middle, centre] = box;
    const sides = () => pixels([0, 1, 2].flatMap(i => [[left + i, middle], [centre, top + i], [right - 1 - i, middle], [centre, bottom - 1 - i]]));
    const rest = await sides();
    assert.ok(near(rest[0], line) && near(rest[4], [255, 0, 0]), `at rest the card has its grey border and the red left eye starts one pixel in: ${JSON.stringify(rest)}`);
    assert.equal(await evaluate(`${cards}.filter(c => c.getAttribute('aria-current') === 'true').length`), 0, 'nothing is selected before a recording opens');

    await press(`${tile}:nth-child(4)`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    assert.equal(await evaluate(`document.querySelectorAll('${tile}')[3].getAttribute('aria-current')`), 'true', 'the open recording is selected');
    await key('Escape');
    await until(`!document.querySelector('dialog.shot-viewer')`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: centre, y: middle });
    await frame();
    const chosen = await sides();
    for (let side = 0; side < 4; side++) {
      assert.ok(near(chosen[side], blue) && near(chosen[4 + side], blue) && !near(chosen[8 + side], blue), `after its viewer closes and under the pointer, the Station card keeps a 2 px edge in the interactive colour on side ${side}: ${JSON.stringify(chosen)}`);
    }
    await shot('recordings-card-selected');

    await press(`${tile}:nth-child(4)`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    await key('ArrowLeft');
    await until(`!!document.querySelector('dialog.shot-viewer[open] .rec-hands')`);
    await key('Escape');
    await until(`!document.querySelector('dialog.shot-viewer')`);
    assert.deepEqual(await evaluate(`${cards}.map(c => c.getAttribute('aria-current'))`), [null, null, 'true', null], 'the arrow moved the selection to the Hands take, and it stays after the viewer closes');

    await evaluate(`document.querySelectorAll('${tile}')[1].focus()`);
    await key('Tab');
    const ring = await evaluate(`(() => { const card = document.querySelectorAll('${tile}')[2], r = card.getBoundingClientRect();
      return { focused: document.activeElement === card && card.matches(':focus-visible'), x: Math.round(r.left), y: Math.round(r.top + r.height / 2) }; })()`) as { focused: boolean; x: number; y: number };
    assert.equal(ring.focused, true, 'Tab reaches the next card with keyboard focus');
    const [outline, gap, edge] = await pixels([[ring.x - 3, ring.y], [ring.x - 1, ring.y], [ring.x, ring.y]]);
    assert.ok(near(outline, blue) && !near(gap, blue) && near(edge, blue), `the focus ring is drawn 2 px outside the card, apart from its selected edge: ${JSON.stringify([outline, gap, edge])}`);
    await shot('recordings-card-focus');
  });
});

// Asked for: the empty Screenshots tab says just "No recordings yet." and sits centered, as Debug's empty text does.
test('Screenshots with none yet says No screenshots yet, centered in the tab', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel } = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button[data-id="projects/unsorted/sample"], #projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`!!document.querySelector('#activity-plugin-bundled-hand-recorder-recordings .shots > .empty-note')`);
    assert.equal(await evaluate(`document.querySelector('#activity-plugin-bundled-hand-recorder-recordings .shots > .empty-note').textContent`), 'No recordings yet.');
    const centered = `(() => {
      const note = document.querySelector('#activity-plugin-bundled-hand-recorder-recordings .shots > .empty-note'), range = document.createRange();
      range.selectNodeContents(note);
      const text = range.getBoundingClientRect(), box = note.getBoundingClientRect();
      return { x: Math.abs(text.left + text.width / 2 - (box.left + box.width / 2)), y: Math.abs(text.top + text.height / 2 - (box.top + box.height / 2)) };
    })()`;
    const offset = await evaluate(centered) as { x: number; y: number };
    assert.ok(offset.x <= 2 && offset.y <= 2, `the empty text is centered (off by ${JSON.stringify(offset)})`);
    // Asked for: the platform dropdown is centered across the whole header, not just its middle slot.
    const dropdownOffset = await evaluate(`(() => {
      const header = document.querySelector('#activity-plugin-bundled-hand-recorder-recordings-center').closest('.ds-tab-toolbar').getBoundingClientRect(), buttons = [...document.querySelectorAll('#activity-plugin-bundled-hand-recorder-recordings-center .dropdown-btn')].map(b => b.getBoundingClientRect()), left = buttons[0].left, right = buttons.at(-1).right;
      return Math.abs((left + right) / 2 - (header.left + header.width / 2));
    })()`) as number;
    assert.ok(dropdownOffset <= 2, `the two filter dropdowns are centered in the header (off by ${dropdownOffset}px)`);
    if (process.env.XRB_EVIDENCE_DIR) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, 'screenshots-empty.png'), Buffer.from(data, 'base64'));
    }
  });
});

// Intent (XR2-968 prototype): the capture slot waits disabled while no app runs, and while a Hands recording runs the run
// status reads "Recording 0:01" and counts each second. The Recorder's state is a stand-in reading 1 s elapsed.
test('the capture slot is disabled with no app and the run status counts a Hands recording in seconds', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, project } = await fixture(t, { name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr', display: 'desktop', inputs: ['mouse'] });
  await fs.mkdir(path.join(project, 'dist'));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<h1>Sample</h1>');
  let preview: (EventEmitter & { pid: number; exitCode: number | null }) | null = null;
  panel.panel.launchBrowser = async () => (preview = Object.assign(new EventEmitter(), { pid: 43211, exitCode: null })) as any;
  (panel.panel.runner as any).kill = async () => { if (preview) { preview.exitCode = 0; preview.emit('close', 0); } };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 250; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    const shot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1280, height: 56, scale: 1 } }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const nativeFetch = window.fetch;
      window.fetch = async (...args) => {
        if (new URL(args[0], location.href).pathname.endsWith('hand-recorder/state')) return new Response(JSON.stringify({ entries: [], capture: { busy: false, phase: 'idle', targets: [{ headerId: 'h', targetEpoch: 1, eligible: true, reason: '', platform: 'desktop' }], take: window.recording ? { id: 'take-1', headerId: 'h', elapsedMs: 1000, maxMs: 60000 } : null }, playback: { busy: false, phase: 'idle', revision: 1, selected: null }, playbackAvailable: false }), { headers: { 'content-type': 'application/json' } });
        return nativeFetch(...args);
      };` });
    await navigate(new URL('/', panel.url).href, `!!([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample')))`);
    await evaluate(`([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample'))).click()`);
    const slot = `document.querySelector('#run-dock .ds-run-control .shot-camera')`;
    const status = `document.querySelector('#run-dock .ds-run-status').textContent.trim()`;
    await until(`!!${slot} && ${status} === 'Ready'`);
    assert.equal(await evaluate(`${slot}.disabled`), true, 'the slot waits while no app runs');
    await shot('slot-disabled');
    await evaluate('window.recording = true');
    await evaluate(`document.querySelector('#run-dock button.ds-run-button[aria-label="Start"]').click()`);
    await until(`${status} === 'Running' || /^Recording 0:0[1-9]$/.test(${status})`);
    await until(`/^Recording 0:0[1-9]$/.test(${status})`);
    assert.equal(await evaluate(`${slot}.classList.contains('recorder-record')`), true, 'the pressed slot is red');
    await shot('slot-recording');
    await evaluate(`document.querySelector('#run-dock button.ds-run-button[aria-label="Stop"]').click()`);
  });
});
