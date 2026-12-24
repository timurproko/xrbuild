import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { launchPreviewBrowser, previewWindowPlace, type PreviewWindowPlace } from '../src/preview-browser.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';

// Everything a screen or window says here is scripted: no browser, no window and no display change.
const key = (letter: string) => letter.repeat(64);
const screen = (index: number, letter: string | null, device = `\\\\.\\DISPLAY${index + 1}`) => ({ index, device, name: `Screen ${index + 1}`, primary: index === 0, width: 100, height: 100, targetKey: letter && key(letter) });
const child = () => Object.assign(new EventEmitter(), { pid: 4321, exitCode: null as number | null });

test('a browser window on a chosen screen is started for that screen and accepted only when its own window is there', async () => {
  const run = async (looks: any[][], place: PreviewWindowPlace | (() => Promise<PreviewWindowPlace>), fullscreen = false, located = true) => {
    const seen = { devices: [] as string[], started: 0, spawned: [] as string[][], asked: [] as number[] }, browser = child(); let look = 0;
    const execute = ((_file: string, args: string[], options: any, done: any) => { seen.devices.push(options.env.XRB_PREVIEW_SCREEN); assert.ok(!args.join(' ').includes(key('b')), 'the identity is never in a command line');
      done(null, located ? JSON.stringify({ executable: 'C:\\Browser\\browser.exe', left: 1920, top: 0, width: 1920, height: 1080 }) : ''); }) as any;
    const outcome = await launchPreviewBrowser('http://127.0.0.1:1/preview-hold.html', 5000, { kind: 'bound', targetKey: key('b') }, fullscreen, {
      started: () => { seen.started++; }, monitors: async () => looks[Math.min(look++, looks.length - 1)], label: 'Right screen', execute,
      start: ((_exe: string, args: string[]) => { seen.spawned.push(args); return browser; }) as any,
      window: async pid => { seen.asked.push(pid); return typeof place === 'function' ? place() : place; },
    }).then(value => value === browser as any ? 'placed' : 'other', error => { assert.equal(error.status, 409); assert.deepEqual(error.details, { reason: 'monitor-unavailable' }); assert.match(error.message, /^Right screen \(not available\)/); return 'refused'; });
    return { outcome, ...seen };
  };
  const both = [screen(0, 'a'), screen(1, 'b')], on = (device: string): PreviewWindowPlace => ({ device });
  for (const fullscreen of [false, true]) {
    const placed = await run([both], on('\\\\.\\display2'), fullscreen);
    assert.equal(placed.outcome, 'placed'); assert.deepEqual(placed.devices, ['\\\\.\\DISPLAY2']); assert.deepEqual(placed.asked, [4321]); assert.equal(placed.spawned[0].includes('--kiosk'), fullscreen);
    // Windows may number the same screen differently every time.
    assert.equal((await run([[screen(0, 'b'), screen(1, 'a')]], on('\\\\.\\DISPLAY1'), fullscreen)).outcome, 'placed');
    // Gone, replaced at the same number or cloned before the start: no browser at all.
    for (const now of [[screen(0, 'a')], [screen(0, 'a'), screen(1, 'c')], [screen(0, 'a'), { ...screen(1, 'b'), mirrored: true }], [screen(0, 'b'), screen(1, 'b')], []]) {
      const refused = await run([now], on('\\\\.\\DISPLAY2'), fullscreen); assert.equal(refused.outcome, 'refused'); assert.equal(refused.spawned.length, 0); assert.equal(refused.devices.length, 0);
    }
    // The screen went between looking it up and measuring it.
    const late = await run([both], on('\\\\.\\DISPLAY2'), fullscreen, false); assert.equal(late.outcome, 'refused'); assert.equal(late.spawned.length, 0);
    // Changed after the start, or the window is elsewhere or cannot be told: refused, and its owner already has the browser to end.
    for (const [looks, place] of [[[both, [screen(0, 'a')]], on('\\\\.\\DISPLAY2')], [[both, [screen(0, 'a'), screen(1, 'c')]], on('\\\\.\\DISPLAY2')], [[both, [screen(0, 'b'), screen(1, 'a')]], on('\\\\.\\DISPLAY2')],
      [[both], on('\\\\.\\DISPLAY1')], [[both], { device: null, reason: 'missing' }], [[both], { device: null, reason: 'ambiguous' }]] as Array<[any[][], PreviewWindowPlace]>) {
      const refused = await run(looks, place, fullscreen); assert.equal(refused.outcome, 'refused'); assert.equal(refused.started, 1); assert.equal(refused.spawned.length, 1);
    }
  }
});
test('the window check accepts only one clear answer', async () => {
  const answer = (stdout: string, error: Error | null = null) => previewWindowPlace(77, ((_file: string, args: string[], _options: unknown, done: any) => { assert.equal(args.at(-2), '77'); done(error, stdout); }) as any);
  assert.deepEqual(await answer('{"device":"\\\\\\\\.\\\\DISPLAY2"}\r\n'), { device: '\\\\.\\DISPLAY2' });
  assert.deepEqual(await answer('{"device":null,"reason":"ambiguous"}'), { device: null, reason: 'ambiguous' });
  for (const bad of ['', 'x', '{}', 'null', JSON.stringify({ device: 'x'.repeat(80) })]) assert.deepEqual(await answer(bad), { device: null, reason: 'missing' });
  assert.deepEqual(await answer('{"device":"\\\\\\\\.\\\\DISPLAY2"}', new Error('timeout')), { device: null, reason: 'missing' });
});

async function fixture(t: TestContext) {
  const f = await componentSettingsFixture(t, { launcher: { inputs: ['mouse', 'keyboard'] } }), panel = f.server.panel as any, client = runSettingsClient(f.server.url);
  const world = { monitors: [screen(0, 'a'), screen(1, 'b')] as any[], place: (): any => ({ device: '\\\\.\\DISPLAY2' }) }; panel.monitors = async () => world.monitors;
  const dir = path.join(f.workspace, 'projects/unsorted/page');
  await fs.mkdir(path.join(dir, 'dist'), { recursive: true }); await fs.writeFile(path.join(dir, 'dist/index.html'), '<html><head></head><body>app</body></html>');
  await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: 'page', kind: 'app', entry: 'dist', target: 'webxr', inputs: ['mouse', 'keyboard'] }));
  const pick = async (id: string, index: number, platform?: string) => {
    const view = await client.view(id), { handle } = (await client.request('GET', '/api/monitors')).json.monitors[index];
    return client.request('PUT', `/api/projects/${id}/portable-run`, { action: 'monitor', platform: platform ?? view.platform, revision: view.workingRevision, handle });
  };
  return { ...f, panel, client, world, pick };
}
test('a freshly chosen screen gets one reusable slot, and only that slot is what the app keeps', async t => {
  const f = await fixture(t);
  const first = await f.pick('page', 1); assert.equal(first.status, 200, JSON.stringify(first.json)); const slot = first.json.values.general.monitor; assert.match(slot, /^slot:m-/);
  assert.equal((await f.pick('launcher', 1)).json.values.general.monitor, slot, 'another app choosing this screen uses the same slot');
  const admitted = await f.panel.runSettings.capture((await f.panel.runSettings.app('page')).project, 'browser-preview');
  assert.deepEqual(admitted.bindings.monitor, { kind: 'bound', targetKey: key('b') }); assert.equal(admitted.bindings.monitorLabel, 'Screen 2');
  // A failed save keeps the earlier choice; the unused slot is harmless.
  f.world.monitors = [screen(0, 'a'), screen(1, 'b'), screen(2, 'c')]; const view = await f.client.view('page'), { handle } = (await f.client.request('GET', '/api/monitors')).json.monitors[2];
  const stale = await f.client.request('PUT', '/api/projects/page/portable-run', { action: 'monitor', platform: view.platform, revision: 'f'.repeat(64), handle }); assert.equal(stale.status, 409);
  assert.equal((await f.client.view('page')).values.general.monitor, slot);
});
test('the app\'s address is handed to the window only after its screen is proven; otherwise the window is ended and nothing loads', async t => {
  const f = await fixture(t), { runner } = f.panel; assert.equal((await f.pick('page', 1)).status, 200);
  const killed: number[] = [], opened: string[] = []; let browser: ReturnType<typeof child>;
  runner.kill = async (pid: number) => { killed.push(pid); browser.exitCode = 1; browser.emit('exit', 1); browser.emit('close', 1); };
  const held = async () => { const hold = new URL(opened.at(-1)!); return f.client.request('GET', `/api/preview/hold${hold.search}`); };
  let during: any = null;
  f.panel.launchBrowser = (url: string, port: number, placement: any, fullscreen: boolean, launch: any) => { opened.push(url); browser = child();
    return launchPreviewBrowser(url, port, placement, fullscreen, { ...launch, start: () => browser as any, execute: ((_f: string, _a: string[], _o: unknown, done: any) => done(null, JSON.stringify({ executable: 'b.exe', left: 0, top: 0, width: 800, height: 600 }))) as any,
      window: async () => { during = { hold: await held(), phase: runner.state().phase }; return f.world.place(); } }); };
  const good = await f.client.act('page', 'preview', { mode: 'built' }); assert.equal(good.status, 200, JSON.stringify(good.json));
  const hold = new URL(opened[0]); assert.equal(hold.pathname, '/pages/preview-hold.html'); assert.deepEqual([...hold.searchParams.keys()], ['token', 'session'], 'the waiting page knows nothing about the app or the screen');
  assert.deepEqual(during, { hold: { status: 200, json: { href: null } }, phase: 'starting' }, 'while the screen is checked the page has no address and the run is not started');
  assert.equal((await held()).json.href, good.json.url); assert.equal(runner.state().phase, 'running'); assert.equal(new URL(good.json.url).pathname, '/preview/page/');
  for (const search of ['', '?token=x&session=y', hold.search.replace(/session=[^&]+/, 'session=other')]) assert.equal((await f.client.request('GET', `/api/preview/hold${search}`)).status, 404);
  assert.match(await (await fetch(new URL('/pages/preview-hold.html', f.server.url))).text(), /preview-hold\.js/);
  await runner.stop(); assert.equal((await held()).status, 404); killed.length = 0;

  for (const change of [() => { f.world.place = () => ({ device: '\\\\.\\DISPLAY1' }); }, () => { f.world.place = () => { f.world.monitors = [screen(0, 'a')]; return { device: '\\\\.\\DISPLAY2' }; }; }, () => { f.world.place = () => ({ device: null, reason: 'ambiguous' }); }]) {
    f.world.monitors = [screen(0, 'a'), screen(1, 'b')]; change();
    const refused = await f.client.act('page', 'preview', { mode: 'built' }); assert.equal(refused.status, 409, JSON.stringify(refused.json)); assert.match(refused.json.error, /^Screen 2 \(not available\)/);
    assert.equal((await held()).status, 404, 'the app\'s address was never given out'); assert.deepEqual(killed.splice(0), [4321], 'only its own window is ended'); assert.equal(runner.state().phase, 'idle'); assert.equal(f.panel.previewProjection, null);
  }
  // Gone before the press: refused without opening anything.
  f.world.monitors = [screen(0, 'a'), screen(1, 'c')]; const before = opened.length;
  const gone = await f.client.act('page', 'preview', { mode: 'built' }); assert.equal(gone.status, 409); assert.match(gone.json.error, /Screen 2 \(not available\)/); assert.equal(opened.length, before);
});
test('Stop while the screen is still being checked ends that window, and its late answer starts nothing', async t => {
  const f = await fixture(t), { runner } = f.panel; assert.equal((await f.pick('page', 1)).status, 200); const browser = child(), killed: number[] = [];
  runner.kill = async (pid: number) => { killed.push(pid); browser.exitCode = 1; browser.emit('exit', 1); browser.emit('close', 1); };
  let answer!: (place: PreviewWindowPlace) => void, asked!: () => void; const waiting = new Promise<void>(resolve => { asked = resolve; });
  f.panel.launchBrowser = (url: string, port: number, placement: any, fullscreen: boolean, launch: any) => launchPreviewBrowser(url, port, placement, fullscreen, { ...launch, start: () => browser as any,
    execute: ((_f: string, _a: string[], _o: unknown, done: any) => done(null, JSON.stringify({ executable: 'b.exe', left: 0, top: 0, width: 800, height: 600 }))) as any, window: () => new Promise(resolve => { answer = resolve; asked(); }) });
  const pressed = f.client.act('page', 'preview', { mode: 'built' }); await waiting;
  assert.equal((await f.client.request('POST', '/api/run/stop', {})).status, 200); assert.deepEqual(killed, [4321]); assert.equal(runner.state().phase, 'idle');
  answer({ device: '\\\\.\\DISPLAY2' }); assert.notEqual((await pressed).status, 200); assert.equal(runner.state().phase, 'idle'); assert.equal(f.panel.previewProjection, null); assert.deepEqual(killed, [4321]);
});
