import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { test, type TestContext } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { readPluginPrefs, updatePluginPrefs } from '../src/plugin-manager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(r => { resolve = r; });
  return { promise, resolve };
}

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'plugin-sources' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (relative: string, data: unknown) => { const file = path.join(root, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof data === 'string' ? data : JSON.stringify(data)); return file; };
  for (const [owner, origin] of [['core/embedded', 'Bundled'], ['user', 'Workspace']]) {
    await write(`${owner}/plugins/shared/xrb-plugin.json`, { title: `${origin} fixture`, type: 'publisher', version: '1.0.0', config: [{ key: 'active', label: 'Active', type: 'boolean', default: false }] });
    await write(`${owner}/plugins/shared/package.json`, { name: 'fixture-plugin', type: 'module', xrBuild: { publisher: './services.mjs', packager: './services.mjs' } });
    await write(`${owner}/plugins/shared/services.mjs`, `export async function createPublisher(){ await globalThis.__sourceGate?.('${origin}'); return {name:'fixture',label:'${origin}',origin:'https://example.test',validate:()=>[],status:async()=>({state:'unpublished',selectedUrl:'',deployedSlug:'${origin}'}),publish:async()=>({}),unpublish:async()=>({})}; }
      export function createPackager(){ return {name:'fixture',label:'${origin}',identityFields:[],validate:()=>[],build:async()=>({})}; }`);
  }
  await write('user/xrb-plugins.json', { disabled: [], settings: { 'bundled:shared': { retained: true }, 'workspace:shared': { retained: false } }, panelSettings: {}, futureField: { preserve: true } });
  await fs.mkdir(path.join(workspace, 'projects'));
  const port = await freePort(), server = createServer({ repo: core, workspace, port });
  await Promise.all([server.panel.loadPublishers(), server.panel.loadPackagers()]);
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, async () => { delete (globalThis as any).__sourceGate; await server.close(); });
  const request = async (method: string, url: string, body?: unknown) => {
    const response = await fetch(`${server.url}${url}`, { method, headers: { origin: server.url.slice(0, -1), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  };
  const plugins = async () => (await request('GET', 'api/plugins/manage')).data.plugins;
  return { root, core, workspace, write, server, panel: server.panel, request, plugins };
}

test('origin API selects whole plugin, refreshes paired services, preserves preferences and rejects stale revisions', async t => {
  const f = await fixture(t), before = await f.plugins();
  assert.equal(before.length, 2); assert.ok(before.every((p: any) => !p.selected && !p.enabled));
  const revision = before[0].sourceRevision;
  const choose = (origin: string, rev: string) => f.request('PUT', 'api/plugins/manage/bundled%3Ashared/origin', { origin, revision: rev });
  assert.equal((await choose('bundled', revision)).status, 200);
  assert.equal(f.panel.publishers.found[0].publisher.label, 'Bundled'); assert.equal(f.panel.packagers.found[0].packager.label, 'Bundled');
  let current = await f.plugins(); assert.equal(current.find((p: any) => p.selected).origin, 'bundled');
  const saved = JSON.parse(await fs.readFile(path.join(f.workspace, 'xrb-plugins.json'), 'utf8'));
  assert.deepEqual(saved.futureField, { preserve: true }); assert.deepEqual(saved.settings, { 'bundled:shared': { retained: true }, 'workspace:shared': { retained: false } });
  assert.equal((await choose('workspace', revision)).status, 409);
  assert.equal((await choose('unknown', current[0].sourceRevision)).status, 400);
  assert.equal((await choose('workspace', current[0].sourceRevision)).status, 200);
  assert.equal(f.panel.publishers.found[0].plugin!.key, 'workspace:shared'); assert.equal(f.panel.packagers.found[0].plugin!.key, 'workspace:shared');
  await fs.unlink(path.join(f.workspace, 'plugins/shared/xrb-plugin.json'));
  current = await f.plugins(); assert.ok(current.every((p: any) => !p.selected));
  assert.equal((await choose('workspace', current[0].sourceRevision)).status, 409, 'missing selected source cannot fall back');
});

test('source refresh reserves consumers, publishes services together and refuses conflicting work', async t => {
  const f = await fixture(t), revision = (await f.plugins())[0].sourceRevision;
  let entered!: () => void, release!: () => void;
  const ready = new Promise<void>(resolve => { entered = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
  (globalThis as any).__sourceGate = async () => { entered(); await gate; };
  const selection = f.panel.selectPluginSource('bundled:shared', 'bundled', revision); await ready;
  assert.equal(f.panel.publishers.found.length, 0); assert.equal(f.panel.packagers.found.length, 0, 'new packager cannot be visible before new publisher');
  const p = {} as any;
  await assert.rejects(f.panel.packageBuild(p, {}), /changing/);
  const online = { id: 'online', manifest: { name: 'Online', kind: 'app', platform: 'fixture',
    plugins: { fixture: { embed: 'false' } }, publication: { publisher: 'fixture', id: 'online', slug: 'online' } } } as any;
  await assert.rejects(f.panel.packageBuild(online, {}), /changing/, 'service admission wins over the online publication preflight against temporarily empty catalogs');
  await assert.rejects(f.panel.publish(p), /changing/);
  // Run waits for the update in flight; past its limit it refuses with the specific cause.
  const limit = f.panel.pluginChangeWaitMs; f.panel.pluginChangeWaitMs = 0;
  await assert.rejects(f.panel.run(p, 'built'), /Plugin services are being updated/);
  f.panel.pluginChangeWaitMs = limit;
  let settled = false;
  const waiting = f.panel.run(p, 'built').then(() => null, (error: Error) => error).finally(() => { settled = true; });
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(settled, false, 'Run waits while plugin services are being updated');
  await assert.rejects(f.panel.run(p, 'built'), /already being launched/, 'a second Run while one is launching is refused at the door');
  await assert.rejects(f.panel.saveRunSettings(p, {}, 'revision'), /Plugin services are being updated/);
  await assert.rejects(f.panel.selectPluginSource('workspace:shared', 'workspace', revision), /Stop running/);
  release(); await selection; delete (globalThis as any).__sourceGate;
  assert.doesNotMatch(String((await waiting)?.message ?? ''), /being updated/, 'the waiting Run continues once the update finishes');
  assert.equal(f.panel.publishers.found[0].publisher.label, 'Bundled'); assert.equal(f.panel.packagers.found[0].packager.label, 'Bundled');
  const admission = deferred(), started = deferred(), completion = deferred();
  const beforeStart = f.panel.jobs.beforeStart;
  // Hold admission explicitly: queued jobs must reserve services before their body can run.
  t.mock.method(f.panel.jobs, 'beforeStart', async () => { await admission.promise; await beforeStart(); });
  const job = f.panel.jobs.start('web-build', null, 'active', async () => { started.resolve(); await completion.promise; });
  try {
    const currentRevision = (await f.plugins())[0].sourceRevision;
    assert.equal(job.state, 'queued');
    await assert.rejects(f.panel.selectPluginSource('workspace:shared', 'workspace', currentRevision), /Stop running/);
    admission.resolve();
    await Promise.race([started.promise, f.panel.jobs.wait(job).then(() => { throw new Error('Fixture job ended before its body started'); })]);
    assert.equal(job.state, 'running');
    await assert.rejects(f.panel.selectPluginSource('workspace:shared', 'workspace', currentRevision), /Stop running/);
  } finally {
    admission.resolve(); completion.resolve(); await f.panel.jobs.wait(job);
  }
  assert.equal(job.state, 'done');
});

test('in-flight package preparation blocks source changes even before its job exists', async t => {
  const f = await fixture(t); await f.panel.selectPluginSource('bundled:shared', 'bundled', (await f.plugins())[0].sourceRevision);
  let entered!: () => void, release!: () => void;
  const ready = new Promise<void>(resolve => { entered = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
  f.panel.packagers.found[0].packager.setupStatus = async () => { entered(); await gate; return { state: 'ready' }; };
  const p = { id: 'sample', dir: path.join(f.workspace, 'projects/unsorted/sample'), manifest: { name: 'Sample', kind: 'app', platform: 'fixture' }, errors: [] } as any;
  await fs.mkdir(p.dir, { recursive: true }); await fs.writeFile(path.join(p.dir, 'app.json'), JSON.stringify(p.manifest));
  const preparation = f.panel.packageSetupStatus(p); await ready;
  await assert.rejects(f.panel.selectPluginSource('workspace:shared', 'workspace', (await f.plugins())[0].sourceRevision), /Stop running/);
  release(); await preparation;
});

test('source revisions bind service declarations and late status results cannot repopulate old-source caches', async t => {
  const f = await fixture(t);
  await f.panel.selectPluginSource('bundled:shared', 'bundled', (await f.plugins())[0].sourceRevision);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const old = f.panel.publishers.found[0].publisher;
  old.status = async () => { await gate; return { state: 'unpublished', selectedUrl: '', deployedSlug: 'old-source' }; };
  f.panel.awaitPublicationStatus = true;
  const manifest = { name: 'Demo', kind: 'app', publication: { publisher: 'fixture', id: '55555555-5555-4555-8555-555555555555', slug: 'demo' } } as any;
  const pending = f.panel.publicationOf(manifest);
  await f.panel.selectPluginSource('workspace:shared', 'workspace', (await f.plugins())[0].sourceRevision);
  release(); await pending;
  assert.equal((await f.panel.publicationOf(manifest)).status?.deployedSlug, 'Workspace');
  const revision = (await f.plugins())[0].sourceRevision, saved = await fs.readFile(path.join(f.workspace, 'xrb-plugins.json'));
  await f.write('core/embedded/plugins/shared/package.json', { name: 'changed', type: 'module', xrBuild: { publisher: './missing.mjs' } });
  await assert.rejects(f.panel.selectPluginSource('bundled:shared', 'bundled', revision), /changed/);
  assert.deepEqual(await fs.readFile(path.join(f.workspace, 'xrb-plugins.json')), saved);
});

test('failed new-source factories are unavailable rather than silently retaining the old implementation', async t => {
  const f = await fixture(t);
  await f.panel.selectPluginSource('bundled:shared', 'bundled', (await f.plugins())[0].sourceRevision);
  (globalThis as any).__sourceGate = async () => { throw new Error('fixture initialization failure'); };
  await f.panel.selectPluginSource('workspace:shared', 'workspace', (await f.plugins())[0].sourceRevision);
  assert.equal(f.panel.publishers.found.length, 0); assert.match(f.panel.publishers.problems.join(' '), /initialization failure/);
  assert.equal(f.panel.packagers.found[0].plugin!.key, 'workspace:shared');
  assert.equal((await readPluginPrefs(f.workspace)).origins!.shared, 'workspace');
});

test('automatic discovery refreshes idle preference changes, defers busy work and blocks changed module code until restart', async t => {
  const f = await fixture(t); f.panel.discoveryMaxAgeMs = 0;
  // The list answers provisionally after a short grace period while the scan it started may still be replacing
  // services, which takes longer on a loaded runner. afterDiscovery waits for that scan without starting one of its
  // own, so the list read stays the only trigger of discovery here.
  const discover = async () => { await f.plugins(); await f.panel.readPluginServices({ afterDiscovery: true }); };
  await discover();
  const change = async (origin: string) => {
    const file = path.join(f.workspace, 'xrb-plugins.json'), prefs = JSON.parse(await fs.readFile(file, 'utf8'));
    prefs.origins = { shared: origin }; await fs.writeFile(file, JSON.stringify(prefs));
  };
  await change('bundled'); await discover();
  assert.equal(f.panel.publishers.found[0]?.plugin?.key, 'bundled:shared');
  const completion = deferred();
  const job = f.panel.jobs.start('web-build', null, 'active work', () => completion.promise);
  try {
    await change('workspace'); await discover();
    assert.equal(f.panel.pluginServiceStatus().pending, true); assert.equal(f.panel.publishers.found[0]?.plugin?.key, 'bundled:shared');
    await assert.rejects(f.panel.publish({} as any), /discovery changed/);
  } finally { completion.resolve(); await f.panel.jobs.wait(job); }
  assert.equal(job.state, 'done'); await discover();
  assert.equal(f.panel.pluginServiceStatus().pending, false); assert.equal(f.panel.publishers.found[0]?.plugin?.key, 'workspace:shared');
  const module = path.join(f.workspace, 'plugins/shared/services.mjs');
  await fs.writeFile(module, (await fs.readFile(module, 'utf8')).replaceAll("label:'Workspace'", "label:'Updated after restart'"));
  await discover();
  assert.equal(f.panel.publishers.found.length, 0); assert.match(f.panel.pluginServiceStatus().problem!, /restart/);
  await assert.rejects(f.panel.publish({} as any), /restart/i);
  const script = `import {discoverPublishers} from ${JSON.stringify(import.meta.resolve('../src/publishers.ts'))}; const result=await discoverPublishers(process.argv[1],process.argv[2]); console.log(result.found[0]?.publisher.label);`;
  const child = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script, f.workspace, f.core]);
  assert.equal(child.stdout.trim(), 'Updated after restart');
});

test('malformed, oversized and linked preferences and foreign locks preserve existing bytes', async t => {
  const f = await fixture(t), file = path.join(f.workspace, 'xrb-plugins.json'), saved = await fs.readFile(file);
  for (const bytes of ['{do-not-echo-sensitive', 'x'.repeat(65537)]) {
    await fs.writeFile(file, bytes);
    await assert.rejects(updatePluginPrefs(f.workspace, prefs => { prefs.disabled = ['shared']; }, f.core), error => !String(error).includes('do-not-echo-sensitive'));
    assert.equal(await fs.readFile(file, 'utf8'), bytes);
  }
  await fs.writeFile(file, saved); await fs.writeFile(`${file}.lock`, 'foreign');
  await assert.rejects(updatePluginPrefs(f.workspace, () => {}, f.core), /lock exists/);
  assert.equal(await fs.readFile(`${file}.lock`, 'utf8'), 'foreign'); await fs.unlink(`${file}.lock`);
  await fs.rename(file, `${file}.preserved`); await fs.link(`${file}.preserved`, file);
  await assert.rejects(updatePluginPrefs(f.workspace, () => {}, f.core), /link|unsafe/);
  assert.deepEqual(await fs.readFile(file), saved);
});

test('preference lock contention never canonicalizes the transient lock leaf', async t => {
  const f = await fixture(t), file = path.join(f.workspace, 'xrb-plugins.json'), lock = `${file}.lock`;
  const saved = await fs.readFile(file); await fs.writeFile(lock, 'other writer');
  const native = realpathSync.native;
  t.mock.method(realpathSync, 'native', (target: string) => {
    // Windows may reject realpath while a competing writer unlinks its lock.
    if (target === lock) throw Object.assign(new Error('Lock leaf is being deleted'), { code: 'EPERM' });
    return native(target);
  });
  let changes = 0;
  const change = (prefs: Awaited<ReturnType<typeof readPluginPrefs>>) => { changes++; prefs.settings.next = { value: true }; };
  await assert.rejects(updatePluginPrefs(f.workspace, change, f.core), /lock exists/);
  assert.equal(changes, 0); assert.equal(await fs.readFile(lock, 'utf8'), 'other writer');
  assert.deepEqual(await fs.readFile(file), saved);
  await fs.unlink(lock);
  await updatePluginPrefs(f.workspace, change, f.core);
  assert.equal(changes, 1); assert.deepEqual((await readPluginPrefs(f.workspace)).settings.next, { value: true });
  await assert.rejects(fs.access(lock));
});

test('linked lock leaves are refused without modifying their targets', async t => {
  const f = await fixture(t), file = path.join(f.workspace, 'xrb-plugins.json'), lock = `${file}.lock`;
  const saved = await fs.readFile(file), target = await f.write('outside/keep.txt', 'preserve lock target');
  let changes = 0;
  const change = () => { changes++; };
  await fs.link(target, lock);
  await assert.rejects(updatePluginPrefs(f.workspace, change, f.core), /lock exists/);
  assert.equal(await fs.readFile(target, 'utf8'), 'preserve lock target');
  await fs.unlink(lock);
  await fs.symlink(path.dirname(target), lock, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(updatePluginPrefs(f.workspace, change, f.core), /lock exists/);
  assert.ok((await fs.lstat(lock)).isSymbolicLink());
  assert.equal(await fs.readFile(target, 'utf8'), 'preserve lock target');
  assert.deepEqual(await fs.readFile(file), saved); assert.equal(changes, 0);
  await fs.unlink(lock);
});

test('Windows delete-pending preference locks are retryable refusals without touching existing state', { skip: process.platform !== 'win32' }, async t => {
  const f = await fixture(t), file = path.join(f.workspace, 'xrb-plugins.json'), lock = `${file}.lock`;
  const saved = await fs.readFile(file); await fs.writeFile(lock, 'other writer');
  const open = fs.open, denied = Object.assign(new Error('Delete-pending lock'), { code: 'EPERM' });
  const mocked = t.mock.method(fs, 'open', async (target, flags, mode) => {
    if (String(target) === lock && flags === 'wx') throw denied;
    return open(target, flags, mode);
  });
  let changes = 0;
  try {
    await assert.rejects(updatePluginPrefs(f.workspace, () => { changes++; }, f.core), error => error instanceof Error && /lock exists/.test(error.message) && error.cause === denied);
    assert.equal(changes, 0);
    assert.deepEqual(await fs.readFile(file), saved);
    assert.equal(await fs.readFile(lock, 'utf8'), 'other writer');
    assert.equal((await fs.readdir(f.workspace)).some(name => name.endsWith('.tmp')), false);
  } finally { mocked.mock.restore(); }
  await fs.unlink(lock);
  await updatePluginPrefs(f.workspace, prefs => { changes++; prefs.settings.recovered = { value: true }; }, f.core);
  assert.equal(changes, 1); assert.deepEqual((await readPluginPrefs(f.workspace)).settings.recovered, { value: true });
  await assert.rejects(fs.access(lock));
});

test('Windows preference writes retry a blocked rename without releasing the lock or replaying the change', { skip: process.platform !== 'win32' }, async t => {
  const f = await fixture(t), file = path.join(f.workspace, 'xrb-plugins.json'), lock = `${file}.lock`;
  const saved = await fs.readFile(file), rename = fs.rename;
  let attempts = 0, changes = 0, writes = 0;
  const mock = t.mock.method(fs, 'rename', async (from, to) => {
    if (to === file) {
      assert.deepEqual(await fs.readFile(file), saved);
      assert.equal(JSON.parse(await fs.readFile(lock, 'utf8')).pid, process.pid);
      if (++attempts < 3) throw Object.assign(new Error('Preference file held open'), { code: 'EPERM' });
    }
    await rename(from, to);
  });
  try {
    await updatePluginPrefs(f.workspace, prefs => { changes++; prefs.settings.next = { value: true }; }, f.core, async () => { writes++; });
  } finally { mock.mock.restore(); }
  assert.deepEqual([attempts, changes, writes], [3, 1, 1]);
  assert.deepEqual((await readPluginPrefs(f.workspace)).settings.next, { value: true });
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).futureField, { preserve: true });
  await assert.rejects(fs.access(lock), { code: 'ENOENT' });
  assert.equal((await fs.readdir(f.workspace)).some(name => name.endsWith('.tmp')), false);
});

test('Windows preference rename retries preserve external edits', { skip: process.platform !== 'win32' }, async t => {
  const f = await fixture(t), file = path.join(f.workspace, 'xrb-plugins.json'), rename = fs.rename;
  const external = JSON.stringify({ settings: { manual: { value: true } } });
  let attempts = 0;
  const mock = t.mock.method(fs, 'rename', async (from, to) => {
    if (to === file && ++attempts === 1) {
      await fs.writeFile(file, external);
      throw Object.assign(new Error('Preference file held open'), { code: 'EPERM' });
    }
    await rename(from, to);
  });
  try {
    await assert.rejects(updatePluginPrefs(f.workspace, prefs => { prefs.settings.next = { value: true }; }, f.core), /preferences changed; reload/);
  } finally { mock.mock.restore(); }
  assert.equal(attempts, 1, 'recheck the revision before attempting another rename');
  assert.equal(await fs.readFile(file, 'utf8'), external);
  await assert.rejects(fs.access(`${file}.lock`), { code: 'ENOENT' });
  assert.equal((await fs.readdir(f.workspace)).some(name => name.endsWith('.tmp')), false);
});

test('independent preference writers preserve unrelated settings without lost updates', async t => {
  const f = await fixture(t), ready = path.join(f.root, 'ready'); await fs.mkdir(ready);
  const script = `import fs from 'node:fs/promises'; import path from 'node:path'; import {updatePluginPrefs} from ${JSON.stringify(import.meta.resolve('../src/plugin-manager.ts'))};
    const [workspace,core,ready,id]=process.argv.slice(1);await fs.writeFile(path.join(ready,id),'ready');while((await fs.readdir(ready)).length<3)await new Promise(r=>setTimeout(r,10));
    for(let n=0;;n++){try{await updatePluginPrefs(workspace, async prefs=>{await new Promise(r=>setTimeout(r,40));prefs.settings[id]={value:id};},core);break;}catch(error){if(!/lock exists/.test(error.message)||n>50)throw error;await new Promise(r=>setTimeout(r,10));}}`;
  await Promise.all(['first', 'second', 'third'].map(id => promisify(execFile)(process.execPath, ['--input-type=module', '-e', script, f.workspace, f.core, ready, id], { timeout: 15000 })));
  const prefs = await readPluginPrefs(f.workspace);
  for (const id of ['first', 'second', 'third']) assert.deepEqual(prefs.settings[id], { value: id });
  assert.ok(prefs.settings['bundled:shared']);
  await assert.rejects(fs.access(path.join(f.workspace, 'xrb-plugins.json.lock')));
});

test('real plugin-source form resolves conflict and switches services without restarting panel', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await fixture(t), instance = f.panel.instanceId;
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`${f.server.url}plugins/`, `!!document.querySelector('#plugin-source-form') && document.body.hasAttribute('data-panel-loaded')`);
    assert.equal(await evaluate(`document.querySelector('.plugin-enable').disabled`), true);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#plugin-nav .proj .meta')].map(el => el.textContent)`), ['Publisher', 'Publisher']);
    const stores = `import('/state/panel-store.ts').then(({ panelStore }) => panelStore)`;
    await evaluate(`${stores}.then(store => {
      window.__sidebar = store.pluginList.getSnapshot(); window.__detail = store.pluginDetail.getSnapshot();
      document.querySelector('#plugin-source-form .dropdown-btn').click();
    })`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(el => el.textContent)`), ['Embedded', 'Custom']);
    await evaluate(`import('/features/plugins/plugin-manager.ts').then(({ loadManagedPlugins }) => loadManagedPlugins())`);
    const received = `${stores}.then(store => store.pluginList.getSnapshot() !== window.__sidebar)`;
    assert.equal(await evaluate(received), true, 'the plugin inventory answered');
    const drawn = `${stores}.then(store => store.pluginDetail.getSnapshot() !== window.__detail)`;
    assert.equal(await evaluate(drawn), false, 'the open dropdown holds the detail redraw');
    await evaluate(`(() => {
      document.querySelector('.dropdown-list [role="option"]').click();
      window.__otherDialog = document.createElement('dialog'); document.body.append(window.__otherDialog); window.__otherDialog.showModal();
    })()`);
    for (let i = 0; i < 100 && !await evaluate(drawn); i++) await sleep(30);
    assert.equal(await evaluate(drawn), true, 'the queued redraw ran when the dropdown closed, without waiting on the unrelated dialog');
    await evaluate(`window.__otherDialog.close(); window.__otherDialog.remove();`);
    assert.equal(await evaluate(`document.querySelector('#plugin-source-form [name="origin"]').value`), 'bundled', 'the source choice stays until submitted');
    assert.equal(await evaluate(`document.querySelector('#setup-bundled-services')`), null);
    assert.equal(await evaluate(`document.querySelectorAll('#plugin-nav > .card, #plugin-nav > .action-button').length`), 0);
    for (const origin of ['bundled', 'workspace']) {
      await evaluate(`(() => { const form=document.querySelector('#plugin-source-form'); if (${JSON.stringify(origin)} === 'workspace') { form.querySelector('.dropdown-btn').click(); document.querySelector('.dropdown-list [data-i="1"]').click(); } form.requestSubmit(); })()`);
      for (let n = 0; n < 100 && f.panel.publishers.found[0]?.plugin?.origin !== origin; n++) await sleep(50);
      assert.equal(f.panel.publishers.found[0]?.plugin?.origin, origin);
      assert.equal(f.panel.packagers.found[0]?.plugin?.origin, origin);
      for (let n = 0; n < 100 && !await evaluate(`!!document.querySelector('.proj[data-plugin="${origin}:shared"][aria-current="true"]') && !document.querySelector('.plugin-enable').disabled`); n++) await sleep(50);
      assert.equal(await evaluate(`document.querySelector('.proj[data-plugin="${origin}:shared"]').getAttribute('aria-current')`), 'true');
      assert.equal(await evaluate(`document.querySelector('#plugin-source-form .dropdown-btn .ds-option-label').textContent`), origin === 'bundled' ? 'Embedded' : 'Custom');
      assert.equal(await evaluate(`document.querySelector('#plugin-detail .plugin-roles .state.ok').textContent`), '1.0.0');
      assert.equal(await evaluate(`document.querySelector('.proj[data-plugin="${origin}:shared"] .meta').textContent`), 'Publisher');
    }
    assert.equal(f.panel.instanceId, instance);
  });
});

test('Settings configuration API saves declared fields, refreshes services and refuses stale, invalid and busy saves', async t => {
  const f = await fixture(t), revision = (await f.plugins())[0].sourceRevision;
  assert.equal((await f.request('PUT', 'api/plugins/manage/bundled%3Ashared/origin', { origin: 'bundled', revision })).status, 200);
  const listed = (await f.plugins()).find((p: any) => p.selected);
  assert.deepEqual(listed.config.map((field: any) => field.key), ['active']);
  assert.deepEqual(listed.configValues, { active: false }); assert.equal(listed.configRevision, 'absent');
  const url = 'api/plugins/manage/bundled%3Ashared/config', file = path.join(f.workspace, 'config/plugins/shared/config.json');
  assert.deepEqual((await f.request('GET', url)).data, { revision: 'absent', values: { active: false } });

  const invalid = await f.request('PUT', url, { values: { active: 'yes' }, revision: 'absent' });
  assert.equal(invalid.status, 400); assert.equal(invalid.data.details.fields[0].field, 'active');
  await assert.rejects(fs.access(file));

  let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
  const job = f.panel.jobs.start('web-build', 'fixture', 'fixture work', () => gate);
  assert.equal((await f.request('PUT', url, { values: { active: true }, revision: 'absent' })).status, 409, 'services stay unchanged while work runs');
  release(); await f.panel.jobs.wait(job);
  await assert.rejects(fs.access(file));

  const saved = await f.request('PUT', url, { values: { active: true }, revision: 'absent' });
  assert.equal(saved.status, 200); assert.deepEqual(saved.data.values, { active: true });
  assert.equal(f.panel.publishers.found[0].plugin!.key, 'bundled:shared', 'services refreshed after the save');
  assert.equal((await f.request('PUT', url, { values: { active: false }, revision: 'absent' })).data.details.stale, 'config');
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), { active: true });
  assert.equal((await f.request('PUT', url, { values: { active: false }, revision: saved.data.revision, extra: 1 })).status, 400);
});

test('a plugin change that needs a restart refuses settings saves with the Restart reason', async t => {
  const f = await fixture(t), revision = (await f.plugins())[0].sourceRevision;
  assert.equal((await f.request('PUT', 'api/plugins/manage/workspace%3Ashared/origin', { origin: 'workspace', revision })).status, 200);
  const services = path.join(f.workspace, 'plugins/shared/services.mjs');
  await fs.writeFile(services, `${await fs.readFile(services, 'utf8')}\n// edited while the panel runs\n`);
  const refused = await f.request('PUT', 'api/plugins/manage/workspace%3Ashared', { settings: {} });
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.data.details, { reason: 'restart-required', restart: true });
  assert.match(refused.data.error, /Restart the panel/);
});

test('Rebuild after a plugin change that needs a restart finishes and asks for the restart instead of failing', async t => {
  const f = await fixture(t), revision = (await f.plugins())[0].sourceRevision;
  assert.equal((await f.request('PUT', 'api/plugins/manage/workspace%3Ashared/origin', { origin: 'workspace', revision })).status, 200);
  const services = path.join(f.workspace, 'plugins/shared/services.mjs');
  await fs.writeFile(services, `${await fs.readFile(services, 'utf8')}\n// edited while the panel runs\n`);
  await f.panel.synchronizePluginServices(true);
  f.panel.rebuildDeps = { setupServices: async () => {}, rebuildNative: async () => {} };
  const started = await f.request('POST', 'api/host/rebuild', {});
  assert.equal(started.status, 202, JSON.stringify(started.data));
  const done = await f.panel.jobs.wait(f.panel.jobs.get(started.data.id)!);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  assert.equal((done.result as { restartRequired?: boolean }).restartRequired, true, 'the dialog restarts the panel by itself');
  assert.ok(done.lines.some(line => /restarts after the rebuild/.test(line)));
});

test('a configuration file edited outside Settings refreshes services without a restart', async t => {
  const f = await fixture(t), revision = (await f.plugins())[0].sourceRevision;
  assert.equal((await f.request('PUT', 'api/plugins/manage/workspace%3Ashared/origin', { origin: 'workspace', revision })).status, 200);
  await f.panel.synchronizePluginServices(true);
  const before = f.panel.publishers.found[0].publisher;
  await f.write('user/config/plugins/shared/config.json', { active: true });
  await f.panel.synchronizePluginServices(true);
  assert.notEqual(f.panel.publishers.found[0].publisher, before, 'publishers were recreated from the new configuration');
  assert.deepEqual(f.panel.pluginServiceStatus(), { pending: false, waiting: false, problem: null, recovery: null });
});
