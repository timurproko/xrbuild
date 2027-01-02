// Intent: XR2-968 pc-capture and the final prototype: a video is a tile in the Recordings drawer with the Video mark and its length; its viewer plays the clip served by byte range, has one Save command, and Delete in the tile menu removes it. A stereo run's clip holds one eye, so there is no eye choice.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { test } from 'node:test';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { evidencePicture, panelOverSampleApp, photoFile } from './recordings-fixture.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');
const DRAWER = '#activity-plugin-bundled-hand-recorder-recordings';

/** A panel with one app and one Station clip copied from `source`, finished as the store finishes any clip. */
async function panelWithClip(t: Parameters<typeof temporaryDirectory>[0], source: string, prefix: string) {
  const keeperSetting = process.env.XRB_BACKGROUND_REBUILD;
  process.env.XRB_BACKGROUND_REBUILD = 'off';
  onTeardown(t, () => { if (keeperSetting === undefined) delete process.env.XRB_BACKGROUND_REBUILD; else process.env.XRB_BACKGROUND_REBUILD = keeperSetting; });
  // Teardown runs last-registered first: this one is registered before the fixture's closer, so it reads the jobs after the panel closed.
  let opened: Awaited<ReturnType<typeof panelOverSampleApp>> | undefined;
  onTeardown(t, () => assert.deepEqual(opened?.panel.jobs.active().map(j => j.kind), [], 'a job is still running after the panel closed'));
  const panel = opened = await panelOverSampleApp(t, prefix);
  const store = panel.panel.screenshotService.video.store;
  const record = await store.begin({ app: 'sample', appName: 'Sample', platform: 'station', width: 320, height: 120, takenAt: Date.now() - 60000 });
  await fs.copyFile(source, store.filePath(record));
  await store.finish(record, {});
  return { panel, store, record };
}

test('a video tile and viewer follow the prototype: no Stereo mark or eye choice, one Save command, Delete removes it', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, store, record } = await panelWithClip(t, FIXTURE, 'video-ui');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    const shoot = (name: string) => evidencePicture({ send, evaluate }, name, { narrow: true, pointer: true });  // the viewer hides its transport after 2.5 s without input
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${DRAWER} .ds-media-card').length === 1`);
    const tile = `${DRAWER} .ds-media-card`;
    await until(`document.querySelector('${tile} video').readyState >= 2`);
    await shoot('recordings-tiles');
    assert.equal(await evaluate(`!!document.querySelector('${tile} [aria-label="Stereo"]')`), false, 'a clip carries no Stereo mark');
    assert.equal(await evaluate(`document.querySelector('${tile} .ds-media-card-meta').textContent`), 'Station', 'the platform stays after the name');
    assert.deepEqual(await evaluate(`(() => { const m = document.querySelector('${tile} [data-corner="bottom-right"]'), p = document.querySelector('${tile} .ds-media-card-picture').getBoundingClientRect(), r = m.getBoundingClientRect(); return [m.textContent, r.left > p.left + p.width / 2, r.top > p.top + p.height / 2]; })()`), ['0:02', true, true]);
    assert.equal(await evaluate(`document.querySelector('${tile}').getAttribute('aria-label')`), 'Sample, Station, Video');
    await evaluate(`document.addEventListener('playing', e => { if (e.target.closest('dialog.shot-viewer')) window.firstPlayAt ??= e.target.currentTime; }, true)`);
    await evaluate(`document.querySelector('${tile}').click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open] video')`);
    assert.equal(await evaluate(`!!document.querySelector('dialog.shot-viewer .shot-eyes [role="tab"]')`), false, 'the clip has no Left, Right or Compare choice');
    await until(`document.querySelector('dialog.shot-viewer video').readyState >= 2`);
    assert.deepEqual(await evaluate(`(() => { const h = document.querySelector('.shot-bar'); return [h.querySelector('.shot-platform.state.neutral')?.textContent,
      !!h.querySelector('.ds-dialog-corner-actions .ds-icon-button[aria-haspopup="menu"]'), !!h.querySelector('.ds-dialog-corner-actions .ds-dialog-close')]; })()`), ['Station', true, true], 'the video uses the same badge and modal buttons as photos');
    // Repeat persists, so it is tried on a reopened viewer as well as the mounted one.
    const video = `document.querySelector('dialog.shot-viewer video')`, repeat = `document.querySelector('dialog.shot-viewer .shot-repeat')`;
    await until(`!${video}.paused && ${video}.currentTime > 0`);
    assert.equal(await evaluate(`window.firstPlayAt < 0.3`), true, 'the clip first plays from its start');
    assert.deepEqual(await evaluate(`[${repeat}.getAttribute('aria-pressed'), ${video}.loop, !!document.querySelector('dialog.shot-viewer button[aria-label="Pause"]')]`), ['true', true, true], 'the clip autoplays with Repeat on');
    const wraps = () => evaluate(`new Promise(resolve => { let last = 0; const timer = setInterval(() => { const at = ${video}.currentTime; if (at < last) { clearInterval(timer); resolve(true); } last = at; }, 30); setTimeout(() => { clearInterval(timer); resolve(false); }, 5000); })`);
    assert.equal(await wraps(), true, 'with Repeat on the clip starts over at its end');
    await evaluate(`${repeat}.click()`);
    assert.deepEqual(await evaluate(`[${repeat}.getAttribute('aria-pressed'), ${video}.loop]`), ['false', false], 'the Repeat button turns it off');
    await until(`${video}.ended && ${video}.paused`);
    // The choice holds for the next viewer: it is reopened with Repeat off before the default is restored.
    await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Close"]').click()`);
    await until(`!document.querySelector('dialog.shot-viewer')`);
    await evaluate(`document.querySelector('${tile}').click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open] video')`);
    assert.deepEqual(await evaluate(`[${repeat}.getAttribute('aria-pressed'), ${video}.loop]`), ['false', false], 'a reopened viewer keeps Repeat off');
    await evaluate(`${repeat}.click()`);
    assert.deepEqual(await evaluate(`[${repeat}.getAttribute('aria-pressed'), ${video}.loop]`), ['true', true], 'the Repeat button turns it on again');
    await shoot('viewer');
    await until(`document.querySelector('dialog.shot-viewer video').currentTime > 0.2`);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer video').duration > 1`), true, 'the clip loads by range and reports its length');
    const openSaveMenu = async () => {
      const more = await evaluate(`(()=>{const r=document.querySelector('dialog.shot-viewer [aria-label="More actions"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as { x: number; y: number };
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: more.x, y: more.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: more.x, y: more.y, button: 'left', clickCount: 1 });
      await until(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].map(i=>i.textContent).join() === 'Save…,Delete'`);
    };
    const saveMenuPicture = async (name: string) => fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR!, name), Buffer.from(((await send('Page.captureScreenshot', { format: 'png' })) as { data: string }).data, 'base64'));
    await openSaveMenu();
    if (process.env.XRB_EVIDENCE_DIR) {
      await saveMenuPicture('viewer-save-menu.png');
      await evaluate(`document.body.click()`);
      await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 760, deviceScaleFactor: 1, mobile: false });
      await sleep(400);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await until(`![...document.querySelectorAll('[role=menu]')].some(m => !m.hidden) && !!document.querySelector('dialog.shot-viewer[open]')`);
      await openSaveMenu();
      await saveMenuPicture('viewer-save-menu-narrow.png');
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    }
    await evaluate(`document.body.click()`);
    await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Close"]').click()`);
    await until(`!document.querySelector('dialog.shot-viewer')`);
    // Delete is judged on disk, so the page's list reads are counted and held: a list can remove an orphaned outcome itself and hide a leak.
    await evaluate(`(() => { const fetchNow = window.fetch; window.listing = 0; window.listGate = new Promise(resolve => { window.openLists = resolve; }); window.listGated = false; window.fetch = (...args) => { if (!/screenshots\\/list/.test(String(args[0]))) return fetchNow(...args); if (window.listGated) return window.listGate.then(() => fetchNow(...args)); window.listing++; return fetchNow(...args).finally(() => window.listing--); }; })()`);
    const at = await evaluate(`(()=>{const r=document.querySelector('${tile}').getBoundingClientRect();return {x:r.left+20,y:r.top+20}})()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'right', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'right', clickCount: 1 });
    await until(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].map(i=>i.textContent).join() === 'Show in folder,Delete'`);
    await evaluate(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].find(i => i.textContent === 'Delete').click()`);
    await until(`!!document.querySelector('dialog.ask[open]')`);
    await evaluate(`window.listGated = true`);
    await until(`window.listing === 0`);
    await evaluate(`(() => { const fetchNow = window.fetch; window.deleteAnswer = new Promise(resolve => { window.fetch = (...args) => { if (!/delete/.test(String(args[0]))) return fetchNow(...args); return new Promise(release => { window.releaseDelete = () => resolve(fetchNow(...args).then(r => { release(r.clone()); return r.status; })); }); }; }); })()`);
    await evaluate(`[...document.querySelectorAll('dialog.ask[open] button')].find(b => b.textContent.trim() === 'Delete').click()`);
    await until(`document.querySelectorAll('${tile}').length === 0 && !!window.releaseDelete`);
    const files = async () => (await fs.readdir(path.dirname(store.filePath(record)))).filter(name => name.startsWith(record.id)).sort();
    assert.deepEqual(await files(), [`${record.id}.final.json`, `${record.id}.json`, `${record.id}.mp4`], 'the media, the reservation and the outcome are all still on disk while the Delete request is unanswered');
    assert.equal(await evaluate(`(window.releaseDelete(), window.deleteAnswer)`), 200, 'the real Delete request is answered');
    assert.deepEqual(await files(), [], 'the media, the reservation and the outcome are gone once the Delete settles');
    await evaluate(`window.openLists()`);

    const broken = await store.begin({ app: 'sample', appName: 'Sample', platform: 'desktop', width: 320, height: 120 });
    await fs.copyFile(FIXTURE, store.filePath(broken));
    await store.finish(broken, {});
    await fs.writeFile(store.filePath(broken), Buffer.alloc(4096, 7));  // damaged after it was saved
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${tile}').length === 1 && document.querySelector('${tile}').textContent.includes('Cannot be shown')`);
    await evaluate(`document.querySelector('${tile}').click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open]') && document.querySelector('dialog.shot-viewer').textContent.includes('Cannot be shown')`);
    assert.equal(await evaluate(`!!document.querySelector('dialog.shot-viewer [aria-label="More actions"]')`), true, 'Save stays offered');
    await shoot('viewer-unreadable');
  });
});

test('Save streams the original clip byte for byte, a cancel fetches nothing, and without the dialog a refusal is shown and a clip is a plain link', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel } = await panelWithClip(t, FIXTURE, 'video-save');
  const original = await fs.readFile(FIXTURE);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${DRAWER} .ds-media-card').length === 1`);
    await evaluate(`document.querySelector('${DRAWER} .ds-media-card').click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open] video') && document.querySelector('dialog.shot-viewer video').readyState >= 2`);
    // A stand-in for the system's save dialog that counts what is written, so the press, the streamed bytes and the cancel are real.
    await evaluate(`(() => {
      window.fetched = []; window.saved = []; window.choice = 'save';
      const fetchNow = window.fetch; window.fetch = (...args) => { window.fetched.push(String(args[0])); return fetchNow(...args); };
      // Each write is kept with its time, and so are the close and the abort: a file is complete only after a close.
      window.showSaveFilePicker = async options => {
        if (window.choice === 'cancel') throw new DOMException('cancelled', 'AbortError');
        const save = { name: options.suggestedName, chunks: [], times: [], closed: 0, aborted: false };
        window.saved.push(save);
        return { createWritable: async () => new WritableStream({ write(chunk) { save.chunks.push(chunk); save.times.push(performance.now()); }, close() { save.closed = performance.now(); }, abort() { save.aborted = true; } }) };
      };
    })()`);
    const choose = async (label: string, beforeClick?: () => Promise<void>) => {
      // A pressed row closes its menu a moment later; pressing the button before that would close the menu instead of opening it.
      await until(`!document.querySelector('[role=menu]:not([hidden])')`);
      const more = await evaluate(`(()=>{const r=document.querySelector('dialog.shot-viewer [aria-label="More actions"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as { x: number; y: number };
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: more.x, y: more.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: more.x, y: more.y, button: 'left', clickCount: 1 });
      await until(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].some(i => i.textContent === '${label}')`);
      await beforeClick?.();
      await evaluate(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].find(i => i.textContent === '${label}').click()`);
    };
    await evaluate(`window.choice = 'cancel'`);
    await choose('Save…');
    await sleep(300);
    assert.deepEqual(await evaluate(`[window.saved.length, window.fetched.filter(url => url.includes('video')).length]`), [0, 0], 'a cancelled dialog saves and fetches nothing');
    await evaluate(`window.choice = 'save'`);
    await choose('Save…');
    await until(`window.saved.length === 1 && window.saved[0].chunks.length > 0`);
    await sleep(300);
    assert.equal(await evaluate(`window.saved[0].name`), 'Sample.mp4');
    // The bytes, not only their count: the file's own digest reaches the chosen file, and the file is closed once it is complete.
    const digest = (expr: string) => evaluate(`${expr}.then(bytes => crypto.subtle.digest('SHA-256', bytes)).then(hash => [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join(''))`);
    const whole = `new Blob(window.saved[0].chunks).arrayBuffer()`;
    assert.equal(await digest(whole), createHash('sha256').update(original).digest('hex'), 'the whole original file reaches the chosen file, byte for byte');
    assert.equal(await evaluate(`window.saved[0].closed > 0`), true, 'the file is closed when complete');
    // Without the dialog every row is the browser's own download of the address: no clip is fetched into memory, and a refused original is shown, not downloaded.
    await evaluate(`window.showSaveFilePicker = undefined; window.links = []; window.nativeClick = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { window.links.push([this.getAttribute('href'), this.download]); }; window.fetched = []; { const before = window.fetch; window.refuseOriginal = true; window.fetch = (...args) => window.refuseOriginal && String(args[0]).includes('/video?') ? Promise.resolve(new Response(JSON.stringify({ error: 'That video is no longer there' }), { status: 404 })) : before(...args); }`);
    await choose('Save…');
    await until(`(document.querySelector('.ds-toasts')?.textContent ?? '').includes('no longer there')`);
    assert.deepEqual(await evaluate(`window.links.length`), 0, 'a refused original shows its reason and starts no download');
    await evaluate(`window.refuseOriginal = false; window.fetched = []`);
    await choose('Save…');
    await until(`window.links.length === 1`);
    assert.deepEqual(await evaluate(`[window.links[0][1], window.links[0][0].startsWith('blob:'), window.fetched.filter(url => url.includes('/video?')).length]`), ['Sample.mp4', false, 1], 'the original is one probe and a plain link');
    // The visible Timeline takes the keyboard: one arrow key moves the paused clip by its step.
    await evaluate(`{ const video = document.querySelector('dialog.shot-viewer video'); video.pause(); video.currentTime = 0.02; window.seekFrom = video.currentTime; document.querySelector('dialog.shot-viewer input[type="range"]').focus(); }`);
    await until(`document.querySelector('dialog.shot-viewer video').paused`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await until(`document.querySelector('dialog.shot-viewer video').currentTime > window.seekFrom + 0.05`);
  });
});

test('a clip opens without an eye choice and leaves the eye a person chose for Photo as it was', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel } = await panelWithClip(t, FIXTURE, 'video-photo-eye');
  const photos = panel.panel.screenshots, shot = await photos.begin('sample', 'station', 'png', new Date(Date.now() - 120000));
  await fs.writeFile(shot.target, photoFile('stereo'));
  await photos.commit({ ...shot, app: 'sample', appName: 'Sample', platform: 'station', layout: 'sbs', takenAt: Date.now() - 120000 });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${DRAWER} .ds-media-card').length === 2`);
    const open = async (kind: 'Photo' | 'Video') => {
      await evaluate(`document.querySelector('${DRAWER} .ds-media-card[aria-label$="${kind}"]').click()`);
      await until(`!!document.querySelector('dialog.shot-viewer[open]')`);
    };
    const close = async () => { await evaluate(`document.querySelector('dialog.shot-viewer [aria-label="Close"]').click()`); await until(`!document.querySelector('dialog.shot-viewer')`); };
    const tabs = `[...document.querySelectorAll('dialog.shot-viewer .shot-eyes [role="tab"]')].map(b => [b.textContent, b.getAttribute('aria-selected')])`;
    await open('Photo');
    await evaluate(`document.querySelectorAll('dialog.shot-viewer .shot-eyes [role="tab"]')[1].click()`);
    await until(`document.querySelector('dialog.shot-viewer .shot-frame').dataset.eye === 'right'`);
    await close();
    await open('Video');
    assert.deepEqual(await evaluate(tabs), [], 'the clip has no Left, Right or Compare choice');
    await close();
    await open('Photo');
    assert.deepEqual(await evaluate(tabs), [['Left', 'false'], ['Right', 'true'], ['Compare', 'false']], 'Photo reopens on the eye that was chosen for it');
  });
});
