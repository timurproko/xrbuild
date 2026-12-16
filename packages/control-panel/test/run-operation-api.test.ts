import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { mutateHandPresets, readHandPresetsState, writeHandPresetState } from '../src/hands-presets-state.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { runSettingsClient } from './run-settings.client.ts';

const barrier = () => { let open!: () => void; const opened = new Promise<void>(resolve => { open = resolve; }); return { open, opened }; };
async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'run-api' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await write(path.join(core, 'native/host/build/Release/app-host.exe'), 'inert host; start intercepted');
  const app = async (id: string, extra: object = {}) => {
    const dir = path.join(workspace, 'projects/unsorted', id);
    await write(path.join(dir, 'xrb-project.json'), { name: id, kind: 'app', entry: 'dist', ...extra }); await write(path.join(dir, 'dist/index.html'), '<html><head></head><body>fixture</body></html>');
  };
  await app('desk', { inputs: ['mouse', 'keyboard'] }); await app('page', { target: 'webxr', inputs: ['mouse', 'keyboard'] }); await app('glasses', { target: 'webxr', platform: 'headset', inputs: ['hand'] });
  const port = await freePort(), server = createServer({ repo: core, workspace, port }), panel = server.panel as any;
  const trackers = { native: true };
  panel.nativeProviders = async () => ({ providers: trackers.native ? [{ name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'inert' }] : [], rejected: [], error: null });
  server.server.listen(port, '127.0.0.1'); await once(server.server, 'listening');
  const idle = () => { panel.runner.s.phase = 'idle'; panel.runner.emit('state', panel.runner.state()); };
  onTeardown(t, async () => { idle(); await server.close(); });
  const started: any[] = [], opened: any[] = [], start = panel.runner.start.bind(panel.runner);
  panel.runner.start = async (request: any) => { const file = request.hostArgs.find((arg: string) => arg.startsWith('--config=')).slice(9); started.push({ request, config: JSON.parse(await fs.readFile(file, 'utf8')) }); panel.runner.s = { ...panel.runner.s, phase: 'running', projectId: request.projectId, startedMs: started.length }; };
  panel.launchBrowser = async (url: string, _port: number, placement: unknown, fullscreen: boolean) => { opened.push({ url, placement, fullscreen }); return { once() {}, on() {}, exitCode: null, pid: 1 }; };
  const tracker = async (name: string, id: string, size: number) => {
    const list = await mutateHandPresets(core, workspace, 'add', undefined, { name, revision: (await readHandPresetsState(core, workspace)).revision });
    await writeHandPresetState(core, workspace, list.selected, list.revision, () => ({ provider: { owner: 'core', id }, sizeFactor: size })); return list.selected;
  };
  const client = runSettingsClient(`http://127.0.0.1:${port}`);
  const hold = () => { const gate = barrier(); return { gate, job: panel.jobs.start('web-build', 'desk', 'rebuild: desk', () => gate.opened) }; };
  const done = async (id: number) => panel.jobs.wait(panel.jobs.get(id));
  return { core, workspace, server, panel, client, started, opened, start, trackers, tracker, idle, hold, done };
}
const flag = (request: any, name: string) => request.hostArgs.find((arg: string) => arg.startsWith(`${name}=`))?.slice(name.length + 1);

test('a queued Run starts with what was shown when it was pressed, whatever is edited or deleted while it waits', async t => {
  const f = await fixture(t), hands = await f.tracker('Near', 'simulated', .8);
  const chosen = { general: { inputs: ['hand'], fullscreen: true, perspective: false }, hands: { presetId: hands }, mouse: { cursor: 'ring', cursorScale: 1.5 }, render: { renderScale: .5 } };
  await f.client.choose('desk', chosen);
  const { gate, job } = f.hold(), first = await f.client.act('desk', 'run', { mode: 'built' }); assert.equal(first.status, 202, JSON.stringify(first.json)); assert.equal(first.json.state, 'queued');
  await f.client.choose('desk', { general: { inputs: [], fullscreen: false } });
  await mutateHandPresets(f.core, f.workspace, 'delete', hands, { revision: (await readHandPresetsState(f.core, f.workspace)).revision });
  const again = await f.client.act('desk', 'run', { mode: 'built' }); assert.equal(again.json.id, first.json.id, 'the same Run attaches; the waiting one keeps its values');
  gate.open(); await f.panel.jobs.wait(job); const run = await f.done(first.json.id); assert.equal(run.state, 'done', run.error);
  assert.equal(f.started.length, 1); const [{ request, config }] = f.started;
  assert.equal(config.input, 'simulated'); assert.deepEqual(config.inputs, ['simulated']); assert.equal(config.handProfile.sizeFactor, .8); assert.deepEqual(config.plugins.desktop, { fullscreen: true, monitor: 0 });
  assert.equal(flag(request, '--camera-projection'), 'orthographic'); assert.equal(request.flat, true); assert.equal(request.cursor, 'ring'); assert.equal(request.rendering.renderScale, .5);
  const page = new URL(request.builtUrl); assert.equal(page.searchParams.get('app-cursor-scale') ?? new URLSearchParams(page.hash.slice(1)).get('app-cursor-scale'), '1.5');
  // Explicit empty and false values arrive as such, not as the app's own.
  f.idle(); assert.equal((await f.client.act('desk', 'run', { mode: 'built' })).status, 200); const next = f.started[1];
  assert.deepEqual(next.config.inputs, []); assert.equal(next.config.input, 'none'); assert.equal(next.config.plugins.desktop.fullscreen, false); assert.equal(flag(next.request, '--camera-projection'), 'perspective'); assert.equal(next.request.handPolicy, 'off');
});
test('what a waiting Run needs is checked again and never replaced; a failed or cancelled wait starts nothing', async t => {
  const f = await fixture(t), hands = await f.tracker('Near', 'simulated', .8); await f.client.choose('desk', { general: { inputs: ['hand'] }, hands: { presetId: hands } });
  let held = f.hold(), queued = await f.client.act('desk', 'run', { mode: 'built' }); f.trackers.native = false; held.gate.open();
  let ended = await f.done(queued.json.id); assert.equal(ended.state, 'failed'); assert.match(ended.error, /[Hh]and|provider|source/); assert.equal(f.started.length, 0);
  // The same name offered by something else is another tracker, not a stand-in.
  f.trackers.native = true; held = f.hold(); queued = await f.client.act('desk', 'run', { mode: 'built' }); assert.equal(queued.status, 202);
  const providers = f.panel.nativeProviders; f.panel.nativeProviders = async () => { const inventory = await providers(); return { ...inventory, providers: inventory.providers.map((p: any) => ({ ...p, builtin: false, path: 'C:/elsewhere/simulated.dll', version: '9' })) }; };
  held.gate.open(); ended = await f.done(queued.json.id); assert.equal(ended.state, 'failed', 'a changed owner refuses'); assert.equal(f.started.length, 0); f.panel.nativeProviders = providers;
  held = f.hold(); queued = await f.client.act('desk', 'run', { mode: 'built' });
  assert.equal((await f.client.request('POST', `/api/jobs/${queued.json.id}/cancel`)).json.state, 'cancelled'); held.gate.open(); await f.panel.jobs.wait(held.job); assert.equal(f.started.length, 0);
  const fails = barrier(), broken = f.panel.jobs.start('web-build', 'desk', 'rebuild: desk', async () => { await fails.opened; throw new Error('fixture build'); });
  queued = await f.client.act('desk', 'run', { mode: 'built' }); assert.equal(queued.status, 202); fails.open(); await f.panel.jobs.wait(broken);
  ended = await f.done(queued.json.id); assert.equal(ended.state, 'failed'); assert.equal(f.started.length, 0);
});
test('an action without the current receipt, with values of its own or on another platform starts nothing', async t => {
  const f = await fixture(t), { receipt } = await f.client.view('desk'), post = (id: string, action: string, body: unknown) => f.client.request('POST', `/api/projects/${id}/${action}`, body);
  for (const body of [{ mode: 'built' }, { mode: 'built', receipt: 'x' }, { mode: 'built', receipt: { ...receipt, values: {} } }, { mode: 'built', receipt: { platform: 'kiosk', revision: receipt.revision } },
    ...['flat', 'fullscreen', 'monitor', 'debugPreset', 'runPreset', 'run', 'display'].map(field => ({ mode: 'built', receipt, [field]: 0 }))]) assert.equal((await post('desk', 'run', body)).status, 400, JSON.stringify(body));
  assert.equal((await post('page', 'preview', { mode: 'built', receipt: (await f.client.view('page')).receipt, fullscreen: true })).status, 400);
  await f.client.choose('desk', { general: { fullscreen: true } }); const stale = await post('desk', 'run', { mode: 'built', receipt }); assert.equal(stale.status, 409); assert.deepEqual(stale.json.stale ?? stale.json.details?.stale, 'run-settings');
  assert.equal((await f.client.act('desk', 'preview', { mode: 'built' })).status, 409); assert.equal((await f.client.act('page', 'run', { mode: 'built' })).status, 409);
  // A headset app only runs on its headset; there is no browser stand-in.
  await f.client.platform('desk', 'headset'); for (const action of ['run', 'preview']) { const refused = await f.client.act('desk', action, { mode: 'built' }); assert.equal(refused.status, 409); assert.match(refused.json.error, /headset/); }
  assert.deepEqual([f.started, f.opened, f.panel.jobs.list().filter((job: any) => job.kind !== 'web-build')], [[], [], []]);
});
test('a browser run opens and serves exactly the admitted values, for its own page only', async t => {
  const f = await fixture(t), native = await f.tracker('Desk tracker', 'simulated', .7), web = await f.tracker('Page hand', 'webxr', 1.2);
  await f.client.choose('page', { general: { inputs: ['hand'] }, hands: { presetId: native } }); const refused = await f.client.act('page', 'preview', { mode: 'built' }); assert.equal(refused.status, 409); assert.equal(f.opened.length, 0);
  await f.client.choose('page', { general: { inputs: ['hand'], fullscreen: true, perspective: false }, hands: { presetId: web }, render: { renderScale: .75 } });
  const reply = await f.client.act('page', 'preview', { mode: 'built', token: 'fixture-preview-token' }); assert.equal(reply.status, 200, JSON.stringify(reply.json));
  assert.deepEqual([f.opened[0].placement, f.opened[0].fullscreen], [{ kind: 'primary' }, true]);
  const opened = new URL(f.opened[0].url), q = new URLSearchParams([...opened.searchParams, ...new URLSearchParams(opened.hash.slice(1))]);
  assert.deepEqual(['app-camera', 'app-mouse', 'app-hand', 'app-preview-fullscreen'].map(key => q.get(key)), ['orthographic', '0', 'webxr', '1']);
  await f.client.choose('page', { general: { inputs: ['mouse'] }, render: { renderScale: 2 } });
  const html = await (await fetch(f.opened[0].url)).text(); assert.match(html, /__APP_HAND_POLICY__="webxr"/); assert.match(html, /"sizeFactor":1\.2/); assert.match(html, /"renderScale":0\.75/);
  // The same page opened by hand is nobody's run: it shows what is saved now.
  const plain = await (await fetch(new URL('/preview/page/', opened))).text(); assert.match(plain, /__APP_HAND_POLICY__="off"/); assert.match(plain, /"renderScale":2/);
  assert.equal(f.started.length, 0);
});
test('a Dev server run opens the wrapper around the app\'s own address with the admitted values', async t => {
  const f = await fixture(t); await fs.writeFile(path.join(f.workspace, 'projects/unsorted/page/xrb-project.json'), JSON.stringify({ name: 'page', kind: 'app', entry: 'dist', target: 'webxr', inputs: ['mouse', 'keyboard'], scripts: { dev: 'fixture' } }));
  f.panel.ensureInstalled = async () => {}; const modes: string[] = [];
  f.panel.runner.startPreview = async (_request: unknown, mode: string, launch: (url: string) => Promise<void>) => { modes.push(mode); await launch('http://127.0.0.1:4999/app?present=1#entry'); };
  await f.client.choose('page', { general: { inputs: ['keyboard'], fullscreen: false, perspective: true }, mouse: { cursorScale: 2 }, render: { renderScale: .5 } });
  const reply = await f.client.act('page', 'preview', { mode: 'dev', token: 'fixture-dev-token' }); assert.equal(reply.status, 200, JSON.stringify(reply.json)); assert.deepEqual(modes, ['dev']);
  const wrapper = new URL(f.opened[0].url), inner = new URL(reply.json.url), q = new URLSearchParams([...inner.searchParams, ...new URLSearchParams(inner.hash.slice(1))]);
  assert.equal(wrapper.port, new URL(f.server.url).port, 'the panel serves the wrapper'); assert.ok(decodeURIComponent(wrapper.hash).includes('127.0.0.1:4999/app'), wrapper.href);
  assert.equal(inner.origin + inner.pathname, 'http://127.0.0.1:4999/app'); assert.equal(q.get('present'), '1'); assert.ok(inner.hash.startsWith('#entry'), 'the app\'s own query and fragment survive');
  assert.deepEqual(['app-camera', 'app-mouse', 'app-cursor-scale'].map(key => q.get(key)), ['perspective', '0', '2']); assert.equal(f.opened[0].fullscreen, false);
});
test('a native Run on a chosen screen succeeds only once its host proves the screen, directly and from the queue', async t => {
  const f = await fixture(t), screens = ['a', 'b'].map((letter, index) => ({ index, device: `\\\\.\\DISPLAY${index + 1}`, name: `Screen ${index + 1}`, primary: !index, width: 100, height: 100, targetKey: letter.repeat(64) })); f.panel.monitors = async () => screens;
  const view = await f.client.view('desk'), { handle } = (await f.client.request('GET', '/api/monitors')).json.monitors[1];
  assert.equal((await f.client.request('PUT', '/api/projects/desk/portable-run', { action: 'monitor', platform: 'desktop', revision: view.workingRevision, handle })).status, 200);
  const host = path.join(f.workspace, 'host.mjs'), configs: any[] = []; let answer = '';
  f.panel.runner.start = async (request: any) => { configs.push(JSON.parse(await fs.readFile(request.hostArgs.find((arg: string) => arg.startsWith('--config=')).slice(9), 'utf8')));
    await fs.writeFile(host, `setTimeout(() => console.log('@monitor-placement ' + JSON.stringify({ v: 1, launch: process.env.APP_MONITOR_PLACEMENT, ${answer} })), 100); setInterval(() => {}, 1000);`);
    return f.start({ ...request, hostExe: process.execPath, hostArgs: [host], acquisitionHelper: undefined }); };
  answer = `ok: false, code: 'mismatch'`; const refused = await f.client.act('desk', 'run', { mode: 'built' });
  assert.equal(refused.status, 409, JSON.stringify(refused.json)); assert.match(refused.json.error, /^Screen 2 \(not available\)/); assert.ok(!JSON.stringify(refused.json).includes('b'.repeat(64))); assert.equal(f.panel.runner.state().phase, 'idle'); assert.equal(f.panel.activeRun, null);
  assert.equal(configs[0].plugins.desktop.managedMonitor, 'b'.repeat(64)); assert.equal(configs[0].plugins.desktop.monitor, 0);
  let held = f.hold(), queued = await f.client.act('desk', 'run', { mode: 'built' }); assert.equal(queued.status, 202); held.gate.open();
  let ended = await f.done(queued.json.id); assert.equal(ended.state, 'failed'); assert.match(ended.error, /Screen 2 \(not available\)/);
  answer = 'ok: true'; held = f.hold(); queued = await f.client.act('desk', 'run', { mode: 'built' }); held.gate.open(); ended = await f.done(queued.json.id); assert.equal(ended.state, 'done', ended.error); assert.equal(f.panel.runner.state().phase, 'running');
  const { pid } = f.panel.runner.state(); process.kill(pid); await new Promise<void>(resolve => { const look = () => f.panel.runner.state().phase === 'idle' ? resolve() : void setTimeout(look, 20); look(); });
});
