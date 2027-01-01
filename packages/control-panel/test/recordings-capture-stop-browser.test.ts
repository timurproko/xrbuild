// Intent: the reported bug that pressing the capture button to stop a Hands take left it recording. However a take ends (the
// capture button, the headset going quiet, the time limit or the app stopping), the capture button is ready again at once
// and the next take and a photo work. The Recorder here is the real one, which keeps a saved take in its state.
// Intent, asked with that fix: while Hands records, the run status shows only a red 00:00 counter, with "Recording 00:00"
// for screen readers and the tooltip; a take or a photo being saved shows Saving in the same red; then the run's own status
// returns, and the run control does not move.
// Intent (captain): "when hands recorded show name of the app as we do for screenshots dont name it Untitled take". A take
// the Recorder saves is named after the app it was recorded in.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { VirtualPanel, WebXrHandStream, XR_JOINTS, type XrFrameLike, type XrInputSource } from '@app/runtime/testing';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { mutateHandPresets, readHandPresetsState, writeHandPresetState } from '../src/hands-presets-state.ts';
import { readUserPluginConfigState, writeUserPluginConfig } from '../src/plugin-config.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

/** One tracked hand: every joint has a pose, laid out along x from the wrist as a real hand's joints are, in metres. */
function hand(handedness: 'left' | 'right', x: number): XrInputSource {
  return { handedness, hand: { get: (name: string) => ({ x, name }) } } as unknown as XrInputSource;
}
const frameOf = (sources: XrInputSource[]): XrFrameLike => ({
  session: { inputSources: sources, end: async () => {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true },
  getViewerPose: () => null,
  getJointPose: joint => {
    const { x, name } = joint as { x: number; name: string };
    return { transform: { position: { x: x + XR_JOINTS.indexOf(name) / 100, y: 1.3, z: -0.3 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }, radius: 0.008 };
  },
});

/**
 * The run's page in an immersive session with both hands tracked, reporting through the runtime's own stream at 60 frames a
 * second. Asleep, a headset draws no frames and sends nothing.
 */
function xrPage(address: string, origin: string) {
  let asleep = false;
  const send = (async (url: URL, init: RequestInit) => {
    if (asleep) throw new TypeError('Failed to fetch');
    return fetch(url, { ...init, headers: { origin } });
  }) as typeof fetch;
  const stream = new WebXrHandStream(address, { fetch: send }), panel = new VirtualPanel(), sources = [hand('left', -0.1), hand('right', 0.1)];
  const timer = setInterval(() => { if (!asleep) stream.sample(frameOf(sources), null, panel, performance.now(), true); }, 16);
  return { sleep() { asleep = true; }, wake() { asleep = false; }, close() { clearInterval(timer); stream.dispose(); } };
}

type Target = { headerId: string; targetEpoch: number; eligible: boolean; groups?: Record<string, string> };

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'capture-stop' }), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr', inputs: ['hand'] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<h1>Sample</h1>');
  const profile = process.env.USERPROFILE;
  process.env.USERPROFILE = await temporaryDirectory(t, { prefix: 'capture-stop-profile' });
  const port = await freePort(), server = createServer({ repo: REPO, workspace, port }), panel = server.panel as any, origin = `http://127.0.0.1:${port}`;
  onTeardown(t, () => server.close());
  try {
    panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
    panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
    await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
    // The Recorder puts takes in the person's own folder, which it reads once as it loads: here, the temporary one.
    await fetch(new URL('/api/panel-extensions', origin), { headers: { origin } });
    assert.equal(panel.extensions.has('bundled:hand-recorder'), true, 'the Recorder loaded');
  } finally { process.env.USERPROFILE = profile; } // Chrome cannot start without the real one.
  // A Hands preset whose tracker is the page's own WebXR hands, as a person picks it in Run.
  const list = await mutateHandPresets(REPO, workspace, 'add', undefined, { name: 'Headset hands', revision: (await readHandPresetsState(REPO, workspace)).revision });
  await writeHandPresetState(REPO, workspace, list.selected, list.revision, () => ({ provider: { owner: 'core', id: 'webxr' }, sizeFactor: 1 }));
  await runSettingsClient(origin).choose('sample', { general: { inputs: ['hand'] }, hands: { presetId: list.selected } });
  const launches: string[] = [];
  let preview: (EventEmitter & { pid: number; exitCode: number | null }) | null = null;
  panel.launchBrowser = async (address: string) => { launches.push(address); return (preview = Object.assign(new EventEmitter(), { pid: 43211, exitCode: null })); };
  panel.runner.kill = async () => { if (preview) { preview.exitCode = 0; preview.emit('close', 0); } };
  const fields = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/plugins/hand-recorder/xrb-plugin.json'), 'utf8')).config;
  const pages: ReturnType<typeof xrPage>[] = [];
  onTeardown(t, () => { for (const page of pages) page.close(); });
  return {
    panel, origin, launches,
    recorder: () => panel.extensions.invoke('bundled:hand-recorder', 'state', 'GET') as Promise<{ maxClipDurationSeconds: number; capture: { phase: string; take: { id: string } | null; targets: Target[] }; entries: { id: string; name: string }[] }>,
    /** A request to the Recorder's own route, sent as a Debug Tests check sends it. */
    post: async (action: string, body: object) => {
      const response = await fetch(new URL(`/api/panel-extensions/bundled%3Ahand-recorder/${action}`, origin), { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const text = await response.text();
      assert.ok(response.ok, `the Recorder took ${action}: ${response.status} ${text}`);
      return JSON.parse(text);
    },
    /** The Recorder's Max clip duration, as saved under Plugins. */
    limit: async (seconds: number) => { await writeUserPluginConfig(workspace, 'hand-recorder', fields, { maxClipDurationSeconds: seconds }, (await readUserPluginConfigState(workspace, 'hand-recorder', fields)).revision); },
    page: () => { const page = xrPage(launches.at(-1)!, origin); pages.push(page); return page; },
    /** The panel's activity lines (the Logs tab). */
    lines: () => (panel.activity.list() as { text: string }[]).map(entry => entry.text),
  };
}

type Session = { evaluate(expression: string): Promise<any>; send(method: string, params?: object): Promise<any> };
const SLOT = `document.querySelector('#run-dock .ds-run-control .shot-camera')`;
const CHIP = `document.querySelector('#run-dock .ds-run-status')`;
/** The status as drawn: a text node or an element wider than a visually hidden one. */
const DRAWN = `[...${CHIP}.childNodes].filter(n => n.nodeType === 3 || n.getBoundingClientRect().width > 1).map(n => n.textContent).join('').trim()`;
/** What the Apps run bar shows: the capture button's label, pressed state and availability, and the status. */
const BAR = `(() => { const slot = ${SLOT}, chip = ${CHIP}; return slot && { label: slot.getAttribute('aria-label'), pressed: slot.getAttribute('aria-pressed'), disabled: slot.disabled, mode: slot.dataset.mode, status: chip.textContent.trim() }; })()`;
function runBar({ evaluate, send }: Session) {
  const until = async (expr: string, what: string, ms = 10000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await evaluate(expr)) return; await sleep(40); }
    assert.fail(`${what}; the run bar shows ${JSON.stringify(await evaluate(BAR))}`);
  };
  const click = async (selector: string, button: 'left' | 'right' = 'left') => {
    const { x, y } = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`) as { x: number; y: number };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount: 1 });
  };
  const bar = async () => await evaluate(BAR) as { label: string; pressed: string; disabled: boolean; mode: string; status: string };
  return {
    until, click, bar,
    /** Picks Photo or Hands in the capture button's menu (a right-click), as a person does. */
    mode: async (mode: 'photo' | 'hands') => {
      if ((await bar()).mode === mode) return;
      await click('#run-dock .ds-run-control .shot-camera', 'right');
      const item = `[...document.querySelectorAll('#run-dock .rec-capture-menu [role=menuitemradio]')].find(b => b.textContent === ${JSON.stringify(mode === 'hands' ? 'Hands' : 'Photo')})`;
      await until(`!!${item} && !${item}.closest('[role=menu]').hidden && !${item}.disabled`, `the menu offers ${mode}`);
      // Intent (captain): "add icons on left but dont change width of the menu". Each kind's icon starts its row in the row's
      // own colour, the check stays on the chosen row, and the menu keeps its minimum width with no name cut.
      assert.deepEqual(await evaluate(`import('/design-system/enhancers/icons.js').then(({ iconSvg }) => { const m = ${item}.closest('[role=menu]'), drawn = name => Object.assign(document.createElement('span'), { innerHTML: iconSvg(name) }).innerHTML;
        return { minWidth: m.getBoundingClientRect().width === parseFloat(getComputedStyle(m).minWidth), rows: [...m.querySelectorAll('[role=menuitemradio]')].map(b => { const i = b.firstElementChild, s = getComputedStyle(b);
          return [b.textContent, i.innerHTML === drawn({ Photo: 'camera', Video: 'video-camera' }[b.textContent] ?? 'hand-filled'), i.getBoundingClientRect().left - b.getBoundingClientRect().left === parseFloat(s.paddingLeft), getComputedStyle(i).color === s.color,
            b.scrollWidth <= b.clientWidth, (getComputedStyle(b, '::after').content !== 'none') === (b.getAttribute('aria-checked') === 'true')]; }) }; })`),
        { minWidth: true, rows: [['Photo', true, true, true, true, true], ['Video', true, true, true, true, true], ['Hands', true, true, true, true, true]] });
      await evaluate(`${item}.click()`);
      await until(`${SLOT}.dataset.mode === ${JSON.stringify(mode)}`, `the button takes ${mode}`);
    },
  };
}

test('every way a Hands take ends leaves the capture button ready, and the next take and a photo work', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120000 }, async t => {
  const f = await fixture(t);
  await withBrowser(async session => {
    const { evaluate, send, navigate } = session, ui = runBar(session);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', f.origin).href, `!!([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample')))`);
    await evaluate(`([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample'))).click()`);
    const ready = `(() => { const b = ${BAR}; return b && b.label === 'Record hands' && b.pressed === 'false' && !b.disabled && b.status === 'Running'; })()`;
    const start = async () => {
      const launched = f.launches.length;
      await ui.until(`!!document.querySelector('#run-dock button.ds-run-button[aria-label="Start"]:not(:disabled)')`, 'Start is offered');
      await ui.click('#run-dock button.ds-run-button[aria-label="Start"]');
      await ui.until(`${CHIP}.textContent.trim() === 'Running'`, 'the app runs');
      assert.equal(f.launches.length, launched + 1, 'the run opened its page');
      const page = f.page();
      await ui.until(`!!${SLOT}`, 'the capture button shows');
      await ui.mode('hands');
      await ui.until(ready, 'Record hands is offered once the page reports hands', 15000);
      return page;
    };
    /** Starts a take from the button and answers its id, read from the Recorder. */
    const record = async () => {
      await ui.until(ready, 'Record hands is offered');
      await ui.click('#run-dock .ds-run-control .shot-camera');
      await ui.until(`(() => { const b = ${BAR}; return b.label === 'Stop recording' && b.pressed === 'true' && !b.disabled; })()`, 'the button records and offers to stop');
      const { capture } = await f.recorder();
      assert.equal(capture.phase, 'recording');
      return capture.take!.id;
    };
    /** Checks the Logs line for the take and answers the length it gives, in seconds. */
    const ended = async (id: string, reason: string, partial: string) => {
      const line = f.lines().find(text => text.startsWith(`Recorder: take ${id} ended`)) ?? '';
      assert.match(line, new RegExp(`^Recorder: take ${id} ended by ${reason} after \\d+\\.\\d s \\(partial: ${partial}\\)$`), 'the Logs tab says how the take ended');
      assert.equal((await f.recorder()).capture.take?.id, id, 'the Recorder keeps the saved take in its state');
      return Number(/after (\S+) s/.exec(line)![1]);
    };

    let page = await start();
    // The capture button.
    let id = await record();
    await sleep(1200);
    await ui.click('#run-dock .ds-run-control .shot-camera');
    await ui.until(ready, 'the button is ready again after it stopped the take');
    const pressed = await ended(id, 'user', 'user-prefix');
    assert.ok(pressed >= 1.2 && pressed < 10, `the take ran the 1.2 s before the press, not ${pressed} s`);
    assert.equal((await f.recorder()).entries.find(entry => entry.id === id)?.name, 'Sample', 'the take is named after its app, as its photos are');

    // The headset goes to sleep: its page sends nothing, and the take ends when its hands go stale.
    id = await record();
    page.sleep();
    await ui.until(`(() => { const b = ${BAR}; return b.label === 'Record hands' && b.pressed === 'false' && b.status === 'Running'; })()`, 'the take ends while the headset sleeps');
    await ended(id, 'source-stale', 'source-stale');
    page.wake();
    await ui.until(ready, 'the button is ready again once the headset wakes', 15000);

    // The time limit.
    await f.limit(5);
    assert.equal((await f.recorder()).maxClipDurationSeconds, 5);
    id = await record();
    await ui.until(ready, 'the button is ready again after the take reached its limit', 15000);
    assert.equal(await ended(id, 'maximum', 'maximum-prefix'), 5, 'the take ran exactly its limit');
    await f.limit(120);

    // The app stops.
    id = await record();
    await ui.click('#run-dock button.ds-run-button[aria-label="Stop"]');
    await ui.until(`(() => { const b = ${BAR}; return b.label !== 'Stop recording' && b.pressed === 'false' && b.status === 'Stopped'; })()`, 'the take ends with the app');
    await ended(id, 'target-stopped', 'target-stopped-prefix');
    page.close();

    // The next run records again, then takes a photo.
    page = await start();
    id = await record();
    await sleep(1200);
    await ui.click('#run-dock .ds-run-control .shot-camera');
    await ui.until(ready, 'the button is ready again after the next take');
    await ended(id, 'user', 'user-prefix');
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 64, height: 40, scale: 1 } }) as { data: string };
    f.panel.runner.capturePreviewPage = async () => Buffer.from(data, 'base64');
    const photos = (await f.panel.screenshots.list()).length;
    await ui.mode('photo');
    await ui.until(`(() => { const b = ${BAR}; return b.label === 'Take photo' && !b.disabled; })()`, 'Take photo is offered');
    await ui.click('#run-dock .ds-run-control .shot-camera');
    await ui.until(`(() => { const b = ${BAR}; return b.label === 'Take photo' && !b.disabled && b.status === 'Running'; })()`, 'the photo is taken');
    assert.equal((await f.panel.screenshots.list()).length, photos + 1, 'the photo is saved');
    page.close();
  });
});

test('the run status counts a Hands take in red and shows Saving in red for a take and a photo', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const f = await fixture(t);
  await withBrowser(async session => {
    const { evaluate, send, navigate, on } = session as Session & { on<T>(method: string, listener: (params: T) => void): () => void; navigate(url: string, ready: string): Promise<void> }, ui = runBar(session);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', f.origin).href, `!!([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample')))`);
    await evaluate(`([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample'))).click()`);
    await ui.until(`!!document.querySelector('#run-dock button.ds-run-button[aria-label="Start"]:not(:disabled)')`, 'Start is offered');
    await ui.click('#run-dock button.ds-run-button[aria-label="Start"]');
    await ui.until(`${CHIP}.textContent.trim() === 'Running'`, 'the app runs');
    const page = f.page();
    await ui.mode('hands');
    await ui.until(`(() => { const b = ${BAR}; return b.label === 'Record hands' && !b.disabled; })()`, 'Record hands is offered', 15000);

    // The colours the design system names: the status reads red as recording does and green as a running app does.
    const token = async (name: string) => await evaluate(`(() => { const p = document.createElement('span'); p.style.color = 'var(${name})'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })()`) as string;
    const red = await token('--ds-error'), green = await token('--ds-success');
    assert.notEqual(red, green);
    /** What the status shows (only what is drawn), what a screen reader and the tooltip say, its colour and the run control's place. */
    const look = async () => await evaluate(`(() => {
      const chip = ${CHIP}, control = chip.closest('.ds-run-control').getBoundingClientRect();
      const drawn = ${DRAWN};
      const spoken = [...chip.childNodes].filter(n => n.nodeType === 3 || n.getAttribute('aria-hidden') !== 'true').map(n => n.textContent).join('').trim();
      return { drawn, spoken, tooltip: chip.getAttribute('data-tooltip'), color: getComputedStyle(chip).color, control: [control.left, control.width].map(Math.round) };
    })()`) as { drawn: string; spoken: string; tooltip: string | null; color: string; control: number[] };
    const shot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 700 }); // no hover look in the picture
      const r = await evaluate(`(() => { const r = ${CHIP}.closest('.ds-run-control').getBoundingClientRect(); return { x: r.left - 24, y: r.top - 8, width: r.width + 48, height: r.height + 16 }; })()`) as { x: number; y: number; width: number; height: number };
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 2 } }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    };
    const running = await look();
    assert.deepEqual([running.drawn, running.color], ['Running', green]);
    await shot('status-1-running');

    await ui.click('#run-dock .ds-run-control .shot-camera');
    await ui.until(`/^00:0[1-9]$/.test(${DRAWN})`, 'the counter reaches its first second');
    const counting = await look();
    assert.match(counting.drawn, /^00:0[1-9]$/, 'only the counter shows, in minutes and seconds');
    assert.equal(counting.spoken, `Recording ${counting.drawn}`, 'a screen reader hears Recording and the time');
    assert.equal(counting.tooltip, `Recording ${counting.drawn}`, 'the tooltip says Recording and the time');
    assert.equal(counting.color, red, 'the counter is red');
    assert.deepEqual(counting.control, running.control, 'the run control does not move');
    await shot('status-2-recording');

    // Saving lasts as long as the Recorder takes to save; holding the stop request keeps it on screen.
    const held: { requestId: string; request: { url: string } }[] = [];
    const stopHearing = on<{ requestId: string; request: { url: string } }>('Fetch.requestPaused', event => { held.push(event); });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*capture-stop*' }, { urlPattern: '*/api/screenshots/capture*' }] });
    await ui.click('#run-dock .ds-run-control .shot-camera');
    await ui.until(`${CHIP}.textContent.trim() === 'Saving'`, 'a stopped take shows Saving');
    const savingTake = await look();
    assert.deepEqual([savingTake.drawn, savingTake.spoken, savingTake.color], ['Saving', 'Saving', red], 'Saving a take is red');
    assert.deepEqual(savingTake.control, running.control, 'the run control does not move');
    await shot('status-3-saving-take');
    const release = async (what: string) => {
      for (let i = 0; i < 100 && !held.some(event => event.request.url.includes(what)); i++) await sleep(40);
      assert.ok(held.some(event => event.request.url.includes(what)), `the ${what} request was held`);
      for (const event of held.splice(0)) await send('Fetch.continueRequest', { requestId: event.requestId });
    };
    await release('capture-stop');
    await ui.until(`${CHIP}.textContent.trim() === 'Running'`, 'the run status returns once the take is saved');
    assert.deepEqual(await look().then(l => [l.drawn, l.color, l.tooltip]), ['Running', green, null], 'the run status returns as it was');

    const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 64, height: 40, scale: 1 } }) as { data: string };
    f.panel.runner.capturePreviewPage = async () => Buffer.from(data, 'base64');
    await ui.mode('photo');
    await ui.click('#run-dock .ds-run-control .shot-camera');
    await ui.until(`${CHIP}.textContent.trim() === 'Saving'`, 'a photo being saved shows Saving');
    const savingPhoto = await look();
    assert.deepEqual([savingPhoto.drawn, savingPhoto.color], ['Saving', red], 'Saving a photo is red');
    assert.deepEqual(savingPhoto.control, running.control, 'the run control does not move');
    await shot('status-4-saving-photo');
    await release('screenshots/capture');
    await ui.until(`${CHIP}.textContent.trim() === 'Running'`, 'the run status returns once the photo is saved');
    stopHearing();
    await send('Fetch.disable');
    page.close();
  });
});

// Intent: the reported bug (XR2-1259) that a Hands take's header counter started at the time since the capture button appeared,
// up to the clip limit, and stayed there, though the take had just begun. A take started well after the button appeared, with
// the shortest clip limit so the wait is short, first shows 00:00.
test('a Hands take started a while after the capture button appeared starts its counter at 00:00', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await fixture(t);
  await f.limit(5);
  await withBrowser(async session => {
    const { evaluate, send, navigate } = session as Session & { navigate(url: string, ready: string): Promise<void> }, ui = runBar(session);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/', f.origin).href, `!!([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample')))`);
    await evaluate(`([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample'))).click()`);
    await ui.until(`!!document.querySelector('#run-dock button.ds-run-button[aria-label="Start"]:not(:disabled)')`, 'Start is offered');
    await ui.click('#run-dock button.ds-run-button[aria-label="Start"]');
    await ui.until(`${CHIP}.textContent.trim() === 'Running'`, 'the app runs');
    const page = f.page();
    await ui.mode('hands');
    const ready = `(() => { const b = ${BAR}; return b.label === 'Record hands' && !b.disabled && b.status === 'Running'; })()`;
    await ui.until(ready, 'Record hands is offered', 15000);
    // Longer than the 5 s limit, so a counter that adds this wait to the new take's time reads the limit at once.
    await sleep(7000);
    await ui.until(ready, 'Record hands is still offered');
    await ui.click('#run-dock .ds-run-control .shot-camera');
    await ui.until(`(() => { const b = ${BAR}; return b.label === 'Stop recording' && !b.disabled; })()`, 'the button records and offers to stop', 5000);
    await ui.until(`/^\\d\\d:\\d\\d$/.test(${DRAWN})`, 'the counter shows');
    assert.equal(await evaluate(DRAWN), '00:00', 'the counter starts at 00:00, whatever the time since the button appeared');
    page.close();
  });
});

// Intent: the reported case where a Debug test ended its Hands take and closed its app, and the capture button kept the red
// recording look with no app running. Whether the test's own check stops the take before its cleanup closes the app, or the
// take still records when the app closes, the button ends as it was before any take, and so after the page reloads.
test('a take the run ends, then its app closing, leave the capture button as it is with no app running, after a reload too', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const f = await fixture(t);
  await withBrowser(async session => {
    const { evaluate, send, navigate } = session, ui = runBar(session);
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
    const open = async () => {
      await navigate(new URL('/', f.origin).href, `!!([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample')))`);
      await evaluate(`([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample'))).click()`);
      await ui.until(`!!${SLOT}`, 'the capture button shows');
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 700 }); // no hover look
    };
    /** The capture button as drawn: its name, state, red look, colours and icon. */
    const LOOK = `(() => { const b = ${SLOT}, s = getComputedStyle(b); return { label: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed'), disabled: b.disabled, red: b.classList.contains('recorder-record'), color: s.color, background: s.backgroundColor, border: s.borderColor, icon: b.querySelector('.ds-icon').innerHTML }; })()`;
    await open();
    const idle = await evaluate(LOOK) as { label: string; pressed: string; disabled: boolean; red: boolean };
    assert.deepEqual([idle.label, idle.pressed, idle.disabled, idle.red], ['Take photo', 'false', true, false], 'with no app running the button offers a photo it cannot take yet');
    const asIdle = `JSON.stringify(${LOOK}) === ${JSON.stringify(JSON.stringify(idle))}`;
    const start = async () => {
      const launched = f.launches.length;
      await ui.until(`!!document.querySelector('#run-dock button.ds-run-button[aria-label="Start"]:not(:disabled)')`, 'Start is offered');
      await ui.click('#run-dock button.ds-run-button[aria-label="Start"]');
      await ui.until(`${CHIP}.textContent.trim() === 'Running'`, 'the app runs');
      assert.equal(f.launches.length, launched + 1, 'the run opened its page');
      return f.page();
    };
    /** Starts a take as the Recorder photo and Hands check does, through the Recorder's own route, and answers its id. */
    const record = async () => {
      let target: Target | undefined;
      for (let i = 0; i < 300 && !target; i++) { target = (await f.recorder()).capture.targets.find(entry => entry.groups ? entry.groups.hands === '' : entry.eligible); if (!target) await sleep(50); }
      assert.ok(target, 'the running app offers a Hands target');
      await f.post('capture-start', { commandId: randomUUID(), headerId: target.headerId, targetEpoch: target.targetEpoch, only: 'hands' });
      await ui.until(`(() => { const b = ${LOOK}; return b.label === 'Stop recording' && b.pressed === 'true' && b.red; })()`, 'the button shows the take recording');
      return (await f.recorder()).capture.take!.id;
    };
    const stopApp = async () => { await ui.click('#run-dock button.ds-run-button[aria-label="Stop"]'); await ui.until(`${CHIP}.textContent.trim() === 'Stopped'`, 'the app stops'); };
    const saved = async (id: string) => {
      const { capture } = await f.recorder();
      assert.deepEqual([capture.phase, capture.take?.id], ['saved', id], 'the Recorder saved the take and keeps it in its state');
      assert.equal(await evaluate(`${CHIP}.classList.contains('ds-extension-recording')`), false, 'the run status is not red');
    };

    // The check stops its take, then its cleanup closes the app.
    let page = await start();
    let id = await record();
    await sleep(1200);
    await f.post('capture-stop', { takeId: id });
    await stopApp();
    await ui.until(asIdle, 'the button looks as it did with no app running once the take is saved and the app closed');
    await saved(id);
    page.close();

    // The take still records when the run ends and closes its app.
    page = await start();
    id = await record();
    await stopApp();
    await ui.until(asIdle, 'the button looks as it did with no app running once the app closed and the take is saved', 15000);
    await saved(id);
    page.close();

    // A reload reads the Recorder afresh, still holding that saved take.
    await open();
    await ui.until(asIdle, 'the button looks as it did with no app running after a reload');
    await saved(id);
  });
});

// Intent: the red look follows the Recorder's latest state. A read of it that began while the take recorded, and arrives
// only after the read that followed the stop, does not bring the recording look back.
test('a slow read from before a take ended does not bring the recording look back', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await fixture(t);
  await withBrowser(async session => {
    type Paused = { requestId: string; request: { url: string } };
    const { evaluate, send, navigate, on } = session as Session & { on<T>(method: string, listener: (params: T) => void): () => void; navigate(url: string, ready: string): Promise<void> }, ui = runBar(session);
    await navigate(new URL('/', f.origin).href, `!!([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample')))`);
    await evaluate(`([...document.querySelectorAll('#projects button')].find(b => b.textContent.includes('Sample'))).click()`);
    await ui.until(`!!document.querySelector('#run-dock button.ds-run-button[aria-label="Start"]:not(:disabled)')`, 'Start is offered');
    await ui.click('#run-dock button.ds-run-button[aria-label="Start"]');
    await ui.until(`${CHIP}.textContent.trim() === 'Running'`, 'the app runs');
    const page = f.page();
    await ui.mode('hands');
    await ui.until(`(() => { const b = ${BAR}; return b.label === 'Record hands' && !b.disabled; })()`, 'Record hands is offered', 15000);
    await ui.click('#run-dock .ds-run-control .shot-camera');
    await ui.until(`(() => { const b = ${BAR}; return b.label === 'Stop recording' && !b.disabled; })()`, 'the take records');

    // The page's next read of the Recorder is answered, recording, and held on its way back; every later read passes.
    let held: Paused | null = null, passed = 0;
    const pass = (event: Paused) => send('Fetch.continueResponse', { requestId: event.requestId });
    const stopHearing = on<Paused>('Fetch.requestPaused', event => { if (held) { passed++; void pass(event); } else held = event; });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*hand-recorder/state*', requestStage: 'Response' }] });
    for (let i = 0; i < 100 && !held; i++) await sleep(40);
    assert.ok(held, 'a read of the Recorder was held');
    assert.equal((await f.recorder()).capture.phase, 'recording', 'the held read answered while the take recorded');

    await ui.click('#run-dock .ds-run-control .shot-camera');
    await ui.until(`(() => { const b = ${BAR}; return b.label === 'Record hands' && b.pressed === 'false' && !b.disabled; })()`, 'the button is ready once the take is saved');
    assert.equal((await f.recorder()).capture.phase, 'saved');
    const after = passed;
    await evaluate(`(() => { const b = ${SLOT}; window.looks = []; new MutationObserver(() => window.looks.push({ label: b.getAttribute('aria-label'), disabled: b.disabled })).observe(b, { attributes: true }); })()`);
    await pass(held!);
    // The poll reads again 2 s after the held read lands; once that read is shown, the held one has had its turn.
    for (let i = 0; i < 150 && passed === after; i++) await sleep(40);
    assert.ok(passed > after, 'the page read the Recorder again');
    await ui.until(`(() => { const b = ${BAR}; return b.label === 'Record hands' && b.pressed === 'false' && !b.disabled; })()`, 'the button is ready');
    assert.deepEqual(await evaluate('window.looks.filter(look => look.label === "Stop recording")'), [], 'the button never offered to stop the saved take again');
    stopHearing();
    await send('Fetch.disable');
    page.close();
  });
});
