// Headset Run through the panel with a stand-in adb: the page a Quest is sent to carries the Run values the person chose,
// the PC's ports are reversed for the run only, and Stop closes the page. Source: the captain's ask to run on a Quest
// connected by cable without publishing.
import assert from 'node:assert/strict';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as viteServer } from 'vite';
import { devHead } from '../src/dev-core.vite.mjs';
import test from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { QUEST_RUNTIME, StandInAdb } from './fixtures/stand-in-adb.ts';
import { HeadsetStartup } from '../src/headset-startup.ts';
import { HeadsetLink } from '../src/headset-adb.ts';
import { HeadsetTermsHistory } from '../src/headset-terms.ts';
import { HEADSET_ANDROID_TOOLS, HEADSET_RUNTIME_CHECKING, HEADSET_RUNTIME_RESTART, HEADSET_RUNTIME_UNCHECKED, headsetTermsNotice } from '../ui/shared/headset-notices.ts';
import { updatePluginPrefs } from '../src/plugin-manager.ts';

const packager = (name: string, label: string, webxr = false) => ({ name, label, ...(webxr ? { target: 'webxr', deviceRuntime: QUEST_RUNTIME } : {}), standalone: false,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in this fixture'); } });

async function headsetFixture(t: test.TestContext) {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url), panel = f.server.panel as any;
  const termsRoot = path.join(path.dirname(f.core), 'headset-terms');
  panel.headsetTerms = new HeadsetTermsHistory(termsRoot);
  panel.packagers = { found: [packager('headset', 'Headset', true), packager('station', 'Station')].map(p => ({ dir: f.core, packager: p as any, ...(p.name === 'headset' ? { run: HEADSET_DECLARATION } : {}) })), problems: [] };
  panel.publishers = { found: [], problems: [] };
  panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', scripts: { dev: 'dev' } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await client.platform('launcher', 'headset');
  await client.choose('launcher', { general: { inputs: ['controller'], handRay: false, controllerModels: 'simple' } });
  const adb = new StandInAdb(), saved = { value: null as string | null };
  adb.runtimeVersion = QUEST_RUNTIME.version;
  panel.headsetAdb = async () => new HeadsetLink({ run: adb.run, hold: adb.hold, wifi: { read: async () => saved.value, write: async a => { saved.value = a; } } });
  return { f, client, adb, panel, saved, termsRoot };
}

// Headset setup's platform-tools step as the Headset packager reports it (embedded/plugins/platform-headset/packager/src/
// toolchain.mjs, with PLATFORM_TOOLS of install.mjs).
const PLATFORM_TOOLS_STEP = { id: 'platform-tools', label: 'Android platform-tools (adb)', installable: true, termsUrl: 'https://developer.android.com/studio/terms',
  detail: 'Platform-Tools 37.0.4, about 8 MB; runs apps on a Quest over USB or Wi-Fi without publishing' };

/** No adb installed until the Headset packager's platform-tools step runs; the step records the license answer it got. */
function withoutAdb(panel: any) {
  const tools = { installed: false, accepted: [] as boolean[] }, working = panel.headsetAdb;
  const headset = panel.packagers.found.find((entry: any) => entry.packager.name === 'headset').packager;
  headset.setupStatus = async () => ({ state: 'setup-required', steps: [{ ...PLATFORM_TOOLS_STEP, state: tools.installed ? 'ready' : 'missing' }] });
  headset.setup = async ({ step, acceptTerms, log }: { step?: string; acceptTerms: boolean; log(line: string): void }) => {
    assert.equal(step, 'platform-tools'); tools.accepted.push(acceptTerms);
    log('Android platform-tools 37.0.4 installed.'); tools.installed = true;
  };
  panel.headsetAdb = async () => tools.installed ? working() : new HeadsetLink({ run: null, wifi: { read: async () => null, write: async () => {} } });
  return tools;
}

type HeadsetFixture = Awaited<ReturnType<typeof headsetFixture>>;
async function startHeadset({ f, client }: HeadsetFixture, mode = 'built', connection = 'cable') {
  const view = await client.view('launcher');
  return f.request('POST', '/api/projects/launcher/headset-run', { receipt: view.receipt, mode, token: 'headset-token-1234567890', connection });
}
const nextLaunch = (adb: StandInAdb) => new Promise<URL>(resolve => { adb.onLaunch = resolve; });
function frame({ f }: HeadsetFixture, address: URL, stage: string, origin = address.origin) {
  return fetch(new URL('/api/headset/frame', f.server.url), { method: 'POST', headers: { origin },
    body: JSON.stringify({ token: address.searchParams.get('app-immersive-run'), stage }) });
}

test('Headset Run waits for the selected app’s first immersive draw, then Stop closes it', { timeout: 20_000 }, async t => {
  const fixture = await headsetFixture(t), { f, adb, panel, termsRoot } = fixture;
  adb.runtimeInstalledAt = '2026-12-20 13:15:00';
  adb.physicalSerial = adb.quest.cable;
  const status = (connection = 'cable') => f.request('GET', `/api/headset/device?connection=${connection}`).then(answer => answer.json);
  assert.deepEqual(await status().then(r => [r.termsPendingFor, r.reason, r.problem]), [QUEST_RUNTIME.packageId, null, false]);
  const opened = nextLaunch(adb), request = startHeadset(fixture);
  const address = await opened;
  assert.equal(address.searchParams.get('app-xr'), null);
  assert.equal(address.searchParams.get('app-project'), 'launcher');
  assert.deepEqual([...adb.reversed], [Number(address.port)]);
  const phase = async () => (await f.request('GET', '/api/run/state')).json.phase;
  assert.equal(await phase(), 'starting');
  const page = await (await fetch(address)).text();
  assert.match(page, /__APP_XR_INPUTS__=\{"hands":false,"controllers":true,"handRay":false,"controllerModels":"simple"\}/);
  assert.match(page, /__APP_CONTROLLER_MAPPING__/);
  assert.equal((await frame(fixture, address, 'frame')).status, 404);
  assert.equal((await frame(fixture, address, 'loaded', 'http://127.0.0.1:65534')).status, 404);
  assert.equal((await frame(fixture, address, 'loaded')).status, 204);
  assert.equal((await frame(fixture, address, 'session')).status, 204);
  assert.equal(await phase(), 'starting');
  assert.equal((await status()).termsPendingFor, QUEST_RUNTIME.packageId, 'a page or session without a frame is not enough');
  assert.equal((await frame(fixture, address, 'frame')).status, 204);
  assert.equal((await request).status, 200);
  assert.equal(await phase(), 'running');
  assert.equal((await f.request('POST', '/api/run/stop', {})).status, 200);
  assert.deepEqual([...adb.reversed], []);
  assert.equal(adb.activity, null);
  assert.equal((await frame(fixture, address, 'frame')).status, 404);
  const lines = (await f.request('GET', '/api/run')).json.log.join('\n');
  assert.match(lines, /drew its first immersive frame/);
  assert.ok(!lines.includes(address.searchParams.get('app-immersive-run')));
  assert.equal((await status()).termsPendingFor, undefined, 'the first accepted frame clears terms');
  const [marker] = await readdir(termsRoot);
  assert.match(marker, /^[0-9a-f]{64}\.done$/);
  assert.equal(marker.includes(adb.physicalSerial!), false);
  panel.headsetTerms = new HeadsetTermsHistory(termsRoot);
  adb.wifiLink = '192.168.1.42:5555';
  assert.equal((await status('wifi')).termsPendingFor, undefined, 'same physical headset over WiFi after loading the local receipts again');
  adb.physicalSerial = 'SECOND-HEADSET'; panel.headsetStatusRead = null;
  assert.equal((await status()).termsPendingFor, QUEST_RUNTIME.packageId, 'another headset has its own setup');
  adb.physicalSerial = adb.quest.cable; adb.runtimeInstalledAt = '2026-12-27 12:28:00'; panel.headsetStatusRead = null;
  assert.equal((await status()).termsPendingFor, QUEST_RUNTIME.packageId, 'a reinstall of the same version has a new receipt');
  assert.equal(headsetTermsNotice('some.other.runtime'), 'Accept the runtime terms in the headset once to run apps.');
});

test('Headset Stop during startup retires a late frame without opening a flat page', { timeout: 20_000 }, async t => {
  const fixture = await headsetFixture(t), { f, adb } = fixture;
  const opened = nextLaunch(adb), request = startHeadset(fixture);
  const address = await opened;
  assert.equal((await frame(fixture, address, 'loaded')).status, 204);
  assert.equal((await frame(fixture, address, 'session')).status, 204);
  assert.equal((await f.request('POST', '/api/run/stop', {})).json.phase, 'idle');
  assert.equal((await request).status, 409);
  assert.equal((await frame(fixture, address, 'frame')).status, 404);
  assert.equal(adb.activity, null);
  assert.deepEqual([...adb.reversed], []);
  assert.equal(adb.calls.filter(call => call[4] === 'start').length, 1);
});

test('a session that never draws times out with a renderer diagnosis', async () => {
  const startup = new HeadsetStartup('http://127.0.0.1:5182/', () => {}, () => {}, 40);
  const { address, token } = startup;
  startup.receive(address.origin, { token, stage: 'loaded' });
  startup.receive(address.origin, { token, stage: 'session' });
  await assert.rejects(startup.ready, /entered XR but the app did not draw a frame/);
  assert.equal(startup.receive(address.origin, { token, stage: 'frame' }), false);
});

// The approved Dev server journey uses Vite’s real update transport, with adb and headset drawing outside Chrome.
test('Dev server keeps the headset generation on a CSS edit and relaunches on a full HTML reload over Wi-Fi',
  { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 50_000 }, async t => {
    const fixture = await headsetFixture(t), { f, panel, adb } = fixture;
    const stamp = path.join(f.local, 'preview-head.txt');
    const html = '<!doctype html><html><head><link rel="stylesheet" href="/sample.css"></head><body><main>XR sample</main><script type="module" src="/entry.js"></script></body></html>';
    const css = (color: string) => `main { color: ${color}; }`;
    await writeFile(path.join(f.local, 'index.html'), html);
    await writeFile(path.join(f.local, 'sample.css'), css('red'));
    await writeFile(path.join(f.local, 'entry.js'), `import { immersivePreview } from '@immersive-preview';
      const preview = immersivePreview(); preview.entry(() => { preview.report('session'); preview.frame(); });`);
    panel.ensureDevInstalled = async () => {};
    panel.runner.startDev = async (request: { devHead: string }) => {
      await writeFile(stamp, request.devHead);
      const previewEntry = fileURLToPath(import.meta.resolve('@app/runtime/testing/immersive-preview'));
      const signaler = await viteServer({ root: f.local, configFile: false, logLevel: 'error', plugins: [devHead(stamp)],
        resolve: { alias: { '@immersive-preview': previewEntry } },
        server: { host: '127.0.0.1', port: 0, fs: { allow: [f.local, path.dirname(previewEntry)] } } });
      onTeardown(t, () => signaler.close());
      await signaler.listen();
      panel.runner.dev = adb.hold('dev');
      return signaler.resolvedUrls!.local[0];
    };
    await withBrowser(async ({ navigate, evaluate }) => {
      const opened = nextLaunch(adb), request = startHeadset(fixture, 'dev', 'wifi');
      const address = await opened;
      assert.deepEqual([...adb.reversed], [Number(new URL(f.server.url).port), Number(address.port)]);
      adb.quest.cable = null;
      const marker = `document.querySelector('[data-app-immersive-entry]')`;
      const activate = () => evaluate(`${marker}.click()`);
      await navigate(address.href, `!!${marker}`);
      assert.equal(await evaluate('getComputedStyle(document.documentElement).visibility'), 'hidden');
      await evaluate(`window.immersion = 'same document'`);
      await activate();
      assert.equal((await request).status, 200);
      await writeFile(path.join(f.local, 'sample.css'), css('blue'));
      for (let i = 0; i < 80 && await evaluate(`getComputedStyle(document.querySelector('main')).color`) !== 'rgb(0, 0, 255)'; i++) await sleep(50);
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('main')).color`), 'rgb(0, 0, 255)');
      assert.equal(await evaluate('window.immersion'), 'same document');
      assert.equal(adb.activity?.href, address.href);
      const reentered = nextLaunch(adb);
      await writeFile(path.join(f.local, 'index.html'), html.replace('XR sample', 'XR updated'));
      const fresh = await reentered;
      assert.notEqual(fresh.searchParams.get('app-immersive-run'), address.searchParams.get('app-immersive-run'));
      assert.equal((await frame(fixture, address, 'frame')).status, 404);
      assert.equal((await f.request('GET', '/api/run/state')).json.phase, 'starting');
      await navigate(fresh.href, `!!${marker}`);
      assert.equal(await evaluate(`document.querySelector('main').textContent`), 'XR updated');
      await activate();
      for (let i = 0; i < 80 && (await f.request('GET', '/api/run/state')).json.phase !== 'running'; i++) await sleep(50);
      assert.equal((await f.request('GET', '/api/run/state')).json.phase, 'running');
      assert.equal((await f.request('POST', '/api/run/stop', {})).json.phase, 'idle');
      assert.equal(adb.activity, null);
      assert.deepEqual([...adb.reversed], []);
    });
  });

test('a Headset run with no Quest is refused with the reason and opens nothing', async t => {
  const { f, client, adb } = await headsetFixture(t);
  adb.quest.cable = null;
  const view = await client.view('launcher');
  const refused = await f.request('POST', '/api/projects/launcher/headset-run', { receipt: view.receipt, mode: 'built', token: 'headset-token-1234567890', connection: 'cable' });
  assert.equal(refused.status, 409); assert.match(refused.json.error, /Plug in the Quest/);
  assert.equal(adb.reversed.size, 0); assert.equal(adb.activity, null);
});

async function expectReadyHeadset({ f }: HeadsetFixture) {
  const { deviceId, ...status } = (await f.request('GET', '/api/headset/device?connection=cable')).json;
  assert.match(deviceId, /^[0-9a-f]{64}$/);
  assert.deepEqual(status, { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null, problem: false });
}

test('the device route answers the Run tab with the Quest or the reason', async t => {
  const fixture = await headsetFixture(t), { f, adb } = fixture;
  await expectReadyHeadset(fixture);
  adb.quest.cable = null;
  await new Promise(resolve => setTimeout(resolve, 1_100));
  assert.equal((await f.request('GET', '/api/headset/device?connection=cable')).json.quest, null);
  assert.equal((await f.request('GET', '/api/headset/device?connection=usb')).status, 400);
});

test('the device route and Run refuse an unchecked runtime only when headset services are unavailable', async t => {
  const fixture = await headsetFixture(t), { f, panel, client, adb } = fixture;
  const packagers = panel.packagers, device = async () => (await f.request('GET', '/api/headset/device?connection=cable')).json;
  const { deviceId } = await device(), view = await client.view('launcher');
  const body = { receipt: view.receipt, mode: 'built', connection: 'cable' };
  const runtimeReads = () => adb.calls.filter(call => call.includes('dumpsys')).length;
  const reads = runtimeReads();
  panel.reloadingServices = true; panel.packagers = { found: [], problems: [] };
  assert.deepEqual(await device(), { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb' }, deviceId, problem: true,
    reason: HEADSET_RUNTIME_UNCHECKED, servicesAbsent: true, servicesRecovery: null });
  let blocked = await f.request('POST', '/api/projects/launcher/headset-run', body);
  assert.equal(blocked.status, 409); assert.equal(blocked.json.error, HEADSET_RUNTIME_UNCHECKED);
  panel.reloadingServices = false; panel.servicesProblem = 'Fixture refresh failure'; panel.servicesNeedRestart = true;
  assert.equal((await device()).reason, HEADSET_RUNTIME_RESTART);
  blocked = await f.request('POST', '/api/projects/launcher/headset-run', body);
  assert.equal(blocked.status, 409); assert.equal(blocked.json.error, HEADSET_RUNTIME_RESTART);
  assert.equal(runtimeReads(), reads, 'a stale packager is not used to inspect or launch the runtime');
  // Disabling the owner is distinct from a service failure.
  const dir = path.join(f.core, 'embedded/plugins/platform-headset');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Headset', type: 'platform', version: '0.1.0' }));
  await updatePluginPrefs(f.workspace, prefs => { prefs.disabled.push('bundled:platform-headset'); }, f.core);
  panel.headsetStatusRead = null;
  assert.equal((await device()).reason, null);
  assert.equal((await device()).servicesAbsent, undefined);
  // A loaded packager that doesn't declare a runtime keeps the old physical-connection status, even during another plugin's outage.
  await updatePluginPrefs(f.workspace, prefs => { prefs.disabled = []; }, f.core);
  panel.packagers = { ...packagers, found: packagers.found.map((entry: any) => ({ ...entry, packager: { ...entry.packager, deviceRuntime: undefined } })) };
  assert.equal((await device()).reason, null);
  assert.equal((await device()).servicesAbsent, undefined);
  panel.servicesProblem = null; panel.packagers = packagers;
  await expectReadyHeadset(fixture);
});

test('the Headset card keeps the same device’s last runtime row but blocks Run until a check succeeds', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 50_000 }, async t => {
  const { f, panel, adb } = await headsetFixture(t);
  const packagers = panel.packagers;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width:1280, height:980, deviceScaleFactor:1, mobile:false });
    const notice = `document.querySelector('[data-headset-services]')`, install = `document.querySelector('[data-headset-install]')`, run = `document.querySelector('#run-dock button')`;
    const until = async (js: string) => { for (let i = 0; i < 250; i++) { if (await evaluate(js)) return; await sleep(30); } assert.fail(js); };
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `const originalFetch = window.fetch;
      localStorage.setItem('panel.selected', 'launcher');
      const holdDevice = new Promise(resolve => { window.releaseDevice = resolve; });
      window.fetch = async (input, init) => {
        if (String(input).includes('/api/headset/device') && !sessionStorage.getItem('fastDevice')) await holdDevice;
        if (String(input).endsWith('/api/restart')) { window.__restart = JSON.parse(init.body); return new Response(JSON.stringify({error:'Fixture refuses restart'}), {status:409}); }
        return originalFetch(input, init);
      };` });
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-headset-status]')`);
    assert.equal(await evaluate(`!!${notice}`), false, 'a brief check does not immediately show a row');
    panel.reloadingServices = true;
    await evaluate(`window.releaseDevice()`);
    await until(`${notice}?.textContent === ${JSON.stringify(HEADSET_RUNTIME_CHECKING)} && ${run}.dataset.tooltip === ${JSON.stringify(HEADSET_RUNTIME_UNCHECKED)}`);
    assert.deepEqual(await evaluate(`[${notice}.classList.contains('tone-info'), ${notice}.getAttribute('role'), ${notice}.querySelectorAll('button,[role=progressbar],.ds-spinner').length, ${run}.disabled]`), [true, 'status', 0, true]);
    const geometry = `(() => {const row=document.querySelector('[data-headset-problem]'), card=row.closest('.project-hero');return [row.getBoundingClientRect().height, Math.round(card.getBoundingClientRect().height)];})()`;
    const checkingGeometry = await evaluate(geometry);
    adb.runtimeVersion = null; panel.reloadingServices = false;
    await until(`!!${install} && !${install}.disabled`);
    assert.deepEqual(await evaluate(geometry), checkingGeometry, 'the Install row takes the same space as the checking row');
    panel.reloadingServices = true; panel.packagers = { found: [], problems: [] };
    await until(`!!${install} && ${install}.disabled`);
    assert.equal(await evaluate(`!!${notice}`), false, 'the same Quest keeps its last runtime install row without allowing a stale install');
    adb.quest.cable = 'ANOTHER-QUEST';
    await until(`!!${notice} && !${install}`);
    panel.reloadingServices = false; panel.servicesProblem = 'Fixture refresh failure'; panel.servicesNeedRestart = true;
    await until(`!!${notice}?.querySelector('button')`);
    assert.deepEqual(await evaluate(`[${notice}.querySelector('.item-message').textContent, ${notice}.classList.contains('tone-warn'), ${notice}.querySelector('button').textContent, ${run}.disabled, ${run}.dataset.tooltip]`),
      [HEADSET_RUNTIME_RESTART, true, 'Restart', true, HEADSET_RUNTIME_RESTART]);
    await evaluate(`${notice}.querySelector('button').click()`);
    await until(`window.__restart?.confirm === true`);
    adb.runtimeVersion = QUEST_RUNTIME.version; panel.servicesProblem = null; panel.packagers = packagers;
    await until(`!${notice} && !${install} && !${run}.disabled`);
    await evaluate(`sessionStorage.setItem('fastDevice','1')`);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.fixtureHeadsetFlash=false;
      new MutationObserver(()=>{if(document.querySelector('[data-headset-services]'))window.fixtureHeadsetFlash=true;}).observe(document,{subtree:true,childList:true});` });
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('[data-headset-status][data-connected]') && !${run}?.disabled`);
    assert.equal(await evaluate(`window.fixtureHeadsetFlash`), false, 'a successful short check never draws the checking row');
  });
});

// The captain's Quest, connected in Meta Quest Developer Hub, read only "No Quest connected" on the Run tab while the reason
// (no adb installed by Headset setup) sat in a hover tooltip, and they asked for a prerequisite install so a person on a
// fresh PC sees that adb is needed and gets it working (Dec 25).
test('Headset Run offers explicit runtime setup and installs only on the confirmed headset without replacement', async t => {
  const fixture = await headsetFixture(t), { f, adb, panel } = fixture;
  adb.runtimeVersion = null;
  const offered = (await f.request('GET', '/api/headset/device?connection=cable')).json;
  assert.equal(offered.quest?.name, 'Meta Quest 3');
  assert.equal(offered.setup.label, 'Immersive headset runtime');
  assert.equal(offered.reason, 'Install development runtime to run apps in immersive mode.');
  const blockedRun = await startHeadset(fixture);
  assert.equal(blockedRun.status, 409);
  assert.equal(blockedRun.json.error, 'Install the supported immersive runtime from the Headset Run tab first');
  const body = { connection: 'cable', receipt: offered.setup.deviceRuntime };
  assert.equal((await f.request('POST', '/api/headset/runtime', body)).status, 409);
  adb.runtimeVersion = '0.9.0';
  assert.equal((await f.request('POST', '/api/headset/runtime', { ...body, confirmed: true })).status, 409);
  assert.equal(adb.runtimeVersion, '0.9.0');
  adb.runtimeVersion = null;
  assert.equal((await f.request('POST', '/api/headset/runtime', { ...body, receipt: '0'.repeat(64), confirmed: true })).status, 409);
  assert.ok(!adb.calls.some(call => call[2] === 'install'));
  const accepted = await f.request('POST', '/api/headset/runtime', { ...body, confirmed: true });
  assert.equal(accepted.status, 202, JSON.stringify(accepted.json));
  const result = await panel.jobs.wait(panel.jobs.get(accepted.json.id));
  assert.equal(result.state, 'done', result.error);
  assert.deepEqual(adb.calls.filter(call => call[2] === 'install'), [['-s', '2G0YC1ZF8K03EY', 'install', '-R', 'runtime.apk']]);
  assert.equal((await f.request('GET', '/api/headset/device?connection=cable')).json.setup, undefined);
});

test('with no adb installed the device route offers Headset setup\'s platform-tools step, and installing it after its license finds the Quest', async t => {
  const fixture = await headsetFixture(t), { f, panel } = fixture;
  const tools = withoutAdb(panel);
  const missing = (await f.request('GET', '/api/headset/device?connection=cable')).json;
  assert.deepEqual(missing.setup, { label: PLATFORM_TOOLS_STEP.label, detail: PLATFORM_TOOLS_STEP.detail, termsUrl: PLATFORM_TOOLS_STEP.termsUrl });
  assert.equal(missing.tools, false); assert.equal(missing.problem, true); assert.equal(missing.reason, HEADSET_ANDROID_TOOLS);
  const refused = await f.request('POST', '/api/headset/tools', {});
  assert.equal(refused.status, 409); assert.match(refused.json.error, /accept the license/); assert.equal(tools.installed, false);
  const started = await f.request('POST', '/api/headset/tools', { acceptTerms: true });
  assert.equal(started.status, 202, JSON.stringify(started.json));
  assert.equal((await panel.jobs.wait(panel.jobs.get(started.json.id))).state, 'done');
  assert.deepEqual(tools.accepted, [true]);
  await expectReadyHeadset(fixture);
  assert.equal((await f.request('POST', '/api/headset/tools', { acceptTerms: true })).status, 409, 'an installed step is not installed again');
});

test('the Run tab uses warning rows for adb and runtime setup and keeps install progress, failures and disconnects', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const { f, adb, panel } = await headsetFixture(t);
  const tools = withoutAdb(panel);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('xrb.headset.connection','wifi'); localStorage.setItem('panel.dev.launcher','1');
      const originalFetch = window.fetch;
      window.fetch = async (input, init) => { if (window.holdDevice && String(input).includes('/api/headset/device')) { window.holdingDevice = true; await window.holdDevice; } return originalFetch(input, init); };` });
    const shown = `(() => { const box = document.querySelector('#settings [data-headset-problem]'), row = document.querySelector('#settings .settings-toolbar');
      const install = box?.querySelector('[data-headset-install]');
      const message = box?.querySelector('.item-message'), card = row?.closest('.project-hero');
      const gap = box ? box.getBoundingClientRect().top - row.getBoundingClientRect().bottom : null;
      const bottomInset = box ? card.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom - parseFloat(getComputedStyle(card).borderBottomWidth) : null;
      return { gap, bottomInset, text: message?.textContent ?? box?.textContent ?? null, weight: message ? getComputedStyle(message).fontWeight : null, warning: !!box?.classList.contains('tone-warn'),
        install: install?.textContent ?? null, busy: install?.disabled && install.getAttribute('aria-busy') === 'true',
        row: !!box?.matches('.item.tone-warn'), action: !!install?.matches('.aside .value .small'), chip: box?.querySelector('.state')?.textContent ?? null,
        below: !!box && box.getBoundingClientRect().top >= row.getBoundingClientRect().bottom,
        platform: row?.querySelector('[aria-label="Platform"] [aria-pressed="true"]')?.textContent ?? null,
        controls: [!!row?.querySelector('[data-headset-status]'), row?.querySelector('#act-wifi')?.value ?? null, row?.querySelector('#act-dev')?.checked ?? null],
        asking: document.querySelector('#ask')?.open ? { title: document.querySelector('#ask-title').textContent, terms: document.querySelector('#ask-link').hidden ? null : document.querySelector('#ask-link').href } : null,
        progress: !!document.querySelector('#job-progress')?.open,
        failure: document.querySelector('#job-progress')?.open && document.querySelector('#job-progress')?.textContent.includes('Fixture install refused') }; })()`;
    // The page asks for the Quest every 3 s and the panel keeps an answer for 1 s.
    const until = async (want: (seen: any) => boolean, what: string) => {
      let seen;
      for (let i = 0; i < 100; i++) { seen = await evaluate(shown); if (want(seen)) return seen; await sleep(100); }
      assert.fail(`${what}: ${JSON.stringify(seen)}`);
    };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    const none = await until(seen => seen.install !== null, 'Install for the missing adb');
    assert.deepEqual({ install: none.install, chip: none.chip, row: none.row, action: none.action, below: none.below, platform: none.platform },
      { install: 'Install', chip: null, row: true, action: true, below: true, platform: 'Headset' });
    assert.equal(none.text, HEADSET_ANDROID_TOOLS);
    assert.deepEqual(none.controls, [false, null, null]);
    await evaluate(`document.querySelector('[data-headset-install]').click()`);
    const license = await until(seen => seen.asking !== null, 'the license question');
    assert.deepEqual(license.asking, { title: 'Install Android platform-tools (adb)?', terms: PLATFORM_TOOLS_STEP.termsUrl });
    assert.equal(tools.installed, false, 'nothing installs before the license is accepted');
    await evaluate(`window.holdDevice = new Promise(resolve => { window.releaseDevice = resolve; }); document.querySelector('#ask-ok').click()`);
    try {
      for (let i = 0; i < 80 && !await evaluate(`!!window.holdingDevice`); i++) await sleep(50);
      assert.equal(await evaluate(`!!window.holdingDevice`), true, 'the device read is pending');
      assert.deepEqual((await evaluate(shown)).controls, [false, null, null], 'the hidden controls do not flash while the next status is pending');
    } finally { await evaluate(`window.releaseDevice()`); }
    const ready = await until(seen => seen.text === null && !seen.progress, 'the Quest found once the step is installed');
    assert.deepEqual(tools.accepted, [true]); assert.equal(ready.platform, 'Headset');
    assert.deepEqual(ready.controls, [true, 'wifi', true], 'both saved choices return');

    adb.runtimeVersion = null;
    const gate = Promise.withResolvers<void>(), runAdb = adb.run;
    let fail = true;
    adb.run = async (args, opts) => {
      if (fail && args[2] === 'install') { await gate.promise; return { code: 1, stdout: 'Fixture install refused', stderr: '' }; }
      return runAdb(args, opts);
    };
    const runtime = await until(seen => seen.install !== null, 'Install for a missing immersive runtime');
    assert.deepEqual([runtime.text, runtime.weight, runtime.row, runtime.action, runtime.chip], ['Install development runtime to run apps in immersive mode.', '400', true, true, null]);
    assert.deepEqual(runtime.controls, [true, 'wifi', true], 'missing runtime is not missing adb');
    assert.equal(await evaluate(`document.querySelector('#run-dock .ds-run-button').dataset.tooltip`), runtime.text, 'Run uses the unchanged reason, including its single full stop');
    t.diagnostic(`Run warning inset (CSS px above/below): ${JSON.stringify([runtime.gap, runtime.bottomInset])}`);
    assert.deepEqual([runtime.gap, runtime.bottomInset], [16, 16], 'the Install row has the same space above as below');
    const installRuntime = async () => {
      await evaluate(`document.querySelector('[data-headset-install]').click()`);
      await until(seen => seen.asking?.title === 'Install headset runtime?', 'the runtime confirmation');
      assert.deepEqual(await evaluate(`[document.querySelector('#ask-message').textContent, document.querySelector('#ask-ok').textContent]`),
        ['Installs on the connected headset.', 'Install']);
      await evaluate(`document.querySelector('#ask-ok').click()`);
    };
    try {
      await installRuntime();
      await until(seen => seen.busy && seen.progress, 'the disabled busy Install action and progress dialog');
    } finally { gate.resolve(); }
    await until(seen => seen.failure && !seen.busy, 'failure remains in the dialog while Install becomes available again');
    await evaluate(`document.querySelector('#job-progress-close').click()`);
    fail = false;
    adb.runtimeInstalledAt = '2026-12-27 12:28:00';
    const rowHeight = () => evaluate(`document.querySelector('[data-headset-problem]').getBoundingClientRect().height`);
    const before = await rowHeight();
    await installRuntime();
    const terms = await until(seen => seen.text === headsetTermsNotice(QUEST_RUNTIME.packageId) && !seen.progress, 'successful install directly shows the terms row');
    assert.deepEqual([terms.install,terms.warning,terms.gap,terms.bottomInset,await rowHeight()],[null,false,16,16,before]);
    assert.deepEqual(await evaluate(`[document.querySelector('[data-headset-terms]').classList.contains('tone-info'),document.querySelector('#run-dock .ds-run-button').disabled]`), [true,false]);
    assert.equal(adb.runtimeVersion, QUEST_RUNTIME.version);

    adb.quest.state = 'unauthorized';
    const asking = await until(seen => /allow USB debugging/.test(seen.text ?? ''), 'a Quest asking to allow USB debugging in the warning');
    assert.deepEqual({ warning: asking.warning, install: asking.install, below: asking.below }, { warning: true, install: null, below: true });
    adb.quest.cable = null;
    const unplugged = await until(seen => seen.text === null, 'no warning for a Quest left unplugged');
    assert.equal(unplugged.platform, 'Headset');
    assert.deepEqual(unplugged.controls, [true, 'wifi', true], 'the disconnected state keeps the controls');
  });
});
