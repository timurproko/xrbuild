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
  const port = await freePort(), panel = createServer({ repo, workspace, port, recordingsRoot: await temporaryDirectory(t, { prefix: 'shots-profile' }) });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  const store = panel.panel.screenshots;
  const seed = async (platform: 'station' | 'browser' | 'headset', layout: 'sbs' | 'single', width: number, takenAt: number, facts: { mono?: string; scene?: 'app'; appName?: string } = {}) => {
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
    key: async (name: 'ArrowLeft' | 'ArrowRight' | 'Enter' | 'Escape' | 'Tab' | 'Space') => {
      const code = { ArrowLeft: 37, ArrowRight: 39, Enter: 13, Escape: 27, Tab: 9, Space: 32 }[name], key = name === 'Space' ? ' ' : name;
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: name, windowsVirtualKeyCode: code, ...(name === 'Enter' ? { text: '\r' } : name === 'Space' ? { text: ' ' } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: name, windowsVirtualKeyCode: code });
      await frame();
    },
    shot: async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    },
  };
}

/**
 * A page script standing in for the Recorder's state, skeleton (frame table), still and range routes: one two-second Hands take named Pinch,
 * taken at `takenAt`. As in the Recorder, a range save needs the take's current revision and gives it a new one; each save
 * is kept in `window.ranges` and `window.answered` counts the answers.
 */
const handsStandIn = (takenAt: number) => `
  const nativeFetch = window.fetch;
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
  const base64 = array => btoa(String.fromCharCode(...new Uint8Array(array.buffer)));
  const joints = new Float32Array(63).fill(NaN); joints.set([0, 0, 0, 0.05, 0.05, 0]);
  let take = { id: 'take-1', name: 'Pinch', duration: 2, in: 0, out: 2, revision: 'r1', createdUtc: new Date(${takenAt}).toISOString(), kinds: ['hands'], platform: 'desktop', origin: 'user' };
  window.fetch = async (...args) => {
    const route = new URL(args[0], location.href).pathname;
    if (route.endsWith('hand-recorder/state')) return json({ entries: [take], capture: { busy: false, phase: 'idle', targets: [], take: null }, playback: { busy: false, phase: 'idle', revision: 1, selected: null }, playbackAvailable: false });
    if (route.endsWith('hand-recorder/skeleton')) return json({ durationMs: 2000, bones: [[0, 1]], count: 1, entries: 1, view: { x0: -0.1, y0: -0.1, size: 0.3 }, times: base64(new Float64Array([0])), offsets: base64(new Uint32Array([0, 1])), ids: base64(new Uint32Array([0])), joints: base64(joints) });
    if (route.endsWith('hand-recorder/still')) return json({ id: 'take-1', bones: [[0, 1]], frames: [{ t: 0, hands: [{ handedness: 'right', k: [[0, 0, 0], [0.05, 0.05, 0]] }] }], poster: 0, view: { x0: -0.1, y0: -0.1, size: 0.3 } });
    if (route.endsWith('hand-recorder/range')) {
      const body = JSON.parse(args[1].body); (window.ranges ??= []).push(body);
      await new Promise(done => setTimeout(done, 30));
      window.answered = window.ranges.length;
      if (body.revision !== take.revision) return json({ error: 'Recording changed; reload before editing' }, 409);
      take = { ...take, in: body.in, out: body.out, revision: 'r' + (Number(take.revision.slice(1)) + 1) };
      return json(take);
    }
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
    // The frame has the recording's shape from its details at once but shows the picture only once the image has loaded and
    // decoded; a screenshot before then reads the page through the empty frame. This waits for both and for a drawn frame.
    const painted = async () => {
      const images = `[...document.querySelectorAll('dialog.shot-viewer .shot-frame img')]`;
      await until(`${images}.length > 0 && ${images}.every(i => i.complete && i.naturalWidth > 0)`);
      await evaluate(`Promise.all(${images}.map(i => i.decode())).then(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))`);
    };
    // Colour of the picture's three inner columns at one side of the frame, read from a real screenshot: the fixture's left eye is
    // pure red and its right eye pure blue, so any blue in the left view (or red in the right) is the other eye showing.
    const edge = async (side: 'left' | 'right') => {
      await painted();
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
    const eyes = `[...document.querySelectorAll('dialog.shot-viewer .shot-eyes [role="tab"]')].map(b=>[b.textContent,b.getAttribute('aria-selected')])`;
    assert.deepEqual(await evaluate(eyes), [['Left', 'true'], ['Right', 'false'], ['Compare', 'false']]);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer .shot-count').textContent`), '2 of 2');
    for (const [r, , b] of await edge('right')) assert.ok(b < 40 && r > 200, `the left-eye view shows only the left eye at its right edge: ${r},${b}`);
    await shot('preview-left');
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .shot-eyes [role="tab"]')[1].click()`);
    await until(`document.querySelector('dialog.shot-viewer .shot-frame').dataset.eye === 'right'`);
    for (const [r, , b] of await edge('left')) assert.ok(r < 40 && b > 200, `the right-eye view shows only the right eye at its left edge: ${r},${b}`);
    await shot('preview-right');
    // Compare lays both eyes over each other behind one divider, each with its label.
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .shot-eyes [role="tab"]')[2].click()`);
    await until(`document.querySelectorAll('dialog.shot-viewer .cp-wipe .shot-frame').length === 2`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog.shot-viewer .cp-wipe-tag')].map(t => t.textContent)`), ['Left eye', 'Right eye']);
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .shot-eyes [role="tab"]')[1].click()`);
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
// or closed by the click that opened it is still in the page: the menu must be the top element where it is drawn. In the
// approved viewer design each row ends in an ellipsis and opens the system's save dialog; a browser without one downloads.
test('More options in the full-screen viewer opens its menu above the viewer at a wide and a phone window, Save… opens the save dialog or downloads without one, and Escape closes the menu before the viewer', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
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
    // The width, height and centre colour of a saved PNG.
    const look = (source: string) => `(async () => { const image = await createImageBitmap(${source}); const c = new OffscreenCanvas(image.width, image.height).getContext('2d'); c.drawImage(image, 0, 0);
      return [image.width, image.height, ...c.getImageData(image.width / 2, image.height / 2, 1, 1).data.slice(0, 3)]; })()`;
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    const tile = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card';
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`!!document.querySelector('${tile}')`);
    for (const [width, height] of [[1280, 760], [390, 700]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await frame();
      await press(tile);
      await until(`!!document.querySelector('dialog.shot-viewer[open]')`);

      await press(more);
      assert.equal(await evaluate(onTop), true, `at ${width} px the menu opens on the press and is drawn above the viewer`);
      assert.equal(await evaluate(rows), 'Save left eye…,Save right eye…,Delete');
      await shot(`viewer-menu-${width}`);
      await press(more);
      assert.equal(await evaluate(`document.querySelector('${menu}').hidden`), true, 'a second press on More options closes the menu');

      // Keyboard: Enter opens the menu on its first row; Escape closes the menu and returns to the button, then closes the viewer.
      await evaluate(`document.querySelector('${more}').focus()`);
      await key('Enter');
      assert.equal(await evaluate(onTop), true, `at ${width} px Enter opens the menu above the viewer`);
      assert.equal(await evaluate(`document.activeElement.textContent`), 'Save left eye…');
      await key('Escape');
      assert.equal(await evaluate(`document.querySelector('${menu}').hidden && !!document.querySelector('dialog.shot-viewer[open]') && document.activeElement === document.querySelector('${more}')`), true, 'the first Escape closes only the menu');
      await key('Escape');
      await until(`!document.querySelector('dialog.shot-viewer')`);
    }

    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await press(tile);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    // No test can answer the system's save dialog, so a stand-in takes its place: it keeps what the viewer offered and wrote.
    await evaluate(`window.showSaveFilePicker = async options => { window.offered = options; const parts = [];
      return { createWritable: async () => ({ write: async blob => { parts.push(blob); }, close: async () => { window.written = new Blob(parts); } }) }; }`);
    await press(more);
    await press(`${menu} [role="menuitem"]:nth-child(2)`);
    await until(`!!window.written`);
    assert.deepEqual(await evaluate(`[window.offered.suggestedName, window.offered.types[0].accept['image/png'].join()]`), ['Sample-right.png', '.png'], 'the dialog offers the name and type a download used');
    // The fixture's right eye is pure blue and 40 x 40: the saved picture is that half at full resolution.
    assert.deepEqual(await evaluate(look('window.written')), [40, 40, 0, 0, 255], 'Save right eye… writes the right eye');
    assert.equal(await evaluate(`document.activeElement === document.querySelector('dialog.shot-viewer[open]')`), true, 'after the row runs, focus is back on the viewer');

    await evaluate(`delete window.showSaveFilePicker`);
    await press(more);
    await press(`${menu} [role="menuitem"]:nth-child(1)`);
    let saved = '';
    for (let i = 0; i < 150 && !saved; i++) { saved = (await fs.readdir(downloads)).find(name => name.endsWith('.png')) ?? ''; if (!saved) await sleep(40); }
    assert.equal(saved, 'Sample-left.png', 'without a save dialog, Save left eye… downloads the left eye');
    const picture = (await fs.readFile(path.join(downloads, saved))).toString('base64');
    assert.deepEqual(await evaluate(look(`await (await fetch('data:image/png;base64,${picture}')).blob()`)), [40, 40, 255, 0, 0]);
  });
});

// Reported: "it shows 3 of 7 bnut i dont see navigation arrows". In the approved viewer design the arrows sit beside the
// count in one bar over the recording's lower edge, which also holds a Hands take's Play and timeline, and the bar leaves
// after 2.5 s without input. A pointer press hands focus back to the viewer, so Left and Right step right after any click;
// a key press on an arrow keeps focus on that arrow. The Recorder's state is a stand-in listing one Hands take between the
// two photos, so the arrows cross from a photo to a take and back.
test('the viewer bar holds previous and next arrows beside the count that step across photos and Hands, are off at the first and last recording, Left and Right do the same after any click, and the bar leaves after 2.5 s idle', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  const now = Date.now();
  await seed('station', 'sbs', 80, now - 60000);
  await seed('browser', 'single', 60, now - 30000);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { until, press, key, shot, frame } = realInput({ evaluate, send });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: handsStandIn(now - 45000) });
    const tile = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card', viewer = `document.querySelector('dialog.shot-viewer[open]')`;
    const previous = 'dialog.shot-viewer [aria-label="Previous recording"]', next = 'dialog.shot-viewer [aria-label="Next recording"]';
    // The count, whether Previous and Next are on, the open recording's platform or Hands, and what holds focus.
    const where = `(() => { const v = ${viewer}; if (!v) return null;
      return [v.querySelector('.shot-count').textContent, !v.querySelector('[aria-label="Previous recording"]').disabled, !v.querySelector('[aria-label="Next recording"]').disabled,
        v.querySelector('.shot-stage > .rec-skeleton') ? 'hands' : v.querySelector('.shot-title .state').textContent, document.activeElement === v ? 'viewer' : document.activeElement?.getAttribute('aria-label') ?? null]; })()`;
    // The bar sits inside the stage within 16 px of its lower edge; both arrows are the element drawn at their own centre,
    // inside the bar and the window, within 16 px of the count on its own side, and clear of the compare handle and the timeline.
    const clear = `(() => { const v = ${viewer}, stage = v.querySelector('.shot-stage').getBoundingClientRect(), bar = v.querySelector('.shot-overlay').getBoundingClientRect();
      if (!(bar.left >= stage.left && bar.right <= stage.right && bar.top >= stage.top && bar.bottom <= stage.bottom && stage.bottom - bar.bottom <= 16 && bar.bottom <= innerHeight)) return false;
      const guarded = [...v.querySelectorAll('.cp-wipe-handle, .ds-timeline')].map(e => e.getBoundingClientRect());
      const count = v.querySelector('.shot-count').getBoundingClientRect(), [back, ahead] = [...v.querySelectorAll('.shot-nav button')].map(b => b.getBoundingClientRect());
      if (!(count.left - back.right >= 0 && count.left - back.right <= 16 && ahead.left - count.right >= 0 && ahead.left - count.right <= 16)) return false;
      return [...v.querySelectorAll('.shot-nav button')].every(b => { const r = b.getBoundingClientRect();
        return r.width > 0 && r.top >= bar.top && r.bottom <= bar.bottom && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
          && guarded.every(g => r.top >= g.bottom || r.bottom <= g.top || r.left >= g.right || r.right <= g.left); }); })()`;
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${tile}').length === 3`);

    await press(tile);
    await until(`!!${viewer}`);
    assert.deepEqual(await evaluate(where), ['1 of 3', false, true, 'Browser', 'viewer'], 'the newest recording is first: Previous is off, Next is on, and the viewer holds focus');
    assert.equal(await evaluate(clear), true, 'the arrows are drawn on top, in the bar over the picture');
    await shot('viewer-arrows-first');
    await press(next);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-stage > .rec-skeleton')`);
    assert.deepEqual(await evaluate(where), ['2 of 3', true, true, 'hands', 'viewer'], 'Next opens the Hands take, and the press hands focus back to the viewer');
    assert.equal(await evaluate(clear), true, 'the arrows stay clear of the Hands timeline');
    await shot('viewer-arrows-hands');
    // Tab walks the header, the timeline, Play, Repeat and the arrows in that order.
    const order: string[] = [];
    for (let i = 0; i < 9; i++) { await key('Tab'); order.push(await evaluate(`document.activeElement.getAttribute('aria-label')`)); }
    assert.deepEqual(order, ['More actions', 'Close', 'Position', 'In', 'Out', 'Pause', 'Repeat', 'Previous recording', 'Next recording']);
    // Enter on the focused arrow steps to the last recording, where Next turns off and focus moves to Previous.
    await key('Enter');
    await until(`document.querySelector('dialog.shot-viewer[open] .shot-count')?.textContent === '3 of 3'`);
    assert.deepEqual(await evaluate(where), ['3 of 3', true, false, 'Station', 'Previous recording'], 'the last recording turns Next off');
    await press('dialog.shot-viewer .shot-eyes [role="tab"]:nth-child(3)');
    await until(`!!document.querySelector('dialog.shot-viewer .cp-wipe-line')`);
    assert.equal((await evaluate(where))[4], 'viewer', 'a press on the eye switch hands focus back to the viewer');
    assert.equal(await evaluate(clear), true, 'the arrows stay off the compare handle');
    await shot('viewer-arrows-last-compare');
    await key('ArrowRight');
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer[open] .shot-count').textContent`), '3 of 3', 'Right at the last recording stays there');
    await key('ArrowLeft');
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-stage > .rec-skeleton')`);
    await key('ArrowLeft');
    await until(`document.querySelector('dialog.shot-viewer[open] .shot-count')?.textContent === '1 of 3'`);
    await key('ArrowLeft');
    assert.deepEqual((await evaluate(where) as unknown[]).slice(0, 4), ['1 of 3', false, true, 'Browser'], 'Left at the first recording stays there');
    await press(previous);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer[open] .shot-count').textContent`), '1 of 3', 'the Previous arrow is off at the first recording');

    // With the pointer off the bar and no input for 2.5 s, the bar and the pointer leave the stage; a move brings them back.
    const corner = await evaluate(`(() => { const r = ${viewer}.querySelector('.shot-stage').getBoundingClientRect(); return { x: r.left + 20, y: r.top + 20 }; })()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...corner });
    await until(`${viewer}.hasAttribute('data-idle')`);
    await until(`getComputedStyle(${viewer}.querySelector('.shot-overlay')).opacity === '0'`);
    assert.deepEqual(await evaluate(`[getComputedStyle(${viewer}.querySelector('.shot-overlay')).pointerEvents, getComputedStyle(${viewer}.querySelector('.shot-stage')).cursor]`), ['none', 'none']);
    await shot('viewer-idle');
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: corner.x + 40, y: corner.y + 40 });
    await until(`!${viewer}.hasAttribute('data-idle')`);

    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 700, deviceScaleFactor: 1, mobile: false });
    await frame();
    assert.equal(await evaluate(clear), true, 'at 390 px the arrows stay on screen in the bar');
    await press(next);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-stage > .rec-skeleton')`);
    assert.equal(await evaluate(clear), true, 'at 390 px the arrows stay clear of the Hands timeline');
    await shot('viewer-arrows-hands-390');
  });
});

// Reported: "also i need button to copy image in clipboard similar to this", pointing at a code block's copy button and
// its Copied notice, and later "label should appers before button as we have in log black modules". The notice sits 6 px
// before the button on the header's row; only where it would reach the eye switch or the name, a stereo photo at phone
// width, does it drop under the button. The picture read back from the clipboard is the eye on screen at full resolution:
// the fixture's eyes are 40 x 40, the left pure red and the right pure blue, and Compare copies the left eye.
test('Copy image beside More options copies the eye on screen at full resolution, says Copied before the button or under it where the row is full, says Copy failed when the clipboard refuses, and a Hands take has no copy button', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  const now = Date.now();
  await seed('station', 'sbs', 80, now - 60000);
  await seed('browser', 'single', 60, now - 45000);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { until, press, shot, frame } = realInput({ evaluate, send });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: handsStandIn(now - 30000) });
    const origin = new URL(panel.url).origin;
    await send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin });
    const tile = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card', copy = 'dialog.shot-viewer [aria-label="Copy image"]';
    const next = 'dialog.shot-viewer [aria-label="Next recording"]', eye = (n: number) => `dialog.shot-viewer .shot-eyes [role="tab"]:nth-child(${n})`;
    const pasted = `(async () => { const [item] = await navigator.clipboard.read(); const image = await createImageBitmap(await item.getType('image/png'));
      const c = new OffscreenCanvas(image.width, image.height).getContext('2d'); c.drawImage(image, 0, 0);
      return [image.width, image.height, ...c.getImageData(image.width / 2, image.height / 2, 1, 1).data.slice(0, 3)]; })()`;
    // The shown notice's words; whether it is on the header's row or under the button; whether it is in its place (on the
    // row 6 px before the button and centred on it, or under the header with its right edge on the button's) inside the
    // window and clear of the eye switch and the name; and the header's height.
    const notice = `(() => { const p = document.querySelector('dialog.shot-viewer .ds-copy-pill.is-shown'); if (!p) return null;
      const r = p.getBoundingClientRect(), b = document.querySelector('${copy}').getBoundingClientRect(), bar = document.querySelector('dialog.shot-viewer .shot-bar').getBoundingClientRect();
      const parts = [...document.querySelectorAll('dialog.shot-viewer .shot-eyes [role="tablist"], dialog.shot-viewer .shot-title strong')].map(e => e.getBoundingClientRect());
      const below = p.hasAttribute('data-below');
      const placed = below ? Math.abs(r.right - b.right) <= 1 && r.top >= bar.bottom : Math.abs(b.left - r.right - 6) <= 1 && Math.abs(r.top + r.height / 2 - (b.top + b.height / 2)) <= 1;
      const apart = parts.every(e => r.left >= e.right || r.right <= e.left || r.top >= e.bottom || r.bottom <= e.top);
      return [p.textContent, below ? 'below' : 'row', placed && apart && r.left >= 0 && r.right <= innerWidth, bar.height === document.querySelector('.ds-app-bar').getBoundingClientRect().height]; })()`;
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${tile}').length === 3`);

    await press(tile);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-stage > .rec-skeleton')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog.shot-viewer .shot-actions button[aria-label]')].map(b => b.getAttribute('aria-label'))`), ['More actions', 'Close'], 'a Hands take has no copy button');
    await press(next);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-frame[data-layout="single"]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog.shot-viewer .shot-actions button[aria-label]')].map(b => b.getAttribute('aria-label'))`), ['Copy image', 'More actions', 'Close'], 'Copy image sits just before More options');
    await press(next);
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-frame[data-layout="sbs"]')`);

    await press(eye(2));
    await press(copy);
    await until(`${notice}?.[0] === 'Copied'`);
    assert.deepEqual(await evaluate(notice), ['Copied', 'row', true, true], 'Copied shows just before the button on the row');
    assert.deepEqual(await evaluate(pasted), [40, 40, 0, 0, 255], 'the right eye on screen is copied whole');
    await shot('viewer-copy-1280');
    await press(eye(3));
    await until(`!!document.querySelector('dialog.shot-viewer .cp-wipe-line')`);
    await press(copy);
    await until(`(${pasted}).then(p => p[2] === 255)`);
    assert.deepEqual(await evaluate(pasted), [40, 40, 255, 0, 0], 'Compare copies the left eye');

    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 700, deviceScaleFactor: 1, mobile: false });
    await frame();
    await press(copy);
    await until(`${notice}?.[0] === 'Copied'`);
    assert.deepEqual(await evaluate(notice), ['Copied', 'below', true, true], 'at 390 px the eye switch fills the row, so Copied drops under the button');
    await shot('viewer-copy-390-stereo');
    await press('dialog.shot-viewer [aria-label="Previous recording"]');
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-frame[data-layout="single"]')`);
    await press(copy);
    await until(`${notice}?.[0] === 'Copied'`);
    assert.deepEqual(await evaluate(notice), ['Copied', 'row', true, true], 'at 390 px a mono photo has room, so Copied stays before the button');
    await shot('viewer-copy-390-mono');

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

// Reported in review: "i dont need this Photo description" under the app's name in the viewer, and "if not additional
// option three dots header still same height not jumps". Then asked: "make height of header on preview same as normal
// header so it less jumps between states" and "use same text style position for title so it less jumps". The viewer's
// header is the main header's height at every width; its name has the text style, left edge and baseline of "XR Build"
// and shortens with an ellipsis before the eye switch; its last button ends at the main header's inner right edge; and the
// recording, Compare and the Hands bar fit under it. Asked too: "i dont need tooltip with Photo show in tooltip date of
// creation date time": a tile's hint is the date and time it was made in local time, then a photo's one fact.
test('the viewer header has the main header\'s height, its name the style, left edge and baseline of XR Build, at a wide and a phone window, the recording fills the rest, and a tile hint is its date and time', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  const LONG = 'Kitchen Configurator Showroom Preview';
  await seed('browser', 'single', 60, Date.parse('2026-12-30T09:00:00Z'));
  await seed('headset', 'single', 60, Date.parse('2026-12-30T09:30:00Z'), { mono: EYE_FALLBACKS['no-session'] });
  await seed('headset', 'sbs', 80, Date.parse('2026-12-30T10:00:00Z'), { scene: 'app', appName: LONG });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { until, press, key, shot, frame } = realInput({ evaluate, send });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: handsStandIn(Date.parse('2026-12-30T10:30:00Z')) });
    // The hints below are typed in this zone and language; Berlin is an hour ahead of UTC in December.
    await send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Berlin' });
    await send('Emulation.setLocaleOverride', { locale: 'en-US' });
    const tile = '#activity-plugin-bundled-hand-recorder-recordings .ds-media-card', next = 'dialog.shot-viewer [aria-label="Next recording"]';
    // The viewer's name and words, then its header against the main header under it: the two heights, the left edge, top
    // and bottom of the first words (the same font draws the same baseline at the same top), the text style, and the last
    // button's distance from the window's right edge against the main header's inner right edge. Then whether the stage
    // starts at the header's lower edge and reaches the viewer's other three edges, whether the name shortens before the
    // eye switch, and whether each part of the bar over the stage lies inside it apart from the others.
    const header = `(() => { const v = document.querySelector('dialog.shot-viewer[open]'); if (!v) return null;
      const main = document.querySelector('.ds-app-bar'), brand = main.querySelector('.ds-brand'), name = v.querySelector('.shot-title strong');
      const words = node => { const range = document.createRange(); range.selectNodeContents(node.firstChild); const r = range.getBoundingClientRect(); return [r.left, r.top, r.bottom].map(n => Math.round(n * 2) / 2); };
      const style = node => { const s = getComputedStyle(node); return [s.fontFamily, s.fontSize, s.fontWeight, s.lineHeight, s.letterSpacing, s.color]; };
      const bar = v.querySelector('.shot-bar').getBoundingClientRect(), stage = v.querySelector('.shot-stage').getBoundingClientRect(), box = v.getBoundingClientRect();
      const left = box.left + v.clientLeft, top = box.top + v.clientTop, near = (a, b) => Math.abs(a - b) < 1;
      const buttons = [...v.querySelectorAll('.shot-actions button')], end = buttons.at(-1).getBoundingClientRect().right;
      const eyes = v.querySelector('.shot-eyes .ds-secondary-tabs')?.getBoundingClientRect();
      const overlay = v.querySelector('.shot-overlay').getBoundingClientRect(), parts = [...v.querySelectorAll('.shot-overlay-row > *')].map(p => p.getBoundingClientRect());
      const inside = r => r.left >= overlay.left && r.right <= overlay.right && r.top >= overlay.top && r.bottom <= overlay.bottom;
      const apart = parts.every((a, i) => parts.every((b, j) => i === j || a.right <= b.left || b.right <= a.left));
      return { label: v.getAttribute('aria-label'), words: v.querySelector('.shot-title').textContent,
        height: [bar.height, main.getBoundingClientRect().height], edge: [words(name), words(brand)], style: [style(name), style(brand)],
        right: [innerWidth - end, parseFloat(getComputedStyle(main).paddingRight)],
        stage: near(stage.top, bar.bottom) && near(stage.left, left) && near(stage.right, left + v.clientWidth) && near(stage.bottom, top + v.clientHeight),
        fits: (!eyes || name.getBoundingClientRect().right <= eyes.left) && (name.scrollWidth <= name.clientWidth || getComputedStyle(name).textOverflow === 'ellipsis'),
        shortened: name.scrollWidth > name.clientWidth, bar: parts.every(inside) && apart }; })()`;
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${tile}').length === 4`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('${tile}')].map(t => (t.getAttribute('data-tooltip') ?? '').replace(/\\s/g, ' '))`),
      ['Dec 30, 2026, 11:30 AM', 'Dec 30, 2026, 11:00 AM · App scene only', `Dec 30, 2026, 10:30 AM · Mono · ${EYE_FALLBACKS['no-session']}`, 'Dec 30, 2026, 10:00 AM'],
      'each tile\'s hint is when it was made in local time, then a photo\'s one fact');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('${tile}')].map(t => t.getAttribute('aria-label'))`),
      ['Pinch, Desktop, Hands', `${LONG}, Headset, Photo`, 'Sample, Headset, Photo', 'Sample, Browser, Photo'], 'the kind stays in each tile\'s accessible name');

    for (const [width, height] of [[1280, 760], [390, 700]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await frame();
      await press(tile);
      await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-stage > .rec-skeleton')`);
      const seen = [await evaluate(header)];
      await shot(`viewer-header-hands-${width}`);
      for (const layout of ['sbs', 'single', 'single']) {
        const count = seen.length;
        await press(next);
        await until(`document.querySelector('dialog.shot-viewer[open] .shot-count')?.textContent === '${count + 1} of 4' && !!document.querySelector('dialog.shot-viewer[open] .shot-frame[data-layout="${layout}"]')`);
        seen.push(await evaluate(header));
        await shot(`viewer-header-${count + 1}-${width}`);
      }
      assert.deepEqual(seen.map(s => [s.label, s.words]), [['Pinch Hands take', 'PinchDesktop'], [`${LONG} photo`, `${LONG}Headset`], ['Sample photo', 'SampleHeadset'], ['Sample photo', 'SampleBrowser']]);
      for (const s of seen) {
        assert.equal(s.height[0], s.height[1], `at ${width} px the ${s.label} header has the main header's height: ${JSON.stringify(s)}`);
        assert.deepEqual(s.edge[0], s.edge[1], `at ${width} px the ${s.label} name starts at the left edge and on the line of XR Build: ${JSON.stringify(s)}`);
        assert.deepEqual(s.style[0], s.style[1], `the ${s.label} name has the text style of XR Build: ${JSON.stringify(s)}`);
        assert.equal(s.right[0], s.right[1], `at ${width} px the ${s.label} last button ends at the main header's inner right edge: ${JSON.stringify(s)}`);
        assert.ok(s.stage && s.fits && s.bar, `at ${width} px the ${s.label} recording fills the rest, the name stops before the eye switch and the bar's parts fit apart: ${JSON.stringify(s)}`);
      }
      assert.equal(seen[1].shortened, width < 1280, `the long name shortens with an ellipsis only where the row is too narrow: ${JSON.stringify(seen[1])}`);
      // Compare fits under the header too: the divider's handle is on screen and is what a press there reaches.
      await press(`${next.replace('Next', 'Previous')}`);
      await press(`${next.replace('Next', 'Previous')}`);
      await until(`document.querySelector('dialog.shot-viewer[open] .shot-count')?.textContent === '2 of 4'`);
      await press('dialog.shot-viewer .shot-eyes [role="tab"]:nth-child(3)');
      await until(`!!document.querySelector('dialog.shot-viewer .cp-wipe-handle')`);
      assert.equal(await evaluate(`(() => { const v = document.querySelector('dialog.shot-viewer[open]'), stage = v.querySelector('.shot-stage').getBoundingClientRect(), wipe = v.querySelector('.cp-wipe').getBoundingClientRect(), h = v.querySelector('.cp-wipe-handle').getBoundingClientRect();
        return wipe.top >= stage.top - 0.5 && wipe.bottom <= stage.bottom + 0.5 && v.querySelector('[role="separator"]').contains(document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2)); })()`), true, `at ${width} px Compare fits under the header and its handle can be pressed`);
      await shot(`viewer-header-compare-${width}`);
      await key('Escape');
      await until(`!document.querySelector('dialog.shot-viewer')`);
    }
  });
});

// The approved viewer design: In and Out are handles on the one timeline that a drag moves in 100 ms steps. Each move
// saves through the take's range request in seconds, and since each save changes the take's revision, each carries the
// revision the last one returned. Then asked: "i need repeat playback toggle button enabled by default": with In and Out
// set, play runs from In to Out; with Repeat on it goes on from In, and with Repeat off it stops at Out, where Play starts
// from In again. Space plays and pauses with no control focused.
test('dragging In and Out moves them in 100 ms steps and saves each range with the revision the last save returned, and play runs from In to Out, again from In with Repeat on and stopping at Out with it off', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel } = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const { until, press, key, frame } = realInput({ evaluate, send });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: handsStandIn(Date.now() - 30000) });
    const input = (name: string) => `Number(document.querySelector('dialog.shot-viewer input[aria-label="${name}"]').value)`;
    const play = `document.querySelector('dialog.shot-viewer .shot-play').getAttribute('aria-label')`;
    const repeat = `document.querySelector('dialog.shot-viewer [aria-label="Repeat"]').getAttribute('aria-pressed')`;
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`!!document.querySelector('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card')`);
    await press('#activity-plugin-bundled-hand-recorder-recordings .ds-media-card');
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-stage > .rec-skeleton') && ${play} === 'Pause'`);
    await key('Space');
    assert.deepEqual(await evaluate(`[${play}, ${input('In')}, ${input('Out')}]`), ['Play', 0, 2000], 'Space pauses the take, which keeps all of itself');

    // Drag a handle from where it is to a share of the track in small moves, as a hand does; the track's ends sit 8 px in,
    // where the position thumb's centre stops.
    const drag = async (edge: 'in' | 'out', to: number) => {
      const { x, y, left, width } = await evaluate(`(() => { const t = document.querySelector('dialog.shot-viewer .ds-timeline').getBoundingClientRect(), h = document.querySelector('dialog.shot-viewer .ds-timeline-handle[data-edge="${edge}"]').getBoundingClientRect();
        return { x: h.left + h.width / 2, y: h.top + h.height / 2, left: t.left + 8, width: t.width - 16 }; })()`) as { x: number; y: number; left: number; width: number };
      const end = left + width * to;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      for (let step = 1; step <= 8; step++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + (end - x) * step / 8, y, button: 'left', buttons: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: end, y, button: 'left', buttons: 0, clickCount: 1 });
      await frame();
    };
    await drag('in', 0.4);
    assert.equal(await evaluate(input('In')), 800, 'In lands on the 100 ms step under the pointer');
    await drag('out', 0.8);
    assert.equal(await evaluate(input('Out')), 1600, 'Out lands on the 100 ms step under the pointer');
    await until(`window.ranges?.at(-1)?.out === 1.6 && window.answered === window.ranges.length`);
    const ranges = await evaluate('window.ranges') as { id: string; revision: string; in: number; out: number }[];
    assert.ok(ranges.length >= 3, `each drag saved, the first more than once: ${ranges.length}`);
    assert.deepEqual(ranges.map(r => r.revision), ranges.map((_, i) => `r${i + 1}`), 'each save carries the revision the one before returned');
    const onStep = (seconds: number) => Math.abs(seconds * 10 - Math.round(seconds * 10)) < 1e-9;
    for (const range of ranges) assert.ok(range.id === 'take-1' && onStep(range.in) && onStep(range.out), `each save is in seconds on a 100 ms step: ${JSON.stringify(range)}`);
    assert.deepEqual([ranges.at(-1)!.in, ranges.at(-1)!.out], [0.8, 1.6]);

    // Space starts from In, since the position is before it. With Repeat on, play reaches Out and goes on from In.
    assert.equal(await evaluate(`document.activeElement === document.querySelector('dialog.shot-viewer[open]')`), true, 'the drag hands focus back to the viewer');
    assert.equal(await evaluate(repeat), 'true', 'Repeat is on');
    await key('Space');
    assert.equal(await evaluate(play), 'Pause');
    assert.ok(await evaluate(input('Position')) >= 800, 'play starts at In');
    await until(`(window.late ||= ${input('Position')} >= 1400) && ${input('Position')} < 1200`);
    assert.equal(await evaluate(play), 'Pause', 'after Out, play goes on from In');
    // With Repeat off, play stops at Out, and Play starts from In again.
    await press('dialog.shot-viewer [aria-label="Repeat"]');
    assert.equal(await evaluate(repeat), 'false');
    await until(`${play} === 'Play'`);
    assert.deepEqual(await evaluate(`[${input('Position')}, document.querySelector('dialog.shot-viewer .shot-time').textContent]`), [1600, '0:01.6 / 0:02.0'], 'play stops at Out, and a take under 10 s shows tenths');
    await press('dialog.shot-viewer .shot-play');
    assert.equal(await evaluate(play), 'Pause');
    const from = await evaluate(input('Position')) as number;
    assert.ok(from >= 800 && from < 1600, `Play at Out starts from In again: ${from}`);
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
// top right corner, the kind icon in the corner; the recording opened last stays selected and the viewer's arrows move
// it; keyboard focus is the button ring outside the card; a photo whose file cannot be read says Cannot be shown and keeps
// its kind icon. A later ask replaced the 2 px selected edge with the sidebar app rows' selected and hovered looks.
test('each recording is one card: picture edge to edge, marks together top right, the sidebar row\'s selected and hovered looks in both themes, a selection the arrows move, the focus ring outside, Cannot be shown for a broken photo', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed, workspace } = await fixture(t);
  // A second app, so the sidebar has a row that is not selected.
  await fs.mkdir(path.join(workspace, 'projects/unsorted/other'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'projects/unsorted/other/xrb-project.json'), JSON.stringify({ name: 'Other', kind: 'app', entry: 'dist' }));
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
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 12);
    // Pixels of a picture of the page at the given points.
    const pixels = async (points: number[][]) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      return evaluate(`(async () => { const image = new Image(); image.src = 'data:image/png;base64,${data}'; await image.decode();
        const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const g = c.getContext('2d'); g.drawImage(image, 0, 0);
        return ${JSON.stringify(points)}.map(([x, y]) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)]); })()`) as Promise<number[][]>;
    };
    assert.equal(await evaluate(`${cards}.filter(c => c.getAttribute('aria-current') === 'true').length`), 0, 'nothing is selected before a recording opens');

    // The look of a card and of a sidebar app row once its colour transitions end: the outline's colour and width, the
    // fill, the corner and any shadow, with the card's and its picture's boxes so a change of look is seen not to move them.
    const SIDEBAR = '#projects button.ds-sidebar-list-item', row = (current: boolean) => `[...document.querySelectorAll('${SIDEBAR}')].find(r => (r.getAttribute('aria-current') === 'true') === ${current})`;
    // Pointer moves start a style transition. Read the current element only once its transition finishes, since a
    // recording update may also remove the original card while the test waits.
    const look = (expr: string, hovered = false) => evaluate(`(async () => { let e;
      for (;;) { e = ${expr}; if (${hovered} && !e.matches(':hover')) { await new Promise(requestAnimationFrame); continue; }
        await Promise.allSettled(e.getAnimations().map(a => a.finished)); if (e.isConnected && e === (${expr})) break; }
      const s = getComputedStyle(e), after = getComputedStyle(e, '::after'), p = e.querySelector('.ds-media-card-picture');
      return { look: [s.borderTopColor, s.borderRightColor, s.borderBottomColor, s.borderLeftColor, s.borderTopWidth, s.backgroundColor, s.borderTopLeftRadius, s.boxShadow, after.content === 'none' ? 'none' : after.boxShadow],
        boxes: [e, p].filter(Boolean).map(b => { const r = b.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }) }; })()`) as Promise<{ look: string[]; boxes: number[][] }>;
    const hover = async (expr: string) => {
      const { x, y } = await evaluate(`(() => { const r = (${expr}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`) as { x: number; y: number };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await frame();
    };
    const away = async () => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 20 }); await frame(); };
    await until(`!!${row(true)} && !!${row(false)}`);
    const station = `document.querySelectorAll('${tile}')[3]`, headset = `document.querySelectorAll('${tile}')[0]`;
    await press(`${tile}:nth-child(4)`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    assert.equal(await evaluate(`${station}.getAttribute('aria-current')`), 'true', 'the open recording is selected');
    await key('Escape');
    await until(`!document.querySelector('dialog.shot-viewer')`);
    // Asked: "make selected and hovered item in drawer has same styles as in left status bar items in terms of color
    // outline". In both themes, a card at rest, hovered, selected and selected under the pointer looks as an app row does
    // in the same state, and nothing moves.
    for (const theme of ['dark', 'light']) {
      await evaluate(`document.documentElement.dataset.theme = '${theme}'`);
      await away();
      const rest = { card: await look(headset), row: await look(row(false)) }, chosen = { card: await look(station), row: await look(row(true)) };
      await hover(headset); const hovered = await look(headset, true);
      await hover(row(false)); const rowHovered = await look(row(false), true);
      await hover(station); const both = await look(station, true);
      await hover(row(true)); const rowBoth = await look(row(true), true);
      await away();
      assert.deepEqual(rest.card.look, rest.row.look, `${theme}: a card at rest looks as an app row at rest`);
      assert.deepEqual(chosen.card.look, chosen.row.look, `${theme}: the selected card looks as the selected app row`);
      assert.deepEqual(hovered.look, rowHovered.look, `${theme}: a hovered card looks as a hovered app row`);
      assert.deepEqual(both.look, rowBoth.look, `${theme}: the selected card under the pointer looks as the selected app row under it`);
      assert.notDeepEqual(chosen.card.look, rest.card.look, `${theme}: selected is seen`);
      assert.deepEqual([hovered.boxes, both.boxes], [rest.card.boxes, chosen.card.boxes], `${theme}: hover and selection move neither a card nor its picture`);
      if (theme === 'dark') await shot('recordings-card-selected');
    }
    await evaluate(`document.documentElement.dataset.theme = 'dark'`);

    await press(`${tile}:nth-child(4)`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    await key('ArrowLeft');
    await until(`!!document.querySelector('dialog.shot-viewer[open] .shot-stage > .rec-skeleton')`);
    await key('Escape');
    await until(`!document.querySelector('dialog.shot-viewer')`);
    assert.deepEqual(await evaluate(`${cards}.map(c => c.getAttribute('aria-current'))`), [null, null, 'true', null], 'the arrow moved the selection to the Hands take, and it stays after the viewer closes');

    await evaluate(`document.querySelectorAll('${tile}')[1].focus()`);
    await key('Tab');
    const ring = await evaluate(`(() => { const card = document.querySelectorAll('${tile}')[2], r = card.getBoundingClientRect();
      return { focused: document.activeElement === card && card.matches(':focus-visible'), x: Math.round(r.left), y: Math.round(r.top + r.height / 2) }; })()`) as { focused: boolean; x: number; y: number };
    assert.equal(ring.focused, true, 'Tab reaches the next card with keyboard focus');
    const [outline, gap] = await pixels([[ring.x - 3, ring.y], [ring.x - 1, ring.y]]);
    // Read in the theme the ring is drawn in: the page starts in the system theme, which differs between machines.
    // Read in the theme the ring is drawn in: the page starts in the system theme, which differs between machines.
    const blue = await colour('--ds-interactive');
    assert.ok(near(outline, blue) && !near(gap, blue), `the focus ring is the app's button ring, drawn 2 px outside the card: ${JSON.stringify([outline, gap])}`);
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
// status counts each second, drawn as the counter alone ("00:01"). The Recorder's state is a stand-in reading 1 s elapsed.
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
        if (new URL(args[0], location.href).pathname.endsWith('hand-recorder/state')) return new Response(JSON.stringify({ entries: [], capture: { busy: false, phase: window.recording ? 'recording' : 'idle', targets: [{ headerId: 'h', targetEpoch: 1, eligible: true, reason: '', platform: 'desktop' }], take: window.recording ? { id: 'take-1', headerId: 'h', elapsedMs: 1000, maxMs: 60000 } : null }, playback: { busy: false, phase: 'idle', revision: 1, selected: null }, playbackAvailable: false }), { headers: { 'content-type': 'application/json' } });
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
    const counter = `document.querySelector('#run-dock .ds-run-status .ds-run-status-value')?.textContent`;
    await until(`/^00:0[1-9]$/.test(${counter})`);
    assert.equal(await evaluate(`${slot}.classList.contains('recorder-record')`), true, 'the pressed slot is red');
    await shot('slot-recording');
    await evaluate(`document.querySelector('#run-dock button.ds-run-button[aria-label="Stop"]').click()`);
  });
});

// Intent (XR2-1124): after a headset capture read as media sync on, Recordings shows once, as the panel's warning with Got it,
// that the headset keeps a copy in the person's Meta account; Got it is saved on this PC.
test('Recordings shows the headset copy note once after a capture read as sync on, and Got it removes it for good', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, seed } = await fixture(t);
  await seed('headset', 'single', 60, Date.now() - 30000);
  await panel.panel.screenshotService.noteMediaSync({ preference: 'on', events: [], since: '1782000000.500', removedAfter: 1.2 });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const input = realInput({ evaluate, send });
    const note = `document.querySelector('#activity-plugin-bundled-hand-recorder-recordings .rec-sync-note')`;
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await input.until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await input.until(`!!${note}`);
    assert.equal(await evaluate(`${note}.classList.contains('warning') && ${note}.querySelector('strong').textContent`), 'Your headset keeps a copy in your Meta account');
    assert.match(await evaluate(`${note}.querySelector('span').textContent`), /^Sync photos and videos is on, so your headset also keeps a copy of each photo and video in your Meta account\. Deleting it in XR Build does not delete that copy\..*meta\.com\/gallery\.$/);
    await input.shot('recordings-media-sync-note');
    await input.press('#activity-plugin-bundled-hand-recorder-recordings .rec-sync-note button');
    await input.until(`!${note}`);
    // The note leaves the screen at once and the save follows, so the saved state is polled rather than read straight after the press.
    const saved = async () => (await (await fetch(new URL('/api/screenshots/list', panel.url))).json() as { mediaSyncNote: boolean }).mediaSyncNote;
    for (let i = 0; i < 50 && await saved(); i++) await sleep(40);
    assert.equal(await saved(), false, 'Got it is saved');
  });
});
