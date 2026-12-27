// The headset run's adb handling against a stand-in Quest: which adb it uses, the status the Run tab shows, the Cable and
// Wi-Fi connections (including switching Wi-Fi on through the cable), the ports carried to the headset and the launch into XR.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { HeadsetLink, parseDevices, pinnedAdb } from '../src/headset-adb.ts';
import { QUEST_RUNTIME, StandInAdb } from './fixtures/stand-in-adb.ts';

const link = (adb: StandInAdb | null, saved: { value: string | null } = { value: null }) => new HeadsetLink({
  run: adb?.run ?? null, hold: adb?.hold,
  wifi: { read: async () => saved.value, write: async address => { saved.value = address; } },
});
const SERIAL = '2G0YC1ZF8K03EY';

test('adb devices -l is read for the Quest and its link (Meta VR Developer Hub session, Dec 25)', () => {
  const output = 'List of devices attached\r\n2G0YC1ZF8K03EY       device usb:1-1 product:eureka model:Quest_3 device:eureka transport_id:1\r\n192.168.1.42:5555     device product:eureka model:Quest_3 device:eureka transport_id:2\r\nemulator-5554 device product:sdk model:Pixel\r\n\r\n';
  assert.deepEqual(parseDevices(output).map(({ serial, transport, model }) => [serial, transport, model]),
    [[SERIAL, 'usb', 'Quest_3'], ['192.168.1.42:5555', 'wifi', 'Quest_3'], ['emulator-5554', 'usb', 'Pixel']]);
});

// A problem is what the Run tab shows in the open: the captain's Quest, connected in Developer Hub, read only
// "No Quest connected" while the reason (no adb installed) sat in a tooltip (Dec 25).
test('the status names the one Quest, or says why none can run and whether that is a problem to fix', async () => {
  const adb = new StandInAdb();
  assert.deepEqual(await link(adb).status('cable'), { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null, problem: false });
  adb.quest.state = 'unauthorized';
  const asking = await link(adb).status('cable');
  assert.match(asking.reason!, /allow USB debugging \(it shows unauthorized\)/); assert.equal(asking.problem, true);
  adb.quest.cable = null;
  const none = await link(adb).status('cable');
  assert.equal(none.quest, null); assert.match(none.reason!, /Plug in the Quest/); assert.equal(none.problem, false);
  const noAdb = await link(null).status('cable');
  assert.equal(noAdb.tools, false); assert.equal(noAdb.reason, 'Install Android tools on this PC to use a headset. On the Build tab, press Setup and install Android platform-tools (adb).'); assert.equal(noAdb.problem, true);
});

test('a Quest still asking to allow USB debugging blocks a cable run with that reason, not a plug-in hint', async () => {
  const adb = new StandInAdb();
  adb.quest.state = 'unauthorized';
  await assert.rejects(link(adb).connect('cable', () => {}), /allow USB debugging/);
});

test('Headset setup\'s adb is its platform-tools step\'s, else the one in its Android SDK, and none before either is installed', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'headset-adb' }), config = path.join(workspace, 'config', 'plugins', 'platform-headset');
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const tools = path.join(config, 'tools', 'platform-tools-37.0.4'), sdk = path.join(config, 'tools', 'android-sdk');
  for (const folder of [tools, path.join(sdk, 'platform-tools')]) { await mkdir(folder, { recursive: true }); await writeFile(path.join(folder, exe), ''); }
  const record = (value: object) => writeFile(path.join(config, 'installed.json'), JSON.stringify(value, null, 2) + '\n');
  assert.equal(await pinnedAdb(workspace), null);
  // The record shapes Headset setup's install steps write (embedded/plugins/platform-headset/packager/src/install.mjs).
  const androidSdk = { version: '22.0', path: sdk, packages: ['platform-tools', 'build-tools;36.1.0', 'platforms;android-36'] };
  await record({ androidSdk });
  assert.equal(await pinnedAdb(workspace), path.join(sdk, 'platform-tools', exe));
  await record({ androidSdk, platformTools: { version: '37.0.4', path: tools } });
  assert.equal(await pinnedAdb(workspace), path.join(tools, exe));
});

test('Wi-Fi mode shows the Quest on the cable, then the Wi-Fi link, and reconnects the saved address without the cable', async () => {
  const adb = new StandInAdb(), saved = { value: null as string | null }, headset = link(adb, saved);
  assert.equal((await headset.status('wifi')).quest?.transport, 'usb');
  assert.equal(await headset.connect('wifi', () => {}), '192.168.1.42:5555');
  assert.equal(saved.value, '192.168.1.42:5555');
  assert.deepEqual(adb.calls.filter(call => call.includes('tcpip') || call[0] === 'connect').map(call => call.join(' ')), [`-s ${SERIAL} tcpip 5555`, 'connect 192.168.1.42:5555']);
  adb.quest.cable = null;
  assert.equal((await headset.status('wifi')).quest?.transport, 'wifi');
  // The link drops (the Quest slept); the saved address brings it back with no cable.
  adb.wifiLink = null;
  assert.equal(await link(adb, saved).connect('wifi', () => {}), '192.168.1.42:5555');
  adb.quest.listening = false; adb.wifiLink = null;
  assert.match((await link(adb, saved).status('wifi')).reason!, /USB cable once/);
});

test('Cable mode runs on the cable Quest and refuses when only Wi-Fi is left', async () => {
  const adb = new StandInAdb();
  adb.wifiLink = '192.168.1.42:5555';
  assert.equal(await link(adb).connect('cable', () => {}), SERIAL);
  adb.quest.cable = null;
  await assert.rejects(link(adb).connect('cable', () => {}), /Plug in the Quest/);
});

// The approved Headset Run design replaces the broadcast and never falls back to a flat window.
test('the admitted loopback app goes to the explicit immersive activity and Android refusal opens no fallback', async () => {
  const adb = new StandInAdb(), headset = link(adb), page = new URL('http://127.0.0.1:5181/preview/app/?app-immersive-run=private');
  await headset.launch(SERIAL, page, QUEST_RUNTIME);
  assert.deepEqual(adb.calls[0], ['-s', SERIAL, 'shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW',
    '-n', 'com.igalia.wolvic/com.igalia.wolvic.VRBrowserActivity', '-d', `'${page.href}'`, '--ez', 'launch_immersive', 'true',
    '--ez', 'hide_webxr_interstitial', 'true', '--ez', 'hide_whats_new', 'true', '--es', 'launch_immersive_element_xpath', `'//*[@data-app-immersive-entry]'`]);
  await headset.closePage(SERIAL, QUEST_RUNTIME);
  adb.rejectLaunch = true;
  await assert.rejects(headset.launch(SERIAL, page, QUEST_RUNTIME), error => error instanceof Error && /Android did not start/.test(error.message) && !error.message.includes('private'));
  await assert.rejects(headset.launch(SERIAL, new URL('http://192.168.1.42:5181/'), QUEST_RUNTIME), /only the panel’s local/);
  assert.equal(adb.calls.length, 3);
  assert.equal(adb.activity, null);
});

test('the approved owned-route cleanup leaves an existing reverse on the Quest intact', async () => {
  const adb = new StandInAdb(), headset = link(adb);
  await headset.reverse(SERIAL, [5300]);
  await assert.rejects(headset.reverse(SERIAL, [5181, 5300]), /cannot rebind/);
  assert.deepEqual([...adb.reversed], [5300]);
  await headset.reverse(SERIAL, [5181]);
  adb.remapped.set(5181, 5182);
  await headset.unreverse(SERIAL, [5181]);
  assert.deepEqual([...adb.reversed], [5300, 5181], 'cleanup does not remove a changed tuple');
});
