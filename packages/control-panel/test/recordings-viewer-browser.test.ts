// Intent: the captain's asks for the Recordings viewer. Compare: "i need to have tso directional cursor when hover on line
// as we have to resize sidebar and i need to have hover on center arrows item and able to grag it it not draggable line
// also not rgaggable", with each side showing only its own eye on a photo with no background and the line behind the bar.
// Playback: "i need repeat playback toggle button enabled by default and when i click on video or hand it plays by default
// from beginnigng currently it not plays and stay playhead in center", with times that tell the truth for a short take.
// Dates: a tile's hint is when the recording was made, and an older one saved without its time is dated by its file.
// Every photo and take here is made up in a disposable workspace and user folder.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { test } from 'node:test';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { waitForViewerImagePaint } from './helpers/viewer-image-paint.ts';
import { drawer, fixture, LATER_HAND, tile, type Session } from './recordings-fixture.ts';

const VIEWER = `document.querySelector('dialog.shot-viewer[open]')`;
const KEYS = { ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, Escape: 27 } as const;
async function key({ send }: Session, name: keyof typeof KEYS) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: KEYS[name] });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: KEYS[name] });
}
/** Pixels of a picture of the page at the given points. */
async function pixels({ send, evaluate }: Session, points: number[][]) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
  return evaluate(`(async () => { const image = new Image(); image.src = 'data:image/png;base64,${data}'; await image.decode();
    const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const g = c.getContext('2d'); g.drawImage(image, 0, 0);
    return ${JSON.stringify(points)}.map(([x, y]) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data.slice(0, 3)]); })()`) as Promise<number[][]>;
}
/** A colour token as the page draws it, in RGB. */
const colour = ({ evaluate }: Session, name: string) => evaluate(`(() => { const s = document.createElement('span'); s.style.color = 'var(${name})'; document.body.append(s); const c = getComputedStyle(s).color.match(/[\\d.]+/g).slice(0, 3).map(Number); s.remove(); return c; })()`) as Promise<number[]>;
const near = (a: number[], b: number[], by = 12) => a.every((v, i) => Math.abs(v - b[i]) <= by);
const RED = [255, 0, 0], BLUE = [0, 0, 255];

// Where Compare's picture is, where its line is drawn and the handle's centre, all read from what is drawn on screen.
const WIPE = `(() => { const v = ${VIEWER}, w = v.querySelector('.cp-wipe').getBoundingClientRect(), l = v.querySelector('.cp-wipe-line').getBoundingClientRect(), h = v.querySelector('.cp-wipe-handle').getBoundingClientRect();
  return { left: w.left, top: w.top, width: w.width, height: w.height, line: l.left + l.width / 2, handle: [h.left + h.width / 2, h.top + h.height / 2], title: v.querySelector('.shot-title strong').textContent, count: v.querySelector('.shot-count').textContent }; })()`;
type Wipe = { left: number; top: number; width: number; height: number; line: number; handle: number[]; title: string; count: string };
const share = (w: Wipe) => Math.round((w.line - w.left) / w.width * 100);
const cursorAt = (x: number, y: number) => `getComputedStyle(document.elementFromPoint(${x}, ${y})).cursor`;
const HANDLE_EDGE = `getComputedStyle(${VIEWER}.querySelector('.cp-wipe-handle')).borderTopColor`;
const HANDLE_FILL = `getComputedStyle(${VIEWER}.querySelector('.cp-wipe-handle')).backgroundColor`;

test('Compare\'s line and handle drag with the mouse and by touch, keep the resize cursor, never change the photo, show each eye only on its own side and pass behind the bar, and keys still move the divider', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const { panel } = await fixture(t, { photos: [{ name: 'Opaque', kind: 'stereo' }, { name: 'Clear', kind: 'transparent' }] });
  await withBrowser(async session => {
    const { send, evaluate } = session;
    const ui = await drawer(session, panel.url, 2);
    const blue = await colour(session, '--ds-interactive'), page = await colour(session, '--ds-surface-page');
    const rgb = (value: number[]) => `rgb(${value.join(', ')})`;
    const move = (x: number, y: number, buttons = 0) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: buttons ? 'left' : 'none', buttons });
    // A press at a point, a move in small steps through the given points as a hand does, and a release at the last one.
    // `during` reads the page before the release.
    const drag = async (from: number[], through: number[][], during?: () => Promise<unknown>) => {
      await move(from[0], from[1]);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from[0], y: from[1], button: 'left', buttons: 1, clickCount: 1 });
      let at = from;
      for (const to of through) {
        for (let step = 1; step <= 6; step++) await move(at[0] + (to[0] - at[0]) * step / 6, at[1] + (to[1] - at[1]) * step / 6, 1);
        at = to;
      }
      const seen = await during?.();
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at[0], y: at[1], button: 'left', buttons: 0, clickCount: 1 });
      return seen;
    };
    for (const name of ['Opaque', 'Clear']) {
      await ui.press(tile(name));
      await ui.until(`!!${VIEWER}?.querySelector('.shot-frame')`, `${name} opens`);
      await ui.press(`${VIEWER}.querySelector('.shot-eyes [role="tab"]:nth-child(3)')`);
      await ui.until(`!!${VIEWER}.querySelector('.cp-wipe-line')`, 'Compare opens');
      await waitForViewerImagePaint(evaluate, ui.until);
      await move(5, 500);
      await ui.until(`getComputedStyle(${VIEWER}.querySelector('.shot-overlay')).opacity === '1'`, 'the viewer bar is fully visible');
      const start = await evaluate(WIPE) as Wipe;
      assert.equal(share(start), 50, `${name}: Compare opens with the divider in the middle`);

      // The line runs under the bar: inside the bar, the pixel on the line is the pixel beside it.
      const bar = await evaluate(`(() => { const r = ${VIEWER}.querySelector('.shot-overlay').getBoundingClientRect(); return [r.top, r.bottom]; })()`) as number[];
      assert.ok(bar[0] > start.top && bar[0] < start.top + start.height, `${name}: the bar lies over the picture's lower edge`);
      const [onLine, beside] = await pixels(session, [[start.line, bar[0] + 3], [start.line + 24, bar[0] + 3]]);
      assert.ok(near(onLine, beside, 3), `${name}: the line does not show through the bar: ${JSON.stringify([onLine, beside])}`);

      // Over the line away from the handle, and over the handle: the sidebar's two-way resize cursor and, on the handle,
      // the button's hover look.
      const lineAt = [start.line, start.top + start.height * 0.2];
      const rest = await evaluate(`[${HANDLE_EDGE}, ${HANDLE_FILL}]`) as string[];
      await move(lineAt[0] + 10, lineAt[1]);
      assert.equal(await evaluate(cursorAt(lineAt[0] + 10, lineAt[1])), 'col-resize', `${name}: the resize cursor shows within 10 px of the line`);
      assert.equal(await evaluate(HANDLE_EDGE), rgb(blue), `${name}: the handle takes the button's hover edge while the pointer is on the line`);
      await move(start.handle[0], start.handle[1]);
      assert.equal(await evaluate(cursorAt(start.handle[0], start.handle[1])), 'col-resize', `${name}: the resize cursor shows on the handle`);
      const hovered = await evaluate(`[${HANDLE_EDGE}, ${HANDLE_FILL}]`) as string[];
      assert.notDeepEqual(hovered, rest, `${name}: the handle has a hover look`);

      // Drag the line away from the handle to a quarter, leaving the picture over the header on the way: the divider
      // follows the pointer's x the whole way, the cursor stays and the handle looks pressed.
      const quarter = start.left + start.width * 0.25;
      const during = await drag(lineAt, [[start.left + start.width * 0.4, start.top - 30], [quarter, start.top - 30]],
        () => evaluate(`[${cursorAt(quarter, start.top - 30)}, ${HANDLE_FILL}]`)) as string[];
      assert.equal(during[0], 'col-resize', `${name}: the resize cursor stays while the drag is over the header`);
      assert.notDeepEqual(during[1], hovered[1], `${name}: the handle looks pressed during the drag`);
      const dragged = await evaluate(WIPE) as Wipe;
      assert.equal(share(dragged), 25, `${name}: dragging the line moves the divider to where the pointer went`);
      assert.deepEqual([dragged.left, dragged.top, dragged.width, dragged.title, dragged.count], [start.left, start.top, start.width, start.title, start.count], `${name}: the drag neither pans nor changes the photo`);
      // At a quarter: the left eye up to the line, then the right eye. The transparent photo's right eye is blue only from
      // 40 % to 70 % of its width, so at 80 % the page shows through, never the left eye.
      const y = start.top + start.height * 0.2;
      const [left, middle, far] = await pixels(session, [[start.left + start.width * 0.1, y], [start.left + start.width * 0.5, y], [start.left + start.width * 0.8, y]]);
      assert.ok(near(left, RED) && near(middle, BLUE), `${name}: the left eye before the line, the right eye after it: ${JSON.stringify([left, middle])}`);
      assert.ok(near(far, name === 'Opaque' ? BLUE : page), `${name}: past the right eye's own picture is ${name === 'Opaque' ? 'the right eye' : 'the page, not the left eye'}: ${JSON.stringify(far)}`);

      // Drag the handle to three quarters.
      const handle = (await evaluate(WIPE) as Wipe).handle;
      await drag(handle, [[start.left + start.width * 0.75, handle[1] + 40]]);
      assert.equal(share(await evaluate(WIPE) as Wipe), 75, `${name}: dragging the handle moves the divider`);
      const [still] = await pixels(session, [[start.left + start.width * 0.6, y]]);
      assert.ok(near(still, RED), `${name}: the left eye reaches the line at three quarters: ${JSON.stringify(still)}`);

      // Keys on the focused divider: Left and Right by 1 %, Home and End to the edges.
      await evaluate(`${VIEWER}.querySelector('[role="separator"]').focus()`);
      await key(session, 'ArrowLeft');
      await ui.until(`${VIEWER}.querySelector('[role="separator"]').getAttribute('aria-valuenow') === '74'`, 'Left moves the divider by 1 %');
      await key(session, 'Home');
      await ui.until(`Math.round(${VIEWER}.querySelector('.cp-wipe-line').getBoundingClientRect().left + 1) <= Math.round(${VIEWER}.querySelector('.cp-wipe').getBoundingClientRect().left)`, 'Home moves the divider to the left edge');
      await key(session, 'End');
      await ui.until(`${VIEWER}.querySelector('[role="separator"]').getAttribute('aria-valuenow') === '100'`, 'End moves the divider to the right edge');
      assert.equal(await evaluate(`${VIEWER}.querySelector('.shot-count').textContent`), start.count, `${name}: the keys on the divider do not change the photo`);

      if (name === 'Opaque') {
        // A finger drags the handle the same way, and the page does not pan.
        await key(session, 'Home');
        await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
        const finger = (await evaluate(WIPE) as Wipe).handle, scroll = await evaluate('[scrollX, scrollY]');
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: finger[0], y: finger[1] }] });
        for (let step = 1; step <= 6; step++) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: finger[0] + start.width * 0.6 * step / 6, y: finger[1] + 20 * step / 6 }] });
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await send('Emulation.setTouchEmulationEnabled', { enabled: false });
        assert.equal(share(await evaluate(WIPE) as Wipe), 60, 'a touch drag moves the divider');
        assert.deepEqual(await evaluate('[scrollX, scrollY]'), scroll, 'the touch drag does not pan the page');
      }
      await key(session, 'Escape');
      await ui.until(`!${VIEWER}`, 'the viewer closes');
    }
  });
});

const PLAY = `${VIEWER}.querySelector('.shot-play').getAttribute('aria-label')`, REPEAT = `${VIEWER}.querySelector('[aria-label="Repeat"]').getAttribute('aria-pressed')`;
const POSITION = `Number(${VIEWER}.querySelector('input[aria-label="Position"]').value)`, TIME = `${VIEWER}.querySelector('.shot-time').textContent`;
// Each request the page sends to the Recorder, so a test can tell that opening a take never replays it into an app.
const RECORDER_REQUESTS = `const nativeFetch = window.fetch; window.recorder = [];
  window.fetch = (...args) => { const route = new URL(args[0], location.href).pathname; if (route.includes('hand-recorder/')) window.recorder.push(route.split('/').pop()); return nativeFetch(...args); };`;

test('a Hands take opens playing from its start with Repeat on, Repeat on goes round and off stops at the end, the choice is kept, the arrows open the next take playing, and nothing is sent to an app', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const { panel } = await fixture(t, { user: ['Pinch', 'Wave'], photos: ['Lobby'] });
  await withBrowser(async session => {
    const { send, evaluate } = session;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER_REQUESTS });
    const ui = await drawer(session, panel.url, 3);
    await ui.press(tile('Pinch'));
    await ui.until(`!!${VIEWER}?.querySelector('.shot-stage > .rec-skeleton') && ${PLAY} === 'Pause'`, 'Pinch opens playing');
    assert.equal(await evaluate(REPEAT), 'true', 'Repeat is on by default');
    // The fixture's takes last one second. Mid-take the time shows tenths of the position against 0:01.0, never 0:01.
    const readings: [number, string][] = [];
    for (let i = 0; i < 400 && readings.filter(([at]) => at >= 200 && at <= 800).length < 3; i++) readings.push(await evaluate(`[${POSITION}, ${TIME}]`) as [number, string]);
    for (const [at, text] of readings.filter(([at]) => at >= 200 && at <= 800)) {
      const shown = text.match(/^0:00\.(\d) \/ 0:01\.0$/);
      assert.ok(shown && Math.abs(Number(shown[1]) * 100 - at) <= 150, `at ${at} ms the time reads its tenths against the take's length: ${text}`);
    }
    // Repeat on: after the end, play goes on from the start.
    await ui.until(`(window.late ||= ${POSITION} >= 700) && ${POSITION} <= 300 && ${PLAY} === 'Pause'`, 'play goes round to the start');
    // Repeat off: play stops at the end, and Play starts from the beginning.
    await ui.press(`${VIEWER}.querySelector('[aria-label="Repeat"]')`);
    assert.equal(await evaluate(REPEAT), 'false');
    await ui.until(`${PLAY} === 'Play'`, 'play stops at the end');
    assert.deepEqual(await evaluate(`[${POSITION}, ${TIME}]`), [1000, '0:01.0 / 0:01.0'], 'play stops at the end');
    await ui.press(`${VIEWER}.querySelector('.shot-play')`);
    assert.equal(await evaluate(PLAY), 'Pause');
    assert.ok(await evaluate(POSITION) as number < 500, 'Play at the end starts from the beginning');
    await key(session, 'Escape');
    await ui.until(`!${VIEWER}`, 'the viewer closes');

    // The arrows: from the photo, Previous opens Wave playing, with Repeat still off.
    await ui.press(tile('Lobby'));
    await ui.until(`!!${VIEWER}?.querySelector('.shot-frame')`, 'Lobby opens');
    await ui.press(`${VIEWER}.querySelector('[aria-label="Previous recording"]')`);
    await ui.until(`${VIEWER}?.querySelector('.shot-title strong')?.textContent === 'Wave' && ${PLAY} === 'Pause'`, 'Previous opens Wave playing');
    assert.equal(await evaluate(REPEAT), 'false', 'Repeat stays off');
    await ui.until(`${PLAY} === 'Play' && ${TIME} === '0:01.0 / 0:01.0'`, 'Wave plays to its end once');
    assert.deepEqual(await evaluate(`window.recorder.filter(route => route === 'select' || route === 'play')`), [], 'the viewer never asks the Recorder to select or play a take, so nothing replays into an app');

    // After a reload the choice is kept. The drawer comes back open on Recordings, as the console remembers it.
    await session.navigate(new URL('/', panel.url).href, `!!document.querySelector('#projects button')`);
    await evaluate(`document.querySelector('#projects button').click()`);
    await ui.until(`!!${tile('Pinch')}?.offsetParent`, 'the drawer is open again after the reload');
    await ui.press(tile('Pinch'));
    await ui.until(`!!${VIEWER}?.querySelector('.shot-stage > .rec-skeleton') && ${PLAY} === 'Pause'`, 'Pinch opens playing after a reload');
    assert.equal(await evaluate(REPEAT), 'false', 'Repeat off is remembered');
  });
});

// Intent: the captain's ask that a take open within a second: "show the saved still at once while the frame table loads,
// then swap to the canvas with no jump in framing or size".
test('a Hands take shows its saved still on the canvas at once and keeps that canvas, at its size, when the frames arrive', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const { panel } = await fixture(t, { user: ['Pinch'] });
  await withBrowser(async session => {
    const { send, evaluate } = session;
    // The frames are held back until the test lets them through, as they are late for a long take, so the still has to stand in.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const nativeFetch = window.fetch;
      window.fetch = async (...args) => { const route = new URL(args[0], location.href).pathname; if (route.endsWith('hand-recorder/skeleton')) { await new Promise(done => { (window.held ??= []).push(done); }); window.framesSent = true; } return nativeFetch(...args); };` });
    const ui = await drawer(session, panel.url, 1);
    await ui.press(tile('Pinch'));
    const CANVAS = `${VIEWER}.querySelector('.shot-stage > canvas.rec-skeleton')`;
    await ui.until(`!!${CANVAS}?.dataset.pose`, 'the still is drawn');
    assert.notEqual(await evaluate(PLAY), 'Pause', 'the frames are held back, so nothing plays yet');
    // The box the joints and bones are painted in, read from the canvas pixels; the fixture's take holds one still pose.
    const painted = `(() => { const c = ${CANVAS}, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return [x0, y0, x1, y1]; })()`;
    const before = await evaluate(`(() => { const c = ${CANVAS}; c.dataset.same = '1'; return [c.width, c.height, c.dataset.pose]; })()`) as [number, number, string];
    const box = await evaluate(painted) as number[];
    assert.ok(before[0] > 1 && before[1] > 1, 'the canvas has its size');
    assert.ok(box[2] - box[0] > 10 && box[3] - box[1] > 10, `the still paints a hand: ${JSON.stringify(box)}`);
    await evaluate('window.held.forEach(done => done())');
    await ui.until(`window.framesSent === true && ${PLAY} === 'Pause'`, 'the frames arrive and the take plays');
    assert.deepEqual(await evaluate(`[${CANVAS}.dataset.same, ${CANVAS}.width, ${CANVAS}.height]`), ['1', before[0], before[1]], 'the same canvas, at the same size');
    const after = await evaluate(painted) as number[];
    assert.ok(after.every((edge, i) => Math.abs(edge - box[i]) <= 1), `the hand is painted in the same place once the frames arrive: ${JSON.stringify(box)} then ${JSON.stringify(after)}`);
  });
});

// Intent: a take whose frames cannot be used says so, whatever way they fail (captain's ask: the viewer plays every recorded frame or states it cannot).
test('a take whose frames arrive malformed says it cannot be played instead of showing its still for ever', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const { panel } = await fixture(t, { user: ['Pinch'] });
  await withBrowser(async session => {
    const { send } = session;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const nativeFetch = window.fetch;
      window.fetch = async (...args) => { const route = new URL(args[0], location.href).pathname; if (route.endsWith('hand-recorder/skeleton')) return new Response(JSON.stringify({ durationMs: 1000, bones: [], count: 3, entries: 0, view: null, times: '', offsets: '', ids: '', joints: '' }), { status: 200, headers: { 'content-type': 'application/json' } }); return nativeFetch(...args); };` });
    const ui = await drawer(session, panel.url, 1);
    await ui.press(tile('Pinch'));
    await ui.until(`${VIEWER}?.textContent.includes('Cannot be played')`, 'the take says it cannot be played');
  });
});

// Intent: a take whose frames hold no hand is still played, and its stage is named for what it shows (captain's ask: plays every recorded frame).
test('a take whose frames hold no hand plays and names its stage No hand visible', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const { panel } = await fixture(t, { user: ['Pinch'] });
  await withBrowser(async session => {
    const { send, evaluate } = session;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const nativeFetch = window.fetch;
      const b64 = array => btoa(String.fromCharCode(...new Uint8Array(array.buffer)));
      window.fetch = async (...args) => { const route = new URL(args[0], location.href).pathname; if (route.endsWith('hand-recorder/skeleton')) return new Response(JSON.stringify({ durationMs: 1000, bones: [[0, 1]], count: 3, entries: 0, view: null, times: b64(new Float64Array([0, 500, 1000])), offsets: b64(new Uint32Array(4)), ids: '', joints: '' }), { status: 200, headers: { 'content-type': 'application/json' } }); return nativeFetch(...args); };` });
    const ui = await drawer(session, panel.url, 1);
    await ui.press(tile('Pinch'));
    await ui.until(`${PLAY} === 'Pause'`, 'the take plays');
    await ui.until(`${VIEWER}.querySelector('.shot-stage > canvas.rec-skeleton')?.getAttribute('aria-label') === 'No hand visible'`, 'the stage is named No hand visible');
  });
});

test('a tile\'s hint is when the recording was made in local time, and an older photo or take saved without its time is dated by its file', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, takes, shots } = await fixture(t, { user: ['Old take'], photos: ['Old photo'] });
  // Older saves without their time: the take's metadata loses createdUtc and the photo's record loses takenAt, and each
  // file was last written at a known moment.
  const meta = path.join(takes[0].folder, `${takes[0].id}.meta.json`), record = path.join(shots[0].folder, `${shots[0].id}.json`);
  const untimed = JSON.parse(await fs.readFile(meta, 'utf8')), unstamped = JSON.parse(await fs.readFile(record, 'utf8'));
  delete untimed.createdUtc; delete unstamped.takenAt;
  await fs.writeFile(meta, JSON.stringify(untimed, null, 2) + '\n');
  await fs.writeFile(record, JSON.stringify(unstamped));
  await fs.utimes(takes[0].file, new Date('2026-12-30T10:00:00Z'), new Date('2026-12-30T10:00:00Z'));
  await fs.utimes(shots[0].file, new Date('2026-11-02T14:30:00Z'), new Date('2026-11-02T14:30:00Z'));
  await withBrowser(async session => {
    const { send, evaluate } = session;
    // The hints below are typed in this zone and language; Berlin is an hour ahead of UTC in November and December.
    await send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Berlin' });
    await send('Emulation.setLocaleOverride', { locale: 'en-US' });
    const ui = await drawer(session, panel.url, 2);
    const hint = (name: string) => `(${tile(name)}.getAttribute('data-tooltip') ?? '').replace(/\\s/g, ' ')`;
    assert.deepEqual(await evaluate(`[${hint('Old take')}, ${hint('Old photo')}]`), ['Dec 30, 2026, 11:00 AM', 'Nov 2, 2026, 3:30 PM'], 'each is dated by its file');
    assert.deepEqual(await evaluate(`[${tile('Old take')}.getAttribute('aria-label'), ${tile('Old photo')}.getAttribute('aria-label')]`), ['Old take, Desktop, Hands', 'Old photo, Station, Photo'], 'the kind stays in the accessible name');
    await ui.hover(tile('Old photo'));
    await ui.until(`[...document.querySelectorAll('.ds-tooltip')].some(t => t.checkVisibility() && t.textContent.replace(/\\s/g, ' ') === 'Nov 2, 2026, 3:30 PM')`, 'the tooltip shows the date');
    assert.ok(await evaluate(`[...document.querySelectorAll('.ds-tooltip')].filter(t => t.checkVisibility()).every(t => t.textContent.trim())`), 'no tooltip shown is empty');
  });
});

// Intent: opening a very large recording cannot stall the panel: its frames arrive in bounded batches over the real request path
// while the viewer stays usable, and the painted pose is the take's, in the canvas the still was drawn in.
const MIB = 1024 * 1024;
type Manifest = { build: string; parts: number; partBytes: number };
/** Whether the part requests a viewer made are one build's parts in order, each within the limit and the manifest's size. */
export function partsHold(manifest: Manifest | undefined, sent: { build: string; part: number }[], decoded: number[]) {
  return !!manifest && manifest.partBytes <= MIB && sent.length === manifest.parts && decoded.length === manifest.parts
    && sent.every((request, i) => request.build === manifest.build && request.part === i) && decoded.every((bytes, i) => bytes <= manifest.partBytes && (i === decoded.length - 1 || bytes === manifest.partBytes));
}
/** The longest task that started in the window from the transfer's first request to the first live paint. */
export function worstIn(tasks: { at: number; ms: number }[], from: number, to: number) {
  return Math.max(0, ...tasks.filter(task => task.at >= from && task.at <= to).map(task => task.ms));
}
type Look = { marker: string | undefined; size: number[]; box: number[] };
/**
 * Whether the later pose is the fixture's: the same canvas and the hand's size, moved right by the fixture's displacement. The hand spans
 * 0.06 m wide and 0.11 m high, each with the same margin for the joints' radius, so its pixels per metre are (height - width) / 0.05 and a move of
 * `LATER_HAND[0]` metres is that many pixels times LATER_HAND[0], within 8 pixels.
 */
export const handPixelsPerMetre = (look: Look) => (look.box[3] - look.box[1] - (look.box[2] - look.box[0])) / 0.05;
export function laterHolds(first: Look, later: Look) {
  const [w0, h0, w1, h1] = [first.box[2] - first.box[0], first.box[3] - first.box[1], later.box[2] - later.box[0], later.box[3] - later.box[1]];
  const expected = LATER_HAND[0] * handPixelsPerMetre(first), shift = later.box[0] - first.box[0];
  return later.marker === first.marker && Math.abs(w0 - w1) <= 2 && Math.abs(h0 - h1) <= 2 && Math.abs(shift - expected) <= 8 && Math.abs(later.box[1] - first.box[1]) <= 1;
}
/** Whether the canvas after the frames arrive is the one drawn before, at its size, with the hand painted in the same place. */
export function handoffHolds(before: Look, after: Look) {
  return after.marker === before.marker && after.size.every((side, i) => side === before.size[i]) && after.box.every((edge, i) => Math.abs(edge - before.box[i]) <= 1);
}
test('a Hands take whose frames are over the production batch limit arrives in bounded parts while the viewer answers presses, and is then painted in the canvas the still was drawn in', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 240000 }, async t => {
  const { panel } = await fixture(t, { large: { name: 'Huge', frames: 18000 } });
  await withBrowser(async session => {
    const { send, evaluate } = session;
    // The first answer is held until the still is drawn, as for a slow take. Requests and sizes are noted without the viewer waiting on a second read of a body.
    // Each press's answer is timed in the page, from the click to the display frame that first shows the menu.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.skeleton = { sent: [], manifest: null, decoded: [], pending: 0, served: 0, serialized: [], opened: 0, menuOpenings: 0, menuWhilePending: 0, answers: [] };
      { let open = false, clicked = null; document.addEventListener('click', event => { clicked = event.timeStamp; }, true);
        new MutationObserver(() => { const now = document.querySelectorAll('[role=menu]:not([hidden])').length > 0; if (now && !open) { window.skeleton.menuOpenings++; if (window.skeleton.pending > 0) window.skeleton.menuWhilePending++;
          if (clicked !== null) { const from = clicked; clicked = null; requestAnimationFrame(frame => window.skeleton.answers.push(frame - from)); } } open = now; }).observe(document, { subtree: true, childList: true, attributes: true }); } window.longTasks = []; window.frameGaps = [];
      new PerformanceObserver(list => list.getEntries().forEach(e => window.longTasks.push({ at: e.startTime, ms: Math.round(e.duration) }))).observe({ entryTypes: ['longtask'] });
      { let last = performance.now(); const tick = now => { window.frameGaps.push({ at: now, ms: Math.round(now - last) }); last = now; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
      const nativeFetch = window.fetch;
      window.fetch = async (...args) => { const route = new URL(args[0], location.href).pathname;
        if (!route.endsWith('hand-recorder/skeleton')) return nativeFetch(...args);
        const request = JSON.parse(args[1]?.body ?? '{}'); if (request.part !== undefined) window.skeleton.sent.push({ build: request.build, part: request.part });
        if (request.build === undefined) await new Promise(done => { window.releaseFirst = done; });
        window.skeleton.pending++; if (!window.skeleton.opened) window.skeleton.opened = performance.now();
        try { const response = await nativeFetch(...args);
          response.clone().text().then(text => { window.skeleton.serialized.push(text.length); const body = JSON.parse(text);
            if (body.batched) window.skeleton.manifest = body.batched; else if (typeof body.data === 'string') window.skeleton.decoded.push(atob(body.data).length); });
          return response;
        } finally { window.skeleton.pending--; window.skeleton.served++; } };` });
    const ui = await drawer(session, panel.url, 1);
    await ui.press(tile('Huge'));
    const CANVAS = `${VIEWER}.querySelector('.shot-stage > canvas.rec-skeleton')`;
    await ui.until(`!!${CANVAS}?.dataset.pose`, 'the still is drawn');
    const painted = `(() => { const c = ${CANVAS}, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return [x0, y0, x1, y1]; })()`;
    const look = () => evaluate(`(() => ({ marker: ${CANVAS}.dataset.same, size: [${CANVAS}.width, ${CANVAS}.height], box: ${painted} }))()`) as Promise<Look>;
    await evaluate(`${CANVAS}.dataset.same = '1'`);
    const before = await look();
    assert.ok(before.box[2] - before.box[0] > 10 && before.box[3] - before.box[1] > 10, `the still paints a hand: ${JSON.stringify(before.box)}`);
    // The transport stays disabled until the frames are whole; the viewer's More actions menu is enabled throughout, and each press must visibly open it, also while the transfer is pending.
    const MORE = `${VIEWER}.querySelector('button[aria-label="More actions"]')`, OPEN = `document.querySelectorAll('[role=menu]:not([hidden])').length > 0`;
    assert.equal(await evaluate(`!${MORE}.disabled`), true, 'the menu is enabled while the frames are not');
    await evaluate('window.releaseFirst()');
    await ui.until('window.skeleton.opened > 0', 'the transfer starts');
    const running = 'window.skeleton.served === 0 || window.skeleton.pending > 0 || (window.skeleton.manifest !== null && window.skeleton.decoded.length < window.skeleton.manifest.parts)';
    // The panel serving this page runs in this test's process and reads the huge take meanwhile, so the test's own clock also counts
    // that work and the browser connection; the press is judged by the page's clock, and the test's is logged beside it.
    const loop = monitorEventLoopDelay({ resolution: 10 }), throughTest: number[] = [];
    loop.enable();
    let flips = 0;
    while (await evaluate(running)) {
      const began = Date.now(), answered = await evaluate('window.skeleton.answers.length') as number;
      await ui.press(MORE);
      await ui.until(OPEN, 'the menu opens under the press');
      await ui.until(`window.skeleton.answers.length > ${answered}`, 'the open menu is drawn');
      throughTest.push(Date.now() - began);
      const answer = await evaluate('window.skeleton.answers.at(-1)') as number;
      assert.ok(answer < 1000, `a press is visibly answered within a second while frames arrive: ${Math.round(answer)} ms from the click to the frame showing the menu, ${throughTest.at(-1)} ms by the test's clock`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await ui.until(`!(${OPEN})`, 'the menu closes');
      flips++;
      if (flips > 3000) assert.fail('the frames never finished arriving');
    }
    loop.disable();
    await ui.until(`${PLAY} === 'Pause'`, 'the take plays');
    type Seen = { manifest: Manifest; sent: { build: string; part: number }[]; decoded: number[]; serialized: number[]; opened: number; menuOpenings: number; menuWhilePending: number; answers: number[]; longTasks: { at: number; ms: number }[]; gaps: { at: number; ms: number }[] };
    // The first live paint: two display frames after the take plays, with the observers given a moment to report.
    const livePaint = await evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now()))))') as number;
    await new Promise(resolve => setTimeout(resolve, 200));
    const seen = await evaluate(`({ ...window.skeleton, longTasks: window.longTasks, gaps: window.frameGaps.slice(1) })`) as Seen;
    assert.ok(partsHold(seen.manifest, seen.sent, seen.decoded), `the parts are one build's, in order, within 1 MiB decoded: ${JSON.stringify({ manifest: seen.manifest, decoded: seen.decoded })}`);
    assert.equal(partsHold(seen.manifest, seen.sent, seen.decoded.map((bytes, i) => i === 1 ? MIB + 1 : bytes)), false, 'an oversized part fails the check');
    assert.equal(partsHold({ ...seen.manifest, build: 'other' }, seen.sent, seen.decoded), false, 'parts of another build fail the check');
    assert.ok(seen.manifest.parts >= 3 && seen.menuWhilePending > 0, `several parts arrived while ${seen.menuWhilePending} menu openings happened with a request pending`);
    const windowed = <T extends { at: number }>(list: T[]) => list.filter(item => item.at >= seen.opened && item.at <= livePaint);
    const worst = worstIn(seen.longTasks, seen.opened, livePaint), gap = Math.max(0, ...windowed(seen.gaps).map(entry => entry.ms));
    console.log(JSON.stringify({ proof: 'batched-panel-responsiveness', parts: seen.manifest.parts, partBytesDecodedMax: Math.max(...seen.decoded), serializedResponseBytes: seen.serialized, serializedTotal: seen.serialized.reduce((a, b) => a + b, 0), menuPressesAnswered: flips, openedWhilePending: seen.menuWhilePending, menuOpenings: seen.menuOpenings, pressAnswerMaxMs: Math.round(Math.max(...seen.answers)), pressByTestClockMaxMs: Math.max(...throughTest), testProcessLoopDelayMaxMs: Math.round(loop.max / 1e6), transferToFirstPaintMs: Math.round(livePaint - seen.opened), longTasksInTransfer: windowed(seen.longTasks), longTaskMaxMs: worst, frameGapMaxMs: gap }));
    assert.ok(worst <= 200, `no long task over 200 ms from the first request to the first live paint: ${JSON.stringify(windowed(seen.longTasks))}`);
    // The hand is painted in the canvas the still was drawn in, at its size and in the same place; a replaced canvas or another pose would not pass.
    const after = await look();
    assert.ok(handoffHolds(before, after), `the same canvas, size and pose: ${JSON.stringify({ before, after })}`);
    assert.equal(handoffHolds(before, { ...after, marker: undefined }), false, 'a replaced canvas fails the check');
    assert.equal(handoffHolds(before, { ...after, box: after.box.map(edge => edge + 20) }), false, 'another pose fails the check');
    // The last tenth of the take holds the hand aside; seeking there paints that articulation on the same canvas, and the start paints the first again.
    const firstPose = await evaluate(`${CANVAS}.dataset.pose`) as string;
    await evaluate(`${VIEWER}.querySelector('[aria-label="Position"]').focus()`);
    await key(session, 'End');
    await ui.until(`${CANVAS}.dataset.pose !== ${JSON.stringify(firstPose)}`, 'the later pose is painted');
    const later = await look();
    assert.ok(laterHolds(before, later), `the hand is painted where the take has it later, in the same canvas: ${JSON.stringify({ before, later })}`);
    assert.equal(laterHolds(before, after), false, 'leaving the first pose up fails the check');
    const half = Math.round((later.box[0] - before.box[0]) / 2);
    assert.equal(laterHolds(before, { ...later, box: [later.box[0] - half, later.box[1], later.box[2] - half, later.box[3]] }), false, 'a hand moved by another distance fails the check');
    console.log(JSON.stringify({ proof: 'later-pose', before, later, expectedShift: Math.round(LATER_HAND[0] * handPixelsPerMetre(before)), shift: later.box[0] - before.box[0] }));
    const mirrored = 2 * before.box[0] - later.box[0];
    assert.equal(laterHolds(before, { ...later, box: [mirrored, later.box[1], mirrored + later.box[2] - later.box[0], later.box[3]] }), false, 'the hand drawn on the wrong side fails the check');
    await key(session, 'Home');
    await ui.until(`${CANVAS}.dataset.pose === ${JSON.stringify(firstPose)}`, 'the first pose returns');
    const dir = process.env.XRB_PROOF_PICS;
    if (dir) for (const [name, width, height] of [['laptop-1366x768', 1366, 768], ['narrow-390x844', 390, 844]] as const) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await new Promise(resolve => setTimeout(resolve, 600));
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(dir, `huge-take-${name}.png`), Buffer.from(data, 'base64'));
    }
  });
});
