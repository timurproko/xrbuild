import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PanelExtensions } from '../src/panel-extensions.ts';
import { RawHandPublicationBroker } from '../src/raw-hand-publications.ts';
import { rawPacket } from './raw-hand.fixture.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: TestContext, capabilities?: ConstructorParameters<typeof PanelExtensions>[2]) {
  const root = await temporaryDirectory(t, { prefix: 'extensions' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins/example');
  await fs.mkdir(core); await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', title: 'Example', version: '0.1.0', exports: { 'panel-extension': './server.mjs' } }));
  await fs.writeFile(path.join(plugin, 'browser.mjs'), 'export const version=1;export function mount(){}');
  await fs.writeFile(path.join(plugin, 'server.mjs'), `let starts=0;export function createPanelExtension(c){starts++;return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},request(action,method,body){if(action==='state')return {starts,version:c.version,aborted:c.signal.aborted,method,body};throw Error('unknown action')}}}`);
  const service = new PanelExtensions(core, workspace, capabilities);
  onTeardown(t, () => service.close());
  return { core, workspace, plugin, service };
}

for (const pendingActivation of [false, true]) test(`owner-scoped raw capability retires pending reads and late activation (${pendingActivation})`, async t => {
  const broker = new RawHandPublicationBroker(() => 1000, () => ({ close() {} }));
  const producer = broker.createProducer({ targetId: 'target', sessionId: 'session', kind: 'app', origin: 'http://127.0.0.1:33333', sources: [{ owner: 'core', id: 'simulated', runtimeName: 'simulated' }] });
  producer.attach({ version: 1, url: 'ws://127.0.0.1:33334/hands', sources: ['simulated'] }); producer.running(); producer.clock(1000, 100, 100, 1000); producer.accept(rawPacket(producer, 1));
  const scopes: any[] = [];
  const f = await fixture(t, scope => { scopes.push(scope); return { rawHandPublicationsV1: broker.capability(scope) }; });
  const key = path.basename(path.dirname(f.workspace)), probe: any = { source: broker.sources().sources[0], snapshots: 0, release: null, closes: 0 };
  (globalThis as any)[key] = probe;
  t.after(async () => { broker.close(); delete (globalThis as any)[key]; });
  await fs.writeFile(path.join(f.plugin, 'server.mjs'), `const p=globalThis[${JSON.stringify(key)}];export async function createPanelExtension(c){p.cap=c.capabilities.rawHandPublicationsV1;p.handle=p.cap.observe(p.source);p.pending=p.handle.read();p.cap.subscribeSources(()=>p.snapshots++);if(${pendingActivation})await new Promise(r=>p.release=r);return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},request(){return {}},close(){p.closes++}}}`);
  const loading = f.service.status();
  try {
    await until(() => !!probe.pending);
    assert.equal(scopes[0].owner, 'workspace:example'); assert.equal(scopes[0].workspace, f.workspace); assert.equal(Object.isFrozen(scopes[0]), true);
    if (!pendingActivation) { assert.equal((await loading).extensions.length, 1); assert.equal(f.service.busy, false, 'passive observation is not capture activity'); await fs.writeFile(path.join(f.workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['example'] })); await f.service.refresh(); }
    else await bounded(f.service.close());
    const end = await bounded(probe.pending); assert.equal(end.kind, 'terminal'); assert.equal(end.reason, 'owner-retired'); assert.throws(() => probe.cap.sources(), /owner-retired/);
    const snapshots = probe.snapshots; producer.accept(rawPacket(producer, 2)); await Promise.resolve(); assert.equal(probe.snapshots, snapshots, 'owner listeners removed'); assert.equal(broker.sources().sources[0].eligible, true, 'provider observation remains independent');
    probe.release?.(); await loading; if (pendingActivation) await until(() => probe.closes === 1);
    assert.equal((await f.service.status()).extensions.length, 0); assert.equal(await probe.handle.read(), null);
  } finally { probe.release?.(); await loading; await f.service.close(); }
});
async function gatedFixture(t: Parameters<typeof fixture>[0]) {
  const f = await fixture(t), token = path.basename(path.dirname(f.workspace));
  const probe = { signal: null as AbortSignal | null, release: null as (() => void) | null, closes: 0, starts: 0 };
  (globalThis as any)[token] = probe;
  t.after(async () => { delete (globalThis as any)[token]; });
  await fs.writeFile(path.join(f.plugin, 'server.mjs'), `const p=globalThis[${JSON.stringify(token)}];export async function createPanelExtension(c){p.starts++;p.signal=c.signal;await new Promise(r=>p.release=r);return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},request(){return {}},close(){p.closes++}}}`);
  return { ...f, probe };
}
async function bounded<T>(work: Promise<T>, ms = 1000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Retirement did not finish promptly')), ms); })]); }
  finally { clearTimeout(timer); }
}
async function until(check: () => boolean) {
  for (let i = 0; i < 200 && !check(); i++) await new Promise(r => setTimeout(r, 10));
  assert.ok(check(), 'controlled factory reached the expected state');
}

for (const action of ['close', 'invalidate'] as const) test(`${action} aborts pending activation promptly and retires a late result exactly once`, async t => {
  const f = await gatedFixture(t), activating = f.service.status();
  try {
    await until(() => !!f.probe.release);
    assert.equal(f.service.busy, true);
    await bounded(f.service[action]());
    assert.equal(f.probe.signal!.aborted, true);
    assert.equal((await activating).extensions.length, 0);
    assert.equal((await f.service.status()).extensions.length, 0);
    f.probe.release!();
    await until(() => f.probe.closes === 1);
    assert.equal((await f.service.status()).extensions.length, 0, 'a late factory result never publishes');
    await f.service.close(); assert.equal(f.probe.closes, 1);
  } finally { f.probe.release?.(); await activating; }
});

test('unresponsive activation times out, does not retry on polls, and cannot strand startup', { timeout: 20000 }, async t => {
  const f = await gatedFixture(t), server = createServer({ repo: f.core, workspace: f.workspace, port: await freePort() });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  onTeardown(t, () => server.close());
  try {
    await bounded(server.panel.loadInitialServices(), 12000);
    assert.equal(f.probe.signal!.aborted, true);
    const unavailable = await bounded(server.panel.extensions.status());
    assert.equal(unavailable.extensions.length, 0); assert.match(unavailable.problems.join(), /activation timed out.*restart/);
    assert.equal(f.probe.starts, 1, 'polling cannot accumulate uncooperative factories');
    await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
    assert.equal((await fetch(server.url + 'api/ping')).status, 200);
    f.probe.release!(); await until(() => f.probe.closes === 1);
    // The released attempt has settled, so this read starts a fresh one; this fixture's factory hangs on every start.
    assert.equal((await server.panel.extensions.status()).extensions.length, 0);
  } finally { f.probe.release?.(); }
});

// Intent (XR2-1194): a Recordings item missing until restart after a slow start; a timeout must not outlive its late attempt.
test('an activation that finishes after the limit is listed by the next status without a restart', { timeout: 20000 }, async t => {
  const f = await fixture(t), token = path.basename(path.dirname(f.workspace));
  const probe = { release: null as (() => void) | null, starts: 0, closes: 0 };
  (globalThis as any)[token] = probe;
  t.after(() => { delete (globalThis as any)[token]; });
  await fs.writeFile(path.join(f.plugin, 'server.mjs'), `const p=globalThis[${JSON.stringify(token)}];p.gate??=new Promise(r=>p.release=r);export async function createPanelExtension(){p.starts++;await p.gate;return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},request(){return {}},close(){p.closes++}}}`);
  try {
    const slow = await f.service.status();
    assert.equal(slow.extensions.length, 0); assert.match(slow.problems.join(), /activation timed out/);
    assert.equal(f.service.needsRestart('workspace:example'), true, 'a still-running attempt keeps the restart hint');
    await f.service.status(); assert.equal(probe.starts, 1, 'polls never stack a second attempt');
    probe.release!(); await until(() => probe.closes === 1 && !f.service.needsRestart('workspace:example'));
    const next = await f.service.status();
    assert.equal(next.extensions.length, 1); assert.deepEqual(next.problems, []); assert.equal(probe.starts, 2);
  } finally { probe.release?.(); }
});

test('the first extension read during a job reconciles instead of answering an empty list', async t => {
  const f = await fixture(t), port = await freePort(), server = createServer({ repo: f.core, workspace: f.workspace, port });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  let release!: () => void;
  const gate = new Promise<void>(r => { release = r; });
  server.panel.jobs.start('run', null, 'Job running before any extension read', () => gate);
  try {
    const read = () => fetch(`http://127.0.0.1:${port}/api/panel-extensions`).then(r => r.json());
    assert.equal((await read()).extensions.length, 1, 'first read reconciles although a job runs');
    assert.equal((await read()).extensions.length, 1);
  } finally { release(); }
});

test('selected extension activation is passive, once per owner, and routes contain no source paths', async t => {
  const f = await fixture(t);
  const [a, b] = await Promise.all([f.service.status(), f.service.status()]);
  assert.deepEqual(a, b); assert.equal(a.extensions.length, 1);
  assert.equal(a.extensions[0].key, 'workspace:example');
  assert.match(a.extensions[0].entry, /^\/panel-extensions\/workspace%3Aexample\/browser\.mjs$/);
  // Intent: a restart that changed an extension's browser code must change the page fingerprint (uiRevision), so the page reloads it.
  assert.deepEqual(f.service.browserFiles(), [path.join(f.plugin, 'browser.mjs')]);
  await assert.rejects(fs.stat(path.join(f.workspace, 'config')), { code: 'ENOENT' });
  await assert.rejects(fs.stat(path.join(f.workspace, 'recordings')), { code: 'ENOENT' });
  await fs.writeFile(path.join(f.workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['example'] }));
  assert.equal((await f.service.status()).extensions.length, 0);
});

test('bad contracts, changed executed code and undeclared assets cannot become stale fallback', async t => {
  const f = await fixture(t);
  await f.service.status();
  await fs.appendFile(path.join(f.plugin, 'server.mjs'), '\n// changed\n');
  const result = await f.service.status();
  assert.equal(result.extensions.length, 0); assert.match(result.problems.join(), /restart/);
  assert.equal((await f.service.status()).extensions.length, 0);
});

test('unsupported contracts and missing or conflicting selected owners are unavailable', async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.plugin, 'server.mjs'), `export function createPanelExtension(){return {version:2,browser:{entry:'browser.mjs',files:['browser.mjs']},request(){}}}`);
  const invalid = await f.service.status();
  assert.equal(invalid.extensions.length, 0); assert.match(invalid.problems.join(), /Unsupported/);
  await fs.rm(path.join(f.plugin, 'server.mjs'));
  assert.equal((await f.service.status()).extensions.length, 0);
  const embedded = path.join(f.core, 'embedded/plugins/example'); await fs.mkdir(embedded, { recursive: true });
  await fs.copyFile(path.join(f.plugin, 'xrb-plugin.json'), path.join(embedded, 'xrb-plugin.json'));
  const conflict = await f.service.status(); assert.equal(conflict.extensions.length, 0); assert.ok(conflict.problems.length);
});

test('global invalidation and close permanently retire subscriptions and descriptors', async t => {
  const f = await fixture(t);
  await f.service.status(); await f.service.invalidate();
  assert.equal((await f.service.status()).extensions.length, 0);
  assert.match((await f.service.status()).problems.join(), /restart/);
  await f.service.close(); assert.equal((await f.service.status()).extensions.length, 0);
});

test('same-origin extension HTTP operations and allowlisted browser files', async t => {
  const f = await fixture(t), port = await freePort(), server = createServer({ repo: f.core, workspace: f.workspace, port });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  const origin = `http://127.0.0.1:${port}`;
  const descriptor = (await fetch(origin + '/api/panel-extensions').then(r => r.json())).extensions[0];
  const state = await fetch(origin + descriptor.api + 'state').then(r => r.json());
  assert.equal(state.starts, 1); assert.equal(state.aborted, false);
  assert.equal((await fetch(origin + descriptor.entry)).status, 200);
  assert.equal((await fetch(origin + descriptor.entry.replace('browser.mjs', 'server.mjs'))).status, 404);
  assert.equal((await fetch(origin + descriptor.api + 'state', { method: 'POST', headers: { origin: 'https://foreign.invalid', 'content-type': 'application/json' }, body: '{}' })).status, 403);
  const accepted = await fetch(origin + descriptor.api + 'state', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"value":3}' }).then(r => r.json());
  assert.deepEqual(accepted.body, { value: 3 });
  const missing = await fetch(origin + '/api/panel-extensions/workspace%3Amissing/state');
  assert.equal(missing.status, 404);
  assert.deepEqual((await missing.json()).details, { code: 'panel-extension-unavailable', recovery: null });
  await server.panel.extensions.invalidate();
  const retired = await fetch(origin + descriptor.api + 'state');
  assert.equal(retired.status, 404);
  assert.deepEqual((await retired.json()).details, { code: 'panel-extension-unavailable', recovery: 'restart' });
});

test('managed inventory marks only enabled plugins with a missing service, and makes restart available', async t => {
  const f = await fixture(t), port = await freePort();
  for (const [id, source, enabled] of [['broken', 'throw Error("fixture failed")', true], ['passive', '', true], ['off', 'throw Error("fixture off")', false]] as const) {
    const dir = path.join(f.workspace, 'plugins', id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', title: id, version: '0.1.0', enabledByDefault: enabled,
      ...(source ? { exports: { 'panel-extension': './server.mjs' } } : {}) }));
    if (source) await fs.writeFile(path.join(dir, 'server.mjs'), source);
  }
  const server = createServer({ repo: f.core, workspace: f.workspace, port });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  const origin = `http://127.0.0.1:${port}`;
  await fetch(origin + '/api/panel-extensions');
  const inventory = (await fetch(origin + '/api/plugins/manage').then(r => r.json())).plugins;
  const find = (id: string) => inventory.find((plugin: any) => plugin.id === id);
  assert.deepEqual(find('example').availability, { state: 'ready' });
  assert.deepEqual(find('broken').availability, { state: 'unavailable', recovery: 'restart', reason: 'Restart the panel to use this plugin.' });
  assert.equal(find('passive').availability, undefined);
  assert.equal(find('off').enabled, false);
  assert.equal(find('off').availability, undefined);
  assert.equal((await fetch(origin + '/api/panel').then(r => r.json())).pluginRestartNeeded, true);
});

test('completed requests can leave owned background work that blocks idle restart and unconfirmed quit', async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.plugin, 'server.mjs'), `export function createPanelExtension(){let active=false;return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},busy(){return active},request(action){if(action==='start')active=true;if(action==='finish')active=false;return {active}}}}`);
  const server = createServer({ repo: f.core, workspace: f.workspace, port: await freePort() });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  let restarts = 0, quits = 0;
  server.panel.onRestart = () => { restarts++; }; server.panel.onQuit = () => { quits++; };
  await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  const origin = `http://127.0.0.1:${server.port}`;
  const post = (route: string, body: object) => fetch(origin + route, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const descriptor = (await fetch(origin + '/api/panel-extensions').then(r => r.json())).extensions[0];
  assert.deepEqual(await post(descriptor.api + 'start', {}).then(r => r.json()), { active: true });
  assert.equal(server.panel.restartWorkPending(), true, 'busy remains after the initiating HTTP request ends');
  const idle = { confirm: false, ifIdle: true, expectedInstanceId: server.panel.instanceId };
  const automatic = await post('/api/restart', idle);
  assert.equal(automatic.status, 409); assert.equal((await automatic.json()).details.retryWhenIdle, true);
  const manual = await post('/api/restart', { confirm: false });
  assert.equal(manual.status, 409); assert.equal((await manual.json()).details.needsConfirm, 'restart');
  const quit = await post('/api/quit', { confirm: false });
  assert.equal(quit.status, 409); assert.equal((await quit.json()).details.needsConfirm, 'quit');
  assert.equal(restarts, 0); assert.equal(quits, 0); assert.equal(server.panel.restartPending, false);
  assert.deepEqual(await post(descriptor.api + 'finish', {}).then(r => r.json()), { active: false });
  assert.equal(server.panel.restartWorkPending(), false);
  assert.equal((await post('/api/quit', { confirm: false })).status, 200);
  assert.equal((await post('/api/restart', idle)).status, 200);
  await new Promise(r => setTimeout(r, 80));
  assert.equal(restarts, 1); assert.equal(quits, 1);
});
