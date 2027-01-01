import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { mutateHandPresets, readHandPresetsState } from '../src/hands-presets-state.ts';
import { checkPortablePluginDeclaration, portablePluginRegistry } from '../src/portable-run-plugins.ts';
import { mutatePortableRunLibrary } from '../src/portable-run-store.ts';
import { hostLaunchArgs } from '../src/host-runner.ts';
import { saveRunLocalSettings } from '../src/run-local-settings.ts';
import { barrier, flag, runOperationFixture as fixture } from './run-operation.fixture.ts';
import { reportsReady } from './host-stand-in.ts';
import { storeDebugLayouts } from './run-settings.client.ts';

/** The Debug overlay switched on as earlier versions saved it, on this computer (run-local.json) beside the Run values. */
async function legacyOverlay(f: Awaited<ReturnType<typeof fixture>>) {
  const { scope } = await (f.panel.runSettings as any).app('desk');
  await saveRunLocalSettings(f.workspace, scope, true, (await f.client.view('desk')).localRevision);
}

test('an inactive Run platform can be read for paint without changing the slot or issuing a receipt', async t => {
  const f = await fixture(t), id = 'desk', prefix = `/api/projects/${id}`;
  const browserValues = { general: { inputs: ['mouse'], perspective: false } };
  const headsetValues = { general: { inputs: ['hand'], handRay: false } };
  const picked = await f.client.addPreset(id, 'browser', 'Browser room', browserValues);
  await f.client.platform(id, 'browser'); await f.client.choose(id, browserValues);
  await f.client.platform(id, 'headset'); await f.client.choose(id, headsetValues);
  await f.client.platform(id, 'desktop');
  const active = await f.client.view(id);
  const [browser, headset, other] = await Promise.all([
    f.client.request('GET', `${prefix}/portable-run/platform/browser`), f.client.request('GET', `${prefix}/portable-run/platform/headset`),
    f.client.request('GET', '/api/projects/page/portable-run/platform/browser'),
  ]);
  assert.deepEqual([browser.status, headset.status, other.status], [200, 200, 200]);
  assert.deepEqual(browser.json.values, browserValues);
  assert.deepEqual(browser.json.choice, { kind: 'preset', id: picked, name: 'Browser room' });
  assert.deepEqual(headset.json.values, headsetValues);
  assert.deepEqual(headset.json.choice, { kind: 'custom' });
  assert.deepEqual(other.json.values, {});
  assert.equal('receipt' in browser.json || 'receipt' in headset.json, false);
  assert.deepEqual((await f.client.view(id)).receipt, active.receipt);
  assert.equal((await f.client.request('GET', `${prefix}/portable-run/platform/kiosk`)).status, 400);
  assert.equal((await f.client.request('POST', `${prefix}/preview`, { mode: 'built', receipt: browser.json.receipt })).status, 400);
  assert.deepEqual([f.started, f.opened], [[], []]);
});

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
// Intent (XR2-415 part present-next-refresh): the pc-checks present check starts the app with Sync render with tracking off and the
// host's present option off, then on, for one run each; the values reach the host's start request and a non-boolean is refused.
test('a Run carries host launch options for that run only', async t => {
  const f = await fixture(t);
  await f.client.choose('desk', { general: { inputs: [] } });
  const bad = await f.client.act('desk', 'run', { mode: 'built', presentNextRefresh: 'on' });
  assert.equal(bad.status, 400); assert.match(JSON.stringify(bad.json), /presentNextRefresh must be a boolean/); assert.equal(f.started.length, 0);
  const run = await f.client.act('desk', 'run', { mode: 'built', syncRender: false, presentNextRefresh: true });
  assert.ok([200, 202].includes(run.status), JSON.stringify(run.json)); if (run.status === 202) await f.done(run.json.id);
  assert.deepEqual(f.started[0].request.hostLaunch, { presentNextRefresh: true, syncRender: false });
  f.idle(); await f.client.act('desk', 'run', { mode: 'built' });
  assert.equal(f.started[1].request.hostLaunch, undefined, 'a run that names neither keeps the saved settings');
  // XR2-663: the host presents at the next refresh by default, so the option-off run reaches it as --present-next-refresh=off.
  f.idle(); const off = await f.client.act('desk', 'run', { mode: 'built', syncRender: false, presentNextRefresh: false });
  assert.ok([200, 202].includes(off.status), JSON.stringify(off.json)); if (off.status === 202) await f.done(off.json.id);
  assert.deepEqual(f.started[2].request.hostLaunch, { presentNextRefresh: false, syncRender: false });
  assert.deepEqual(hostLaunchArgs(f.started[2].request.hostLaunch), ['--frame-governor=off', '--present-next-refresh=off']);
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
test('a deleted Debug layout stays missing for the app and its presets, whatever takes its name; an admitted Run keeps its cards', async t => {
  const f = await fixture(t, { debug: true }); await storeDebugLayouts(f.workspace, [{ id: 'lab', name: 'Lab', cards: ['core.session'] }]);
  await f.client.choose('desk', { debug: { layoutIds: ['lab', 'cameras'] } }); const preset = await f.client.addPreset('desk', 'desktop', 'Lab run', { debug: { layoutIds: ['lab', 'cameras'] } }); await f.client.overlay('desk', true);
  const config = path.join(f.workspace, 'config'), stores = async () => Object.fromEntries(await Promise.all((await fs.readdir(config, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile() && !entry.parentPath.includes(path.join('plugins', 'debug'))).map(async entry => { const file = path.join(entry.parentPath, entry.name); return [file, await fs.readFile(file, 'utf8')]; })));
  const before = await stores(); assert.equal(Object.values(before).filter(text => text.includes('"lab"')).length, 2, 'the app and the preset library both name it');
  const { gate, job } = f.hold(), queued = await f.client.act('desk', 'run', { mode: 'built' }); assert.equal(queued.status, 202, JSON.stringify(queued.json));
  const call = async (method: string, route: string, body?: object) => { const reply = await f.client.request(method, '/api/debug/presets' + route, body); assert.equal(reply.status, 200, JSON.stringify(reply.json)); return reply.json; };
  let library = await call('GET', ''); library = await call('PUT', '', { revision: library.revision, document: { ...library.document, presets: library.document.presets.filter((p: any) => !['lab', 'cameras'].includes(p.id)) } });
  library = await call('POST', '/create', { revision: library.revision, action: 'add', name: 'Lab' }); library = await call('POST', '/reset', { revision: library.revision });
  assert.deepEqual(library.document.presets.map((p: any) => p.name).sort(), ['Cameras', 'Lab', 'Performance', 'System']); assert.ok(!library.document.presets.some((p: any) => ['lab', 'cameras'].includes(p.id)));
  assert.deepEqual(await stores(), before, 'deleting and creating layouts writes no Run settings'); const view = await f.client.view('desk'); assert.deepEqual(view.values.debug.layoutIds, ['cameras', 'lab']); assert.deepEqual(view.presets.find((p: any) => p.id === preset).values.debug.layoutIds, ['cameras', 'lab']);
  gate.open(); await f.panel.jobs.wait(job); const run = await f.done(queued.json.id); assert.equal(run.state, 'done', run.error);
  assert.deepEqual(f.started[0].request.debugLayoutIds, ['cameras', 'lab']); assert.deepEqual(f.started[0].config.debug.preset.cards.at(-1), { id: 'lab.core.session', topic: 'core.session' });
  f.idle(); assert.equal((await f.client.act('desk', 'run', { mode: 'built' })).status, 200); assert.deepEqual(f.started[1].request.debugLayoutIds, []); assert.equal(f.started[1].config.debug.available, false, 'the new layouts of the same names are not used');
});
test('an action without the current receipt, with values of its own or on another platform starts nothing', async t => {
  const f = await fixture(t), { receipt } = await f.client.view('desk'), post = (id: string, action: string, body: unknown) => f.client.request('POST', `/api/projects/${id}/${action}`, body);
  for (const body of [{ mode: 'built' }, { mode: 'built', receipt: 'x' }, { mode: 'built', receipt: { ...receipt, values: {} } }, { mode: 'built', receipt: { platform: 'kiosk', revision: receipt.revision } },
    ...['flat', 'fullscreen', 'monitor', 'debugPreset', 'runPreset', 'run', 'display'].map(field => ({ mode: 'built', receipt, [field]: 0 }))]) assert.equal((await post('desk', 'run', body)).status, 400, JSON.stringify(body));
  assert.equal((await post('page', 'preview', { mode: 'built', receipt: (await f.client.view('page')).receipt, fullscreen: true })).status, 400);
  await f.client.choose('desk', { general: { fullscreen: true } }); const stale = await post('desk', 'run', { mode: 'built', receipt }); assert.equal(stale.status, 409); assert.deepEqual(stale.json.stale ?? stale.json.details?.stale, 'run-settings');
  assert.equal((await f.client.act('desk', 'preview', { mode: 'built' })).status, 409); assert.equal((await f.client.act('page', 'run', { mode: 'built' })).status, 409);
  // A headset app only runs on its headset; there is no browser stand-in.
  await f.client.platform('desk', 'headset'); for (const action of ['run', 'preview']) { const refused = await f.client.act('desk', action, { mode: 'built' }); assert.equal(refused.status, 409); assert.match(refused.json.error, /Run platform is Headset/); }
  assert.deepEqual([f.started, f.opened, f.panel.jobs.list().filter((job: any) => job.kind !== 'web-build')], [[], [], []]);
});
test('a browser run opens and serves exactly the admitted values, for its own page only', async t => {
  const f = await fixture(t), native = await f.tracker('Desk tracker', 'simulated', .7), web = await f.tracker('Page hand', 'webxr', 1.2);
  // Asked for: "make hands hidden if they not avaliable on some platform ... so i will not have this modal eather". A desktop-only
  // tracker never refuses a browser run: the page opens with hand off and the run's log says why once.
  await f.client.choose('page', { general: { inputs: ['hand'] }, hands: { presetId: native } });
  const without = await f.client.act('page', 'preview', { mode: 'built', token: 'fixture-native-token' }); assert.equal(without.status, 200, JSON.stringify(without.json));
  assert.match(await (await fetch(f.opened[0].url)).text(), /__APP_HAND_POLICY__="off"/);
  assert.deepEqual(f.panel.runner.logLines().filter((line: string) => line.includes('hand input')), ['[panel] Hands: Synthetic hands does not run in the browser; running without hand input.']);
  f.idle();
  await f.client.choose('page', { general: { inputs: ['hand'], fullscreen: true, perspective: false }, hands: { presetId: web }, render: { renderScale: .75 } });
  const reply = await f.client.act('page', 'preview', { mode: 'built', token: 'fixture-preview-token' }); assert.equal(reply.status, 200, JSON.stringify(reply.json));
  assert.deepEqual([f.opened[1].placement, f.opened[1].fullscreen], [{ kind: 'primary' }, true]);
  const opened = new URL(f.opened[1].url), q = new URLSearchParams([...opened.searchParams, ...new URLSearchParams(opened.hash.slice(1))]);
  assert.deepEqual(['app-camera', 'app-mouse', 'app-hand', 'app-preview-fullscreen'].map(key => q.get(key)), ['orthographic', '0', 'webxr', '1']);
  await f.client.choose('page', { general: { inputs: ['mouse'] }, render: { renderScale: 2 } });
  const html = await (await fetch(f.opened[1].url)).text(); assert.match(html, /__APP_HAND_POLICY__="webxr"/); assert.match(html, /"sizeFactor":1\.2/); assert.match(html, /"renderScale":0\.75/);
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
    await fs.writeFile(host, reportsReady(`setTimeout(() => console.log('@monitor-placement ' + JSON.stringify({ v: 1, launch: process.env.APP_MONITOR_PLACEMENT, ${answer} })), 100); setInterval(() => {}, 1000);`));
    return f.start({ ...request, hostExe: process.execPath, hostArgs: [host], acquisitionHelper: undefined }); };
  answer = `ok: false, code: 'mismatch'`; const refused = await f.client.act('desk', 'run', { mode: 'built' });
  assert.equal(refused.status, 409, JSON.stringify(refused.json)); assert.match(refused.json.error, /^Screen 2 \(not available\)/); assert.ok(!JSON.stringify(refused.json).includes('b'.repeat(64))); assert.equal(f.panel.runner.state().phase, 'idle'); assert.equal(f.panel.activeRun, null);
  assert.equal(configs[0].plugins.desktop.managedMonitor, 'b'.repeat(64)); assert.equal(configs[0].plugins.desktop.monitor, 0);
  let held = f.hold(), queued = await f.client.act('desk', 'run', { mode: 'built' }); assert.equal(queued.status, 202); held.gate.open();
  let ended = await f.done(queued.json.id); assert.equal(ended.state, 'failed'); assert.match(ended.error, /Screen 2 \(not available\)/);
  answer = 'ok: true'; held = f.hold(); queued = await f.client.act('desk', 'run', { mode: 'built' }); held.gate.open(); ended = await f.done(queued.json.id); assert.equal(ended.state, 'done', ended.error); assert.equal(f.panel.runner.state().phase, 'running');
  const { pid } = f.panel.runner.state(); process.kill(pid); await new Promise<void>(resolve => { const look = () => f.panel.runner.state().phase === 'idle' ? resolve() : void setTimeout(look, 20); look(); });
});

test('Apply over the real transport copies a preset\'s opaque plugin block, projected nowhere, and leaves the list as it was', async t => {
  const f = await fixture(t), block = { owner: 'workspace:absent-tracker', schema: 'smoothing', schemaVersion: '1.0.0', values: { enabled: true } };
  // Saved while its owner was installed; the panel has no such plugin now, and an ordinary Save of it is refused.
  const refusedSave = await f.client.request('PUT', '/api/portable-presets', { platform: 'desktop', revision: (await f.client.view('desk')).libraryRevision, edit: { action: 'add', name: 'Refused', values: { plugins: [block] } } });
  assert.equal(refusedSave.status, 400); assert.match(refusedSave.json.error, /owner-unavailable/);
  const owner = portablePluginRegistry([checkPortablePluginDeclaration('workspace:absent-tracker', { version: 1, schema: 'smoothing', schemaVersion: '1.0.0', platforms: ['desktop'], fields: { enabled: { type: 'boolean' } } })]);
  const saved = await mutatePortableRunLibrary(f.core, f.workspace, 'desktop', (await f.client.view('desk')).libraryRevision, { action: 'add', name: 'With block', values: { general: { fullscreen: true }, plugins: [block] } }, owner);
  const id = saved.createdId!;
  const shown = await f.client.view('desk');
  // Only the preset, the platform and the revisions travel: no values.
  const copied = await f.client.request('PUT', '/api/projects/desk/portable-run', { action: 'apply', platform: shown.platform, revision: shown.workingRevision, presetId: id, libraryRevision: shown.libraryRevision });
  assert.equal(copied.status, 200, JSON.stringify(copied.json));
  const view = await f.client.view('desk');
  assert.deepEqual(view.values, { general: { fullscreen: true }, plugins: [block] }, 'the block of an owner that is not installed is kept as it was');
  assert.deepEqual(view.choice, { kind: 'preset', id, name: 'With block' });
  assert.equal(view.libraryRevision, shown.libraryRevision, 'copying never changes the preset list');
  // A copy at a list that changed since is refused and changes nothing.
  const stale = await f.client.request('PUT', '/api/projects/desk/portable-run', { action: 'apply', platform: view.platform, revision: view.workingRevision, presetId: id, libraryRevision: 'f'.repeat(64) });
  assert.equal(stale.status, 409); assert.deepEqual((await f.client.view('desk')).values, view.values);
  // The Run admits the values; nothing of the block reaches the runtime config or the request.
  assert.equal((await f.client.act('desk', 'run', { mode: 'built' })).status, 200);
  const [{ request, config }] = f.started;
  assert.doesNotMatch(JSON.stringify({ request, config }), /absent-tracker|smoothing/, 'no projection without an installed owner');
  assert.equal(config.plugins.desktop.fullscreen, true, 'the rest of the preset arrives');
});
test('emptying the Debug layouts turns the saved overlay Off before it answers; a stale Apply changes nothing, and On needs layouts', async t => {
  const f = await fixture(t, { debug: true }); await storeDebugLayouts(f.workspace, [{ id: 'lab', name: 'Lab', cards: ['core.session'] }]);
  const local = path.join(f.workspace, 'config'), bytes = async () => Object.fromEntries(await Promise.all((await fs.readdir(local, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile() && !entry.parentPath.includes(path.join('plugins', 'debug'))).map(async entry => { const file = path.join(entry.parentPath, entry.name); return [file, await fs.readFile(file, 'utf8')]; })));
  await f.client.choose('desk', { debug: { layoutIds: ['lab'] } }); await f.client.overlay('desk', true);
  const empty = await f.client.addPreset('desk', 'desktop', 'No layouts', { debug: { layoutIds: [] } });
  let shown = await f.client.view('desk'); assert.equal(shown.debugOverlayEnabled, true);
  // A second client changes the preset after this one showed it: the Apply is refused and every byte stays.
  const library = await f.client.request('PUT', '/api/portable-presets', { platform: 'desktop', revision: shown.libraryRevision, edit: { action: 'rename', id: empty, name: 'Still none' } });
  assert.equal(library.status, 200, JSON.stringify(library.json));
  const before = await bytes();
  const stale = await f.client.request('PUT', '/api/projects/desk/portable-run', { action: 'apply', platform: 'desktop', revision: shown.workingRevision, presetId: empty, libraryRevision: shown.libraryRevision });
  assert.equal(stale.status, 409, JSON.stringify(stale.json)); assert.deepEqual(await bytes(), before, 'the selection and the overlay switch stay as they were');
  // The current Apply empties the set: its answer already says Off, and the next Run carries no overlay.
  shown = await f.client.view('desk'); assert.equal(shown.debugOverlayEnabled, true);
  const applied = await f.client.request('PUT', '/api/projects/desk/portable-run', { action: 'apply', platform: 'desktop', revision: shown.workingRevision, presetId: empty, libraryRevision: shown.libraryRevision });
  assert.equal(applied.status, 200, JSON.stringify(applied.json)); assert.deepEqual(applied.json.values.debug, { layoutIds: [] }); assert.equal(applied.json.debugOverlayEnabled, false);
  // Turning it On while nothing is chosen is refused; choosing a layout again leaves it Off until it is switched on.
  const refused = await f.client.request('PUT', '/api/projects/desk/portable-run/overlay', { enabled: true, revision: applied.json.workingRevision });
  assert.equal(refused.status, 409); assert.match(refused.json.error, /Choose a Debug preset/);
  await f.client.choose('desk', { debug: { layoutIds: ['cameras'] } }); assert.equal((await f.client.view('desk')).debugOverlayEnabled, false);
  assert.equal((await f.client.act('desk', 'run', { mode: 'built' })).status, 200); assert.deepEqual(f.started[0].request.debugLayoutIds, [], 'no overlay until it is switched on');
  f.idle(); await f.client.overlay('desk', true); assert.equal((await f.client.act('desk', 'run', { mode: 'built' })).status, 200); assert.deepEqual(f.started[1].request.debugLayoutIds, ['cameras']);
  // Removing one of two keeps it On; removing the last turns it Off again, in the same write.
  f.idle(); await f.client.choose('desk', { debug: { layoutIds: ['cameras', 'lab'], overlay: true } }); await f.client.choose('desk', { debug: { layoutIds: ['lab'], overlay: true } });
  assert.equal((await f.client.view('desk')).debugOverlayEnabled, true);
  const emptied = await f.client.choose('desk', { debug: { layoutIds: [], overlay: true } }); assert.deepEqual(emptied.values.debug, { layoutIds: [], overlay: false }); assert.equal(emptied.debugOverlayEnabled, false);
});
test('a Debug library change tells open pages to read Run settings again, so the next Run has a current receipt', async t => {
  const f = await fixture(t, { debug: true }), sent: unknown[] = [], hub = f.panel.hub, send = hub.send.bind(hub);
  hub.send = (event: string, data: unknown) => { if (event === 'run-settings-changed') sent.push(data); return send(event, data); };
  const shown = await f.client.view('desk'), library = (await f.client.request('GET', '/api/debug/presets')).json;
  assert.deepEqual(sent, [], 'reading the library says nothing');
  const created = await f.client.request('POST', '/api/debug/presets/create', { revision: library.revision, action: 'add', name: 'Lab' });
  assert.equal(created.status, 200, JSON.stringify(created.json)); assert.deepEqual(sent, [{}], 'every open page reads its Run settings again');
  // The receipt shown before the change is outdated; the one read on that event starts the Run.
  const stale = await f.client.request('POST', '/api/projects/desk/run', { mode: 'built', receipt: shown.receipt }); assert.equal(stale.status, 409);
  const reread = await f.client.view('desk'); assert.notEqual(reread.receipt.revision, shown.receipt.revision);
  const run = await f.client.request('POST', '/api/projects/desk/run', { mode: 'built', receipt: reread.receipt }); assert.ok([200, 202].includes(run.status), JSON.stringify(run.json));
  // A refused change (an outdated library revision) changes nothing and says nothing.
  sent.length = 0;
  assert.equal((await f.client.request('POST', '/api/debug/presets/create', { revision: library.revision, action: 'add', name: 'Late' })).status, 409); assert.deepEqual(sent, []);
});
test('choosing layouts after none saves an overlay switched on in earlier versions Off first, so a refused choice leaves it Off; a stale one changes nothing', async t => {
  const f = await fixture(t, { debug: true }); await storeDebugLayouts(f.workspace, [{ id: 'lab', name: 'Lab', cards: ['core.session'] }]);
  const outdated = (await f.client.view('desk')).workingRevision;
  await f.client.choose('desk', { debug: { layoutIds: ['lab'] } }); await legacyOverlay(f);
  // The chosen layout is deleted in Debug: nothing is shown, while the saved switch still says On.
  const library = (await f.client.request('GET', '/api/debug/presets')).json;
  assert.equal((await f.client.request('PUT', '/api/debug/presets', { revision: library.revision, document: { ...library.document, presets: library.document.presets.filter((p: any) => p.id !== 'lab') } })).status, 200);
  let shown = await f.client.view('desk'); assert.deepEqual(shown.missingLayouts, ['lab']); assert.equal(shown.debugOverlayEnabled, true);
  const local = path.join(f.workspace, 'config/projects'), switchFile = async () => {
    const name = (await fs.readdir(local, { recursive: true })).find(entry => entry.endsWith('run-local.json'))!;
    return fs.readFile(path.join(local, name), 'utf8');
  };
  const put = (body: object) => f.client.request('PUT', '/api/projects/desk/portable-run', { platform: 'desktop', ...body });
  // A stale choice is refused before anything is written, the switch included.
  const switchBefore = await switchFile();
  assert.equal((await put({ action: 'write', revision: outdated, values: { debug: { layoutIds: ['cameras'] } } })).status, 409);
  assert.equal(await switchFile(), switchBefore);
  // A current choice that is then refused for its values: the switch was saved Off first and the selection is unchanged.
  shown = await f.client.view('desk');
  const refused = await put({ action: 'write', revision: shown.workingRevision, values: { debug: { layoutIds: ['cameras'] }, general: { fullscreen: 'yes' } } });
  assert.equal(refused.status, 400, JSON.stringify(refused.json));
  const after = await f.client.view('desk'); assert.equal(after.debugOverlayEnabled, false); assert.deepEqual(after.values.debug.layoutIds, ['lab']);
  // Choosing again keeps it Off until it is switched on.
  await f.client.choose('desk', { debug: { layoutIds: ['cameras'] } }); assert.equal((await f.client.view('desk')).debugOverlayEnabled, false);
});
test('a stored overlay On is written Off with the choice of layouts after none was shown; a refused choice changes nothing', async t => {
  const f = await fixture(t, { debug: true }); await storeDebugLayouts(f.workspace, [{ id: 'lab', name: 'Lab', cards: ['core.session'] }]);
  await f.client.choose('desk', { debug: { layoutIds: ['lab'] } }); await f.client.overlay('desk', true);
  const library = (await f.client.request('GET', '/api/debug/presets')).json;
  assert.equal((await f.client.request('PUT', '/api/debug/presets', { revision: library.revision, document: { ...library.document, presets: library.document.presets.filter((p: any) => p.id !== 'lab') } })).status, 200);
  const shown = await f.client.view('desk'); assert.deepEqual(shown.values.debug, { layoutIds: ['lab'], overlay: true });
  const put = (body: object) => f.client.request('PUT', '/api/projects/desk/portable-run', { action: 'write', platform: 'desktop', revision: shown.workingRevision, ...body });
  assert.equal((await put({ values: { debug: { layoutIds: ['cameras', 'lab'], overlay: true }, general: { fullscreen: 'yes' } } })).status, 400);
  assert.deepEqual((await f.client.view('desk')).values, shown.values, 'a refused write changes nothing');
  const chosen = await put({ values: { debug: { layoutIds: ['cameras', 'lab'], overlay: true } } });
  assert.equal(chosen.status, 200, JSON.stringify(chosen.json)); assert.deepEqual(chosen.json.values.debug, { layoutIds: ['cameras', 'lab'], overlay: false }); assert.equal(chosen.json.debugOverlayEnabled, false);
  assert.equal((await f.client.act('desk', 'run', { mode: 'built' })).status, 200); assert.deepEqual(f.started[0].request.debugLayoutIds, [], 'no overlay until it is switched on');
});
test('emptying the layouts still saves an overlay switched on in earlier versions Off when the switch was written meanwhile', async t => {
  const f = await fixture(t, { debug: true }); await storeDebugLayouts(f.workspace, [{ id: 'lab', name: 'Lab', cards: ['core.session'] }]);
  await f.client.choose('desk', { debug: { layoutIds: ['lab'] } }); await legacyOverlay(f);
  const api = f.panel.runSettings, view = api.view.bind(api), { scope } = await api.app('desk'), shown = await f.client.view('desk');
  let calls = 0;
  // The edit reads the view before and after its write; right after the second read, another write changes the switch's revision.
  api.view = async (p: unknown) => { const read = await view(p); if (++calls === 2) await saveRunLocalSettings(f.workspace, scope, true, read.localRevision); return read; };
  const emptied = await f.client.request('PUT', '/api/projects/desk/portable-run', { action: 'write', platform: 'desktop', revision: shown.workingRevision, values: { debug: { layoutIds: [] } } });
  api.view = view;
  assert.equal(emptied.status, 200, JSON.stringify(emptied.json)); assert.equal(emptied.json.debugOverlayEnabled, false);
  assert.equal((await f.client.view('desk')).debugOverlayEnabled, false);
});
