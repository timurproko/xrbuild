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
// (no adb installed by Headset setup) sat in a hover tooltip (Dec 25): a reason to fix now shows in the open.
test('the Run tab shows what blocks finding a Quest in a warning under Platform, and nothing for a Quest left unplugged', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const { f, adb, panel } = await headsetFixture(t);
  const working = panel.headsetAdb;
  panel.headsetAdb = async () => new HeadsetLink({ run: null, wifi: { read: async () => null, write: async () => {} } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
    const shown = `(() => { const box = document.querySelector('#settings [data-headset-problem]'), row = document.querySelector('#settings .settings-toolbar');
      return { warning: box?.textContent ?? null, below: !!box && box.getBoundingClientRect().top >= row.getBoundingClientRect().bottom,
        status: document.querySelector('#settings .headset-status')?.textContent ?? null }; })()`;
    // The page asks for the Quest every 3 s and the panel keeps an answer for 1 s.
    const until = async (want: (seen: any) => boolean, what: string) => {
      let seen;
      for (let i = 0; i < 100; i++) { seen = await evaluate(shown); if (want(seen)) return seen; await sleep(100); }
      assert.fail(`${what}: ${JSON.stringify(seen)}`);
    };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    const none = await until(seen => seen.warning !== null, 'the missing adb in a warning');
    assert.match(none.warning, /install Android platform-tools \(adb\)/); assert.equal(none.below, true); assert.equal(none.status, 'No Quest connected');
    panel.headsetAdb = working;
    adb.quest.state = 'unauthorized';
    const asking = await until(seen => /allow USB debugging/.test(seen.warning ?? ''), 'a Quest asking to allow USB debugging in the warning');
    assert.equal(asking.below, true);
    adb.quest.cable = null;
    const unplugged = await until(seen => seen.warning === null, 'no warning for a Quest left unplugged');
    assert.equal(unplugged.status, 'No Quest connected');
  });
});
