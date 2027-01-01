// Intent: XR2-968 pc-capture and the final prototype: a video is a tile in the Recordings drawer with the Video and Stereo marks and its length; its viewer shows one eye by default, switches eyes, offers
// each eye in the Save menu and plays the clip served by byte range; Delete in the tile menu removes it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { assertOwnRecordingsOnly } from './recordings-fixture.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-tagged.mp4');
const DRAWER = '#activity-plugin-bundled-hand-recorder-recordings';

/** A panel with one app and one stereo Station clip copied from `source`, finished as the store finishes any clip. */
async function panelWithClip(t: Parameters<typeof temporaryDirectory>[0], source: string, prefix: string) {
  const root = await temporaryDirectory(t, { prefix }), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  // The viewer journey needs no host rebuild, and the background keeper is the only thing that starts one here: keep it off for the panel's whole life, so no writer exists to outlive the scratch folder.
  const keeperSetting = process.env.XRB_BACKGROUND_REBUILD;
  process.env.XRB_BACKGROUND_REBUILD = 'off';
  onTeardown(t, () => { if (keeperSetting === undefined) delete process.env.XRB_BACKGROUND_REBUILD; else process.env.XRB_BACKGROUND_REBUILD = keeperSetting; });
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port, recordingsRoot: await temporaryDirectory(t, { prefix: 'video-profile' }) });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, async () => { await panel.close(); assert.deepEqual(panel.panel.jobs.active().map(j => j.kind), [], 'a job is still running after the panel closed'); });
  await assertOwnRecordingsOnly(panel);
  const store = panel.panel.screenshotService.video.store;
  const record = await store.begin({ app: 'sample', appName: 'Sample', platform: 'station', layout: 'sbs', width: 320, height: 120, takenAt: Date.now() - 60000 });
  await fs.copyFile(source, store.filePath(record));
  await store.finish(record, {});
  return { panel, store, record };
}

test('a stereo video tile and viewer follow the prototype: left eye first, eyes switch, the Save menu offers the clip and each eye, Delete removes it', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, store, record } = await panelWithClip(t, FIXTURE, 'video-ui');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    // The fixture's left eye is pure red and its right eye pure blue; the colour at the frame's outer edge says which eye shows. The colour on screen at a point of a box, given as JavaScript over its rectangle `f`.
    const shot = async (box: string, x: string, y: string) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      return await evaluate(`(async () => {
        const f = document.querySelector('${box}').getBoundingClientRect();
        const image = new Image(); image.src = 'data:image/png;base64,${data}'; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const c = canvas.getContext('2d'); c.drawImage(image, 0, 0);
        return [...c.getImageData(${x}, ${y}, 1, 1).data.slice(0, 3)];
      })()`) as number[];
    };
    const edge = (side: 'left' | 'right') => shot('dialog.shot-viewer .shot-frame', side === 'right' ? 'Math.floor(f.right) - 4' : 'Math.ceil(f.left) + 2', 'Math.floor(f.top + f.height / 2)');
    const shoot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      for (const [suffix, width] of [['', 1280], ['-narrow', 420]] as const) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 760, deviceScaleFactor: 1, mobile: false });
        await sleep(400);
        // The viewer hides its transport after 2.5 s without input, so the picture is taken right after a pointer move.
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: width / 2, y: 400 });
        const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
        await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR!, `${name}${suffix}.png`), Buffer.from(data, 'base64'));
      }
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
      await sleep(400);
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${DRAWER} .ds-media-card').length === 1`);
    const tile = `${DRAWER} .ds-media-card`, tabs = `dialog.shot-viewer .shot-eyes [role="tab"]`;
    await until(`document.querySelector('${tile} video').readyState >= 2`);
    await shoot('recordings-tiles');
    assert.equal(await evaluate(`!!document.querySelector('${tile} [aria-label="Stereo"]')`), true, 'the Stereo mark is on the tile');
    const corner = await evaluate(`(() => { const m = document.querySelector('${tile} .rec-stereo').getBoundingClientRect(), p = document.querySelector('${tile} .ds-media-card-picture').getBoundingClientRect(); return [m.left < p.left + p.width / 2, m.top > p.top + p.height / 2]; })()`);
    assert.deepEqual(corner, [true, true], 'the Stereo mark sits bottom left of the picture');
    for (const share of [0.08, 0.3, 0.9]) {
      const [r, g, b] = await shot(`${tile} .ds-media-card-picture`, `Math.round(f.left + f.width * ${share})`, 'Math.round(f.top + f.height * 0.3)');
      assert.ok(r > 200 && g < 60 && b < 60, `the tile shows the left eye's red at ${share} of its width: ${[r, g, b]}`);
    }
    assert.equal(await evaluate(`document.querySelector('${tile} .ds-media-card-meta').textContent`), 'Station', 'the platform stays after the name');
    assert.deepEqual(await evaluate(`(() => { const m = document.querySelector('${tile} [data-corner="bottom-right"]'), p = document.querySelector('${tile} .ds-media-card-picture').getBoundingClientRect(), r = m.getBoundingClientRect(); return [m.textContent, r.left > p.left + p.width / 2, r.top > p.top + p.height / 2]; })()`), ['0:02', true, true]);
    assert.equal(await evaluate(`document.querySelector('${tile}').getAttribute('aria-label')`), 'Sample, Station, Video');
    await evaluate(`document.addEventListener('playing', e => { if (e.target.closest('dialog.shot-viewer')) window.firstPlayAt ??= e.target.currentTime; }, true)`);
    // Intent: XR2-979 review finding video-changes-photo-eye-choice: the eye a person chose for photos is theirs; a clip opens on Left whatever it is and leaves it as it was.
    await evaluate(`localStorage.setItem('panel.screenshotEye', 'right')`);
    await evaluate(`document.querySelector('${tile}').click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open] video')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('${tabs}')].map(b=>[b.textContent,b.getAttribute('aria-selected')])`), [['Left', 'true'], ['Right', 'false'], ['Compare', 'false']]);
    await until(`document.querySelector('dialog.shot-viewer video').readyState >= 2`);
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
    await shoot('viewer-left');
    const red = await edge('right');
    assert.ok(red[0] > 200 && red[2] < 40, `the left view shows only the left eye at its right edge: ${red}`);
    await evaluate(`document.querySelectorAll('${tabs}')[1].click()`);
    await until(`document.querySelector('dialog.shot-viewer .shot-frame').dataset.eye === 'right' && document.querySelector('dialog.shot-viewer video').readyState >= 2`);
    const blue = await edge('left');
    assert.ok(blue[0] < 40 && blue[2] > 200, `the right view shows only the right eye at its left edge: ${blue}`);
    await evaluate(`document.querySelector('dialog.shot-viewer video').dataset.kept = 'yes'`);
    await evaluate(`document.querySelectorAll('${tabs}')[2].click()`);
    await until(`document.querySelectorAll('dialog.shot-viewer .cp-wipe canvas').length === 2`);
    assert.equal(await evaluate(`document.querySelectorAll('dialog.shot-viewer video').length`), 1, 'Compare reads one video, not a second player');
    await shoot('viewer-compare');
    await evaluate(`document.querySelectorAll('${tabs}')[0].click()`);
    await until(`document.querySelectorAll('dialog.shot-viewer .cp-wipe').length === 0`);
    assert.equal(await evaluate(`localStorage.getItem('panel.screenshotEye')`), 'right', 'choosing eyes in a clip leaves the photo eye choice alone');
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer video').dataset.kept`), 'yes', 'entering and leaving Compare keeps the one player');
    await until(`document.querySelector('dialog.shot-viewer video').currentTime > 0.2`);
    assert.equal(await evaluate(`document.querySelector('dialog.shot-viewer video').duration > 1`), true, 'the clip loads by range and reports its length');
    const more = await evaluate(`(()=>{const r=document.querySelector('dialog.shot-viewer [aria-label="More actions"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: more.x, y: more.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: more.x, y: more.y, button: 'left', clickCount: 1 });
    await until(`[...document.querySelectorAll('[role=menu]:not([hidden]) [role=menuitem]')].map(i=>i.textContent).join() === 'Save…,Save left eye…,Save right eye…,Delete'`);
    if (process.env.XRB_EVIDENCE_DIR) await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, 'viewer-save-menu.png'), Buffer.from(((await send('Page.captureScreenshot', { format: 'png' })) as { data: string }).data, 'base64'));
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

    const broken = await store.begin({ app: 'sample', appName: 'Sample', platform: 'desktop', layout: 'single', width: 320, height: 120 });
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

// Intent: XR2-979 verdict findings keep-one-video-timeline and make-video-save-stream-and-preserve-source: Compare draws both eyes from the one playing video, so a clip whose colours change shows the same moment in both and keeps its time across the switch;
// Save offers the original file, streams it into the chosen file, and a cancelled dialog fetches nothing.
test('Compare shows one moment of the clip in both eyes and keeps its time; Save streams the original and each eye in order, a refused eye leaves no file and a cancel fetches nothing', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, store, record } = await panelWithClip(t, path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-changing.mp4'), 'video-compare');
  const original = await fs.readFile(path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-changing.mp4'));
  await withBrowser(async ({ navigate, evaluate, send, on }) => {
    const until = async (expr: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(expr); };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`!!document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]')`);
    await evaluate(`document.querySelector('[data-console-item="plugin-bundled-hand-recorder-recordings"]').click()`);
    await until(`document.querySelectorAll('${DRAWER} .ds-media-card').length === 1`);
    await evaluate(`document.querySelector('${DRAWER} .ds-media-card').click()`);
    await until(`!!document.querySelector('dialog.shot-viewer[open] video') && document.querySelector('dialog.shot-viewer video').readyState >= 2`);
    const seek = async (seconds: number) => {
      await evaluate(`new Promise(resolve => { const v = document.querySelector('dialog.shot-viewer video'); v.addEventListener('seeked', resolve, { once: true }); v.currentTime = ${seconds}; })`);
      await sleep(150);
    };
    // The colour at the centre of each Compare canvas, read in one animation frame so both come from the same drawn moment.
    const eyes = () => evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve([...document.querySelectorAll('dialog.shot-viewer .cp-wipe canvas')].map(c => [...c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data.slice(0, 3)])))))`) as Promise<number[][]>;
    const hue = (pixel: number[]) => pixel[0] > 200 && pixel[1] > 200 ? 'yellow' : pixel[0] > 200 ? 'red' : pixel[1] > 100 && pixel[0] < 60 && pixel[2] < 60 ? 'green' : pixel[2] > 200 ? 'blue' : `other ${pixel}`;
    const tab = (label: string) => evaluate(`[...document.querySelectorAll('dialog.shot-viewer .shot-eyes [role="tab"]')].find(b => b.textContent.trim() === '${label}').click()`);
    const press = (label: string) => evaluate(`[...document.querySelectorAll('dialog.shot-viewer button')].find(b => b.getAttribute('aria-label') === '${label}').click()`);
    await until(`!document.querySelector('dialog.shot-viewer video').paused`);
    await press('Pause');
    await until(`document.querySelector('dialog.shot-viewer video').paused`);
    await seek(1.5);
    await tab('Compare');
    await until(`document.querySelectorAll('dialog.shot-viewer .cp-wipe canvas').length === 2`);
    assert.deepEqual((await eyes()).map(hue), ['green', 'yellow'], 'Compare opens at the time the clip was at, not at its start');
    // The visible Timeline's keys move the one video: Home, then three 100 ms steps, lands on 0.3 s where the eyes are red and blue.
    await evaluate(`document.querySelector('dialog.shot-viewer input[aria-label="Position"]').focus()`);
    for (const [key, code] of [['Home', 36], ['ArrowRight', 39], ['ArrowRight', 39], ['ArrowRight', 39]] as const) {
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: code });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code });
    }
    await until(`Math.abs(document.querySelector('dialog.shot-viewer video').currentTime - 0.3) < 0.05`);
    await sleep(150);
    assert.deepEqual((await eyes()).map(hue), ['red', 'blue'], 'a Timeline seek moves both eyes together');
    await press('Play');
    // Playing across the clip's colour change, Compare follows it: both known pairs appear, and each sample is one moment in both eyes.
    const seen = new Set<string>();
    for (let i = 0; i < 150 && seen.size < 2; i++) {
      const pair = (await eyes()).map(hue).join();
      assert.ok(pair === 'red,blue' || pair === 'green,yellow', `both eyes show the same moment while playing: ${pair}`);
      seen.add(pair); await sleep(30);
    }
    assert.deepEqual([...seen].sort(), ['green,yellow', 'red,blue'], 'Compare moves from one known pair to the other while the clip plays');
    await press('Pause');
    await until(`document.querySelector('dialog.shot-viewer video').paused`);
    await seek(1.5);
    await tab('Right');
    await until(`document.querySelectorAll('dialog.shot-viewer .cp-wipe').length === 0 && Math.abs(document.querySelector('dialog.shot-viewer video').currentTime - 1.5) < 0.05`);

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
      // A chosen eye is made by the panel and answers late; this stands in for that answer, one part every 150 ms, or for its refusal.
      window.parts = [1, 2, 3, 4].map(n => new Uint8Array(4096).fill(n)); window.eyeAnswer = 'parts';
      window.fetch = (...args) => {
        if (!String(args[0]).includes('video-eye')) { window.fetched.push(String(args[0])); return fetchNow(...args); }
        window.fetched.push(String(args[0]));
        if (window.eyeAnswer === 'refused') return Promise.resolve(new Response(JSON.stringify({ error: 'This PC cannot save one eye' }), { status: 409 }));
        return Promise.resolve(new Response(new ReadableStream({ async start(controller) { for (const part of window.parts) { controller.enqueue(part); await new Promise(resolve => setTimeout(resolve, 150)); } controller.close(); } }), { status: 200 }));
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
    assert.equal(await evaluate(`window.saved[0].name`), 'Sample-video.mp4');
    // The bytes, not only their count: the file's own digest reaches the chosen file, and the file is closed once it is complete.
    const digest = (expr: string) => evaluate(`${expr}.then(bytes => crypto.subtle.digest('SHA-256', bytes)).then(hash => [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join(''))`);
    const whole = `new Blob(window.saved[0].chunks).arrayBuffer()`;
    assert.equal(await digest(whole), createHash('sha256').update(original).digest('hex'), 'the whole original file reaches the chosen file, byte for byte');
    assert.equal(await evaluate(`window.saved[0].closed > 0`), true, 'the file is closed when complete');
    // Each eye row streams its answer part by part, in order, into the chosen file; the first part is written well before the last arrives.
    for (const which of ['left', 'right']) {
      const before = await evaluate(`window.saved.length`) as number;
      await choose(`Save ${which} eye…`);
      await until(`window.saved.length === ${before + 1} && window.saved[${before}].closed > 0`);
      assert.equal(await evaluate(`window.saved[${before}].name`), `Sample-${which}.mp4`);
      assert.deepEqual(await evaluate(`window.saved[${before}].chunks.map(chunk => [chunk.length, chunk[0]])`), [[4096, 1], [4096, 2], [4096, 3], [4096, 4]], `the ${which} eye arrives in order`);
      assert.equal(await evaluate(`window.saved[${before}].closed - window.saved[${before}].times[0] > 300`), true, `the ${which} eye is written while it still arrives, not held and written at the end`);
      assert.equal(await evaluate(`window.fetched.filter(url => url.includes('eye=${which}')).length`), 1);
    }
    await evaluate(`window.eyeAnswer = 'refused'`);
    const refused = await evaluate(`window.saved.length`) as number;
    await choose('Save left eye…');
    await until(`window.saved.length === ${refused + 1} && window.saved[${refused}].aborted`);
    assert.deepEqual(await evaluate(`[window.saved[${refused}].closed, window.saved[${refused}].chunks.length]`), [0, 0], 'nothing is written and the file is not closed as complete');
    // Without the dialog every row is the browser's own download of the address: no clip is fetched into memory, and a refused original is shown, not downloaded.
    await evaluate(`window.showSaveFilePicker = undefined; window.links = []; window.nativeClick = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { window.links.push([this.getAttribute('href'), this.download]); }; window.fetched = []; { const before = window.fetch; window.refuseOriginal = true; window.fetch = (...args) => window.refuseOriginal && String(args[0]).includes('/video?') ? Promise.resolve(new Response(JSON.stringify({ error: 'That video is no longer there' }), { status: 404 })) : before(...args); }`);
    await choose('Save…');
    await until(`document.body.textContent.includes('That video is no longer there')`);
    assert.equal(await evaluate(`window.links.length`), 0, 'a refused original starts no download');
    await evaluate(`window.refuseOriginal = false; window.fetched = []`);
    await choose('Save…');
    await until(`window.links.length === 1`);
    assert.deepEqual(await evaluate(`[window.links[0][1], window.links[0][0].startsWith('blob:'), window.fetched.filter(url => url.includes('/video?') || url.includes('/video-eye?')).length]`), ['Sample-video.mp4', false, 1], 'the original is one probe and a plain link');
    await choose('Save right eye…');
    await until(`window.links.length === 2`);
    assert.deepEqual(await evaluate(`[window.links[1][1], window.links[1][0].includes('video-eye') && window.links[1][0].includes('eye=right'), window.fetched.filter(url => url.includes('/video?') || url.includes('/video-eye?')).length]`), ['Sample-right.mp4', true, 1], 'an eye is a plain link and is not made twice');
    // Chrome's own download of an eye the panel refuses (the file is gone, so the real route answers 404): the real link is followed, and the download ends cancelled, never completed, with no file in the download folder.
    await evaluate(`HTMLAnchorElement.prototype.click = window.nativeClick`);
    const folder = await temporaryDirectory(t, { prefix: 'video-downloads' }), states: string[] = [];
    const stop = on<{ state: string }>('Page.downloadProgress', progress => states.push(progress.state));
    await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
    await choose('Save left eye…', () => fs.rm(store.filePath(record)));
    for (let i = 0; i < 150 && !states.some(state => state !== 'inProgress'); i++) await sleep(40);
    stop();
    assert.deepEqual(states.filter(state => state !== 'inProgress'), ['canceled'], 'Chrome ends the refused download as cancelled, not completed');
    assert.deepEqual(await fs.readdir(folder), [], 'no file, finished or partial, reaches the download folder');
  });
});
