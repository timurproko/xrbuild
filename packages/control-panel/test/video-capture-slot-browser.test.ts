// Intent: XR2-968 pc-capture, the captain's ask ("right click on the screenshot the top bar icon ... context menu where can select whether is taking image or video"). The real run header reads the panel's real run state: the capture button takes a photo on a
// left click and nothing on a right click, offers Video in its menu, keeps the same glyph pressed red while recording with an elapsed time that moves, refuses a repeated or busy press, saves exactly one clip when its run ends, keeps the chosen mode when
// a run only becomes ready, and starts a new run (even one of the same app, begun while the old clip was still closing) on Photo. Unavailable video stays disabled without a reason in the menu. Only the display host is a stand-in; the panel, its routes, the store and the page are real.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { evidencePicture, panelOverSampleApp } from './recordings-fixture.ts';
import type { HostClip, HostVideoStop, VideoHostPort } from '../src/features/screenshots/video-service.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
// The Apps header's own run control, the one every page other than Apps shows for the running app.
const CAMERA = '[data-app-run-header] .shot-camera';
// The Apps page's own run control, in its run dock.
const APPS_CAMERA = '#run-dock .ds-run-control .shot-camera';
const STATUS = '[data-app-run-header] .ds-run-status';
/** The status as drawn (its visible value) and as spoken (its visually hidden text), which sit side by side in the chip and so are read apart. */
const drawnIn = (chip: string) => `[...document.querySelector('${chip}').childNodes].filter(n => n.nodeType === 3 || n.getBoundingClientRect().width > 1).map(n => n.textContent).join('').trim()`;
const spokenIn = (chip: string) => `document.querySelector('${chip} .ds-visually-hidden')?.textContent ?? ''`;

test('the capture button takes a photo, offers Video, records with the same glyph pressed red, saves once when its run ends and starts each new run on Photo', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const panel = await panelOverSampleApp(t, 'capture-slot');
  panel.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const runner = panel.panel.runner as unknown as { set(patch: Record<string, unknown>): void };
  const running = (startedMs: number, platform = 'station') => runner.set({ projectId: 'bundled:cube', projectName: 'Cube', platform, phase: 'running', startedMs, channelUrl: `ws://fixture/${startedMs}` });
  const host = {} as object;
  let closeClip: (answer: HostVideoStop) => void = () => {}, starts = 0;
  // A held gate keeps the host from answering, so the header's Starting and Stopping states stay on screen long enough to be read.
  let holdOpen: Promise<void> | null = null, holdStop: Promise<void> | null = null;
  const fake: VideoHostPort = {
    owner: () => host,
    writerPid: () => process.pid,
    availability: () => null,
    start: (file): HostClip => {
      starts++;
      const opened = (holdOpen ?? Promise.resolve()).then(() => fs.copyFile(FIXTURE, file)).then(() => ({ width: 320, height: 120 }));
      let close!: (answer: HostVideoStop) => void;
      const closed = new Promise<HostVideoStop>(resolve => { close = resolve; });
      closeClip = close;
      return { opened, closed, stop: () => { void (holdStop ?? Promise.resolve()).then(() => close({ ok: true, durationMs: 2000, width: 320, height: 120 })); } };
    },
  };
  const service = panel.panel.screenshotService as unknown as { ports: { captureHostPage(file: string): Promise<{ stereo: boolean }> }; video: { ports: { host: VideoHostPort } }; store: { list(): Promise<unknown[]> } };
  service.ports.captureHostPage = async file => { await fs.writeFile(file, PNG); return { stereo: true }; };
  service.video.ports.host = fake;
  (service.ports as unknown as { videoFormats(): Promise<{ formats: string[] }> }).videoFormats = async () => ({ formats: ['h264'] });
  const video = panel.panel.screenshotService.video;
  // The store's own settlement is held the same way, so the header's Saving state, which follows the host's close, can be read.
  let holdSave: Promise<void> | null = null;
  const store = (video as unknown as { store: { finish(...args: unknown[]): Promise<unknown> } }).store, finishNow = store.finish.bind(store);
  store.finish = async (...args) => { await holdSave; return finishNow(...args); };
  running(1000);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 300; i++) { if (await evaluate(expr)) return; await sleep(40); } assert.fail(message); };
    const shoot = (name: string, narrow = false, pointer = '') => evidencePicture({ send, evaluate }, name, { narrow, pointer });
    const menuItems = `[...document.querySelectorAll('[role=menu]:not([hidden]) [role^=menuitem]')]`;
    const label = () => evaluate(`document.querySelector('${CAMERA}').getAttribute('aria-label')`);
    const neutralDivider = async (state: string, button = CAMERA) => {
      assert.deepEqual(await evaluate(`(() => { const b = document.querySelector('${button}'), pause = b.closest('.ds-run-control').querySelector('.ds-run-pause');
        const edge = e => { const s = getComputedStyle(e); return [s.borderRightWidth, s.borderRightStyle, s.borderRightColor]; };
        return [edge(b).slice(0, 2).join(' '), JSON.stringify(edge(b)) === JSON.stringify(edge(pause))]; })()`), ['1px solid', true], `${state}: the camera uses the shared divider`);
    };
    const glyph = () => evaluate(`document.querySelector('${CAMERA} svg').outerHTML`);
    const ready = (text: string) => until(`document.querySelector('${CAMERA}').getAttribute('aria-label') === '${text}' && !document.querySelector('${CAMERA}').disabled`, `the button reads ${text}`);
    const rightClick = async () => {
      const at = await evaluate(`(()=>{const r=document.querySelector('${CAMERA}').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as { x: number; y: number };
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'right', clickCount: 1 });
    };
    // The header rebuilds its slot when the run state changes, which closes an open menu, so a closed menu is opened again until the item can be chosen.
    const choose = async (name: string) => { for (let i = 0; i < 300; i++) { if (!(await evaluate(`!!document.querySelector('[role=menu]:not([hidden])')`))) await rightClick(); else if (await evaluate(`(()=>{const i=${menuItems}.find(i => i.textContent === '${name}');if(!i||i.disabled||i.getAttribute('aria-disabled')==='true')return false;i.click();return true})()`)) return; await sleep(40); } assert.fail(`${name} could not be chosen`); };
    const post = (route: string) => evaluate(`fetch('/api/screenshots/${route}', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(r => r.status)`);
    const seconds = async () => Number(/^00:(\d\d)$/.exec(await evaluate(drawnIn(STATUS)) as string)?.[1] ?? NaN);
    const size = (button: string) => evaluate(`(() => { const r = document.querySelector('${button} svg').getBoundingClientRect(); return [r.width, r.height]; })()`);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/hands/', panel.url).href, `!!document.querySelector('${CAMERA}')`);
    await ready('Take photo');
    await shoot('slot-ready-photo', true);
    await evaluate(`document.querySelector('${CAMERA}').click()`);
    for (let i = 0; i < 100 && (await service.store.list()).length < 1; i++) await sleep(40);
    assert.equal((await service.store.list()).length, 1, 'a left click takes one photo');
    const openMenu = async (items: string, condition = 'true') => { for (let i = 0; i < 300; i++) { if (await evaluate(`${menuItems}.map(i => i.textContent).join() === '${items}' && (${condition})`)) return; if (!(await evaluate(`!!document.querySelector('[role=menu]:not([hidden])')`))) await rightClick(); await sleep(40); } assert.fail(`the menu lists ${items}, not ${await evaluate(`JSON.stringify([...document.querySelectorAll('[role=menu]')].map(m => [m.hidden, m.textContent]))`)}`); };
    const narrowMenu = async (name: string, items: string) => { if (!process.env.XRB_EVIDENCE_DIR) return; const view = (width: number) => send('Emulation.setDeviceMetricsOverride', { width, height: 760, deviceScaleFactor: 1, mobile: false }); const reopen = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300); await openMenu(items); await sleep(300); }; await view(420); await reopen(); await shoot(`${name}-420`); await view(1280); await reopen(); };
    await openMenu('Photo,Video,Hands');
    await sleep(300);
    assert.equal((await service.store.list()).length, 1, 'a right click takes no photo');
    assert.equal(starts, 0, 'a right click starts no clip');
    await shoot('slot-menu');
    await narrowMenu('slot-menu', 'Photo,Video,Hands');
    await choose('Video');
    await ready('Record video');
    const idle = await glyph(), idleSize = await size(CAMERA);
    await neutralDivider('Unpressed');
    await shoot('slot-ready-video', true);
    let release!: () => void;
    holdOpen = new Promise<void>(resolve => { release = resolve; });
    // Intent: XR2-1260 (the counter of a new take): the page has been open for two minutes before the recording starts, and the recording still counts from 00:00.
    await evaluate(`(() => { const real = Date.now, at = real() + 120000; window.realNow = real; Date.now = () => at; })()`);
    await evaluate(`document.querySelector('${CAMERA}').click()`);
    await evaluate(`(() => { const now = window.fetch; window.fakeVideo = null; window.servedId = null; window.fetch = (...args) => now(...args).then(async r => { if (!String(args[0]).includes('screenshots/list')) return r; window.servedId = window.fakeVideo?.id ?? null; if (window.zeroReal && !window.fakeVideo) { const body = await r.json(); return new Response(JSON.stringify({ ...body, video: body.video?.phase === 'recording' ? { ...body.video, elapsedMs: 0 } : body.video }), { status: 200, headers: { 'content-type': 'application/json' } }); } return !window.fakeVideo ? r : new Response(JSON.stringify({ ...await r.json(), video: window.fakeVideo }), { status: 200, headers: { 'content-type': 'application/json' } }); }); })()`);
    await until(`document.querySelector('${STATUS}')?.textContent === 'Starting'`, 'the header says Starting while the host has not opened the file');
    assert.deepEqual(await evaluate(`(() => { const b = document.querySelector('${CAMERA}'); return [b.getAttribute('aria-pressed'), b.getAttribute('aria-label'), b.classList.contains('recorder-record'), b.disabled]; })()`), ['false', 'Record video', false, true], 'a held Video Start shows Starting on the unpressed button');
    assert.equal(await glyph(), idle, 'the held Start keeps the same glyph');
    await evaluate(`window.fakeVideo = { phase: 'saving', id: 'H', elapsedMs: 3000, available: true, reason: null }`);
    await until(`window.servedId === 'H' && document.querySelector('${STATUS}')?.textContent === 'Saving'`, 'a reported Saving outranks the Start reply still pending');
    await evaluate(`window.fakeVideo = null`);
    running(1500);
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-label') === 'Take photo'`, 'the new run resets the mode to Photo while the Start is held');
    assert.deepEqual(await evaluate(`(() => { const b = document.querySelector('${CAMERA}'); return [b.getAttribute('aria-pressed'), b.classList.contains('recorder-record')]; })()`), ['false', false], 'the held Video Start is not Stop after the run changed');
    // The real clip's first samples read an explicit zero, so the 00:00 below comes from the counter and not from how fast the server answered.
    await evaluate(`window.zeroReal = true`);
    holdOpen = null; release();
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-pressed') === 'true'`);
    assert.equal(await label(), 'Stop recording');
    assert.equal(await glyph(), idle, 'the same glyph stays in the button, pressed red, not a square');
    assert.equal(await evaluate(`document.querySelector('${CAMERA}').classList.contains('recorder-record')`), true);
    assert.equal(video.status().phase, 'recording');
    await neutralDivider('Recording');
    await until(`${drawnIn(STATUS)} === '00:00'`, 'the status counts the recording from 00:00, not from the two minutes the page was open');
    // The clock is held through the first render, so it cannot have passed zero by itself; released, it moves on from 00:00.
    await sleep(1300);
    assert.equal(await seconds(), 0, 'with the clock held the counter stays at 00:00');
    await evaluate(`(() => { const held = Date.now(), started = window.realNow(); Date.now = () => held + (window.realNow() - started); })()`);
    await until(`${drawnIn(STATUS)} === '00:01'`, 'released, the counter moves on from zero with the sample still at zero');
    await evaluate(`Date.now = window.realNow; window.zeroReal = false`);
    assert.match(await evaluate(spokenIn(STATUS)) as string, /^Recording 00:\d\d$/, 'the spoken status names the recording');
    assert.deepEqual(await size(CAMERA), idleSize, 'the video glyph keeps its size when it turns red');
    const first = await seconds();
    await sleep(2300);
    const later = await seconds();
    assert.ok(later > first, `the elapsed time moves (${first} then ${later})`);
    // The poll reply is replaced here, so each reading lands in a poll the test can see.
    const clipAt = (id: string, ms: number) => evaluate(`window.fakeVideo = { phase: 'recording', id: '${id}', elapsedMs: ${ms}, available: true, reason: null }`);
    const untilSecond = async (ok: (n: number) => boolean, what: string) => { for (let i = 0; i < 300 && !ok(await seconds()); i++) await sleep(40); assert.ok(ok(await seconds()), `${what}, shows ${await seconds()}`); };
    await clipAt('A', 9000); await untilSecond(n => n >= 9, 'the counter follows a clip at 9 s');
    const applied = async (id: string) => { await clipAt(id, 1000); await until(`window.servedId === '${id}'`); await sleep(150); };
    await applied('B'); await untilSecond(n => n === 1 || n === 2, 'a new clip counts from its own reading, not the old clip floor');
    await untilSecond(n => n >= 3, 'the old clip runs past its own sample');
    await evaluate(`(() => { const real = Date.now, at = real(); window.realNow = real; Date.now = () => at; })()`);
    await applied('C'); await untilSecond(n => n !== 3, 'the new clip replaces the old clip reading');
    assert.equal(await seconds(), 1, 'with the clock held, an equal first reading under a new id shows 1 s: not the old clip, not zero');
    await evaluate(`window.fakeVideo = null; Date.now = window.realNow`);
    await untilSecond(n => n < 9, 'the counter follows the real clip again');
    assert.equal(await evaluate(`document.querySelector('${CAMERA}').disabled`), false, 'the pressed button stays usable as Stop while recording');
    const redUnderPointer = async (page: string, button = CAMERA) => {
      const centre = await evaluate(`(() => { const r = document.querySelector('${button}').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`) as { x: number; y: number };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: centre.x, y: centre.y });
      await until(`document.querySelector('${button}').matches(':hover')`);
      assert.deepEqual(await evaluate(`(() => { const probe = document.createElement('i'); probe.style.color = 'var(--err)'; probe.style.backgroundColor = 'var(--err-soft)'; document.body.append(probe); const { color: red, backgroundColor: fill } = getComputedStyle(probe); probe.remove(); const s = getComputedStyle(document.querySelector('${button}')); return [s.color === red, s.backgroundColor === fill]; })()`), [true, true], `the hovered recording button is red on ${page}, not the shared hover fill`);
      await neutralDivider(`Recording under the pointer on ${page}`, button);
    };
    await redUnderPointer('Hands');
    await navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await until(`document.querySelector('${APPS_CAMERA}')?.getAttribute('aria-pressed') === 'true'`, 'the Apps page shows the recording');
    assert.equal(await evaluate(`document.querySelector('${APPS_CAMERA} svg').outerHTML`), idle, 'the Apps page shows the same glyph');
    await redUnderPointer('Apps', APPS_CAMERA);
    const DOCK_STATUS = '#run-dock .ds-run-status';
    await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 760, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    await redUnderPointer('Apps at 420 px', APPS_CAMERA);
    assert.deepEqual(await size(APPS_CAMERA), idleSize, 'the glyph keeps its size at 420 px under the pointer');
    assert.match(await evaluate(drawnIn(DOCK_STATUS)) as string, /^00:\d\d$/);
    assert.equal(await evaluate(`(() => { const v = document.querySelector('${DOCK_STATUS} .ds-run-status-value'), r = v.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 1 && r.left >= 0 && r.right <= innerWidth && v.scrollWidth <= v.clientWidth && !!at && v.contains(at); })()`), true, 'the elapsed time is fully on screen at 420 px');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    await shoot('slot-pressed-video-apps', true, APPS_CAMERA);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    await navigate(new URL('/hands/', panel.url).href, `document.querySelector('${CAMERA}')?.getAttribute('aria-pressed') === 'true'`);
    assert.equal(await post('capture'), 200, 'a photo may be taken while a clip records');
    assert.equal(starts, 1, 'the refused repeat started nothing');
    await shoot('slot-pressed-video', true);
    await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 760, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    assert.deepEqual(await evaluate(`(() => { const control = document.querySelector('[data-app-run-header]'), c = control.getBoundingClientRect();
      const covered = [...control.parentElement.children].filter(e => e !== control && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').filter(e => { const r = e.getBoundingClientRect(); return r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top; }).map(e => e.className || e.tagName);
      return { covered, inside: c.left >= 0 && c.right <= innerWidth && control.querySelector('.ds-run-status-value').getBoundingClientRect().right <= innerWidth, status: /^00:\\d\\d$/.test([...control.querySelector('.ds-run-status').childNodes].filter(n => n.nodeType === 3 || n.getBoundingClientRect().width > 1).map(n => n.textContent).join('').trim()) }; })()`), { covered: [], inside: true, status: true }, 'the recording status overlaps nothing at 420 px');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await sleep(300);

    runner.set({ projectId: null, phase: 'idle' });
    closeClip({ ok: false, reason: 'The app ended before the recording was stopped.' });
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-pressed') === 'false'`, 'the button is released when the run ends');
    for (let i = 0; i < 100 && (await video.list()).length < 1; i++) await sleep(40);
    assert.deepEqual((await video.list()).map(r => [r.state, r.reason]), [['partial', 'The app ended before the recording was stopped.']], 'one clip, kept with the reason');

    // Becoming ready within a run keeps the chosen mode; a new run of the same app, begun while its old clip still closes, starts on Photo.
    running(2000);
    await ready('Take photo');
    await choose('Video');
    await ready('Record video');
    // The header polls once a second: each state is held long enough to be read, so the run is seen not ready and then ready.
    runner.set({ phase: 'starting' });
    await until(`document.querySelector('${CAMERA}').disabled`, 'the header saw the run not ready');
    runner.set({ phase: 'running' });
    await ready('Record video');
    // Video reads its own list after Start: a Hands state read that never answers must not keep the pressed button from being Stop.
    await evaluate(`(() => { const now = window.fetch; window.fetch = (...args) => /hand-recorder.*state/.test(String(args[0])) ? new Promise(() => {}) : now(...args); })()`);
    await evaluate(`document.querySelector('${CAMERA}').click()`);
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-pressed') === 'true'`);
    assert.equal(await evaluate(`document.querySelector('${CAMERA}').disabled`), false, 'Stop is usable while a Hands state read is still held');
    running(3000);
    await sleep(600);
    assert.equal(await evaluate(`document.querySelector('${CAMERA}').getAttribute('aria-pressed')`), 'true', 'the old clip keeps recording until it is stopped');
    let finish!: () => void;
    holdStop = new Promise<void>(resolve => { finish = resolve; });
    await evaluate(`document.querySelector('${CAMERA}').click()`);
    await until(`document.querySelector('${STATUS}')?.textContent === 'Stopping'`, 'the header says Stopping until the host has closed the file');
    await neutralDivider('Stopping');
    let stored!: () => void;
    holdSave = new Promise<void>(resolve => { stored = resolve; });
    holdStop = null; finish();
    await until(`document.querySelector('${STATUS}')?.textContent === 'Saving'`, 'the header says Saving until the clip is stored');
    assert.equal(await evaluate(`document.querySelector('${CAMERA}').disabled`), true, 'the button is busy while the clip is stored');
    holdSave = null; stored();
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-pressed') === 'false'`);
    await ready('Take photo');
    assert.equal((await video.list()).length, 2);
    running(4000, 'browser');
    await ready('Take photo');
    const videoItem = `${menuItems}.find(i => i.textContent === 'Video')`;
    await openMenu('Photo,Video,Hands', `!!(${videoItem})?.disabled`);
    const menu = await evaluate(`(() => {
      const video = ${videoItem}, menu = video.closest('.rec-capture-menu'), rows = [...menu.children];
      const labelPositions = rows.map(row => { const label = document.createRange(); label.selectNode(row.lastChild); return label.getBoundingClientRect().left; });
      return { names: rows.map(row => row.textContent.trim()), roles: rows.map(row => row.getAttribute('role')),
        icons: rows.map(row => { const r = row.querySelector('svg')?.getBoundingClientRect(); return r && [r.width, r.height]; }),
        aligned: new Set(labelPositions).size === 1, sameWidth: menu.getBoundingClientRect().width === parseFloat(getComputedStyle(menu).minWidth),
        videoDisabled: video.disabled, hasHint: rows.some(row => row.hasAttribute('data-tooltip')), photoEnabled: !rows[0].disabled };
    })()`);
    assert.deepEqual(menu, { names: ['Photo', 'Video', 'Hands'], roles: Array(3).fill('menuitemradio'), icons: Array(3).fill([18, 18]),
      aligned: true, sameWidth: true, videoDisabled: true, hasHint: false, photoEnabled: true });
    await shoot('slot-menu-browser-off');
    await narrowMenu('slot-menu-browser-off', 'Photo,Video,Hands');
    // The slot and shared store serve an admitted Browser writer exactly as they do the display host.
    const browserRunner = runner as typeof runner & { browserVideoOwner(): object | null; browserVideoAvailability(): string | null; startBrowserVideo: VideoHostPort['start'] };
    browserRunner.browserVideoOwner = () => host;
    browserRunner.browserVideoAvailability = () => null;
    browserRunner.startBrowserVideo = (file, format, owner, fileId) => fake.start(file, format, owner, fileId);
    for (let i = 0; i < 300; i++) {
      if (!(await evaluate(`!!document.querySelector('[role=menu]:not([hidden])')`))) await rightClick();
      if (await evaluate(`(() => { const item = ${menuItems}.find(i => i.textContent === 'Video'); return !!item && !item.disabled && item.getAttribute('aria-disabled') !== 'true'; })()`)) break;
      if (i === 299) assert.fail('the verified Browser writer did not enable Video');
      await sleep(40);
    }
    await shoot('slot-menu-browser-on', true);
    await choose('Video'); await ready('Record video');
    await evaluate(`document.querySelector('${CAMERA}').click()`);
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-pressed') === 'true'`);
    await shoot('slot-pressed-browser-video', true);
    await evaluate(`document.querySelector('${CAMERA}').click()`);
    await until(`document.querySelector('${CAMERA}').getAttribute('aria-pressed') === 'false'`);
    assert.equal((await video.list()).filter(r => r.platform === 'browser').length, 1, 'one Browser clip is saved in the shared store');
    running(5000, 'headset');
    await ready('Take photo');
    await openMenu('Photo,Video,Hands', `!!(${videoItem})?.disabled`);
    assert.deepEqual(await evaluate(`(() => {
      const video = ${videoItem}, menu = video.closest('.rec-capture-menu');
      return { labels: [...menu.children].map(row => row.textContent.trim()), disabled: video.disabled, hint: video.getAttribute('data-tooltip') };
    })()`), { labels: ['Photo', 'Video', 'Hands'], disabled: true, hint: null }, 'unavailable Headset Video is disabled with no explanation');
    await shoot('slot-menu-headset');
    await narrowMenu('slot-menu-headset', 'Photo,Video,Hands');
  });
});
