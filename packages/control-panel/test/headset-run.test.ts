// Local Headset Run uses stand-in adb and WebXR; no phone, Quest or running panel is touched.
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { cp, mkdir, readdir, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import fs from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createServer as viteServer } from 'vite';
import { onTeardown, temporaryDirectory, temporaryDirectorySync } from '@xr-build/test-runner/temp';
import { createServer as httpServer } from 'node:http';
import { connect } from 'node:net';
import { prepareHeadsetDev } from '../src/headset-dev-prewarm.ts';
import { HostRunner, freePort } from '../src/host-runner.ts';
import { devHead, devControllerAssets } from '../src/dev-core.vite.mjs';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { StandInAdb, standInDevTools } from './fixtures/stand-in-adb.ts';
import { ManualHeadsetStartup } from '../src/headset-startup.ts';
import { HeadsetLink } from '../src/headset-adb.ts';
import { HEADSET_RUNTIME_ID, HEADSET_RUNTIME_ORIGIN, HEADSET_RUNTIME_PORT } from '../src/headset-runtime-gateway.ts';
import { HEADSET_ANDROID_TOOLS, HEADSET_WIFI_OTHER } from '../ui/shared/models/headset-notices.ts';
import { dataDir, REPO } from '../src/env.ts';
import { stageControllerModels } from '../src/controller-models.ts';
import { handProfile, previewHandScope } from '@app/runtime/core';
import { readHandPresetsState, writeHandPresetsState } from '../src/hands-presets-state.ts';
import { meshChoice } from '../src/hand-mesh-state.ts';
import { takeExclusiveLock } from '../src/private-storage.ts';
import { spawnSync } from 'node:child_process';

// The panel's data folder holds the wake records and locks. It is made, and LOCALAPPDATA pointed at it, when this file loads,
// before any fixture or panel starts, so no test here can read or remove the real app data.
const APP_DATA = temporaryDirectorySync(undefined, { prefix: 'headset-appdata' });
process.env.LOCALAPPDATA = APP_DATA;

/** Another live panel's lock on one Quest, taken the way the panel takes it. */
const holdLock = async (file: string) => (await takeExclusiveLock(file, { waitMs: 0, describe: 'Headset wake' })).release;

async function headsetFixture(t: test.TestContext) {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url), panel = f.server.panel as any;
  await cp(path.join(REPO, 'third_party/controller-profiles'), path.join(f.core, 'third_party/controller-profiles'), { recursive: true });
  const packager = { name: 'headset', label: 'Headset', target: 'webxr', standalone: false, needs: { built: true }, identityFields: [],
    validate: () => [], build: async () => { throw new Error('No builds in this fixture'); } };
  panel.packagers = { found: [{ dir: f.core, packager, run: HEADSET_DECLARATION }], problems: [] };
  panel.publishers = { found: [], problems: [] };
  panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', scripts: { dev: 'dev' } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await client.platform('launcher', 'headset');
  await client.choose('launcher', { general: { inputs: ['controller'], handRay: false, controllerModels: 'simple' } });
  const adb = new StandInAdb(), saved = { value: null as string | null };
  panel.headsetAdb = async () => new HeadsetLink({ run: adb.run, hold: adb.hold, wifi: { read: async () => saved.value, write: async a => { saved.value = a; } } });
  return { f, client, adb, panel, packager, saved };
}

type Fixture = Awaited<ReturnType<typeof headsetFixture>>;
async function startHeadset({ f, client }: Fixture, mode = 'built', connection = 'cable') {
  const clickedAt = Date.now(), view = await client.view('launcher');
  return f.request('POST', '/api/projects/launcher/headset-run', { receipt: view.receipt, mode, token: 'headset-token-1234567890', connection, clickedAt });
}
const nextLaunch = (adb: StandInAdb) => new Promise<URL>(resolve => { adb.onLaunch = resolve; });
const state = ({ f }: Fixture) => f.request('GET', '/api/run/state').then(response => response.json);
const device = ({ f }: Fixture) => f.request('GET', '/api/headset/device?connection=cable').then(response => response.json);
const stop = ({ f }: Fixture) => f.request('POST', '/api/run/stop', {});
const launches = (adb: StandInAdb) => adb.calls.filter(call => call[4] === 'start');
function frame({ f }: Fixture, address: URL, stage: string, document: string, extras = {}) {
  return fetch(new URL('/api/headset/frame', f.server.url), { method: 'POST', headers: { origin: address.origin },
    body: JSON.stringify({ token: address.searchParams.get('app-immersive-run'), stage, document, ...extras }) });
}
async function until(check: () => Promise<unknown>, message: string, attempts = 160) {
  for (let i = 0; i < attempts; i++) { if (await check()) return; await sleep(50); }
  assert.fail(message);
}
async function proof(send: (method: string, params?: object) => Promise<any>, name: string, folder = process.env.XRB_HEADSET_PROOF) {
  if (!folder) return;
  await mkdir(folder, { recursive: true });
  const image = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(folder, `${process.env.XRB_HEADSET_PROOF_PREFIX ?? '129c'}-${name}.png`), Buffer.from(image.data, 'base64'));
}

const readyQuest = { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null, problem: false };
const runtimeFingerprint = Array(32).fill('77').join(':');
async function withRuntime({ f, adb, panel, packager }: Fixture, installed = true) {
  const root = path.join(f.local, 'runtime-owner');
  await mkdir(root);
  panel.headsetRuntimeRoot = () => root;
  const local = { packageId: HEADSET_RUNTIME_ID, fingerprint: runtimeFingerprint };
  const calls: boolean[] = [];
  Object.assign(packager, { developmentRuntime: {
    termsUrl: 'https://developer.oculus.com/licenses/oculussdk/',
    identity: async () => local,
    inspect: async (apk: string) => await readFile(apk, 'utf8') === 'local' ? runtimeFingerprint : Array(32).fill('EF').join(':'),
    prepare: async (_root: string, options: { acceptTerms: boolean }) => { calls.push(options.acceptTerms); return { ...local, apk: path.join(root, 'owned.apk') }; },
  } });
  adb.runtimeInstalled = installed;
  return calls;
}
function runtimeRequest(adb: StandInAdb, target: string, options: { cookie?: string; body?: object; asset?: 'gzip' | 'identity' } = {}) {
  const port = adb.remapped.get(HEADSET_RUNTIME_PORT);
  assert.ok(port, 'runtime device port has an owned reverse');
  return new Promise<{ status: number; text: string; cookie?: string; bytes: number }>((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path: target, method: options.body ? 'POST' : 'GET', headers: {
      Host: new URL(HEADSET_RUNTIME_ORIGIN).host, ...(options.cookie ? { Cookie: options.cookie } : {}), ...(options.body ? { Origin: HEADSET_RUNTIME_ORIGIN } : {}),
      ...(options.asset ? { 'Accept-Encoding': options.asset, 'Sec-Fetch-Dest': 'script' } : {}),
    } }, res => { const chunks: Buffer[] = []; res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const body = Buffer.concat(chunks);
        const text = (res.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body).toString('utf8');
        resolve({ status: res.statusCode!, text, bytes: body.length, cookie: res.headers['set-cookie']?.[0]?.split(';')[0] });
      }); });
    req.on('error', reject); req.end(options.body ? JSON.stringify(options.body) : undefined);
  });
}
async function admitRuntime(adb: StandInAdb, page: URL) {
  const response = await runtimeRequest(adb, page.pathname + page.search);
  assert.equal(response.status, 200);
  assert.match(response.text, /__APP_XR_INPUTS__/);
  const document = randomUUID(), token = page.searchParams.get('app-immersive-run');
  const report = (stage: string) => runtimeRequest(adb, '/api/headset/frame', { cookie: response.cookie, body: { token, document, stage } });
  assert.equal((await report('loaded')).status, 204);
  return { report, cookie: response.cookie, html: response.text };
}

test('approved headset run serves verified controller files in built mode and removes them on Stop', { timeout: 40_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  const opened = nextLaunch(adb), starting = startHeadset(f), page = await opened;
  const { report } = await admitRuntime(adb, page);
  const root = panel.controllerAssets.folder as string;
  const url = new URL(page.pathname + 'xr-controllers/manifest.json', f.f.server.url);
  const manifestResponse = await fetch(url);
  assert.equal(manifestResponse.status, 200);
  assert.match(manifestResponse.headers.get('content-type') ?? '', /application\/json/);
  const manifest = await manifestResponse.json() as { profiles: { path: string; hands: string[] }[] };
  const profile = manifest.profiles[0], modelPath = `${profile.path}/${profile.hands[0]}.glb`;
  const model = await fetch(new URL(modelPath, url));
  assert.equal(model.status, 200);
  assert.deepEqual(Buffer.from(await model.arrayBuffer()), await readFile(path.join(root, 'xr-controllers', ...modelPath.split('/'))));
  assert.equal((await fetch(new URL('missing.glb', url))).status, 404);
  assert.equal((await report('session')).status, 204);
  assert.equal((await report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  const stopping = stop(f);
  await until(async () => (await report('lease')).status === 404, 'Stop revokes the runtime lease');
  await report('left'); await stopping;
  await until(() => readFile(path.join(root, 'xr-controllers/manifest.json')).then(() => false, () => true), 'Stop removes staged assets');
});

test('approved headset Dev middleware serves staged models instead of the HTML fallback', async t => {
  const root = await temporaryDirectory(t, { prefix: 'controller-dev-app' });
  const assets = await temporaryDirectory(t, { prefix: 'controller-dev-assets' });
  await writeFile(path.join(root, 'index.html'), '<!doctype html><title>Fixture</title>');
  await stageControllerModels(assets);
  const server = await viteServer({ root, base: '/app/', configFile: false, logLevel: 'error', plugins: [devControllerAssets(assets)], server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  onTeardown(t, () => server.close());
  const port = (server.httpServer!.address() as { port: number }).port;
  const url = `http://127.0.0.1:${port}/app/xr-controllers/manifest.json`;
  const response = await fetch(url);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /application\/json/);
  const manifest = await response.json() as { profiles: { path: string; hands: string[] }[] };
  const profile = manifest.profiles[0], modelPath = `${profile.path}/${profile.hands[0]}.glb`;
  const model = await fetch(new URL(modelPath, url));
  assert.equal(model.status, 200);
  assert.deepEqual(Buffer.from(await model.arrayBuffer()), await readFile(path.join(assets, 'xr-controllers', ...modelPath.split('/'))));
  assert.equal((await fetch(new URL('missing.glb', url))).status, 404);
});

test('approved headset run supplies staged controller files to the prewarmed Dev worker', { timeout: 40_000 }, async t => {
  const { dir } = await viteApp(t, 'controller-prewarm', 'export default { base: "/app/" };');
  const assets = await temporaryDirectory(t, { prefix: 'controller-assets' });
  await stageControllerModels(assets);
  const abort = new AbortController(), runner = new HostRunner();
  const req = { projectDir: dir, devScript: 'dev', devHead: '<!-- Play -->', controllerAssets: assets };
  const warmed = await prepareHeadsetDev(req, abort.signal);
  assert.ok(warmed);
  const closing = new Promise(resolve => warmed.child.once('close', resolve));
  try {
    const url = await (runner as any).startDev({ ...req, headsetDev: warmed }) as string;
    const manifestUrl = new URL('/app/xr-controllers/manifest.json', url);
    const response = await fetch(manifestUrl);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /application\/json/);
    const manifest = await response.json() as { profiles: { path: string; hands: string[] }[] };
    const profile = manifest.profiles[0], modelPath = `${profile.path}/${profile.hands[0]}.glb`;
    const model = await fetch(new URL(modelPath, manifestUrl));
    assert.equal(model.status, 200);
    assert.deepEqual(Buffer.from(await model.arrayBuffer()), await readFile(path.join(assets, 'xr-controllers', ...modelPath.split('/'))));
    assert.equal((await fetch(new URL('missing.glb', manifestUrl))).status, 404);
  } finally { abort.abort(); runner.stopDev(); warmed.close(); await closing; }
});

test('owned XR Build Dev uses a fresh immersive VIEW and exact association over Wi-Fi without USB', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb } = f;
  await withRuntime(f);
  adb.quest.listening = true; adb.wifiLink = '192.168.1.42:5555'; adb.quest.cable = null;
  const opened = nextLaunch(adb), starting = startHeadset(f, 'built', 'wifi'), page = await opened;
  assert.equal(page.origin, HEADSET_RUNTIME_ORIGIN);
  assert.equal(page.searchParams.get('app-headset-entry'), 'runtime');
  assert.equal(page.searchParams.get('app-xr'), 'enter');
  const dal = await runtimeRequest(adb, '/.well-known/assetlinks.json');
  assert.equal(dal.status, 200);
  assert.equal(JSON.parse(dal.text)[0].target.sha256_cert_fingerprints[0], runtimeFingerprint);
  const { report } = await admitRuntime(adb, page);
  assert.equal((await state(f)).headset.automatic, true);
  assert.equal((await report('session')).status, 204);
  assert.equal((await report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  const lines = (await f.f.request('GET', '/api/run')).json.log.join('\n');
  for (const label of ['runner reserved', 'Quest connection check', 'signed runtime check', 'gateway reverse mapping', 'VIEW sent', 'loaded', 'session', 'first immersive frame'])
    assert.ok(lines.includes(`[Headset timing] ${label} +`), label);
  assert.match(lines, /click → request \d+ms/);
  assert.ok(!lines.includes(adb.wifiLink!) && !lines.includes(page.searchParams.get('app-immersive-run')!));
  const history = path.join(dataDir(), `headset-startup-timings-${new URL(f.f.server.url).port}.json`);
  await until(() => readFile(history, 'utf8').then(text => text.includes('first frame'), () => false), 'timing stored independently of the run log');
  const saved = await readFile(history, 'utf8');
  assert.ok(!saved.includes(adb.wifiLink!) && !saved.includes(page.searchParams.get('app-immersive-run')!));
  const summary = JSON.parse(saved).at(-1);
  assert.equal(summary.connection, 'wifi'); assert.equal(summary.mode, 'built'); assert.ok(summary.totalMs > 0);
  const stopping = stop(f);
  await until(async () => (await report('lease')).status === 404, 'Stop revokes the runtime lease');
  assert.equal((await report('left')).status, 204);
  assert.equal((await stopping).json.phase, 'idle');
  assert.equal(adb.reversed.size, 0);
  assert.deepEqual(adb.calls.filter(c => c.includes('force-stop')).map(c => [c[1], c.at(-1)]), [[adb.wifiLink, HEADSET_RUNTIME_ID]], 'only Stop may fall back to closing the signed launcher');
  assert.equal(launches(adb).length, 1);
});

// The largest report the panel's parser takes: bins up to 200 with counts up to 9 digits.
const maxFrameReport = `frames:999999999:999:${Array(201).fill('200x999999999').join(',')}`;
// The report that XR2-1347's Quest run lost: 27 bins, 264 bytes with its envelope.
const grownFrameReport = 'frames:10:0:5x1,14x1,16x1,20x1,21x2,24x1,25x5,26x1,27x10,28x5,29x15,30x38,31x62,32x92,33x99,34x72,35x55,36x45,37x17,38x7,39x4,40x1,41x1,43x3,47x3,59x1,98x1';

test('XR Build Dev gateway takes a frame report past 256 bytes and the largest one, and counts one dropped for size', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb } = f;
  await withRuntime(f);
  const opened = nextLaunch(adb), starting = startHeadset(f, 'built', 'cable'), page = await opened;
  const { report } = await admitRuntime(adb, page);
  assert.equal((await report('session')).status, 204);
  assert.equal((await report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  const send = (stage: string) => report(stage);
  assert.equal((await send(grownFrameReport)).status, 204);
  assert.equal((await state(f)).headset.frames.seq, 10);
  assert.equal((await send(maxFrameReport)).status, 204);
  assert.equal((await state(f)).headset.frames.seq, 999999999);
  await assert.rejects(send(`frames:11:0:${'30x1,'.repeat(1500)}`), 'a body over the limit is dropped without an answer');
  const drops = (await state(f)).headset.frameDrops;
  assert.equal(drops.count, 1); assert.equal(drops.limit, 4096); assert.ok(drops.largest > 4096);
  assert.equal((await state(f)).headset.frames.seq, 999999999);
});

test('Wi-Fi reuses verified APK bytes, not a cable serial, package path, or a foreign signer', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb } = f;
  await withRuntime(f);
  assert.equal((await device(f)).runtime.installed,true);
  assert.equal(adb.calls.filter(c=>c[2]==='pull').length,1);
  adb.quest.listening = true; adb.wifiLink = '192.168.1.42:5555';
  const opened = nextLaunch(adb), starting = startHeadset(f,'built','wifi'), page = await opened;
  const active = await admitRuntime(adb,page);
  assert.equal((await active.report('session')).status,204);
  assert.equal((await active.report('frame')).status,204);
  assert.equal((await starting).status,200);
  assert.equal(adb.calls.filter(c=>c[2]==='pull').length,1,'no second pull/inspection for byte-identical APK');
  assert.ok(adb.calls.some(c=>c[1]===adb.wifiLink && c.includes('sha256sum')));
  const stopping = stop(f);
  await until(async () => (await active.report('lease')).status === 404,'Stop revokes the lease');
  await active.report('left'); await stopping;
  adb.runtimeSigner = 'foreign';
  const later = nextLaunch(adb), second = startHeadset(f,'built','wifi');
  assert.equal((await later).searchParams.get('app-headset-entry'),'manual');
  assert.equal((await second).status,200);
  assert.equal(adb.calls.filter(c=>c[2]==='pull').length,2,'unrecognized bytes must go through signature verification');
  await stop(f);
});

test('rejected immersive entry resets only XR Build Dev and falls back without reusing its page', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb } = f;
  await withRuntime(f);
  const opened = nextLaunch(adb), starting = startHeadset(f), page = await opened;
  const { report, cookie } = await admitRuntime(adb, page);
  assert.equal((await report('xr-requested')).status, 204);
  assert.equal((await runtimeRequest(adb, '/api/headset/frame', { cookie, body: { token: page.searchParams.get('app-immersive-run'), stage: 'script-error' } })).status, 204);
  const next = nextLaunch(adb);
  assert.equal((await report('rejected')).status, 204);
  const manual = await next;
  assert.equal(manual.searchParams.get('app-headset-entry'), 'manual');
  assert.notEqual(manual.searchParams.get('app-immersive-run'), page.searchParams.get('app-immersive-run'));
  assert.equal((await starting).status, 200);
  assert.match((await state(f)).warning, /Switching to Meta Browser/);
  const lines = (await f.f.request('GET', '/api/run')).json.log.join('\n');
  assert.match(lines, /XR Build Dev fallback: The headset browser refused.*last stage: WebXR requested after \d+\.\d+s.*could not load a script/);
  assert.ok(!lines.includes(page.searchParams.get('app-immersive-run')!));
  assert.equal(adb.reversed.has(HEADSET_RUNTIME_PORT), false);
  assert.ok(adb.calls.filter(c => c.includes('force-stop')).every(c => c.at(-1) === HEADSET_RUNTIME_ID));
  await stop(f);
});

test('XR Build Dev full Dev reload rotates the Run and Stop cannot reopen it', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  panel.ensureDevInstalled = async () => {};
  const stamp = path.join(f.f.local, 'runtime-reload-head.txt');
  await writeFile(stamp, '');
  const dev = await viteServer({ root: f.f.local, configFile: false, logLevel: 'error', plugins: [devHead(stamp)], server: { host: '127.0.0.1', port: 0 } });
  onTeardown(t, () => dev.close());
  await dev.listen();
  const run = adb.run;
  if (process.env.XRB_TEST_HEADSET_TIMINGS) adb.run = async (args, opts) => {
    if (args[0] === 'devices' || args[4] === 'path') await sleep(100);
    return run(args, opts);
  };
  panel.runner.startDev = async (options: { devHead: string }) => {
    if (process.env.XRB_TEST_HEADSET_TIMINGS) await sleep(700);
    await writeFile(stamp, options.devHead);
    panel.runner.dev = adb.hold('dev'); panel.runner.devTracker.track(panel.runner.dev); return dev.resolvedUrls!.local[0];
  };
  const opened = nextLaunch(adb), starting = startHeadset(f, 'dev'), page = await opened;
  const first = await admitRuntime(adb, page);
  assert.equal((await first.report('session')).status, 204);
  assert.equal((await first.report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  if (process.env.XRB_TEST_HEADSET_TIMINGS) console.log((await f.f.request('GET', '/api/run')).json.log.filter((line: string) => line.includes('[Headset timing]')).join('\n'));
  assert.equal((await runtimeRequest(adb, '/@vite/client', { cookie: first.cookie })).status, 200);
  const reopened = nextLaunch(adb);
  assert.equal((await runtimeRequest(adb, '/__xrb-headset/reload', { cookie: first.cookie, body: {} })).status, 204);
  await until(async () => (await first.report('lease')).status === 404, 'Dev reload retires the previous lease');
  assert.equal((await first.report('left')).status, 204);
  const newPage = await reopened;
  assert.notEqual(newPage.searchParams.get('app-immersive-run'), page.searchParams.get('app-immersive-run'));
  assert.equal((await runtimeRequest(adb, page.pathname + page.search, { cookie: first.cookie })).status, 404);
  const fresh = await admitRuntime(adb, newPage);
  assert.equal((await fresh.report('session')).status, 204);
  assert.equal((await fresh.report('frame')).status, 204);
  const stopping = stop(f);
  await until(async () => (await fresh.report('lease')).status === 404, 'Stop retires the new run');
  await runtimeRequest(adb, '/__xrb-headset/reload', { cookie: fresh.cookie, body: {} }).catch(() => null);
  await fresh.report('left');
  assert.equal((await stopping).json.phase, 'idle');
  assert.equal(launches(adb).length, 2);
});

test('Headset prepares a dormant worker and reverse; only Play loads the app config and creates a fresh lease', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  panel.ensureDevInstalled = async () => {};
  const local = f.f.local;
  await installFixtureVite(local);
  const marker = path.join(local, 'vite-configure-marker');
  await writeFile(path.join(local, 'vite.config.mjs'), `import { appendFileSync } from 'node:fs';
    export default { plugins: [{ name: 'configure-marker', configureServer() { appendFileSync('vite-configure-marker', 'ran\\n'); } }] };`);
  // Changes to transport are independent from Vite: slow only device inventory for a comparable Play trace.
  const run = adb.run;
  if (process.env.XRB_TEST_HEADSET_TIMINGS) adb.run = async (args, opts) => {
    if (args[0] === 'devices' || args[4] === 'path') await sleep(100);
    return run(args, opts);
  };
  const hint = (connection = 'cable') => f.f.request('POST', '/api/headset/prepare', { projectId: 'launcher', mode: 'dev', connection });
  assert.equal((await hint()).status, 202);
  await until(async () => panel.headsetWarm?.dev && adb.remapped.has(HEADSET_RUNTIME_PORT), 'prewarm is ready');
  const dormant = panel.headsetWarm.dev;
  assert.equal((await state(f)).phase, 'idle');
  await assert.rejects(fetch(dormant.url), 'the dormant worker does not listen');
  await assert.rejects(readFile(marker), 'selecting the app cannot run its Vite plugin');
  assert.equal((await runtimeRequest(adb, '/.well-known/assetlinks.json')).status, 404);
  assert.equal((await runtimeRequest(adb, '/api/headset/frame', { body: { stage: 'lease' } })).status, 404);
  assert.equal(launches(adb).length, 0);
  assert.ok(!adb.calls.some(c => c.includes('install') || c.includes('force-stop') || c.includes('tcpip')));
  const port = adb.remapped.get(HEADSET_RUNTIME_PORT);
  const opened = nextLaunch(adb), starting = startHeadset(f, 'dev'), page = await opened;
  assert.equal(adb.remapped.get(HEADSET_RUNTIME_PORT), port);
  const active = await admitRuntime(adb, page);
  assert.equal((await active.report('session')).status, 204);
  assert.equal((await active.report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  const lines: string[] = (await f.f.request('GET', '/api/run')).json.log;
  assert.ok(lines.some(line => line.includes('prepared Dev worker activated')));
  assert.equal(await readFile(marker, 'utf8'), 'ran\n');
  assert.ok(lines.some(line => line.includes('prepared gateway reused')));
  if (process.env.XRB_TEST_HEADSET_TIMINGS) console.log(lines.filter(line => line.includes('[Headset timing]')).join('\n'));
  const stopping = stop(f);
  await until(async () => (await active.report('lease')).status === 404, 'Stop revokes the fresh lease');
  await active.report('left');
  assert.equal((await stopping).json.phase, 'idle');
  await until(async () => dormant.child.exitCode !== null || dormant.child.signalCode !== null, 'Stop retires the adopted Dev server');
  assert.equal(adb.reversed.size, 0);

  await hint();
  await until(async () => panel.headsetWarm?.dev && adb.reversed.has(HEADSET_RUNTIME_PORT), 'prepare again');
  const spare = panel.headsetWarm.dev;
  assert.equal(await readFile(marker, 'utf8'), 'ran\n', 'preparing again cannot run the app hook');
  await f.f.request('POST', '/api/headset/prepare', { projectId: null });
  await until(async () => !adb.reversed.has(HEADSET_RUNTIME_PORT) && (spare.child.exitCode !== null || spare.child.signalCode !== null), 'changing selection retires resources');
  assert.equal(launches(adb).length, 1);
});

async function installFixtureVite(dir: string) {
  await mkdir(path.join(dir, 'node_modules/.bin'), { recursive: true });
  await symlink(await realpath(fileURLToPath(new URL('../node_modules/vite', import.meta.url))), path.join(dir, 'node_modules/vite'), 'junction');
  await writeFile(path.join(dir, 'node_modules/.bin/vite.cmd'), '@node "%~dp0..\\vite\\bin\\vite.js" %*\r\n');
  await writeFile(path.join(dir, 'package.json'), JSON.stringify({ type: 'module', scripts: { dev: 'vite' } }));
}

/** A Vite app on disk whose config is `config`; its server hook appends to `marker` each time it runs. */
async function viteApp(t: test.TestContext, prefix: string, config: string) {
  const dir = await realpath(await temporaryDirectory(t, { prefix }));
  await installFixtureVite(dir);
  await writeFile(path.join(dir, 'index.html'), '<!doctype html><title>Fixture</title>');
  await writeFile(path.join(dir, 'vite.config.mjs'), config);
  return { dir, marker: path.join(dir, 'marker') };
}
const hookPlugin = (fail = false) => `{ name: 'configure-marker', configureServer() { appendFileSync('marker', 'ran\\n');${fail ? " throw new Error('hook failed');" : ''} } }`;

test('a prepared Dev worker runs the app hooks at most once per Play, also when its port was taken or the hook fails', { timeout: 40_000 }, async t => {
  for (const hookFails of [false, true]) {
    const { dir, marker } = await viteApp(t, hookFails ? 'dev-hook-fails' : 'dev-port-taken',
      `import { appendFileSync } from 'node:fs';\nexport default { plugins: [${hookPlugin(hookFails)}] };`);
    const abort = new AbortController(), runner = new HostRunner();
    const blocker = httpServer((_req, res) => res.writeHead(503).end());
    const req = { projectDir: dir, devScript: 'dev', devHead: '<!-- Play -->' };
    const warmed = await prepareHeadsetDev(req, abort.signal);
    assert.ok(warmed, 'the fixture qualifies for a prepared worker');
    const children = () => [...new Set([warmed.child, (runner as any).dev])].filter(Boolean)
      .map(child => child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise(resolve => child.once('close', resolve)));
    try {
      await assert.rejects(readFile(marker), 'prewarm runs no app code');
      // Someone takes the prepared port between prewarm and Play.
      const preparedPort = Number(new URL(warmed.url).port);
      await new Promise<void>(resolve => blocker.listen(preparedPort, '127.0.0.1', resolve));
      const playing = (runner as any).startDev({ ...req, headsetDev: warmed }) as Promise<string>;
      if (hookFails) {
        await assert.rejects(playing, /failed after the app's startup code ran, so it was not started a second time/);
      } else {
        const url = await playing;
        assert.notEqual(Number(new URL(url).port), preparedPort, 'the worker moved to a free port before running app code');
        assert.equal((await fetch(url)).ok, true);
        assert.ok(runner.logLines().every(line => !line.includes('starting the dev server: corepack')), 'no second Vite start');
      }
      assert.equal(await readFile(marker, 'utf8'), 'ran\n', 'the app hook ran exactly once');
    } finally {
      const closing = children();
      abort.abort(); runner.stopDev(); warmed.close();
      if (blocker.listening) await new Promise(resolve => blocker.close(resolve));
      await Promise.all(closing);
    }
  }
});

// Both are ordinary Vite options. Refusing them after the app's config had run left such an app unable to start with
// Dev server on, while the ordinary start worked.
test('a prepared Dev worker starts an app whose Vite config has a server.proxy or an hmr object, running its hook once', { timeout: 40_000 }, async t => {
  const upstream = httpServer((_req, res) => res.writeHead(200, { 'content-type': 'text/plain' }).end('from the upstream'));
  await new Promise<void>(resolve => upstream.listen(0, '127.0.0.1', resolve));
  onTeardown(t, () => new Promise<void>(resolve => upstream.close(() => resolve())));
  const upstreamPort = (upstream.address() as { port: number }).port;
  const hmrPort = await freePort();
  const cases = {
    proxy: { server: `{ proxy: { '/upstream': 'http://127.0.0.1:${upstreamPort}' } }`,
      check: async (url: string) => assert.equal(await (await fetch(new URL('/upstream/x', url))).text(), 'from the upstream', 'the proxy reaches the upstream') },
    'hmr object': { server: `{ hmr: { port: ${hmrPort} } }`,
      check: async () => { await new Promise<void>((resolve, reject) => { const socket = connect(hmrPort, '127.0.0.1', () => { socket.destroy(); resolve(); }); socket.once('error', reject); }); } },
  };
  for (const [name, { server, check }] of Object.entries(cases)) {
    const { dir, marker } = await viteApp(t, `dev-${name.replace(' ', '-')}`,
      `import { appendFileSync } from 'node:fs';\nexport default { plugins: [${hookPlugin()}], server: ${server} };`);
    const abort = new AbortController(), runner = new HostRunner();
    const req = { projectDir: dir, devScript: 'dev', devHead: '<!-- Play -->' };
    const warmed = await prepareHeadsetDev(req, abort.signal);
    assert.ok(warmed, `${name}: the fixture qualifies for a prepared worker`);
    const closing = new Promise(resolve => warmed.child.once('close', resolve));
    try {
      await assert.rejects(readFile(marker), `${name}: prewarm runs no app code`);
      const url = await (runner as any).startDev({ ...req, headsetDev: warmed }) as string;
      assert.equal((await fetch(url)).ok, true, name);
      await check(url);
      assert.ok(runner.logLines().every(line => !line.includes('starting the dev server: corepack')), `${name}: no second Vite start`);
      assert.equal(await readFile(marker, 'utf8'), 'ran\n', `${name}: the app hook ran exactly once`);
    } finally { abort.abort(); runner.stopDev(); warmed.close(); await closing; }
  }
});

test('Built headset document reuses the admitted app output instead of starting another build', { skip: !process.env.XRB_HEADSET_BUILT_COPY, timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  await cp(process.env.XRB_HEADSET_BUILT_COPY!, f.f.local, { recursive: true });
  const activeBinding = panel.headsetBuiltPreview.bind(panel);
  const documentTimes: number[] = [];
  const buildJobs: number[] = [];
  // First warm the fixture's build receipt. Then compare the original document route to the pinned route with the same output.
  for (const mode of ['seed', 'old-document-route', 'pinned-document-route']) {
    panel.headsetBuiltPreview = mode === 'old-document-route' ? () => undefined : activeBinding;
    const opened = nextLaunch(adb), starting = startHeadset(f), page = await opened;
    const before = panel.jobs.list().length;
    const request = performance.now(), active = await admitRuntime(adb, page);
    if (mode !== 'seed') { documentTimes.push(Math.round(performance.now() - request)); buildJobs.push(panel.jobs.list().length - before); }
    if (mode === 'pinned-document-route') {
      const scripts = [...new Set([...active.html.matchAll(/\b(?:src|href)="(\.\/assets\/[^"/]+\.js)"/g)].map(match => new URL(match[1],page).pathname))];
      assert.ok(scripts.length > 0);
      let identityBytes = 0, gzipBytes = 0;
      for (const asset of scripts) {
        const plain = await runtimeRequest(adb,asset,{cookie:active.cookie, asset:'identity'});
        const zipped = await runtimeRequest(adb,asset,{cookie:active.cookie, asset:'gzip'});
        assert.equal(plain.status,200); assert.equal(zipped.status,200); assert.equal(plain.text,zipped.text);
        identityBytes += plain.bytes; gzipBytes += zipped.bytes;
      }
      assert.ok(gzipBytes < identityBytes);
      if (process.env.XRB_TEST_HEADSET_TIMINGS) console.log({ builtScriptRequests: scripts.length, identityBytes, gzipBytes });
    }
    assert.equal((await active.report('session')).status, 204);
    assert.equal((await active.report('frame')).status, 204);
    assert.equal((await starting).status, 200);
    const stopping = stop(f);
    await until(async () => (await active.report('lease')).status === 404, 'Stop revokes the fresh lease');
    await active.report('left');
    assert.equal((await stopping).json.phase, 'idle');
  }
  assert.deepEqual(buildJobs, [1, 0]);
  if (process.env.XRB_TEST_HEADSET_TIMINGS) console.log({ builtDocumentAndAdmissionMs: documentTimes, extraBuildJobsAfterView: buildJobs });
});

test('Built Headset checks the saved receipt again after source changes and does not repeat a fresh discovery', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  const original = await f.f.get(), dist = path.join(f.f.local,'dist');
  await mkdir(dist); await writeFile(path.join(dist,'index.html'), '<html><body>fixture</body></html>');
  assert.equal((await f.f.request('PUT','/api/projects/launcher/manifest',{manifest:{...original.manifest,entry:'dist'},mtimeMs:original.manifestMtimeMs,revision:original.manifestRevision})).status,200);
  const { receipt } = await f.client.view('launcher');
  let scans = 0;
  const revision = panel.servicesRevision ?? 'stable';
  panel.discoverPluginServices = async (_a: string, _b: string, _mark: unknown, readiness: Promise<unknown>) => {
    scans++; await readiness;
    return {revision,problem:null,code:new Map(),roots:[]};
  };
  for (const phase of ['seed','current','changed']) {
    if (phase === 'changed') await writeFile(path.join(dist,'index.html'), '<html><body>updated source</body></html>');
    const before = scans, opened = nextLaunch(adb);
    const starting = f.f.request('POST','/api/projects/launcher/headset-run',{receipt,mode:'built',connection:'cable',clickedAt:Date.now()});
    const page = await Promise.race([opened, starting.then(result => { throw new Error(`Headset Play answered ${result.status} without opening the test page`); })]);
    const active = await admitRuntime(adb,page);
    if (phase === 'changed') assert.match(active.html,/updated source/);
    assert.equal((await active.report('session')).status,204);
    assert.equal((await active.report('frame')).status,204);
    assert.equal((await starting).status,200);
    const lines = (await f.f.request('GET','/api/run')).json.log.join('\n');
    if (phase === 'current') {
      assert.equal(scans-before,1);
      assert.match(lines,/current Built output reused/);
      assert.doesNotMatch(lines,/Built job entered/);
    } else assert.match(lines,/Built job entered/);
    const stopping = stop(f);
    await until(async () => (await active.report('lease')).status === 404,'Stop revokes the lease');
    await active.report('left'); await stopping;
  }
  await f.client.choose('launcher', { general: { inputs: ['hand'], handRay: true } });
  const stale = await f.f.request('POST','/api/projects/launcher/headset-run',{receipt,mode:'built',connection:'cable'});
  assert.equal(stale.status,409);
  assert.equal(stale.json.details.stale,'run-settings');
  assert.equal(launches(adb).length,3,'changed Run settings do not reuse an old admission');
});

test('a replaced Quest transport discards the dormant mapping and launches normally', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  await f.f.request('POST', '/api/headset/prepare', { projectId: 'launcher', mode: 'built', connection: 'cable' });
  await until(async () => panel.headsetWarm?.transport, 'dormant mapping ready');
  const old = adb.remapped.get(HEADSET_RUNTIME_PORT);
  const run = adb.run;
  adb.run = async (args, opts) => {
    const reply = await run(args, opts);
    if (args[0] === 'devices') reply.stdout = reply.stdout.replace('transport_id:1', 'transport_id:3');
    return reply;
  };
  adb.reversed.clear(); adb.remapped.clear(); // a reconnect loses the original adb reverse
  const opened = nextLaunch(adb), starting = startHeadset(f), page = await opened;
  assert.notEqual(adb.remapped.get(HEADSET_RUNTIME_PORT), old);
  const active = await admitRuntime(adb, page);
  assert.equal((await active.report('session')).status, 204);
  assert.equal((await active.report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  const stopping = stop(f);
  await until(async () => (await active.report('lease')).status === 404, 'Stop revokes the fresh lease');
  await active.report('left');
  assert.equal((await stopping).json.phase, 'idle');
});

test('a confirmed pre-page crash retries XR Build Dev once with a fresh lease while the stand-in dialog remains open', { timeout: 15_000 }, async t => {
  const f = await headsetFixture(t), { adb } = f;
  await withRuntime(f); adb.runtimeCrashes = 1;
  const opened = nextLaunch(adb), starting = startHeadset(f), page = await opened, sent = performance.now();
  const retried = await Promise.race([nextLaunch(adb), sleep(3_200).then(() => assert.fail('confirmed crash did not retry promptly'))]);
  const retryMs = Math.round(performance.now() - sent);
  assert.ok(retryMs < 3_200);
  if (process.env.XRB_TEST_HEADSET_TIMINGS) console.log({ firstViewToRetryMs: retryMs });
  assert.equal(retried.searchParams.get('app-headset-entry'), 'runtime');
  assert.notEqual(retried.searchParams.get('app-immersive-run'), page.searchParams.get('app-immersive-run'));
  assert.equal(adb.runtimeViewsWhileDialogOpen, 1, 'recovery does not depend on dismissing the modal');
  assert.ok(!adb.calls.some(call => call.includes('force-stop') || call.includes('input')));
  assert.equal((await runtimeRequest(adb, page.pathname + page.search)).status, 404);
  const active = await admitRuntime(adb, retried);
  assert.equal((await active.report('session')).status, 204);
  assert.equal((await active.report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  assert.equal(launches(adb).length, 2);
  const lines = (await f.f.request('GET', '/api/run')).json.log.join('\n');
  assert.match(lines, /crashed before loading; retrying once/);
  assert.ok(!lines.includes('FATAL EXCEPTION') && !lines.includes('PID: 5252'));
  const stopping = stop(f);
  await until(async () => (await active.report('lease')).status === 404, 'Stop revokes the retried lease');
  await active.report('left'); await stopping;
});

test('a second confirmed crash falls back to Meta Browser without force-stopping it', { timeout: 15_000 }, async t => {
  const f = await headsetFixture(t), { adb } = f;
  await withRuntime(f); adb.runtimeCrashes = 2;
  const opened = nextLaunch(adb), starting = startHeadset(f);
  assert.equal((await opened).searchParams.get('app-headset-entry'), 'runtime');
  assert.equal((await nextLaunch(adb)).searchParams.get('app-headset-entry'), 'runtime');
  assert.equal((await nextLaunch(adb)).searchParams.get('app-headset-entry'), 'manual');
  assert.equal((await starting).status, 200);
  assert.equal(launches(adb).length, 3);
  assert.ok(!adb.calls.some(call => call.includes('force-stop') || call.includes('input')));
  assert.match((await state(f)).warning, /Close its error dialog/);
  await stop(f);
});

test('an old crash or a slow unworn headset does not retry and Stop fences a pending crash check', { timeout: 20_000 }, async t => {
  const f = await headsetFixture(t), { adb } = f;
  await withRuntime(f);
  adb.crashAt(Date.now() / 1000 - 20);
  const opened = nextLaunch(adb), starting = startHeadset(f), page = await opened;
  await sleep(2_650);
  assert.equal(launches(adb).length, 1, 'no page is not proof of death');
  const active = await admitRuntime(adb, page);
  assert.equal((await active.report('session')).status, 204);
  assert.equal((await active.report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  const stopping = stop(f);
  await until(async () => (await active.report('lease')).status === 404, 'Stop revokes lease');
  await active.report('left'); await stopping;

  const original = adb.run;
  let release!: () => void, probed!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const probing = new Promise<void>(resolve => { probed = resolve; });
  adb.run = async (args, opts) => {
    if (args.includes('logcat') && args.includes('crash')) { probed(); await hold; }
    return original(args, opts);
  };
  adb.runtimeCrashes = 1;
  const dying = nextLaunch(adb), pending = startHeadset(f);
  await dying; await probing;
  try { assert.equal((await stop(f)).json.phase, 'idle'); } finally { release(); }
  await pending; await sleep(125);
  assert.equal(launches(adb).length, 2, 'no retry or fallback after Stop');
});

test('gateway document activity disables the early retry even if a fatal browser marker appears', { timeout: 15_000 }, async t => {
  const f = await headsetFixture(t), { adb } = f;
  await withRuntime(f);
  const opened = nextLaunch(adb), starting = startHeadset(f), page = await opened;
  const active = await admitRuntime(adb, page);
  adb.crashAt(Date.now() / 1000 + 0.02);
  await sleep(2_650);
  assert.equal(launches(adb).length, 1);
  assert.ok(!adb.calls.some(call => call.includes('logcat') && call.includes('crash')));
  assert.equal((await active.report('session')).status, 204);
  assert.equal((await active.report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  const stopping = stop(f);
  await until(async () => (await active.report('lease')).status === 404, 'Stop revokes the lease');
  await active.report('left'); await stopping;
});

test('runtime Stop closes only the exact page before considering launcher cleanup', { timeout: 15_000 }, async t => {
  const f = await headsetFixture(t), { adb } = f;
  await withRuntime(f);
  const tabs = await standInDevTools(adb); onTeardown(t, () => tabs.close());
  const opened = nextLaunch(adb), starting = startHeadset(f), page = await opened;
  tabs.targets.push({ id: 'run', url: page.href, type: 'page' }, { id: 'other', url: 'https://example.test/', type: 'page' });
  const active = await admitRuntime(adb, page);
  assert.equal((await active.report('session')).status, 204);
  assert.equal((await active.report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  const stopping = stop(f);
  await until(async () => (await active.report('lease')).status === 404, 'Stop revokes lease');
  await active.report('left'); await stopping;
  assert.deepEqual(tabs.closed, ['run']);
  assert.deepEqual(tabs.targets.map(target => target.id), ['other']);
  assert.ok(!adb.calls.some(call => call.includes('force-stop')));
});

test('no XR Build Dev page or frame cannot leave its loading activity in front', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb } = f;
  await withRuntime(f);
  const opened = nextLaunch(adb), starting = startHeadset(f);
  assert.equal((await opened).searchParams.get('app-headset-entry'), 'runtime');
  const fallback = nextLaunch(adb);
  assert.equal((await fallback).searchParams.get('app-headset-entry'), 'manual');
  assert.equal((await starting).status, 200);
  assert.equal(adb.calls.filter(c => c.includes('force-stop') && c.at(-1) === HEADSET_RUNTIME_ID).length, 1);
  await stop(f);
});

test('a pending optional runtime lookup does not hide a confirmed cable connection (stable cable Run)', { timeout: 15_000 }, async t => {
  const fixture = await headsetFixture(t), { adb } = fixture;
  await withRuntime(fixture, false);
  const lookup = Promise.withResolvers<void>(), release = Promise.withResolvers<void>(), run = adb.run;
  onTeardown(t, () => release.resolve());
  adb.run = async (args, options) => {
    if (args.includes('pm') && args.includes(HEADSET_RUNTIME_ID)) { lookup.resolve(); await release.promise; }
    return run(args, options);
  };
  const status = device(fixture);
  try {
    await lookup.promise;
    const deadline = AbortSignal.timeout(7_000);
    const beforeRuntime = Promise.race([status, new Promise<never>((_, reject) => {
      deadline.addEventListener('abort', () => reject(new Error('Cable status waited for the optional runtime lookup')), { once: true });
    })]);
    assert.deepEqual(await beforeRuntime, readyQuest);
  } finally { release.resolve(); }
  await until(async () => (await device(fixture)).runtime?.installed === false, 'a completed runtime lookup can offer Install');
});

test('Play opens the app after a missed inventory read on the cable (stable cable Run)', { timeout: 20_000 }, async t => {
  const fixture = await headsetFixture(t), { adb } = fixture;
  const run = adb.run;
  let missed = false;
  adb.run = async (args, options) => {
    if (args[0] === 'devices' && !missed) {
      missed = true;
      return { code: 0, stdout: 'List of devices attached\r\n\r\n', stderr: '' };
    }
    return run(args, options);
  };
  assert.equal((await startHeadset(fixture)).status, 200);
  assert.equal(missed, true);
  assert.deepEqual(launches(adb).map(command => command[1]), [adb.quest.cable]);
  assert.equal(adb.activity?.searchParams.get('app-project'), 'launcher');
  await stop(fixture);
});

test('foreign installed runtime never replaces or stops the other PC package; licence must be explicit', async t => {
  const f = await headsetFixture(t), { adb, panel } = f, prepares = await withRuntime(f);
  adb.runtimeSigner = 'foreign';
  assert.match((await device(f)).runtime.reason, /signed by another PC/);
  assert.equal((await f.f.request('POST', '/api/headset/runtime', { connection: 'cable' })).status, 400);
  const offered = await f.f.request('POST', '/api/headset/runtime', { connection: 'cable', acceptTerms: true });
  assert.equal(offered.status, 202);
  assert.equal((await panel.jobs.wait(panel.jobs.get(offered.json.id))).state, 'failed');
  assert.deepEqual(prepares, []);
  const opened = nextLaunch(adb), starting = startHeadset(f);
  assert.equal((await opened).searchParams.get('app-headset-entry'), 'manual');
  assert.equal((await starting).status, 200);
  await stop(f);
  assert.ok(!adb.calls.some(call => call.includes('force-stop') || call.includes('install') || call.includes('uninstall')));
});

test('a signature check that cannot run says why: the status shows it and Play names it before Enter', async t => {
  const f = await headsetFixture(t), { adb, packager } = f;
  await withRuntime(f);
  (packager.developmentRuntime as { inspect: unknown }).inspect = async () => { throw new Error('Java JDK is not installed (Headset setup)'); };
  const runtime = (await device(f)).runtime;
  assert.equal(runtime.unverified, true);
  assert.match(runtime.reason, /XR Build Dev could not be checked: Java JDK is not installed/);
  const opened = nextLaunch(adb), starting = startHeadset(f);
  assert.equal((await opened).searchParams.get('app-headset-entry'), 'manual');
  assert.equal((await starting).status, 200);
  assert.match((await state(f)).warning, /^XR Build Dev not used: Java JDK is not installed \(Headset setup\)\. Press Enter in Meta Browser\.$/);
  await stop(f);
});

test('a disconnected package lookup reports a safe reason in the runtime Install job', async t => {
  const f = await headsetFixture(t), { panel, adb } = f;
  await withRuntime(f, false);
  const run = adb.run;
  adb.run = (args, opts) => args.includes('pm') && args.includes(HEADSET_RUNTIME_ID)
    ? Promise.resolve({ code: 1, stdout: '', stderr: `adb: error: device '${adb.quest.cable}' not found (192.168.1.42:5555)` })
    : run(args, opts);
  const job = await f.f.request('POST', '/api/headset/runtime', { connection: 'cable', acceptTerms: true });
  assert.equal(job.status, 202);
  const failed = await panel.jobs.wait(panel.jobs.get(job.json.id));
  assert.equal(failed.state, 'failed');
  assert.ok(failed.lines.some((line: string) => line.startsWith('[Quest] The Quest disconnected')));
  assert.doesNotMatch(failed.lines.join('\n'), new RegExp(adb.quest.cable! + '|192\\.168'));
});

test('explicit Install uses selected transport and never downloads or installs during status or normal Play', async t => {
  const f = await headsetFixture(t), { panel, adb } = f, prepares = await withRuntime(f, false);
  assert.equal((await device(f)).runtime.installed, false);
  const opened = nextLaunch(adb), starting = startHeadset(f);
  assert.equal((await opened).searchParams.get('app-headset-entry'), 'manual');
  assert.equal((await starting).status, 200);
  await stop(f);
  assert.deepEqual(prepares, []);
  const job = await f.f.request('POST', '/api/headset/runtime', { connection: 'cable', acceptTerms: true });
  assert.equal(job.status, 202);
  assert.equal((await panel.jobs.wait(panel.jobs.get(job.json.id))).state, 'done');
  assert.deepEqual(prepares, [true]);
  assert.equal((await device(f)).runtime.installed, true);
  assert.deepEqual(adb.calls.filter(c => c.includes('install')).map(c => c.slice(0, 3)), [['-s', adb.quest.cable, 'install']]);
});

test('built Headset Run is Running on page load, gates frames independently, and stops only its tab', { timeout: 30_000 }, async t => {
  const fixture = await headsetFixture(t), { f, adb, panel } = fixture;
  const devtools = await standInDevTools(adb), tabGate = Promise.withResolvers<void>();
  onTeardown(t, () => { tabGate.resolve(); return devtools.close(); });
  const other = { id: 'keep', url: 'https://other.invalid/', title: 'Untouched tab', type: 'page' };
  assert.deepEqual(await device(fixture), readyQuest);
  adb.reversed.add(49999);
  const opened = nextLaunch(adb), request = startHeadset(fixture), page = await opened;
  assert.equal((await request).status, 200);
  devtools.targets = [other, { id: 'own', url: page.href, type: 'page' }, { id: 'startup-empty', url: 'chrome://newtab/', type: 'page' }];
  assert.equal(page.searchParams.get('app-xr'), null);
  assert.equal(page.searchParams.get('app-headset-entry'), 'manual');
  assert.equal(page.searchParams.get('app-project'), 'launcher');
  assert.deepEqual(launches(adb), [['-s', adb.quest.cable, 'shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-p', 'com.oculus.browser', '-d', `'${page.href}'`]]);
  assert.deepEqual([...adb.reversed], [49999, Number(page.port)]);
  const document = randomUUID(), competing = randomUUID();
  const opening = await state(fixture);
  assert.equal(opening.phase, 'starting');
  assert.deepEqual(opening.headset, { stage: 'opening', pageLoaded: false, frameReady: false });
  const html = await (await fetch(page)).text();
  assert.match(html, /__APP_XR_INPUTS__=\{"hands":false,"controllers":true,"handRay":false,"controllerModels":"simple","mode":"mr","pointer":\{"rayColor":"#ffffff","rayDot":true,"dotStyle":"dot","dotScale":1,"dotColor":"#7cc4ff"\},"live":true\}/);
  // Intent: Input changes while a Run plays, so a Run stamps the WebXR hand policy even though the saved Input has Hands off.
  assert.match(html, /__APP_HAND_POLICY__="webxr"/);
  assert.match(html, /__APP_CONTROLLER_MAPPING__/);
  assert.equal((await fetch(new URL('/api/headset/frame', f.server.url), { method: 'POST', headers: { origin: 'http://127.0.0.1:65534' },
    body: JSON.stringify({ token: page.searchParams.get('app-immersive-run'), stage: 'loaded', document }) })).status, 404);
  assert.equal((await frame(fixture, page, 'frame', document)).status, 404);
  assert.equal((await frame(fixture, page, 'loaded', document)).status, 204);
  await until(async () => devtools.closed.includes('startup-empty'), 'Play tidies the empty browser window only after load');
  assert.deepEqual(devtools.targets.map(target => target.id), ['keep', 'own']);
  assert.equal((await frame(fixture, page, 'loaded', competing)).status, 404);
  assert.equal((await frame(fixture, page, 'session', competing)).status, 404);
  { const { environmentPage, ...headset } = (await state(fixture)).headset; assert.deepEqual(headset, { stage: 'enter', pageLoaded: true, frameReady: false, environmentSession: 0 }); assert.equal(environmentPage, document, 'the page that sent Loaded is the one named for Environment'); }
  assert.equal((await state(fixture)).phase, 'running');
  assert.equal(panel.runner.captureState().running, false);
  assert.equal((await frame(fixture, page, 'session', document)).status, 204);
  assert.equal(panel.runner.captureState().running, false);
  assert.equal((await frame(fixture, page, 'frame', document)).status, 204);
  assert.equal(panel.runner.captureState().running, true);
  const frameDocument = (await state(fixture)).headset?.frameDocument;
  assert.ok(frameDocument && frameDocument !== document, 'frame identity is opaque');
  // XR2-1347: the growing frame report passed the old 256-byte limit, so every later one was refused.
  assert.equal((await frame(fixture, page, grownFrameReport, document)).status, 204);
  assert.equal((await state(fixture)).headset?.frames?.seq, 10);
  assert.equal((await frame(fixture, page, maxFrameReport, document)).status, 204);
  assert.equal((await state(fixture)).headset?.frames?.seq, 999999999);
  assert.equal((await frame(fixture, page, 'exited', document)).status, 204);
  assert.equal((await state(fixture)).headset?.frameDocument, undefined);
  assert.equal((await frame(fixture, page, 'session', document)).status, 204);
  assert.equal((await frame(fixture, page, 'frame', document)).status, 204);
  assert.equal((await state(fixture)).headset?.frameDocument, frameDocument, 'same-document re-entry does not prove a reload');
  await until(async () => (await state(fixture)).headset?.frameReady === false, 'an expired lease retires frame readiness');
  assert.equal((await state(fixture)).headset?.stage, 'immersive');
  assert.equal((await state(fixture)).phase, 'running');
  assert.equal(panel.runner.captureState().running, false);
  assert.equal((await frame(fixture, page, 'lease', document)).status, 204);
  assert.equal((await frame(fixture, page, 'exited', document)).status, 204);
  assert.equal((await state(fixture)).phase, 'running');
  assert.equal(panel.runner.captureState().running, false);
  devtools.closeGate = tabGate.promise;
  const stopping = stop(fixture);
  await until(async () => (await frame(fixture, page, 'lease', document)).status === 404, 'Stop revokes the active lease');
  assert.equal((await frame(fixture, page, 'left', competing)).status, 404);
  assert.equal((await frame(fixture, page, 'left', document)).status, 204);
  await until(async () => devtools.closed.includes('own'), 'requested the exact target');
  assert.equal((await state(fixture)).phase, 'stopping');
  tabGate.resolve();
  assert.equal((await stopping).json.phase, 'idle');
  assert.deepEqual(devtools.targets, [other]);
  assert.equal(adb.forwarded.size, 0);
  assert.deepEqual([...adb.reversed], [49999]);
  assert.ok(!adb.calls.some(call => call.includes('force-stop')));
  const retired = await fetch(page);
  assert.equal(retired.status, 410);
  assert.match(await retired.text(), /<h1[^>]*>Run ended<\/h1><p[^>]*>Start it again in the development panel\.<\/p>/);
  const lines = (await f.request('GET', '/api/run')).json.log.join('\n');
  assert.match(lines, /drew its first immersive frame/);
  assert.ok(!lines.includes(page.searchParams.get('app-immersive-run')));
  const next = nextLaunch(adb), again = startHeadset(fixture), nextPage = await next;
  assert.notEqual(nextPage.searchParams.get('app-immersive-run'), page.searchParams.get('app-immersive-run'));
  assert.equal((await again).status, 200);
  assert.equal((await frame(fixture, page, 'loaded', randomUUID())).status, 404);
  assert.equal((await stop(fixture)).status, 200);
});

test('Stop before Android returns revokes admission, waits for the owned launch and never force-stops the browser', { timeout: 20_000 }, async t => {
  const fixture = await headsetFixture(t), { adb } = fixture, gate = Promise.withResolvers<void>();
  adb.launchGate = gate.promise;
  const opened = nextLaunch(adb), request = startHeadset(fixture), page = await opened, document = randomUUID();
  try {
    assert.equal((await frame(fixture, page, 'loaded', document)).status, 204);
    assert.equal((await frame(fixture, page, 'session', document)).status, 204);
    const stopping = stop(fixture);
    await until(async () => (await frame(fixture, page, 'frame', document)).status === 404, 'late frame refused during Stop');
    assert.equal((await frame(fixture, page, 'left', document)).status, 204);
    gate.resolve();
    assert.equal((await request).status, 409);
    assert.equal((await stopping).json.phase, 'idle');
    assert.deepEqual([...adb.reversed], []);
    assert.equal(launches(adb).length, 1);
    assert.ok(!adb.calls.some(call => call.includes('force-stop')));
  } finally { gate.resolve(); }
});

test('Wi-Fi Run keeps its selected serial from Play with the cable in through Stop after unplugging', async t => {
  const fixture = await headsetFixture(t), { f, adb } = fixture;
  adb.usbRestartMs = 180;
  const devtools = await standInDevTools(adb); onTeardown(t, () => devtools.close());
  const opened = nextLaunch(adb), request = startHeadset(fixture, 'built', 'wifi'), page = await opened;
  assert.equal((await request).status, 200);
  const wifi = '192.168.1.42:5555';
  assert.ok(adb.quest.cable, 'the cable was still connected during the Wi-Fi launch');
  assert.equal(adb.wifiLink, wifi);
  assert.deepEqual(adb.holdSerials, [wifi]);
  assert.equal((await f.request('GET', '/api/headset/device?connection=wifi')).json.quest.transport, 'wifi');
  devtools.targets = [{ type: 'page', id: 'wifi-run', url: page.href }, { type: 'page', id: 'wifi-startup', url: 'chrome-native://newtab/' }];
  devtools.onClosed = id => { if (id === 'wifi-run') devtools.targets.push({ type: 'page', id: 'wifi-after-stop', url: 'chrome://newtab/' }); };
  adb.quest.cable = null;
  const doc = randomUUID();
  assert.equal((await frame(fixture, page, 'loaded', doc)).status, 204);
  await until(async () => devtools.closed.includes('wifi-startup'), 'Play tidies over Wi-Fi even after the cable goes away');
  assert.equal((await f.request('GET', '/api/headset/device?connection=wifi')).json.quest.transport, 'wifi');
  const stopping = stop(fixture);
  await until(async () => (await frame(fixture, page, 'lease', doc)).status === 404, 'Stop revoked the Wi-Fi page');
  assert.equal((await frame(fixture, page, 'left', doc)).status, 204);
  assert.equal((await stopping).json.phase, 'idle');
  assert.deepEqual(devtools.closed, ['wifi-startup', 'wifi-run', 'wifi-after-stop']);
  assert.equal(adb.forwarded.size, 0);
  assert.equal(adb.reversed.size, 0);
  const owned = adb.calls.filter(call => ['reverse', 'forward'].includes(call[2]!) || call[3] === 'pm' || call[3] === 'am');
  assert.ok(owned.every(call => call[1] === wifi), 'browser detection, reverses, VIEW and the temporary DevTools forward all use Wi-Fi');
  assert.equal(adb.calls.filter(call => call.includes('tcpip')).length, 1);
});

test('a portably admitted Meta launch checks only the chosen transport and gives a distinct missing browser reason', async t => {
  const fixture = await headsetFixture(t), { adb } = fixture;
  adb.metaInstalled = false;
  assert.equal((await device(fixture)).reason, 'Meta Browser is not available on the selected headset');
  const missing = await startHeadset(fixture);
  assert.equal(missing.status, 409);
  assert.match(missing.json.error, /Meta Browser is not available/);
  assert.equal(launches(adb).length, 0);
  assert.equal(adb.reversed.size, 0);
  assert.ok(adb.calls.filter(call => call.includes('pm')).every(call => call[1] === adb.quest.cable && call.at(-1) === 'com.oculus.browser'));
  adb.quest.cable = null;
  const disconnected = await startHeadset(fixture);
  assert.equal(disconnected.status, 409);
  assert.match(disconnected.json.error, /Plug in the Quest/);
});

test('Play retries one unclosed prior tab before opening a new Meta tab', async t => {
  const fixture = await headsetFixture(t), { adb } = fixture;
  const opened = nextLaunch(adb), request = startHeadset(fixture), old = await opened;
  assert.equal((await request).status, 200);
  assert.equal((await stop(fixture)).json.phase, 'idle');
  const devtools = await standInDevTools(adb); onTeardown(t, () => devtools.close());
  devtools.targets = [{ id: 'prior', url: old.href, type: 'page' }, { id: 'other', url: 'https://other.invalid/', type: 'page' }];
  const next = nextLaunch(adb), again = startHeadset(fixture);
  await next;
  assert.deepEqual(devtools.closed, ['prior']);
  assert.deepEqual(devtools.targets.map(x => x.id), ['other']);
  assert.equal((await again).status, 200);
  await stop(fixture);
});

test('lost transport retires the document even before the first frame', { timeout: 20_000 }, async t => {
  const fixture = await headsetFixture(t), { adb } = fixture;
  const opened = nextLaunch(adb), request = startHeadset(fixture), page = await opened, document = randomUUID();
  assert.equal((await request).status, 200);
  assert.equal((await frame(fixture, page, 'loaded', document)).status, 204);
  adb.holder!.kill();
  await until(async () => (await state(fixture)).phase === 'idle', 'transport loss retires Run');
  assert.match((await state(fixture)).warning, /Lost the connection to the headset/);
  assert.equal((await frame(fixture, page, 'lease', document)).status, 404);
  assert.equal((await fetch(page)).status, 410);
  await frame(fixture, page, 'left', document);
  assert.equal((await stop(fixture)).status, 200);
  assert.deepEqual([...adb.reversed], []);
});

test('run failure and panel disposal use the same owned-tab cleanup', { timeout: 20_000 }, async t => {
  const fixture = await headsetFixture(t), { f, adb } = fixture;
  const devtools = await standInDevTools(adb); onTeardown(t, () => devtools.close());
  const open = async (id: string) => {
    const opened = nextLaunch(adb), request = startHeadset(fixture), page = await opened, doc = randomUUID();
    assert.equal((await request).status, 200);
    devtools.targets.push({ type: 'page', id, url: page.href });
    assert.equal((await frame(fixture, page, 'loaded', doc)).status, 204);
    return { page, doc };
  };
  const failed = await open('failed');
  assert.equal((await frame(fixture, failed.page, 'rejected', failed.doc)).status, 204);
  await until(async () => (await state(fixture)).phase === 'idle', 'cleanup after rejection');
  assert.match((await state(fixture)).warning, /refused to start/);
  assert.deepEqual(devtools.closed, ['failed']);
  await open('shutdown');
  await f.server.close();
  assert.deepEqual(devtools.closed, ['failed', 'shutdown']);
  assert.equal(adb.forwarded.size, 0);
  assert.equal(adb.reversed.size, 0);
});

test('old Headset launch preferences in the manifest, working settings and presets load but never select a lane', async t => {
  const { f, client } = await headsetFixture(t);
  const project = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...project.manifest, headset: { browser: 'old-browser', runtime: 'old-runtime', hands: false } },
    mtimeMs: project.manifestMtimeMs, revision: project.manifestRevision })).status, 200);
  assert.deepEqual((await f.get()).errors, []);
  const preset = await client.addPreset('launcher', 'headset', 'Older preset', { general: { handRay: true } });
  const config = path.join(f.workspace, 'config'), presets = path.join(config, 'run/portable-presets.json');
  const [app] = await readdir(path.join(config, 'projects'));
  const working = path.join(config, 'projects', app!, 'portable-run-working.json');
  const libraryBytes = JSON.parse(await readFile(presets, 'utf8')), workingBytes = JSON.parse(await readFile(working, 'utf8'));
  libraryBytes.lists.headset[0].values.general.browser = 'old-browser';
  workingBytes.entries.headset.values.runtime = 'old-runtime';
  workingBytes.entries.headset.values.general.browser = 'old-browser';
  const saved = [JSON.stringify(libraryBytes), JSON.stringify(workingBytes)];
  await writeFile(presets, saved[0]!); await writeFile(working, saved[1]!);
  const old = await client.view('launcher');
  assert.deepEqual(old.values.general, { inputs: ['controller'], handRay: false, controllerModels: 'simple' });
  assert.ok(old.presets.some((entry: { id: string }) => entry.id === preset));
  assert.deepEqual([await readFile(presets, 'utf8'), await readFile(working, 'utf8')], saved, 'loading old choices does not rewrite files');
  assert.equal((await f.request('PUT', '/api/projects/launcher/portable-run', { action: 'apply', platform: 'headset', revision: old.workingRevision,
    libraryRevision: old.libraryRevision, presetId: preset })).status, 200);
  assert.deepEqual((await client.view('launcher')).values.general, { handRay: true });
});

test('manual startup has load/frame deadlines but no deadline for Enter, and reload fences old documents', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const states: string[] = [], problems: string[] = [], doc = randomUUID(), next = randomUUID();
  const startup = new ManualHeadsetStartup('http://127.0.0.1:15620/', s => states.push(s.stage), s => problems.push(s), 40);
  onTeardown(t, () => startup.revoke());
  const report = (stage: string, document = doc, previous?: string) => startup.receive(startup.address.origin, { token: startup.token, stage, document, previous });
  startup.browserLaunchAccepted('Meta Browser');
  assert.equal(report('boot'), 204);
  assert.equal(report('loaded'), 204);
  t.mock.timers.tick(80);
  assert.deepEqual(problems, []);
  assert.equal(states.at(-1), 'enter');
  assert.equal(report('loaded', next, doc), 409);
  assert.equal(report('left'), 204);
  assert.equal(report('loaded', next, doc), 204);
  assert.equal(report('session'), 404);
  assert.equal(report('session', next), 204);
  t.mock.timers.tick(80);
  assert.match(problems[0]!, /entered XR but the app did not draw a frame/);
});

// The accepted deadline is not extended by a late boot report. The message reflects what the page actually reported.
test('Headset Run times out a silent browser or an incomplete page and cancels the deadline on Stop', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const attempt = () => {
    const problems: string[] = [];
    const startup = new ManualHeadsetStartup('http://127.0.0.1:15620/', () => {}, message => problems.push(message), 40);
    onTeardown(t, () => startup.revoke());
    startup.browserLaunchAccepted('Meta Browser');
    const boot = () => startup.receive(startup.address.origin, { token: startup.token, stage: 'boot' });
    return { startup, problems, boot };
  };
  const silent = attempt(), incomplete = attempt(), stopped = attempt();
  t.mock.timers.tick(39);
  assert.deepEqual(silent.problems, []);
  assert.equal(incomplete.boot(), 204);
  stopped.startup.revoke();
  assert.equal(stopped.boot(), 404);
  t.mock.timers.tick(1);
  assert.deepEqual(silent.problems, ['The headset accepted the launch, but Meta Browser did not report loading the app.']);
  assert.deepEqual(incomplete.problems, ['The headset browser started loading the app, but the app did not finish starting.']);
  assert.deepEqual(stopped.problems, []);
});

// A saved MR that runs in VR is the page's report for this run: it shows while that run lasts and no earlier run can change it.
test('the MR to VR fallback notice follows the run: set by its page, cleared by MR, never changed by an old run', () => {
  const seen: Array<boolean | undefined> = [], first = randomUUID(), later = randomUUID();
  const old = new ManualHeadsetStartup('http://127.0.0.1:15620/', () => {}, () => {});
  const current = new ManualHeadsetStartup('http://127.0.0.1:15620/', s => seen.push(s.mrFallback), () => {});
  const send = (run: ManualHeadsetStartup, stage: string, document = first) => run.receive(run.address.origin, { token: run.token, stage, document });
  assert.equal(send(current, 'mr-fallback'), 404, 'no page owns the run yet');
  assert.equal(send(current, 'loaded'), 204);
  assert.equal(seen.at(-1), undefined);
  assert.equal(send(current, 'mr-fallback'), 204);
  assert.equal(seen.at(-1), true);
  // A report from the earlier run carries that run's token: this run neither accepts nor changes for it.
  assert.equal(send(old, 'loaded'), 204);
  assert.equal(current.receive(current.address.origin, { token: old.token, stage: 'mr-active', document: first }), 404);
  assert.equal(seen.at(-1), true);
  assert.equal(send(current, 'mr-fallback', later), 404, 'nor does another document of this run');
  assert.equal(send(current, 'mr-active'), 204);
  assert.equal(seen.at(-1), undefined, 'MR working clears it');
  assert.equal(send(current, 'mr-fallback'), 204);
  current.revoke();
  assert.equal(send(current, 'mr-active'), 404, 'a stopped run takes no report');
  old.revoke();
});

// Asked for (XR2-1271): where the headset browser will not put a lapsed page back into immersive mode without a person, the run says so.
test('a refused re-entry is shown while the page is out of immersive mode and cleared by its next session', () => {
  const seen: Array<boolean | undefined> = [], doc = randomUUID();
  const run = new ManualHeadsetStartup('http://127.0.0.1:15620/', s => seen.push(s.enterBlocked), () => {});
  const send = (stage: string) => run.receive(run.address.origin, { token: run.token, stage, document: doc });
  assert.equal(send('loaded'), 204);
  assert.equal(send('session'), 204);
  assert.equal(send('frame'), 204);
  assert.equal(send('reenter-blocked'), 204, 'a report from inside a session is stale, not refused');
  assert.equal(seen.at(-1), undefined);
  assert.equal(send('exited'), 204);
  assert.equal(send('reenter-blocked'), 204);
  assert.equal(seen.at(-1), true);
  assert.equal(send('session'), 204);
  assert.equal(seen.at(-1), undefined, 'the person pressed Enter and the session began');
  run.revoke();
});

// XR2-763 part c-hands-and-controllers: the inputs check reads what the session saw from the page's own report of this run.
test('the input summary follows the run: only inside a session, from its page, cleared when the session ends', () => {
  const seen: Array<unknown> = [], doc = randomUUID();
  const run = new ManualHeadsetStartup('http://127.0.0.1:15620/', s => seen.push(s.inputs), () => {});
  const send = (stage: string, token: unknown = run.token) => run.receive(run.address.origin, { token, stage, document: doc });
  assert.equal(send('loaded'), 204);
  assert.equal(send('inputs:1:0:0'), 204, 'before a session it is ignored, never refused');
  assert.equal(seen.at(-1), undefined);
  assert.equal(send('session'), 204);
  assert.equal(send('inputs:1:0:0'), 204);
  assert.deepEqual(seen.at(-1), { hands: 1, controllers: 0, tracked: 0 });
  assert.equal(send('inputs:0:1:1'), 204);
  assert.deepEqual(seen.at(-1), { hands: 0, controllers: 1, tracked: 1 });
  assert.equal(send('inputs:0:1:1', randomUUID()), 404, 'another run cannot change it');
  assert.equal(send('inputs:x:1:1'), 404, 'a malformed summary is not one');
  assert.equal(send('exited'), 204);
  assert.equal(seen.at(-1), undefined, 'the session ending clears it');
  run.revoke();
});

// The ask: the live Pointer and Input test logs how far the page drew the dot from its ray's tip, the field after the
// dot's distance from the aim in the page's controller diagnostic.
test('the controller diagnostic reaches the run with the drawn dot-to-tip gap', () => {
  const seen: Array<[string | undefined, string | undefined]> = [], doc = randomUUID();
  const run = new ManualHeadsetStartup('http://127.0.0.1:15621/', s => seen.push([s.diagnostic, s.livePointer]), () => {});
  try {
    const send = (stage: string) => run.receive(run.address.origin, { token: run.token, stage, document: doc });
    for (const stage of ['loaded', 'session', 'frame']) assert.equal(send(stage), 204);
    const original = 'diagnostic:9:xxaa:realistic:loaded:1:0:475';
    assert.equal(send(original), 204);
    assert.deepEqual(seen.at(-1), [original, undefined]);
    const live = '2,0,0,2,0,1,0,1,0,1,-1,ffffff,7cc4ff,dot,100,0,2,1';
    const diagnostic = 'diagnostic:10:aaxx:realistic:none:1:0:1';
    assert.equal(send(`${diagnostic}:p${live}`), 204);
    assert.deepEqual(seen.at(-1), [diagnostic, live]);
  } finally { run.revoke(); }
});

const toolsStep = { id: 'platform-tools', label: 'Android platform-tools (adb)', installable: true, termsUrl: 'https://developer.android.com/studio/terms', detail: 'Runs apps on a Quest over USB or Wi-Fi without publishing' };
function withoutAdb({ panel, packager }: Fixture) {
  const working = panel.headsetAdb, tools = { installed: false, accepted: [] as boolean[] };
  Object.assign(packager, {
    setupStatus: async () => ({ state: 'setup-required', steps: [{ ...toolsStep, state: tools.installed ? 'ready' : 'missing' }] }),
    setup: async ({ step, acceptTerms }: { step?: string; acceptTerms: boolean }) => {
      assert.equal(step, 'platform-tools'); tools.accepted.push(acceptTerms); tools.installed = true;
    },
  });
  panel.headsetAdb = async () => tools.installed ? working() : new HeadsetLink({ run: null, wifi: { read: async () => null, write: async () => {} } });
  return tools;
}

test('Headset still offers the PC platform-tools setup and requires its license', async t => {
  const fixture = await headsetFixture(t), { f, panel } = fixture, tools = withoutAdb(fixture);
  const status = await device(fixture);
  assert.deepEqual(status.setup, { label: toolsStep.label, detail: toolsStep.detail, termsUrl: toolsStep.termsUrl });
  assert.equal(status.reason, HEADSET_ANDROID_TOOLS);
  assert.equal((await f.request('POST', '/api/headset/tools', {})).status, 409);
  const started = await f.request('POST', '/api/headset/tools', { acceptTerms: true });
  assert.equal(started.status, 202);
  assert.equal((await panel.jobs.wait(panel.jobs.get(started.json.id))).state, 'done');
  assert.deepEqual(tools.accepted, [true]);
  assert.deepEqual(await device(fixture), readyQuest);
  assert.equal((await f.request('POST', '/api/headset/tools', { acceptTerms: true })).status, 409);
});

test('real Vite CSS HMR keeps the current XR document; a full reload stays in the same Meta tab and re-arms Enter',
  { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 50_000 }, async t => {
    const fixture = await headsetFixture(t), { f, panel, adb } = fixture, stamp = path.join(f.local, 'preview-head.txt');
    const devtools = await standInDevTools(adb); onTeardown(t, () => devtools.close());
    const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/sample.css"></head><body><header>Sample app</header><main>XR sample</main><section><p>This panel belongs to the sample app.</p></section><dialog id="app-dialog">App-owned dialog</dialog><script type="module" src="/entry.js"></script></body></html>';
    const css = (color: string) => `body { margin: 0; background: #e9f0f7; color: #17283e; font: 16px system-ui; } header, section, main { padding: 1.5rem; } header { background: #1466b8; color: white; } main { color: ${color}; font-weight: bold; } dialog { padding: 2rem; } body.dark { background: #142738; color: white; } body.dark main { color: #a4d5fb; }`;
    await writeFile(path.join(f.local, 'index.html'), html);
    await writeFile(path.join(f.local, 'sample.css'), css('red'));
    await writeFile(path.join(f.local, 'entry.js'), `import { immersivePreview } from '@immersive-preview';
      const p = immersivePreview(), b = document.createElement('button'); b.textContent = 'Enter'; b.hidden = true;
      let frames = 0; window.__active = false; document.body.append(b);
      p.start(() => b.hidden = !p.usable() || window.__active, async () => { window.__active = false; });
      b.onclick = () => { if (!p.usable()) return; window.__active = true; b.hidden = true; p.report('session'); requestAnimationFrame(() => { frames++; p.frame(); }); };`);
    panel.ensureDevInstalled = async () => {};
    panel.runner.startDev = async (request: { devHead: string }) => {
      await writeFile(stamp, request.devHead);
      const previewEntry = fileURLToPath(import.meta.resolve('@app/runtime/testing/immersive-preview'));
      const vite = await viteServer({ root: f.local, configFile: false, logLevel: 'error', plugins: [devHead(stamp)],
        resolve: { alias: { '@immersive-preview': previewEntry } }, server: { host: '127.0.0.1', port: 0, fs: { allow: [f.local, path.dirname(previewEntry)] } } });
      onTeardown(t, () => vite.close());
      await vite.listen();
      panel.runner.dev = adb.hold('dev'); panel.runner.devTracker.track(panel.runner.dev);
      return vite.resolvedUrls!.local[0];
    };
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const opened = nextLaunch(adb), request = startHeadset(fixture, 'dev', 'wifi'), address = await opened;
      assert.equal((await request).status, 200);
      assert.equal(launches(adb)[0]?.[1], '192.168.1.42:5555');
      assert.deepEqual([...adb.reversed], [Number(new URL(f.server.url).port), Number(address.port)]);
      devtools.targets = [{ type: 'page', id: 'dev-run', url: address.href }, { type: 'page', id: 'dev-startup', url: 'chrome-native://newtab' }];
      adb.quest.cable = null;
      const enter = 'document.querySelector("button:not([hidden])")';
      await navigate(address.href, `!!${enter}`);
      assert.equal(await evaluate('getComputedStyle(document.documentElement).visibility'), 'visible');
      assert.equal(await evaluate('document.querySelectorAll("button").length'), 1);
      assert.equal(await evaluate(`${enter}.textContent`), 'Enter');
      await until(async () => devtools.closed.includes('dev-startup') && adb.forwarded.size === 0, 'Dev Play tidies and retires its forward');
      assert.deepEqual(devtools.targets.map(target => target.id), ['dev-run']);
      await proof(send, 'dev-enter');
      const owner = await evaluate(`sessionStorage.getItem('app.headset.owner').split(':')[1]`);
      await evaluate(`window.immersion = 'same document'; ${enter}.click()`);
      await until(async () => (await state(fixture)).headset?.frameReady, 'first Vite XR frame');
      const firstDocument = (await state(fixture)).headset?.frameDocument;
      assert.ok(firstDocument);
      await writeFile(path.join(f.local, 'sample.css'), css('blue'));
      await until(() => evaluate(`getComputedStyle(document.querySelector('main')).color === 'rgb(0, 0, 255)'`), 'real HMR CSS change');
      assert.equal(await evaluate('window.immersion'), 'same document');
      assert.equal(await evaluate('window.__active'), true);
      await writeFile(path.join(f.local, 'index.html'), html.replace('XR sample', 'XR updated'));
      await until(() => evaluate(`document.querySelector('main')?.textContent === 'XR updated' && !!${enter}`), 'the same tab reloads and shows Enter');
      assert.equal(await evaluate('location.href'), address.href);
      assert.equal(launches(adb).length, 1);
      assert.equal((await frame(fixture, address, 'frame', owner)).status, 404);
      const reloaded = await state(fixture);
      assert.equal(reloaded.phase, 'running');
      { const { environmentPage, ...headset } = reloaded.headset; assert.deepEqual(headset, { stage: 'enter', pageLoaded: true, frameReady: false, environmentSession: 0 }); assert.equal(environmentPage, await evaluate(`sessionStorage.getItem('app.headset.owner').split(':')[1]`), 'the reloaded page is named for its own browser owner'); }
      await evaluate(`${enter}.click()`);
      await until(async () => (await state(fixture)).headset?.frameReady, 'first XR frame after reload');
      const nextDocument = (await state(fixture)).headset?.frameDocument;
      assert.ok(nextDocument && nextDocument !== firstDocument, 'a new admitted document owns the frame after reload');
      await evaluate(`(() => {const a=document.querySelector('#app-dialog'); a.style.marginTop='60px'; a.showModal(); window.endedSince=Date.now();})()`);
      adb.devtoolsPort = null; // Existing fallback: a selected browser socket unavailable during Stop.
      assert.equal((await stop(fixture)).json.phase, 'idle');
      assert.equal(await evaluate('window.__active'), false);
      assert.equal(await evaluate(`!!${enter}`), false);
      const fallback = `document.querySelector('[data-app-headset-ended]')`;
      // Stop now also waits for the Dev server to be confirmed gone, so it may outlast the page's grace: the flash is only early if it shows before that grace has passed since Stop began.
      const [shown, sinceEnded] = await evaluate(`[!!${fallback}, Date.now() - endedSince]`) as [boolean, number];
      assert.ok(!shown || sinceEnded >= 3800, 'no flash while the browser is being asked to close the page');
      await until(() => evaluate(`!!${fallback}`), 'the page that could not be closed gets the fallback');
      const dialog = `${fallback}.shadowRoot.querySelector('dialog')`;
      assert.deepEqual(await evaluate(`[${dialog}.matches(':modal'), ${dialog}.querySelector('h1').textContent, ${dialog}.querySelector('p').textContent, document.body.inert, Date.now()-endedSince >= 3800]`), [true, 'Run ended', 'Start it again in the development panel.', true, true]);
      assert.ok(await evaluate(`document.querySelector('#app-dialog').open && document.activeElement === ${fallback}`), 'the prior app-owned dialog is behind the fallback');
      await proof(send, 'ended-dialog');
      await evaluate(`document.querySelector('#app-dialog').close()`);
      await proof(send, 'ended-light');
      await evaluate(`document.body.classList.add('dark')`);
      await proof(send, 'ended-dark');
      await send('Input.dispatchKeyEvent', { type:'keyDown', key:'Escape', code:'Escape', windowsVirtualKeyCode:27 });
      assert.equal(await evaluate(`${dialog}.matches(':modal')`), true, 'the retired page cannot be made interactive by dismissing the card');
      await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: false });
      assert.ok(await evaluate(`(()=>{const b=${dialog}.querySelector('main').getBoundingClientRect();return b.left>=16 && b.right<=innerWidth-16 && b.width>200;})()`));
      await proof(send, 'ended-narrow');
      assert.equal(adb.activity?.href, address.href);
      assert.deepEqual([...adb.reversed], []);
    });
  });

test('the panel shows no headset install or browser choice, and can Stop while waiting for Enter',
  { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30_000 }, async t => {
    const fixture = await headsetFixture(t), { f, adb } = fixture;
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected', 'launcher'); localStorage.setItem('panel.dev.launcher','0');` });
      const dock = `document.querySelector('#run-dock button')`;
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-headset-status][data-connected]') && !${dock}?.disabled`);
      assert.equal(await evaluate(`!!document.querySelector('[data-headset-problem], [data-headset-install], [aria-label="Browser"]')`), false);
      const label = `document.querySelector('#run-dock .ds-run-status-text')`;
      const dot = `document.querySelector('#projects .proj[data-id="launcher"] .run-dot')`;
      const width = await evaluate(`document.querySelector('#run-dock').getBoundingClientRect().width`);
      const cardHeight = `document.querySelector('.project-hero').getBoundingClientRect().height`;
      const idleHeight = await evaluate(cardHeight);
      const opened = nextLaunch(adb);
      await evaluate(`${dock}.click()`);
      const page = await opened, doc = randomUUID();
      await until(() => evaluate(`${label}.textContent === 'Launching' && ${dot}?.classList.contains('launching')`), 'a Run without a page report is Launching');
      assert.deepEqual(await evaluate(`[${cardHeight}, document.querySelector('#run-dock').getBoundingClientRect().width]`), [idleHeight, width]);
      assert.equal(await evaluate(`${label}.scrollWidth === ${label}.clientWidth`), true, 'Launching fits without resizing the status control');
      await proof(send, 'panel-launching');
      assert.equal((await frame(fixture, page, 'loaded', doc)).status, 204);
      await until(() => evaluate(`${label}.textContent === 'Running' && !${dock}.disabled`), 'Running with Stop enabled');
      assert.deepEqual(await evaluate(`[${label}.textContent, ${dot}.classList.contains('running'), document.querySelector('.ds-run-pause').disabled, document.querySelector('#run-dock').getBoundingClientRect().width]`), ['Running', true, true, width]);
      await proof(send, 'panel-running');
      assert.equal((await frame(fixture, page, 'session', doc)).status, 204);
      assert.equal(await evaluate(`${label}.textContent`), 'Running');
      assert.equal((await state(fixture)).headset.frameReady, false);
      assert.equal((await frame(fixture, page, 'frame', doc)).status, 204);
      await proof(send, 'panel-immersive');
      assert.equal((await frame(fixture, page, 'exited', doc)).status, 204);
      assert.equal(await evaluate(`${label}.textContent`), 'Running', 'leaving XR keeps the same Running caption');
      await evaluate(`${dock}.click()`);
      await until(async () => (await frame(fixture, page, 'lease', doc)).status === 404, 'Stop revoked the tab before the first frame');
      await frame(fixture, page, 'left', doc);
      await until(async () => (await state(fixture)).phase === 'idle', 'Run stopped');
      await until(() => evaluate(`${label}.textContent === 'Stopped'`), 'Stop restores the Stopped caption');
    });
  });

// Asked for: "if we technically cand make i can switch it at runtime then disable the dropdown if we can then make it switches because currently it is not".
// Play locks the saved settings before the run reports its platform, for as long as the start takes (held here by 0.8 s);
// once the headset draws, Output must take a choice.
test('Output switches the app a Play click started, without reloading the panel page', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30_000 }, async t => {
  const fixture = await headsetFixture(t), { f, adb } = fixture;
  const modeRequest = async () => (await f.request('GET', '/api/projects/launcher/runtime-settings')).json?.headset;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected', 'launcher'); localStorage.setItem('panel.dev.launcher','0');
      const post = window.fetch; window.fetch = async (...args) => { if (String(args[0]).endsWith('/headset-run')) await new Promise(r => setTimeout(r, 800)); return post(...args); };` });
    const dock = `document.querySelector('#run-dock button')`;
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-headset-status][data-connected]') && !${dock}?.disabled`);
    await evaluate(`document.querySelector('[data-tab="general"]')?.click()`);
    const field = `document.querySelector('[name="headsetMode"]')`, button = `${field}?.closest('.dropdown')?.querySelector('.dropdown-btn')`;
    const opened = nextLaunch(adb);
    await evaluate(`${dock}.click()`);
    const page = await opened, doc = randomUUID();
    const reason = `[document.querySelector('[name="headsetMode"]')?.closest('.dropdown')?.getAttribute('data-ds-tooltip-title') ?? null, document.querySelector('[name="headsetMode"]')?.closest('.dropdown')?.getAttribute('data-tooltip') ?? null]`;
    await until(() => evaluate(`${button}?.disabled === true`), 'Output is disabled while the app starts');
    assert.deepEqual(await evaluate(reason), ['Output can be changed once the app is running on the headset.', null], 'a start is not a reason to stop the app');
    for (const stage of ['loaded', 'session', 'frame', 'mode-available']) assert.equal((await frame(fixture, page, stage, doc)).status, 204);
    // The page renews its lease as the running one does: a lease left to lapse retires frame readiness 5 s after loading.
    const lease = setInterval(() => void frame(fixture, page, 'lease', doc).catch(() => {}), 1_000);
    t.after(() => clearInterval(lease));
    // The headset answers the panel's own reading of its current Output, as the running page does.
    let probe = '';
    await until(async () => (probe = (await modeRequest())?.modeProbe?.requestId ?? '') !== '', 'the panel reads the headset\'s Output');
    assert.equal((await frame(fixture, page, `mode:mr:${probe}`, doc)).status, 204);
    await until(() => evaluate(`${button}?.disabled === false`), 'Output can be chosen once the headset draws');
    assert.equal(await evaluate(`${field}.disabled`), false, 'the value field is no longer locked as a saved setting');
    await evaluate(`${button}.click()`);
    await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(option => option.textContent.trim().startsWith('VR')).click()`);
    await until(async () => (await modeRequest())?.mode?.mode === 'vr', 'the choice of VR reaches the running app');
    // Asked for: "While the Quest is asleep, disable Output ... and enable it by itself on waking; a choice sent just before it slept still applies on waking."
    adb.power = 'asleep';
    await until(async () => (await evaluate(reason) as string[])[0] === 'Headset is asleep.', 'Output says the headset is asleep', 400);
    assert.equal(await evaluate(`${button}?.disabled`), true);
    assert.deepEqual(await evaluate(reason), ['Headset is asleep.', null]);
    adb.power = 'awake';
    // The choice made just before sleeping is still the run's target: the page applies it once it is awake.
    const sent = (await modeRequest()).mode;
    assert.equal(sent.mode, 'vr');
    assert.equal((await frame(fixture, page, `mode:vr:${sent.requestId}`, doc)).status, 204);
    await until(() => evaluate(`${button}?.disabled === false && ${field}.value === 'vr'`), 'Output enables itself on waking with the choice applied', 400);
    assert.equal((await frame(fixture, page, 'exited', doc)).status, 204);
    await until(() => evaluate(`${button}?.disabled === true`), 'Output is disabled once the app leaves immersive mode');
    assert.match(String((await evaluate(reason) as string[])[0]), /not in immersive mode/);
    // Asked for: when the browser will not put the page back without a person, the panel says what to do instead of a plain Running.
    assert.equal((await frame(fixture, page, 'reenter-blocked', doc)).status, 204);
    await until(async () => (await evaluate(reason) as string[])[0] === 'Press Enter in the headset.', 'Output says Enter must be pressed', 400);
    await until(() => evaluate(`[...document.querySelectorAll('.ds-run-status')].some(status => status.textContent.trim() === 'Enter in headset')`), 'the run status asks for Enter');
    const stopping = stop(fixture);
    await frame(fixture, page, 'left', doc);
    await stopping;
  });
});

// Wake on Play (XR2-763 part g-wake-on-play): Meta's browser crashed on open when the Quest slept, so Play wakes it first.
// "Opened" means the app's page was admitted, which these tests send as the page's own `loaded` report.
const PROX_CLOSE = 'com.oculus.vrpowermanager.prox_close', PROX_AUTOMATIC = 'com.oculus.vrpowermanager.automation_disable';
const deviceOf = (serial: string) => createHash('sha256').update(serial).digest('hex').slice(0, 24);
const DEVICE = deviceOf('QUESTSERIAL0001');
const wakeMarker = (device = DEVICE) => path.join(dataDir(), `headset-wake-${device}.json`);
const markerText = (device = DEVICE) => readFile(wakeMarker(device), 'utf8').catch(() => null);
// Only a missing file counts as cleared: recovery treats any existing record, empty or unreadable included, as pending.
const markerAbsent = () => stat(wakeMarker(DEVICE)).then(() => false, (error: NodeJS.ErrnoException) => error.code === 'ENOENT');
const dumpsys = (adb: StandInAdb) => adb.calls.findIndex(call => call.includes('dumpsys'));
async function sleepingQuest(t: test.TestContext, power: StandInAdb['power'] = 'asleep') {
  // Records are kept in the shared data folder, so each test starts without another test's.
  assert.ok(path.resolve(dataDir()).startsWith(APP_DATA), 'the test data folder is the isolated one');
  for (const name of await readdir(dataDir()).catch(() => [] as string[])) if (name.startsWith('headset-wake-')) await rm(path.join(dataDir(), name), { force: true });
  const fixture = await headsetFixture(t);
  fixture.panel.headsetWakePollMs = 15;
  fixture.adb.power = power;
  // The headset stays in standby, which is not awake, until a test says it was put on.
  fixture.adb.wakeReadings = ['standby'];
  return fixture;
}

test('Play on a sleeping Quest sends the put-on, opens nothing during standby, opens once, and hands the sensor back when the page loads', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb } = fixture;
  const starting = startHeadset(fixture);
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'Play wakes the headset');
  await sleep(300);
  assert.equal(launches(adb).length, 0, 'standby is not awake');
  const marker = await markerText();
  assert.ok(marker, 'the taken sensor is recorded while it is ours');
  assert.ok(!marker.includes(adb.quest.cable!) && !marker.includes(adb.hardwareSerial), 'the record holds no serial');
  assert.equal((await state(fixture)).phase, 'starting', 'Run keeps its ordinary starting status; no wake message');
  const opened = nextLaunch(adb);
  adb.wakeReadings = ['awake'];
  const page = await opened;
  assert.equal((await starting).status, 200);
  assert.equal(launches(adb).length, 1);
  assert.deepEqual(adb.proximity, [PROX_CLOSE], 'Android accepting the launch is not the app opening');
  assert.equal((await frame(fixture, page, 'loaded', randomUUID())).status, 204);
  await until(async () => adb.proximity.includes(PROX_AUTOMATIC), 'the page loading hands the sensor back');
  await until(markerAbsent, 'the record is cleared with the hand-back');
  assert.equal(launches(adb).length, 1);
  await stop(fixture);
});

test('an awake or unreadable Quest starts with no broadcast, no hand-back, and its power read before the panel maps a port', { timeout: 20_000 }, async t => {
  for (const power of ['awake', 'unreadable'] as const) {
    const fixture = await sleepingQuest(t, power), { adb } = fixture;
    adb.wakeReadings = [];
    assert.equal((await startHeadset(fixture)).status, 200, power);
    assert.equal(launches(adb).length, 1, power);
    assert.deepEqual(adb.proximity, [], power);
    assert.ok(dumpsys(adb) >= 0 && dumpsys(adb) < adb.calls.findIndex(call => call[2] === 'reverse'), `${power}: the read overlaps the PC-side preparation`);
    await stop(fixture);
  }
});

test('Stop while waiting opens nothing and hands the sensor back', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb } = fixture;
  const starting = startHeadset(fixture);
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'Play wakes the headset');
  assert.equal((await stop(fixture)).status, 200);
  assert.equal((await starting).status, 409);
  adb.wakeReadings = ['awake'];
  await sleep(120);
  assert.equal(launches(adb).length, 0, 'nothing opens after Stop');
  assert.deepEqual(adb.proximity, [PROX_CLOSE, PROX_AUTOMATIC]);
  assert.equal(await markerText(), null);
});

test('closing the panel while it holds the sensor hands it back even when the preview folder cannot be removed', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb, panel, f } = fixture;
  const previewRoot = path.join(dataDir(), 'headset-development-runtime', 'controller-preview', 'pv-held');
  (panel as unknown as { previewModels: Promise<string> }).previewModels = Promise.resolve(path.join(previewRoot, 'xr-controllers'));
  const realRm = fs.rm;
  t.mock.method(fs, 'rm', (target: string, ...rest: unknown[]) => target === previewRoot
    ? Promise.reject(new Error('preview folder is in use'))
    : (realRm as (...args: unknown[]) => Promise<void>)(target, ...rest));
  const starting = startHeadset(fixture);
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'Play wakes the headset');
  await f.server.close();
  await starting.catch(() => {});
  assert.deepEqual(adb.proximity, [PROX_CLOSE, PROX_AUTOMATIC], 'the sensor is handed back before and despite the failed folder removal');
  assert.equal(launches(adb).length, 0, 'nothing opens');
});
test('losing the connection while waiting ends the run without opening and tries the hand-back', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb } = fixture;
  const starting = startHeadset(fixture);
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'Play wakes the headset');
  adb.holder!.kill();
  await until(async () => (await state(fixture)).phase === 'idle', 'transport loss ends the run');
  assert.equal((await starting).status, 409);
  assert.equal(launches(adb).length, 0);
  assert.equal(adb.proximity.at(-1), PROX_AUTOMATIC);
  await stop(fixture);
});

test('a launch Android refuses fails the run and hands the sensor back', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb } = fixture;
  adb.rejectLaunch = true;
  const starting = startHeadset(fixture);
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'Play wakes the headset');
  adb.wakeReadings = ['awake'];
  assert.equal((await starting).status, 409);
  await until(async () => adb.proximity.at(-1) === PROX_AUTOMATIC, 'a failed start hands the sensor back');
  await until(markerAbsent, 'the record is cleared with the hand-back');
  await stop(fixture);
});

test('a hand-back the Quest could not receive is sent at the next connect to that same Quest only, and Play then starts once', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb } = fixture;
  const starting = startHeadset(fixture);
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'Play wakes the headset');
  adb.refuseProximity = true;
  await stop(fixture); await starting;
  await until(async () => adb.calls.some(call => call.includes(PROX_AUTOMATIC)), 'the refused hand-back was attempted');
  assert.ok(await markerText(), 'the failed hand-back stays recorded');
  adb.refuseProximity = false; adb.power = 'awake'; adb.wakeReadings = [];
  adb.hardwareSerial = 'ANOTHERQUEST0002';
  assert.equal((await startHeadset(fixture)).status, 200);
  assert.deepEqual(adb.proximity, [PROX_CLOSE], 'a different Quest is not handed back to');
  assert.ok(await markerText(), 'the first Quest keeps its pending record');
  await stop(fixture);
  adb.hardwareSerial = 'QUESTSERIAL0001';
  assert.equal((await startHeadset(fixture)).status, 200);
  assert.deepEqual(adb.proximity, [PROX_CLOSE, PROX_AUTOMATIC]);
  assert.equal(await markerText(), null);
  assert.equal(launches(adb).length, 2);
  await stop(fixture);
});

test('a panel start hands back a sensor an earlier panel left taken to that same Quest only, never one a live panel still holds', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t, 'awake'), { adb, panel } = fixture;
  adb.wakeReadings = [];
  await mkdir(dataDir(), { recursive: true });
  await writeFile(wakeMarker(DEVICE), JSON.stringify({ device: DEVICE, owner: 1 }) + '\n');
  const other = await holdLock(path.join(dataDir(), `headset-wake-${DEVICE}.lock`));
  await panel.restoreHeadsetProximityAtStart();
  assert.deepEqual(adb.proximity, [], 'another live panel owns this Quest through the shared lock');
  assert.ok(await markerText(), 'its record stays');
  await other();
  const stranger = deviceOf('ANOTHERQUEST0002');
  await rm(wakeMarker(DEVICE), { force: true });
  await writeFile(wakeMarker(stranger), JSON.stringify({ device: stranger, owner: 1 }) + '\n');
  await panel.restoreHeadsetProximityAtStart();
  assert.deepEqual(adb.proximity, [], 'a record for another Quest is never handed to this one');
  assert.ok(await markerText(stranger));
  await writeFile(wakeMarker(DEVICE), JSON.stringify({ device: DEVICE, owner: 1 }) + '\n');
  await panel.restoreHeadsetProximityAtStart();
  assert.deepEqual(adb.proximity, [PROX_AUTOMATIC]);
  assert.equal(await markerText(DEVICE), null);
  assert.ok(await markerText(stranger), 'the other Quest keeps its record');
});

test('a marker that cannot be saved sends no put-on and Play still starts when the headset is awake', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb, panel } = fixture;
  await mkdir(dataDir(), { recursive: true });
  await writeFile(path.join(dataDir(), 'blocker'), '');
  panel.headsetWakeFile = () => path.join(dataDir(), 'blocker', 'held.json');
  const starting = startHeadset(fixture);
  await sleep(300);
  assert.deepEqual(adb.proximity, [], 'no broadcast without a saved record');
  adb.power = 'awake'; adb.wakeReadings = [];
  assert.equal((await starting).status, 200);
  assert.equal(launches(adb).length, 1);
  await stop(fixture);
});

test('XR Build Dev waits past its startup windows for a sleeping Quest, and a later Dev reload opens again without waking it', { timeout: 40_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb, panel, f } = fixture;
  panel.headsetWakePollMs = 100;
  await withRuntime(fixture);
  panel.ensureDevInstalled = async () => {};
  const stamp = path.join(f.local, 'runtime-wake-head.txt');
  await writeFile(stamp, '');
  const dev = await viteServer({ root: f.local, configFile: false, logLevel: 'error', plugins: [devHead(stamp)], server: { host: '127.0.0.1', port: 0 } });
  onTeardown(t, () => dev.close());
  await dev.listen();
  panel.runner.startDev = async (options: { devHead: string }) => {
    await writeFile(stamp, options.devHead);
    panel.runner.dev = adb.hold('dev'); panel.runner.devTracker.track(panel.runner.dev); return dev.resolvedUrls!.local[0];
  };
  const starting = startHeadset(fixture, 'dev');
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'Play wakes the headset');
  await sleep(10_500);
  assert.equal(launches(adb).length, 0);
  const opened = nextLaunch(adb);
  adb.wakeReadings = ['awake'];
  const page = await opened;
  assert.equal(page.searchParams.get('app-headset-entry'), 'runtime', 'still the XR Build Dev launch, not a fallback after the wait');
  const first = await admitRuntime(adb, page);
  assert.equal((await first.report('session')).status, 204);
  assert.equal((await first.report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  await until(async () => adb.proximity.at(-1) === PROX_AUTOMATIC, 'the first immersive frame hands the sensor back');
  adb.power = 'asleep'; adb.wakeReadings = ['standby'];
  const reopened = nextLaunch(adb);
  assert.equal((await runtimeRequest(adb, '/__xrb-headset/reload', { cookie: first.cookie, body: {} })).status, 204);
  await first.report('left');
  const second = await reopened;
  assert.notEqual(second.searchParams.get('app-immersive-run'), page.searchParams.get('app-immersive-run'));
  assert.deepEqual(adb.proximity, [PROX_CLOSE, PROX_AUTOMATIC], 'the reload does not wake the headset again');
  const fresh = await admitRuntime(adb, second);
  const stopping = stop(fixture);
  await until(async () => (await fresh.report('lease')).status === 404, 'Stop retires the run');
  await fresh.report('left'); await stopping;
});

test('a reverse mapping that fails after the put-on still hands the sensor back, awaited, and opens nothing', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb } = fixture;
  const run = adb.run;
  adb.run = async (args, options) => {
    if (args.includes('reverse') && !args.includes('--list') && !args.includes('--remove')) {
      await until(async () => adb.proximity.includes(PROX_CLOSE), 'the put-on is sent first');
      return { code: 1, stdout: '', stderr: 'adb: error: closed' };
    }
    return run(args, options);
  };
  assert.equal((await startHeadset(fixture)).status, 409);
  assert.deepEqual(adb.proximity, [PROX_CLOSE, PROX_AUTOMATIC]);
  assert.equal(launches(adb).length, 0);
  assert.equal(await markerText(), null);
});

test('a second panel cannot take a Quest another live panel holds, so it sends no put-on; another Quest keeps its lock and record through Play', { timeout: 30_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb, panel } = fixture;
  await mkdir(dataDir(), { recursive: true });
  const lockOf = (device: string) => path.join(dataDir(), `headset-wake-${device}.lock`);
  // The other Quest's lock and pending record are created after the fixture's cleanup and stay through both Plays.
  const stranger = deviceOf('ANOTHERQUEST0002'), record = JSON.stringify({ device: stranger, owner: 1 }) + '\n';
  await writeFile(wakeMarker(stranger), record);
  const elsewhere = await holdLock(lockOf(stranger));
  const held = await holdLock(lockOf(DEVICE));
  const denied = Promise.withResolvers<void>(), lock = panel.lockHeadsetWake.bind(panel);
  panel.lockHeadsetWake = (device: string) => lock(device).catch((error: Error) => { denied.resolve(); throw error; });
  const starting = startHeadset(fixture);
  await denied.promise;
  assert.deepEqual(adb.proximity, [], 'the other panel owns the sensor');
  await held();
  adb.wakeReadings = ['awake'];
  assert.equal((await starting).status, 200);
  assert.equal(launches(adb).length, 1);
  await stop(fixture);
  // The headset sleeps again; the other Quest's lock must not stop this one being woken.
  adb.power = 'asleep'; adb.wakeReadings = ['standby']; adb.proximity.length = 0;
  const again = startHeadset(fixture);
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'a lock on another Quest does not stop this one being woken');
  assert.equal((await stop(fixture)).status, 200); await again;
  assert.equal(await markerText(stranger), record, 'the other Quest keeps its pending record');
  await assert.rejects(takeExclusiveLock(lockOf(stranger), { waitMs: 0 }), /in use by process/, 'and its lock is still held');
  await elsewhere();
});

test('when Meta Browser accepts the launch but never reaches the page, the sensor is handed back without waiting for Stop', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb, panel } = fixture;
  panel.headsetNoPageHandBackMs = 200;
  const opened = nextLaunch(adb), starting = startHeadset(fixture);
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'Play wakes the headset');
  adb.wakeReadings = ['awake'];
  await opened;
  await until(async () => adb.proximity.at(-1) === PROX_AUTOMATIC, 'the sensor is handed back though no page loaded');
  await until(markerAbsent, 'the record is cleared with the hand-back');
  assert.equal((await state(fixture)).phase, 'starting', 'the run itself is untouched');
  await stop(fixture); await starting.catch(() => {});
});

test('a lock left by an exited owner is taken over, so the Quest can still be woken', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb } = fixture;
  await mkdir(dataDir(), { recursive: true });
  const lock = path.join(dataDir(), `headset-wake-${DEVICE}.lock`), gone = spawnSync(process.execPath, ['-e', ''], { windowsHide: true }).pid;
  await writeFile(lock, JSON.stringify({ pid: gone, token: randomUUID(), started: new Date().toISOString() }));
  const starting = startHeadset(fixture);
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'the exited owner\'s lock does not block the put-on');
  assert.equal(JSON.parse(await readFile(lock, 'utf8')).pid, process.pid, 'the lock is now this panel\'s');
  assert.equal((await stop(fixture)).status, 200); await starting.catch(() => {});
});

test('two panels recovering the same abandoned Quest lock leave exactly one owner', { timeout: 20_000 }, async t => {
  const { panel } = await sleepingQuest(t);
  await mkdir(dataDir(), { recursive: true });
  const lock = path.join(dataDir(), `headset-wake-${DEVICE}.lock`), gone = spawnSync(process.execPath, ['-e', ''], { windowsHide: true }).pid;
  await writeFile(lock, JSON.stringify({ pid: gone, token: randomUUID(), started: new Date().toISOString() }));
  const results = await Promise.allSettled(Array.from({ length: 4 }, () => panel.lockHeadsetWake(DEVICE)));
  const owners = results.filter(result => result.status === 'fulfilled') as PromiseFulfilledResult<() => Promise<void>>[];
  assert.equal(owners.length, 1, 'one panel owns the Quest');
  for (const refused of results.filter(result => result.status === 'rejected')) assert.match(String((refused as PromiseRejectedResult).reason), /Headset wake is (in use by process|being locked by another writer)/, 'a loser is refused by the lock');
  assert.equal(JSON.parse(await readFile(lock, 'utf8')).pid, process.pid);
  await owners[0].value();
  await assert.rejects(readFile(lock, 'utf8'), { code: 'ENOENT' }, 'the owner releases its own lock');
});

test('a lock that cannot be read as an owner is never removed, so no put-on is sent over it', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb, panel } = fixture;
  await mkdir(dataDir(), { recursive: true });
  const lock = path.join(dataDir(), `headset-wake-${DEVICE}.lock`), denied = Promise.withResolvers<void>(), take = panel.lockHeadsetWake.bind(panel);
  await writeFile(lock, '{"pid":');
  panel.lockHeadsetWake = (device: string) => take(device).catch((error: Error) => { denied.resolve(); throw error; });
  const starting = startHeadset(fixture);
  await denied.promise;
  assert.deepEqual(adb.proximity, []);
  assert.equal(await readFile(lock, 'utf8'), '{"pid":');
  adb.power = 'awake';
  assert.equal((await starting).status, 200);
  await stop(fixture);
});

test('a record another panel already handed back and removed is not handed back again once the lock is taken', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t, 'awake'), { adb, panel } = fixture;
  adb.wakeReadings = [];
  await mkdir(dataDir(), { recursive: true });
  await writeFile(wakeMarker(DEVICE), JSON.stringify({ device: DEVICE, owner: 1 }) + '\n');
  const lock = panel.lockHeadsetWake.bind(panel);
  panel.lockHeadsetWake = async (device: string) => { const unlock = await lock(device); await rm(wakeMarker(device), { force: true }); return unlock; };
  await panel.restoreHeadsetProximityAtStart();
  assert.deepEqual(adb.proximity, []);
});

// Asked for: retry a remembered, temporarily unreachable Wi-Fi Quest "on the same device through connect, package lookup
// and reverse mappings (adb offline, already-connected not-ready, transport drop), without retrying authorization or
// configuration errors, then wake and start once".
const WIFI = '192.168.1.42:5555';
async function rememberedWifiQuest(t: test.TestContext, power: StandInAdb['power'] = 'awake') {
  const fixture = await sleepingQuest(t, power), { adb, saved } = fixture;
  if (power === 'awake') adb.wakeReadings = [];
  adb.quest.cable = null; adb.quest.listening = true; saved.value = WIFI;
  return fixture;
}
const runLog = ({ f }: Fixture) => f.request('GET', '/api/run').then(response => (response.json.log as string[]).join('\n'));
const attempts = (adb: StandInAdb) => adb.calls.filter(call => call[0] === 'connect').length;
/** Answers the next `times` adb calls `match` picks the way adb answers for a Quest that stopped answering. */
function dropNext(adb: StandInAdb, match: (args: string[]) => boolean, times: number, reply = 'error: device offline') {
  const run = adb.run;
  let left = times;
  adb.run = async (args, options) => {
    if (!match(args) || left <= 0) return run(args, options);
    left--; adb.calls.push(args);
    return { code: 1, stdout: '', stderr: reply };
  };
}

test('Wi-Fi Play and a panel start hand a recorded sensor back to that same verified Quest only', { timeout: 25_000 }, async t => {
  const f = await rememberedWifiQuest(t), { adb, panel } = f, other = deviceOf('ANOTHERQUEST0002');
  adb.wifiLink = WIFI;
  await mkdir(dataDir(), { recursive: true });
  const record = (device: string) => writeFile(wakeMarker(device), JSON.stringify({ device, owner: 1 }) + '\n');
  await record(DEVICE); await record(other);
  t.after(() => rm(wakeMarker(other), { force: true }));
  await panel.restoreHeadsetProximityAtStart();
  assert.deepEqual(adb.proximity, [PROX_AUTOMATIC], 'a panel start reaches the Quest already on Wi-Fi');
  assert.equal(await markerText(), null);
  assert.ok(await markerText(other), 'another Quest keeps its record');
  await record(DEVICE);
  const opened = nextLaunch(adb), starting = startHeadset(f, 'built', 'wifi');
  await opened;
  assert.equal((await starting).status, 200);
  assert.deepEqual(adb.proximity, [PROX_AUTOMATIC, PROX_AUTOMATIC], 'Wi-Fi Play hands it back before it opens');
  assert.equal(await markerText(), null);
  assert.ok(await markerText(other));
  await stop(f);
});

test('acceptance wifi-waits-then-launches: Wi-Fi Play waits for a remembered Quest that does not answer, then wakes it and opens the app once', { timeout: 20_000 }, async t => {
  const fixture = await rememberedWifiQuest(t, 'asleep'), { adb } = fixture;
  adb.wifiUnreachable = true;
  const starting = startHeadset(fixture, 'built', 'wifi');
  await until(async () => attempts(adb) >= 3, 'Play keeps trying the remembered Quest');
  assert.equal((await state(fixture)).phase, 'starting', 'Run keeps waiting; it did not fail or stop');
  assert.deepEqual([launches(adb).length, adb.proximity, adb.holdSerials], [0, [], []]);
  // Back on the network but still in standby: it is reached, put on, and opens once it is awake.
  adb.wifiUnreachable = false;
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'Play wakes the Quest once it answers');
  await sleep(150);
  assert.equal(launches(adb).length, 0, 'standby is not awake');
  const opened = nextLaunch(adb);
  adb.wakeReadings = ['awake'];
  const page = await opened;
  assert.equal((await starting).status, 200);
  assert.equal(launches(adb).length, 1);
  assert.deepEqual(adb.holdSerials, [WIFI]);
  assert.equal((await frame(fixture, page, 'loaded', randomUUID())).status, 204);
  await until(async () => adb.proximity.includes(PROX_AUTOMATIC), 'the page loading hands the sensor back');
  const log = await runLog(fixture);
  assert.equal(log.split('Waiting for the Quest to answer over Wi-Fi').length - 1, 1, 'one log line says Play waits');
  assert.ok(!log.includes(WIFI), 'the log names no address');
  await stop(fixture);
});

// The Quest connection check's Wi-Fi step: Play woke a Quest lying on a desk, XR Build Dev's page loaded and asked for XR,
// and the sensor went back at that moment. The real Quest never answered the request, so XR Build Dev gave way to Meta Browser.
async function wokenWifiRuntime(t: test.TestContext) {
  const fixture = await rememberedWifiQuest(t, 'asleep'), { adb } = fixture;
  adb.wifiLink = WIFI;
  await withRuntime(fixture);
  const starting = startHeadset(fixture, 'built', 'wifi');
  await until(async () => adb.proximity.includes(PROX_CLOSE), 'Play wakes the headset');
  const opened = nextLaunch(adb);
  adb.wakeReadings = ['awake'];
  const page = await opened;
  assert.equal(page.searchParams.get('app-headset-entry'), 'runtime', 'the woken Quest opens XR Build Dev');
  const app = await admitRuntime(adb, page);
  assert.equal((await app.report('xr-requested')).status, 204);
  await sleep(300);
  assert.deepEqual(adb.proximity, [PROX_CLOSE], 'the page loading and asking for XR leave the put-on in place');
  assert.ok(await markerText(), 'the hold stays recorded');
  return { fixture, adb, app, starting };
}

test('XR Build Dev on a Quest woken over Wi-Fi keeps the put-on while it enters XR and hands the sensor back at its first immersive frame', { timeout: 25_000 }, async t => {
  const { fixture, adb, app, starting } = await wokenWifiRuntime(t);
  assert.equal((await app.report('session')).status, 204);
  assert.deepEqual(adb.proximity, [PROX_CLOSE], 'the accepted session is not yet a drawn frame');
  assert.equal((await app.report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  await until(async () => adb.proximity.at(-1) === PROX_AUTOMATIC, 'the first immersive frame hands the sensor back');
  await until(markerAbsent, 'the record is cleared with the hand-back');
  assert.deepEqual(adb.proximity, [PROX_CLOSE, PROX_AUTOMATIC]);
  assert.equal(launches(adb).length, 1, 'XR Build Dev entered XR by itself, with no Meta Browser fallback');
  assert.match(await runLog(fixture), /\[Headset timing\] first immersive frame \+\d+ms[\s\S]*\[Headset timing\] proximity sensor handed back \+\d+ms/,
    'the wake check finds the hand-back after the admitted page');
  const stopping = stop(fixture);
  await until(async () => (await app.report('lease')).status === 404, 'Stop retires the run');
  await app.report('left'); await stopping;
});

test('XR Build Dev that stops after asking for XR on a woken Quest hands the sensor back and still falls back to Meta Browser', { timeout: 30_000 }, async t => {
  const { fixture, adb, starting } = await wokenWifiRuntime(t);
  const manual = await nextLaunch(adb);
  assert.equal(manual.searchParams.get('app-headset-entry'), 'manual');
  await until(async () => adb.proximity.at(-1) === PROX_AUTOMATIC, 'the fallback hands the sensor back');
  assert.deepEqual(adb.proximity, [PROX_CLOSE, PROX_AUTOMATIC], 'Meta Browser opens without another put-on');
  await until(markerAbsent, 'the record is cleared with the hand-back');
  assert.equal((await starting).status, 200);
  assert.match((await state(fixture)).warning, /Switching to Meta Browser/);
  assert.match(await runLog(fixture), /XR Build Dev fallback: XR Build Dev reached its startup time limit; last stage: WebXR requested/);
  await stop(fixture);
});

test('Stop while Wi-Fi Play waits for its Quest ends the run and sends it nothing', { timeout: 20_000 }, async t => {
  const fixture = await rememberedWifiQuest(t, 'asleep'), { adb } = fixture;
  adb.wifiUnreachable = true;
  const starting = startHeadset(fixture, 'built', 'wifi');
  await until(async () => attempts(adb) >= 2, 'Play waits');
  assert.equal((await stop(fixture)).status, 200);
  assert.equal((await starting).status, 409);
  const tried = attempts(adb);
  adb.wifiUnreachable = false;
  await sleep(150);
  assert.deepEqual([attempts(adb), launches(adb).length, adb.proximity, adb.holdSerials], [tried, 0, [], []]);
  assert.equal((await state(fixture)).phase, 'idle');
});

test('Wi-Fi Play waits out an offline link, dropped package lookups and a dropped reverse mapping on the same Quest', { timeout: 60_000 }, async t => {
  const cases: Record<string, (adb: StandInAdb) => Promise<void> | void> = {
    'already connected, not ready': async adb => {
      adb.wifiLink = WIFI; adb.wifiState = 'offline';
      await until(async () => attempts(adb) >= 2, 'Play waits for the offline link');
      adb.wifiState = null;
    },
    'Meta Browser lookup': adb => { adb.wifiLink = WIFI; dropNext(adb, args => args.includes('com.oculus.browser') && args.includes('path'), 2); },
    // runtimePackage tries three times itself before the Quest counts as not answering.
    'XR Build Dev lookup': adb => { adb.wifiLink = WIFI; dropNext(adb, args => args.includes(HEADSET_RUNTIME_ID) && args.includes('path'), 3); },
    'panel reverse mapping': adb => { adb.wifiLink = WIFI; dropNext(adb, args => args[2] === 'reverse' && args[3] === '--no-rebind', 1, 'adb: error: closed'); },
  };
  for (const [name, drop] of Object.entries(cases)) {
    const fixture = await rememberedWifiQuest(t), { adb } = fixture;
    await withRuntime(fixture);
    const opened = nextLaunch(adb), starting = startHeadset(fixture, 'built', 'wifi');
    await drop(adb);
    const page = await opened;
    assert.equal(page.searchParams.get('app-headset-entry'), 'runtime', `${name}: XR Build Dev still opens, not Meta Browser`);
    assert.equal(launches(adb).length, 1, name);
    assert.deepEqual(adb.holdSerials, [WIFI], name);
    assert.ok(adb.calls.every(call => call[0] !== '-s' || call[1] === WIFI), `${name}: only the remembered Quest is used`);
    assert.match(await runLog(fixture), /Waiting for the Quest to answer over Wi-Fi/, name);
    await stop(fixture); await starting;
  }
});

test('Wi-Fi Play never takes another Quest while it waits, and a refusal or a different Quest at the address ends it at once', { timeout: 40_000 }, async t => {
  const ended = async (fixture: Fixture, message: RegExp, name: string) => {
    const { adb } = fixture, response = await startHeadset(fixture, 'built', 'wifi');
    assert.equal(response.status, 409, name);
    assert.match(response.json.error, message, name);
    assert.deepEqual([launches(adb).length, adb.proximity, adb.holdSerials], [0, [], []], name);
    assert.doesNotMatch(await runLog(fixture), /Waiting for the Quest/, `${name}: not waited out`);
  };
  let fixture = await rememberedWifiQuest(t);
  dropNext(fixture.adb, args => args[0] === 'connect', 1, 'failed to authenticate to 192.168.1.42:5555');
  await ended(fixture, /Allow debugging on the Quest/, 'authorization');

  fixture = await rememberedWifiQuest(t);
  fixture.adb.wifiLink = WIFI; fixture.adb.metaInstalled = false;
  await ended(fixture, /Meta Browser is not available/, 'configuration');

  // The address answers again, but from another Quest: nothing is put on or opened there.
  fixture = await rememberedWifiQuest(t);
  {
    const { adb } = fixture, run = adb.run;
    adb.wifiLink = WIFI;
    adb.run = async (args, options) => {
      if (args[2] === 'reverse' && args[3] === '--no-rebind' && adb.hardwareSerial === 'QUESTSERIAL0001') {
        adb.calls.push(args); adb.hardwareSerial = 'ANOTHERQUEST0002';
        return { code: 1, stdout: '', stderr: 'adb: error: closed' };
      }
      return run(args, options);
    };
    const response = await startHeadset(fixture, 'built', 'wifi');
    assert.equal(response.status, 409);
    assert.equal(response.json.error, HEADSET_WIFI_OTHER);
    assert.deepEqual([launches(adb).length, adb.proximity, adb.holdSerials], [0, [], []]);
    assert.equal(adb.reversed.size, 0);
  }

  // Another Quest ready over Wi-Fi while Play waits is never used in its place.
  fixture = await rememberedWifiQuest(t);
  {
    const { adb } = fixture, other = '192.168.1.77:5555', run = adb.run;
    adb.wifiUnreachable = true;
    const starting = startHeadset(fixture, 'built', 'wifi');
    await until(async () => attempts(adb) >= 2, 'Play waits');
    adb.run = async (args, options) => {
      const reply = await run(args, options);
      return args[0] === 'devices' ? { ...reply, stdout: reply.stdout.replace(/\r\n\r\n$/, `\r\n${other.padEnd(22)}device product:eureka model:Quest_3 device:eureka transport_id:3\r\n\r\n`) } : reply;
    };
    await until(async () => attempts(adb) >= 4, 'Play keeps waiting for its own Quest');
    assert.equal(launches(adb).length, 0);
    const opened = nextLaunch(adb);
    adb.wifiUnreachable = false;
    await opened;
    assert.equal((await starting).status, 200);
    assert.deepEqual(adb.holdSerials, [WIFI]);
    assert.ok(!adb.calls.some(call => call.includes(other)), 'nothing is sent to the other Quest');
    await stop(fixture);
  }
});

test('acceptance run-waits-then-launches: Run stays starting while the Quest sleeps, then launches the app once when it is worn, with no Stop and rerun', { timeout: 20_000 }, async t => {
  const fixture = await sleepingQuest(t), { adb } = fixture;
  adb.refuseProximity = true;
  const starting = startHeadset(fixture);
  await until(async () => adb.calls.some(call => call.includes(PROX_CLOSE)), 'the put-on was attempted and refused');
  const reads = () => adb.calls.filter(call => call.includes('dumpsys')).length, readsAfterRefusal = reads();
  await until(async () => reads() > readsAfterRefusal, 'the headset is read as asleep again after the refused put-on');
  assert.equal(launches(adb).length, 0, 'no Android launch request is sent while the headset sleeps');
  assert.equal((await state(fixture)).phase, 'starting', 'Run keeps waiting; it did not fail or stop');
  const opened = nextLaunch(adb);
  adb.power = 'awake';
  await opened;
  assert.equal((await starting).status, 200);
  assert.equal(launches(adb).length, 1, 'one Android launch request, without a rerun');
  await stop(fixture);
});

// The reported cable Dev run stayed dark and Launching. The approved fix makes an unanswered fallback retryable.
test('a silent Headset Dev fallback ends with its failed stage and Retry starts a fresh Run',
  { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 80_000 }, async t => {
    const fixture = await headsetFixture(t), { f, panel, adb } = fixture;
    await withRuntime(fixture);
    adb.rejectRuntimeLaunch = true;
    panel.ensureDevInstalled = async () => {};
    await installFixtureVite(f.local);
    const proofFolder = process.env.XRB_HEADSET_PROOF || process.env.XRB_PROOF_DIR;
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1906, deviceScaleFactor: 1, mobile: false });
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected', 'launcher'); localStorage.setItem('panel.dev.launcher','1');` });
      const dock = `document.querySelector('#run-dock button')`, label = `document.querySelector('#run-state')`;
      const notice = `document.querySelector('[data-headset-launch-error]')`, retry = `${notice}?.querySelector('button')`;
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-headset-status][data-connected]') && !${dock}?.disabled`);
      await until(async () => !!panel.headsetWarm?.dev, 'the selected Dev app has a prepared worker');
      const browserLaunches = new EventEmitter<{ launch: [URL] }>();
      adb.onLaunch = page => { browserLaunches.emit('launch', page); };
      // Retry can start a cold Dev worker before Android receives the intent.
      const clickToLaunch = async (control: string): Promise<URL> => {
        const [[page]] = await Promise.all([
          once(browserLaunches, 'launch', { signal: t.signal }),
          evaluate(`${control}.click()`),
        ]);
        return page;
      };
      const stalledPage = await clickToLaunch(dock);
      assert.equal(stalledPage.searchParams.get('app-headset-entry'), 'manual');
      assert.equal(stalledPage.searchParams.get('app-resume'), '1');
      await until(() => evaluate(`${label}.textContent === 'Launching'`), 'the unanswered fallback is Launching');
      await proof(send, 'headset-fallback-launching', proofFolder);
      await until(() => evaluate(`!!${notice} && !(${retry})?.disabled`), 'the silent browser fallback ends and enables Retry', 1_100);
      assert.equal(await evaluate(`(${retry}).textContent`), 'Retry');
      assert.match(await evaluate(`${notice}.textContent`), /The headset accepted the launch, but Meta Browser did not report loading the app\./);
      assert.equal(await evaluate(`${label}.textContent`), 'Stopped');
      assert.equal(adb.reversed.has(Number(stalledPage.port)), false, 'the failed Dev route is no longer mapped');
      await until(async () => !await fetch(new URL('/', stalledPage), { signal: AbortSignal.timeout(1_000) }).then(r => r.arrayBuffer()).then(() => true, () => false), 'the failed Dev worker stops serving');
      const lines = (await f.request('GET', '/api/run')).json.log.join('\n');
      assert.match(lines, /XR Build Dev launch: Android launch requested[\s\S]*XR Build Dev fallback: Android did not open XR Build Dev[\s\S]*Meta Browser launch: Android accepted the launch[\s\S]*Meta Browser launch failed: The headset accepted the launch, but Meta Browser did not report loading the app\./);
      assert.ok(!lines.includes(stalledPage.searchParams.get('app-immersive-run')!), 'the launch token is not logged');
      await proof(send, 'headset-fallback-retry', proofFolder);

      const page = await clickToLaunch(`(${retry})`), doc = randomUUID();
      assert.notEqual(page.searchParams.get('app-immersive-run'), stalledPage.searchParams.get('app-immersive-run'));
      assert.equal((await frame(fixture, stalledPage, 'loaded', randomUUID())).status, 404);
      assert.equal((await frame(fixture, page, 'loaded', doc)).status, 204);
      await until(() => evaluate(`${label}.textContent === 'Running' && !${notice}`), 'the retry reaches the page and clears its failure');
      assert.equal((await frame(fixture, page, 'session', doc)).status, 204);
      assert.equal((await frame(fixture, page, 'frame', doc)).status, 204);
      assert.equal((await state(fixture)).headset.frameReady, true);
      await proof(send, 'headset-fallback-recovered', proofFolder);
      const stopping = stop(fixture);
      await until(async () => (await frame(fixture, page, 'lease', doc)).status === 404, 'Stop retires the retry');
      await frame(fixture, page, 'left', doc);
      assert.equal((await stopping).json.phase, 'idle');
    });
  });

// Asked for: "headset gets hands tab with presets that other platforms get ... so i can apply presets for headset apps for hands".
// The page a headset opens carries the profile of the Hands preset the app chose, in Built and in Dev.
async function chooseBigPreset(fixture: Fixture) {
  const { f, client } = fixture, state = await readHandPresetsState(f.core, f.workspace);
  await writeHandPresetsState(f.core, f.workspace, state.revision, next => {
    next.presets.push({ id: 'p-big', name: 'Big hands', provider: { owner: 'workspace:trackers', id: 'camera' }, profile: handProfile({ sizeFactor: 1.25 }), postprocessing: meshChoice(undefined) } as any);
  });
  await client.choose('launcher', { general: { inputs: ['hand', 'controller'], handRay: false, controllerModels: 'simple' }, hands: { presetId: 'p-big' } });
}
const pageProfile = (html: string) => JSON.parse(/__APP_HAND_PROFILE__=(\{.*?\});/.exec(html)![1]);
test('a Built Headset page carries the chosen Hands preset\'s profile', { timeout: 30_000 }, async t => {
  const fixture = await headsetFixture(t), { adb } = fixture;
  const devtools = await standInDevTools(adb);
  onTeardown(t, () => devtools.close());
  await chooseBigPreset(fixture);
  assert.deepEqual(await device(fixture), readyQuest);
  adb.reversed.add(49999);
  const opened = nextLaunch(adb), request = startHeadset(fixture), page = await opened;
  assert.equal((await request).status, 200);
  const html = await (await fetch(page)).text(), doc = randomUUID();
  assert.match(html, /__APP_XR_INPUTS__=\{"hands":true,/);
  assert.equal(pageProfile(html).sizeFactor, 1.25);
  assert.equal((await frame(fixture, page, 'loaded', doc)).status, 204);
  const stopping = stop(fixture);
  await until(async () => (await frame(fixture, page, 'lease', doc)).status === 404, 'Stop retires the run');
  await frame(fixture, page, 'left', doc);
  assert.equal((await stopping).json.phase, 'idle');
});
// Source: part live-input review finding: a Headset Run admits the Hands preset even with Hands off, so its settings view says so before Run.
test('the Headset Run settings show a deleted Hands preset as a problem even with Hands off', { timeout: 30_000 }, async t => {
  const { client } = await headsetFixture(t);
  await client.choose('launcher', { general: { inputs: ['controller'], handRay: false, controllerModels: 'simple' }, hands: { presetId: 'p-gone' } });
  const view = await client.view('launcher');
  assert.deepEqual(view.problems.map((problem: { field: string }) => problem.field), ['hand']);
  assert.match(view.problems[0].message, /Selected Hands preset.*deleted/);
});
// Source: part live-input: a Run started with Hands and Controllers off must already carry the correction and models they need once turned on.
test('a Built Headset page started with Hands and Controllers off prepares the preset correction and serves a usable controller model', { timeout: 30_000 }, async t => {
  const fixture = await headsetFixture(t), { adb, client, panel } = fixture;
  const devtools = await standInDevTools(adb);
  onTeardown(t, () => devtools.close());
  const state = await readHandPresetsState(fixture.f.core, fixture.f.workspace), refiner = { owner: 'core', id: 'experimental-refiner' };
  await writeHandPresetsState(fixture.f.core, fixture.f.workspace, state.revision, next => {
    next.presets.push({ id: 'p-fix', name: 'Corrected hands', provider: { owner: 'workspace:trackers', id: 'camera' }, profile: handProfile({ sizeFactor: 1.25 }), postprocessing: meshChoice(undefined),
      correction: { version: 2, layers: [{ key: refiner, enabled: true, settings: null }] } } as any);
  });
  await client.choose('launcher', { general: { inputs: [], handRay: false, controllerModels: 'realistic' }, hands: { presetId: 'p-fix' } });
  assert.deepEqual(await device(fixture), readyQuest);
  adb.reversed.add(49999);
  const opened = nextLaunch(adb), request = startHeadset(fixture), page = await opened;
  assert.equal((await request).status, 200);
  const html = await (await fetch(page)).text(), doc = randomUUID();
  assert.match(html, /__APP_XR_INPUTS__=\{"hands":false,"controllers":false,/);
  assert.equal(pageProfile(html).sizeFactor, 1.25);
  const scope = previewHandScope(page.search);
  assert.ok(scope, 'the launched page URL carries the preview Hands scope');
  const delivered = await (await fetch(scope.endpoint)).json() as { correction: { layers: { key: string; problem?: string }[] } | null };
  assert.deepEqual(delivered.correction?.layers.map((layer) => [layer.key, layer.problem]), [['core/experimental-refiner', undefined]], 'the page\'s scoped Hands response delivers the configured correction layer with no raw-skeleton fallback problem');
  const manifestUrl = new URL('xr-controllers/manifest.json', page), manifest = await (await fetch(manifestUrl)).json() as { profiles: { path: string; hands: string[] }[] };
  const model = await fetch(new URL(`${manifest.profiles[0]!.path}/${manifest.profiles[0]!.hands[0]}.glb`, manifestUrl));
  assert.equal(model.status, 200);
  assert.equal(Buffer.from(await model.arrayBuffer()).subarray(0, 4).toString(), 'glTF', 'a listed model is a glTF file');
  assert.equal((await frame(fixture, page, 'loaded', doc)).status, 204);
  const stopping = stop(fixture);
  await until(async () => (await frame(fixture, page, 'lease', doc)).status === 404, 'Stop retires the run');
  await frame(fixture, page, 'left', doc);
  assert.equal((await stopping).json.phase, 'idle');
});
test('a Dev Headset page head carries the chosen Hands preset\'s profile', { timeout: 30_000 }, async t => {
  const fixture = await headsetFixture(t), { adb, panel } = fixture;
  await withRuntime(fixture);
  panel.ensureDevInstalled = async () => {};
  await chooseBigPreset(fixture);
  const stamp = path.join(fixture.f.local, 'profile-head.txt');
  await writeFile(stamp, '');
  const dev = await viteServer({ root: fixture.f.local, configFile: false, logLevel: 'error', plugins: [devHead(stamp)], server: { host: '127.0.0.1', port: 0 } });
  onTeardown(t, () => dev.close());
  await dev.listen();
  let head = '';
  panel.runner.startDev = async (options: { devHead: string }) => {
    head = options.devHead; await writeFile(stamp, head);
    panel.runner.dev = adb.hold('dev'); panel.runner.devTracker.track(panel.runner.dev); return dev.resolvedUrls!.local[0];
  };
  const opened = nextLaunch(adb), starting = startHeadset(fixture, 'dev'), page = await opened;
  const admitted = await admitRuntime(adb, page);
  assert.equal((await admitted.report('session')).status, 204);
  assert.equal((await admitted.report('frame')).status, 204);
  assert.equal((await starting).status, 200);
  assert.equal(pageProfile(head).sizeFactor, 1.25);
  const stopping = stop(fixture);
  await until(async () => (await admitted.report('lease')).status === 404, 'Stop retires the run');
  await runtimeRequest(adb, '/__xrb-headset/reload', { cookie: admitted.cookie, body: {} }).catch(() => null);
  await admitted.report('left');
  assert.equal((await stopping).json.phase, 'idle');
});

// XR2-1370: a test's launch is cancelled by its attempt up to the runner reservation; later, the cancel is not confirmed and Stop ends the Run.
async function launchWithAttempt(f: Fixture, attempt: string) {
  const view = await f.client.view('launcher');
  return f.f.request('POST', '/api/projects/launcher/headset-run', { receipt: view.receipt, mode: 'built', token: 'headset-token-1234567890', connection: 'cable', attempt });
}
const cancelAttempt = ({ f }: Fixture, attempt: string) => f.request('POST', '/api/projects/launcher/headset-run-cancel', { attempt });

test('a launch held during preparation and cancelled by its attempt never reserves the runner or opens the app', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  const original = panel.launchDescription.launchManifest.bind(panel.launchDescription);
  let reached!: () => void, release!: () => void, held = false;
  const atPreparation = new Promise<void>(resolve => { reached = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
  panel.launchDescription.launchManifest = async (...args: unknown[]) => { if (!held) { held = true; reached(); await gate; } return original(...args); };
  const starting = launchWithAttempt(f, 'attempt-held-preparation');
  await atPreparation;
  assert.equal(panel.runner.busy, false, 'preparation has not reserved the runner yet');
  const answer = await cancelAttempt(f, 'attempt-held-preparation');
  assert.deepEqual(answer.json, { cancelled: true, started: false, job: null });
  release();
  const refused = await starting;
  assert.equal(refused.status, 409);
  assert.match(JSON.stringify(refused.json), /cancelled before it started/);
  assert.equal(panel.runner.busy, false, 'nothing was reserved');
  assert.equal(panel.previewProjection ?? null, null, 'no preview was set up');
  assert.equal(launches(adb).length, 0, 'the app was never opened on the headset');
  assert.equal((await state(f)).phase, 'idle');
});

test('a named Headset attempt never attaches to a queued launch, and an unnamed repeat of the queued Play still does', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { panel } = f;
  await withRuntime(f);
  panel.preparationNeeded = async () => true;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  panel.jobs.start('web-build', 'launcher', 'rebuild: launcher', () => gate);
  const view = await f.client.view('launcher');
  const press = (attempt?: string) => f.f.request('POST', '/api/projects/launcher/headset-run', { receipt: view.receipt, mode: 'built', token: 'headset-token-1234567890', connection: 'cable', ...(attempt ? { attempt } : {}) });
  try {
    const queued = await press();
    assert.equal(queued.status, 202);
    const named = await press('attempt-queue-identity-1');
    assert.equal(named.status, 409, 'a named attempt is its own launch');
    assert.equal(named.json.details?.reason, 'launch-in-progress');
    const repeat = await press();
    assert.equal(repeat.status, 202);
    assert.equal(repeat.json.id, queued.json.id, 'an unnamed repeat attaches to the queued launch');
    assert.equal((await f.f.request('POST', `/api/jobs/${queued.json.id}/cancel`)).status, 200);
    await until(async () => ['cancelled', 'failed', 'done'].includes((await f.f.request('GET', `/api/jobs/${queued.json.id}`)).json.state), 'the first launch to end');
    // A named incumbent is one-use too: the same id again, another id and an unnamed Play are all other launches.
    const incumbent = await press('attempt-queue-identity-2');
    assert.equal(incumbent.status, 202);
    for (const [label, answer] of [['the same id replayed', await press('attempt-queue-identity-2')], ['another id', await press('attempt-queue-identity-3')], ['no id', await press()]] as const) {
      assert.equal(answer.status, 409, `${label} does not attach to a named incumbent`);
      assert.equal(answer.json.details?.reason, 'launch-in-progress');
    }
    assert.equal((await f.f.request('POST', `/api/jobs/${incumbent.json.id}/cancel`)).status, 200);
  } finally { release(); }
});

test('a cancel during the live-runtime read just before the runner call says not started, opens nothing, writes no failure line and leaves Play free', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  const original = panel.launchDescription.liveRuntime.bind(panel.launchDescription);
  let reached!: () => void, release!: () => void, held = false;
  const atRead = new Promise<void>(resolve => { reached = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
  panel.launchDescription.liveRuntime = async (...args: Parameters<typeof original>) => { if (!held && panel.previewProjection) { held = true; reached(); await gate; } return original(...args); };
  const starting = launchWithAttempt(f, 'attempt-held-runtime-read');
  try {
    await Promise.race([atRead, starting.then(result => { throw new Error(`Headset Play answered ${result.status} before the runtime read`); })]);
    assert.equal(panel.runner.busy, false, 'the runner is not reserved during the read');
    const answer = await cancelAttempt(f, 'attempt-held-runtime-read');
    assert.deepEqual(answer.json, { cancelled: true, started: false, job: null });
  } finally { release(); }
  const refused = await starting;
  assert.equal(refused.status, 409);
  assert.match(JSON.stringify(refused.json), /cancelled before it started/);
  assert.equal(panel.runner.busy, false);
  assert.equal(launches(adb).length, 0, 'no runner start opened the app');
  const lines = (await f.f.request('GET', '/api/run')).json.log.join('\n');
  assert.doesNotMatch(lines, /launch of launcher failed/, 'a cancelled launch writes no failure summary');
  const again = nextLaunch(adb), next = await launchWithAttempt(f, 'attempt-after-cancelled-read').catch(() => null);
  await Promise.race([again, new Promise((_, no) => setTimeout(() => no(new Error('a fresh Play did not open the app')), 15_000))]);
  await stop(f);
  await next?.status;
});

test('Jobs Cancel of a queued Headset launch held just before the runner call ends only that launch, not the whole panel Stop', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  panel.preparationNeeded = async () => true;
  const original = panel.launchDescription.liveRuntime.bind(panel.launchDescription);
  let reached!: () => void, release!: () => void, held = false;
  const atRead = new Promise<void>(resolve => { reached = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
  panel.launchDescription.liveRuntime = async (...args: Parameters<typeof original>) => { if (!held && panel.previewProjection) { held = true; reached(); await gate; } return original(...args); };
  let stops = 0; const stopRun = panel.stopRun.bind(panel);
  panel.stopRun = (...args: unknown[]) => { stops++; return (stopRun as any)(...args); };
  const view = await f.client.view('launcher');
  const queued = await f.f.request('POST', '/api/projects/launcher/headset-run', { receipt: view.receipt, mode: 'built', token: 'headset-token-1234567890', connection: 'cable' });
  assert.equal(queued.status, 202);
  try {
    await Promise.race([atRead, new Promise((_, no) => setTimeout(() => no(new Error('the launch never reached the runtime read')), 15_000))]);
    assert.equal((await f.f.request('POST', `/api/jobs/${queued.json.id}/cancel`)).status, 200);
  } finally { release(); }
  const done = await f.f.request('GET', `/api/jobs/${queued.json.id}`);
  await until(async () => ['cancelled', 'failed', 'done'].includes((await f.f.request('GET', `/api/jobs/${queued.json.id}`)).json.state), 'the cancelled job to end');
  assert.equal(stops, 0, 'a launch that reserved nothing never enters the whole panel Stop');
  assert.equal(panel.runner.busy, false);
  assert.equal(launches(adb).length, 0, 'the runner never opened the app');
  void done;
});

test('Jobs Cancel during hand-correction preparation that then rejects leaves no projection or run state, no global Stop, and Play free', { timeout: 30_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  const needed = panel.preparationNeeded.bind(panel);
  panel.preparationNeeded = async () => true;
  const artifacts = (panel as any).correctionArtifacts;
  let reached!: () => void, release!: () => void, held = false;
  const atPrepare = new Promise<void>(resolve => { reached = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
  const prepare = artifacts.prepare.bind(artifacts);
  artifacts.prepare = async (...args: unknown[]) => { if (!held) { held = true; reached(); await gate; throw new Error('correction preparation failed'); } return prepare(...args); };
  let stops = 0; const stopRun = panel.stopRun.bind(panel);
  panel.stopRun = (...args: unknown[]) => { stops++; return (stopRun as any)(...args); };
  const view = await f.client.view('launcher');
  const queued = await f.f.request('POST', '/api/projects/launcher/headset-run', { receipt: view.receipt, mode: 'built', token: 'headset-token-1234567890', connection: 'cable' });
  assert.equal(queued.status, 202);
  try {
    await Promise.race([atPrepare, new Promise((_, no) => setTimeout(() => no(new Error('the launch never reached the correction preparation')), 15_000))]);
    assert.ok(panel.previewProjection, 'the provisional projection is published while preparing');
    assert.equal((await f.f.request('POST', `/api/jobs/${queued.json.id}/cancel`)).status, 200);
  } finally { release(); }
  await until(async () => ['cancelled', 'failed', 'done'].includes((await f.f.request('GET', `/api/jobs/${queued.json.id}`)).json.state), 'the cancelled job to end');
  assert.equal(panel.previewProjection, null, 'the provisional projection is gone');
  assert.equal(panel.activeRun, null, 'no active run state is left');
  assert.equal(stops, 0, 'a launch that reserved nothing never enters the whole panel Stop');
  assert.equal(launches(adb).length, 0, 'nothing was opened');
  panel.preparationNeeded = needed;
  const opened = nextLaunch(adb), again = launchWithAttempt(f, 'attempt-after-rejected-preparation');
  await Promise.race([opened, again.then(result => { throw new Error(`a fresh Play answered ${result.status} without opening the test page`); })]);
  await stop(f);
  await until(async () => (await state(f)).phase === 'idle', 'Stop ends the fresh Run');
  await again.catch(() => {});
});

for (const outcome of ['rejects', 'succeeds'] as const) {
  test(`a named cancel during hand-correction preparation that then ${outcome} is answered as a cancelled launch, with no failure, no runner, and Play free`, { timeout: 30_000 }, async t => {
    const f = await headsetFixture(t), { adb, panel } = f;
    await withRuntime(f);
    const artifacts = (panel as any).correctionArtifacts;
    let reached!: () => void, release!: () => void, held = false;
    const atPrepare = new Promise<void>(resolve => { reached = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
    const prepare = artifacts.prepare.bind(artifacts);
    artifacts.prepare = async (...args: unknown[]) => { if (!held) { held = true; reached(); await gate; if (outcome === 'rejects') throw new Error('correction preparation failed'); } return prepare(...args); };
    // The cancelled launch must never install Hands: a later guard would hide a missing check, so the install itself is observed.
    const installed: unknown[] = [], setLiveHands = panel.runHandsDelivery.setLiveHands.bind(panel.runHandsDelivery);
    panel.runHandsDelivery.setLiveHands = (live: unknown, ...rest: unknown[]) => { if (live) installed.push(live); return (setLiveHands as any)(live, ...rest); };
    const logged: string[] = [];
    (panel.launches as any).ports.log = (line: string) => logged.push(line);
    const starting = launchWithAttempt(f, 'attempt-cancelled-in-preparation');
    try {
      await Promise.race([atPrepare, new Promise((_, no) => setTimeout(() => no(new Error('the launch never reached the correction preparation')), 15_000))]);
      assert.deepEqual((await cancelAttempt(f, 'attempt-cancelled-in-preparation')).json, { cancelled: true, started: false, job: null });
    } finally { release(); }
    const refused = await starting;
    assert.equal(refused.status, 409);
    assert.match(JSON.stringify(refused.json), /cancelled before it started/);
    assert.doesNotMatch(JSON.stringify(refused.json), /correction preparation failed/);
    assert.equal(refused.json.details?.reason, 'launch-stopped', 'answered as a stopped launch');
    assert.equal(installed.length, 0, 'a cancelled launch never installs Hands');
    assert.deepEqual(logged, [], 'a cancelled launch writes no failure line');
    assert.equal(panel.runner.busy, false, 'nothing was reserved');
    assert.equal(panel.previewProjection ?? null, null);
    assert.equal(panel.activeRun ?? null, null);
    assert.equal(launches(adb).length, 0, 'nothing was opened');
    const opened = nextLaunch(adb), again = launchWithAttempt(f, 'attempt-after-cancelled-preparation');
    await Promise.race([opened, again.then(result => { throw new Error(`a fresh Play answered ${result.status} without opening the test page`); })]);
    await stop(f);
    await until(async () => (await state(f)).phase === 'idle', 'Stop ends the fresh Run');
    await again.catch(() => {});
  });
}

test('a cancel that arrives after the runner is reserved is not a confirmed cancel, and Stop is what ends the Run', { timeout: 25_000 }, async t => {
  const f = await headsetFixture(t), { adb, panel } = f;
  await withRuntime(f);
  const opened = nextLaunch(adb), starting = launchWithAttempt(f, 'attempt-after-reservation');
  await Promise.race([opened, starting.then(result => { throw new Error(`Headset Play answered ${result.status} without opening the test page`); })]);
  assert.equal(panel.runner.busy, true, 'the runner is reserved once the app opens');
  const answer = await cancelAttempt(f, 'attempt-after-reservation');
  assert.equal(answer.json.cancelled, false, 'a reserved launch is not reported as cancelled');
  assert.equal(answer.json.started, true);
  assert.equal(launches(adb).length, 1);
  await stop(f);
  await until(async () => (await state(f)).phase === 'idle', 'Stop ends the reserved Run');
  await starting.catch(() => {});
  assert.equal(panel.runner.busy, false);
});
