import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { appSettingsLaunchParameters, connectAppSettings, type AppSetting } from '@app/runtime';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { readProject } from '../src/projects.ts';
import { runSettingsClient } from './run-settings.client.ts';

const appSettings = [
  { id: 'palette', label: 'Palette', type: 'enum', choices: [{ id: 'warm', label: 'Warm' }, { id: 'cool', label: 'Cool' }], default: 'warm' },
  { id: 'music', label: 'Music', type: 'toggle', default: true },
  { id: 'volume', label: 'Volume', type: 'number', min: 0, max: 1, step: 0.1, default: 0.5 },
  { id: 'learnMore', label: 'Learn more URL', type: 'text', format: 'url', maxLength: 256, default: 'https://example.test/' },
] satisfies AppSetting[];
const savedUrl = 'https://example.test/learn?lang=fr&from=app#details';
const liveUrl = 'http://example.test/live?x=1&y=2#more';

test('idle App values persist, reject invalid and stale mutations, and preserve unrelated settings', async t => {
  const f = await componentSettingsFixture(t, { launcher: { appSettings, rendering: { antialias: 'fxaa' } }, bundled: { appSettings } });
  const put = (p: any, appSettingValues: object) => f.request('PUT', `/api/projects/${encodeURIComponent(p.id)}/manifest`, { manifest: { ...p.manifest, appSettingValues }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision });
  const initial = await f.get();
  const saved = await put(initial, { palette: 'cool', music: false, learnMore: savedUrl });
  assert.equal(saved.status, 200);
  assert.deepEqual((await f.get()).manifest, { ...initial.manifest, appSettingValues: { palette: 'cool', music: false, learnMore: savedUrl } });
  const invalidUrl = await put(await f.get(), { learnMore: '/relative' });
  assert.equal(invalidUrl.status, 400);
  assert.equal(invalidUrl.json.fields[0].field, 'appSettingValues.learnMore');
  assert.equal((await f.get()).manifest.appSettingValues.learnMore, savedUrl);
  assert.equal((await put(initial, { palette: 'warm' })).status, 409);
  assert.equal((await put(await f.get(), { volume: 0.65 })).status, 400);
  assert.equal((await put(await f.get('plain'), { music: false })).status, 400);
  const installed = await fs.readFile(path.join(f.source, 'xrb-project.json'), 'utf8');
  const bundled = await f.get('bundled:launcher');
  assert.equal(bundled.readOnly, true);
  const bundledSave = await put(bundled, { music: false });
  assert.equal(bundledSave.status, 200);
  assert.equal(bundledSave.json.readOnly, false);
  assert.deepEqual((await f.get('bundled:launcher')).manifest.appSettingValues, { music: false });
  assert.equal((await put(bundled, { music: true })).status, 409, 'the original embedded revision cannot save again');
  assert.equal(await fs.readFile(path.join(f.source, 'xrb-project.json'), 'utf8'), installed);
});

test('scoped App reads and temporary patches work for native and browser runs', async t => {
  const f = await componentSettingsFixture(t, { launcher: { appSettings, appSettingValues: { palette: 'cool', learnMore: savedUrl }, rendering: { antialias: 'fxaa' } }, bundled: { appSettings } });
  const panel = f.server.panel as any, idle = panel.runner.state();
  const manifestPath = path.join(f.local, 'xrb-project.json'), original = await fs.readFile(manifestPath, 'utf8');
  const run = Date.now(), put = (body: object, id = 'launcher') => f.request('PUT', `/api/projects/${encodeURIComponent(id)}/runtime-settings`, body);
  const base = '/api/app-settings?project=launcher';
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: run };
  panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'native-settings' }, close() {} };
  t.after(() => { panel.runner.s = idle; panel.liveHands = null; panel.nativeHandPolicy = null; panel.previewProjection = null; });
  const native = `${base}&run=native-settings`;
  assert.equal((await f.request('GET', base)).status, 404);
  assert.equal((await f.request('GET', native.replace('launcher', 'plain'))).status, 404);
  assert.equal((await f.request('GET', native.replace('native-settings', 'other'))).status, 404);
  assert.deepEqual((await f.request('GET', native)).json, { palette: 'cool', music: true, volume: 0.5, learnMore: savedUrl });
  const cors = await fetch(new URL(native, f.server.url), { headers: { origin: 'https://app.local' } });
  assert.equal(cors.headers.get('access-control-allow-origin'), 'https://app.local');
  assert.equal(cors.headers.get('cache-control'), 'no-store');
  const href = new URL(`https://app.local/index.html?app-panel=${encodeURIComponent(f.server.url)}&app-project=launcher&app-hand-profile-run=native-settings`);
  for (const [k,v] of appSettingsLaunchParameters({ palette: 'cool', music: true, volume: 0.5, learnMore: savedUrl })) href.searchParams.set(k,v);
  const settings = connectAppSettings(appSettings, { href: href.href, intervalMs: 20 });
  t.after(() => settings.dispose());
  assert.equal(settings.get('palette'), 'cool');
  const seen: unknown[] = [];
  settings.onChange('music', value => seen.push(value));
  // A neutral app uses the launch value immediately and updates its destination via the same subscription as other settings.
  const destination = { href: settings.get('learnMore') };
  const links: unknown[] = [];
  settings.onChange('learnMore', value => { destination.href = value; links.push(value); });
  assert.equal(destination.href, savedUrl);
  const updates = await Promise.all([put({ run, appSettings: { music: false } }), put({ run, appSettings: { volume: 0.8 } }),
    put({ run, appSettings: { learnMore: liveUrl } })]);
  assert.deepEqual(updates.map(r => r.status), [200, 200, 200]);
  assert.deepEqual((await f.request('GET', '/api/projects/launcher/runtime-settings')).json.appSettings, { music: false, volume: 0.8, learnMore: liveUrl });
  for (let i = 0; i < 80 && (!seen.length || !links.length || settings.get('volume') !== 0.8); i++) await sleep(20);
  assert.deepEqual(seen, [false]);
  assert.deepEqual(links, [liveUrl]); assert.equal(destination.href, liveUrl);
  assert.equal(settings.get('volume'), 0.8);
  assert.equal((await put({ run, appSettings: { learnMore: 'ftp://example.test/' } })).status, 400);
  assert.equal((await f.request('GET', native)).json.learnMore, liveUrl);
  assert.equal((await put({ run, appSettings: { volume: '0.5' } })).status, 400);
  assert.equal((await put({ run, appSettings: { rendering: 'fxaa' } })).status, 400);
  assert.equal(await fs.readFile(manifestPath, 'utf8'), original);
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, appSettingValues: { music: false } }, mtimeMs: p.manifestMtimeMs })).status, 409);
  settings.dispose();

  panel.previewProjection = { token: 'browser-token', session: 'browser-session', route: '/preview/launcher/' };
  panel.runner.s = { ...panel.runner.s, startedMs: run + 1 };
  const preview = `${base}&token=browser-token&session=browser-session&route=%2Fpreview%2Flauncher%2F`;
  assert.deepEqual((await f.request('GET', preview)).json, { palette: 'cool', music: true, volume: 0.5, learnMore: savedUrl });
  assert.equal((await f.request('GET', preview.replace('browser-session', 'wrong'))).status, 404);
  assert.equal((await f.request('GET', native)).status, 404);
  assert.equal((await put({ run, appSettings: { music: false } })).status, 409);
  panel.runner.s = { ...panel.runner.s, projectId: 'bundled:launcher' };
  const bundled = await f.get('bundled:launcher');
  assert.equal(bundled.readOnly, true);
  const embeddedLive = await put({ run: run + 1, appSettings: { music: false } }, 'bundled:launcher');
  assert.equal(embeddedLive.status, 200);
  assert.deepEqual(embeddedLive.json.appSettings, { music: false });
  assert.equal((await put({ run, appSettings: { music: true } }, 'bundled:launcher')).status, 409);
  assert.equal((await f.request('PUT', '/api/projects/bundled%3Alauncher/manifest', { manifest: { ...bundled.manifest, appSettingValues: { music: false } }, revision: bundled.manifestRevision })).status, 409, 'a direct manifest save remains blocked while running');
  assert.equal((await f.get('bundled:launcher')).readOnly, true);
  assert.equal((await f.get('bundled:launcher')).manifest.appSettingValues, undefined);
  panel.runner.s = idle;
  assert.equal((await f.request('GET', preview)).status, 404);
  assert.equal((await put({ run: run + 1, appSettings: { music: false } })).status, 409);
  assert.equal(await fs.readFile(manifestPath, 'utf8'), original);
});

test('separate live text writes cannot exceed the composed launch and polling budget', async t => {
  const fields = ['one', 'two', 'three'].map(id => ({ id, label: id, type: 'text', default: '' } as const));
  const long = 'x'.repeat(500);
  const f = await componentSettingsFixture(t, { launcher: { appSettings: fields, appSettingValues: { one: long } } });
  const runner = f.server.panel.runner as any, idle = runner.state(), run = Date.now();
  runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: run };
  t.after(() => { runner.s = idle; });
  const put = (values: object) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run, appSettings: values });
  assert.equal((await put({ two: long })).status, 200);
  const rejected = await put({ three: long });
  assert.equal(rejected.status, 400); assert.match(rejected.json.error, /too long to send together/);
  assert.deepEqual(f.server.panel.runtimeSettings('launcher')?.appSettings, { two: long });
});

test('managed launch producers carry saved App values in built and dev modes', async t => {
  const f = await componentSettingsFixture(t, { launcher: { appSettings, appSettingValues: { music: false, learnMore: savedUrl }, inputs: [], scripts: { dev: 'dev' } } });
  const panel = f.server.panel as any;
  panel.ensureDevInstalled = async () => {};
  panel.launchBrowser = async () => ({});
  panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  const exe = path.join(f.core, 'native/host/build/Release/app-host.exe');
  await fs.mkdir(path.dirname(exe), { recursive: true });
  await fs.writeFile(exe, 'Inert fixture; launch intercepted');
  const native = (await readProject(f.local, 'launcher', 'unsorted'))!;
  const web = { ...native, manifest: { ...native.manifest!, target: 'webxr' as const } };
  const saved = { palette: 'warm', music: false, volume: 0.5, learnMore: savedUrl }, run = runSettingsClient(f.server.url);
  for (const mode of ['built', 'dev'] as const) {
    panel.runner.startPreview = async (_request: unknown, _mode: unknown, launch: (url: string | null) => Promise<unknown>) => {
      await launch(mode === 'dev' ? 'http://127.0.0.1:7777' : null);
    };
    await run.platform('launcher', 'browser');
    const launch = panel.launches.begin('launcher', 'browser');
    const href = await panel.runLaunch.preparePreview(web, mode, await panel.runSettings.capture(web, 'browser-preview'), 'preview-token', 0, launch).finally(() => launch.settle());
    assert.deepEqual(JSON.parse(new URL(href).searchParams.get('app-settings')!), saved);
    panel.previewProjection = null;
    let request: Parameters<typeof f.server.panel.runner.start>[0] | undefined;
    f.server.panel.runner.start = async req => { request = req; };
    await run.platform('launcher', 'desktop');
    const nativeLaunch = panel.launches.begin('launcher', 'desktop');
    await panel.runLaunch.runNative(native, mode, { settings: await panel.runSettings.capture(native, 'native-run'), launch: nativeLaunch }).finally(() => nativeLaunch.settle());
    assert.deepEqual(request?.appSettings, saved);
    if (mode === 'built') assert.deepEqual(JSON.parse(new URL(request!.builtUrl!).searchParams.get('app-settings')!), saved);
  }
});
