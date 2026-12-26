// Headset Run through the panel with a stand-in adb: the page a Quest is sent to carries the Run values the person chose,
// the PC's ports are reversed for the run only, and Stop closes the page. Source: the captain's ask to run on a Quest
// connected by cable without publishing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { StandInAdb } from './fixtures/stand-in-adb.ts';
import { HeadsetLink } from '../src/headset-adb.ts';

const packager = (name: string, label: string, webxr = false) => ({ name, label, ...(webxr ? { target: 'webxr' } : {}), standalone: false,
  needs: { built: true }, identityFields: [], validate: () => [], build: async () => { throw new Error('No builds in this fixture'); } });

async function headsetFixture(t: test.TestContext) {
  const f = await componentSettingsFixture(t), client = runSettingsClient(f.server.url), panel = f.server.panel as any;
  panel.packagers = { found: [packager('headset', 'Headset', true), packager('station', 'Station')].map(p => ({ dir: f.core, packager: p as any, ...(p.name === 'headset' ? { run: HEADSET_DECLARATION } : {}) })), problems: [] };
  panel.publishers = { found: [], problems: [] };
  panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  const p = await f.get();
  assert.equal((await f.request('PUT', '/api/projects/launcher/manifest', { manifest: { ...p.manifest, target: 'webxr', platform: 'headset', scripts: { dev: 'dev' } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision })).status, 200);
  await client.platform('launcher', 'headset');
  await client.choose('launcher', { general: { inputs: ['controller'], handRay: false, controllerModels: 'simple' } });
  const adb = new StandInAdb(), saved = { value: null as string | null };
  panel.headsetAdb = async () => new HeadsetLink({ run: adb.run, hold: adb.hold, settleMs: 0, wifi: { read: async () => saved.value, write: async a => { saved.value = a; } } });
  // The runner's process is not started here: the launch callback runs and its holder stands for the run.
  const holders: any[] = [];
  panel.runner.startPreview = async (request: any, mode: string, launch: (devUrl: string | null, started: (child: any) => void) => Promise<any>) => {
    holders.push({ request, mode, child: await launch(null, () => {}) });
  };
  onTeardown(t, () => { for (const { child } of holders) child.kill(); });
  return { f, client, adb, panel, holders, saved };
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

test('a Headset run opens the built app on the Quest in XR with its Run values, and Stop closes it', async t => {
  const { f, client, adb, panel, holders } = await headsetFixture(t);
  const view = await client.view('launcher');
  const started = await f.request('POST', '/api/projects/launcher/headset-run', { receipt: view.receipt, mode: 'built', token: 'headset-token-1234567890', connection: 'cable' });
  assert.equal(started.status, 200, JSON.stringify(started.json));
  const address = new URL(started.json.url);
  assert.equal(address.searchParams.get('app-xr'), 'enter');
  assert.equal(adb.browser?.xr, true);
  assert.equal(new URL(adb.browser!.url).searchParams.get('app-xr'), 'enter');
  assert.ok(adb.reversed.has(Number(new URL(panel.panelUrl).port)), 'the panel port is the Quest\'s own');
  const page = await (await fetch(started.json.url)).text();
  assert.match(page, /__APP_XR_INPUTS__=\{"hands":false,"controllers":true,"handRay":false,"controllerModels":"simple"\}/);
  assert.match(page, /__APP_CONTROLLER_MAPPING__/);
  const holder = holders[0].child;
  holder.kill();
  await new Promise(resolve => holder.once('close', resolve));
  for (let i = 0; i < 50 && adb.reversed.size; i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(adb.reversed.size, 0, 'Stop removes the reversed ports');
  assert.equal(adb.browser, null, 'Stop closes Quest Browser');
});

test('a Headset run with no Quest is refused with the reason and opens nothing', async t => {
  const { f, client, adb } = await headsetFixture(t);
  adb.quest.cable = null;
  const view = await client.view('launcher');
  const refused = await f.request('POST', '/api/projects/launcher/headset-run', { receipt: view.receipt, mode: 'built', token: 'headset-token-1234567890', connection: 'cable' });
  assert.equal(refused.status, 409); assert.match(refused.json.error, /Plug in the Quest/);
  assert.equal(adb.reversed.size, 0); assert.equal(adb.browser, null);
});

test('the device route answers the Run tab with the Quest or the reason', async t => {
  const { f, adb } = await headsetFixture(t);
  assert.deepEqual((await f.request('GET', '/api/headset/device?connection=cable')).json, { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null, problem: false });
  adb.quest.cable = null;
  await new Promise(resolve => setTimeout(resolve, 1_100));
  assert.equal((await f.request('GET', '/api/headset/device?connection=cable')).json.quest, null);
  assert.equal((await f.request('GET', '/api/headset/device?connection=usb')).status, 400);
});

// The captain's Quest, connected in Meta Quest Developer Hub, read only "No Quest connected" on the Run tab while the reason
// (no adb installed by Headset setup) sat in a hover tooltip, and they asked for a prerequisite install so a person on a
// fresh PC sees that adb is needed and gets it working (Dec 25).
test('Headset Run offers explicit runtime setup and installs only on the confirmed headset without replacement', async t => {
  const { f, adb, panel } = await headsetFixture(t);
  const pack = panel.packagers.found.find((item: any) => item.packager.name === 'headset').packager;
  pack.deviceRuntime = { label: 'Immersive headset runtime', detail: 'Installs on the connected headset', version: '1.0.0',
    packageId: 'com.example.immersive', activity: 'com.example.immersive.MainActivity', launchOptions: {},
    async withInstaller({ install }: { install(file: string): Promise<void> }) { await install('runtime.apk'); } };
  const offered = (await f.request('GET', '/api/headset/device?connection=cable')).json;
  assert.equal(offered.quest?.name, 'Meta Quest 3');
  assert.equal(offered.setup.label, 'Immersive headset runtime');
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
  const { f, panel } = await headsetFixture(t);
  const tools = withoutAdb(panel);
  const missing = (await f.request('GET', '/api/headset/device?connection=cable')).json;
  assert.deepEqual(missing.setup, { label: PLATFORM_TOOLS_STEP.label, detail: PLATFORM_TOOLS_STEP.detail, termsUrl: PLATFORM_TOOLS_STEP.termsUrl });
  assert.equal(missing.tools, false); assert.equal(missing.problem, true); assert.match(missing.reason, /its own adb, not Meta Quest Developer Hub's/);
  const refused = await f.request('POST', '/api/headset/tools', {});
  assert.equal(refused.status, 409); assert.match(refused.json.error, /accept the license/); assert.equal(tools.installed, false);
  const started = await f.request('POST', '/api/headset/tools', { acceptTerms: true });
  assert.equal(started.status, 202, JSON.stringify(started.json));
  assert.equal((await panel.jobs.wait(panel.jobs.get(started.json.id))).state, 'done');
  assert.deepEqual(tools.accepted, [true]);
  assert.deepEqual((await f.request('GET', '/api/headset/device?connection=cable')).json, { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null, problem: false });
  assert.equal((await f.request('POST', '/api/headset/tools', { acceptTerms: true })).status, 409, 'an installed step is not installed again');
});

test('the Run tab offers Install for a missing adb, shows other problems in a warning under Platform, and nothing for a Quest left unplugged', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const { f, adb, panel } = await headsetFixture(t);
  const tools = withoutAdb(panel);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
    const shown = `(() => { const box = document.querySelector('#settings [data-headset-problem]'), row = document.querySelector('#settings .settings-toolbar');
      return { text: box?.querySelector('.ds-help')?.textContent ?? box?.textContent ?? null, warning: !!box?.classList.contains('warning'),
        install: box?.querySelector('[data-headset-install]')?.textContent ?? null, chip: box?.querySelector('.state')?.textContent ?? null,
        below: !!box && box.getBoundingClientRect().top >= row.getBoundingClientRect().bottom,
        platform: row?.querySelector('[aria-label="Platform"] [aria-pressed="true"]')?.textContent ?? null,
        asking: document.querySelector('#ask')?.open ? { title: document.querySelector('#ask-title').textContent, terms: document.querySelector('#ask-link').hidden ? null : document.querySelector('#ask-link').href } : null,
        progress: !!document.querySelector('#job-progress')?.open }; })()`;
    // The page asks for the Quest every 3 s and the panel keeps an answer for 1 s.
    const until = async (want: (seen: any) => boolean, what: string) => {
      let seen;
      for (let i = 0; i < 100; i++) { seen = await evaluate(shown); if (want(seen)) return seen; await sleep(100); }
      assert.fail(`${what}: ${JSON.stringify(seen)}`);
    };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    const none = await until(seen => seen.install !== null, 'Install for the missing adb');
    assert.deepEqual({ install: none.install, chip: none.chip, warning: none.warning, below: none.below, platform: none.platform }, { install: 'Install', chip: 'Prerequisite', warning: false, below: true, platform: 'Headset' });
    assert.match(none.text, /its own adb, not Meta Quest Developer Hub's/);
    await evaluate(`document.querySelector('[data-headset-install]').click()`);
    const license = await until(seen => seen.asking !== null, 'the license question');
    assert.deepEqual(license.asking, { title: 'Install Android platform-tools (adb)?', terms: PLATFORM_TOOLS_STEP.termsUrl });
    assert.equal(tools.installed, false, 'nothing installs before the license is accepted');
    await evaluate(`document.querySelector('#ask-ok').click()`);
    const ready = await until(seen => seen.text === null && !seen.progress, 'the Quest found once the step is installed');
    assert.deepEqual(tools.accepted, [true]); assert.equal(ready.platform, 'Headset');
    adb.quest.state = 'unauthorized';
    const asking = await until(seen => /allow USB debugging/.test(seen.text ?? ''), 'a Quest asking to allow USB debugging in the warning');
    assert.deepEqual({ warning: asking.warning, install: asking.install, below: asking.below }, { warning: true, install: null, below: true });
    adb.quest.cable = null;
    const unplugged = await until(seen => seen.text === null, 'no warning for a Quest left unplugged');
    assert.equal(unplugged.platform, 'Headset');
  });
});
