// The headset run's adb handling against a stand-in Quest: the status the Run tab shows, the Cable and Wi-Fi connections
// (including switching Wi-Fi on through the cable), the ports carried to the headset and the launch into XR.
import assert from 'node:assert/strict';
import test from 'node:test';
import { HeadsetLink, parseDevices } from '../src/headset-adb.ts';
import { StandInAdb } from './fixtures/stand-in-adb.ts';

const link = (adb: StandInAdb | null, saved: { value: string | null } = { value: null }) => new HeadsetLink({
  run: adb?.run ?? null, hold: adb?.hold, settleMs: 0,
  wifi: { read: async () => saved.value, write: async address => { saved.value = address; } },
});
const SERIAL = '2G0YC1ZF8K03EY';

test('adb devices -l is read for the Quest and its link (Meta VR Developer Hub session, Dec 25)', () => {
  const output = 'List of devices attached\r\n2G0YC1ZF8K03EY       device usb:1-1 product:eureka model:Quest_3 device:eureka transport_id:1\r\n192.168.1.42:5555     device product:eureka model:Quest_3 device:eureka transport_id:2\r\nemulator-5554 device product:sdk model:Pixel\r\n\r\n';
  assert.deepEqual(parseDevices(output).map(({ serial, transport, model }) => [serial, transport, model]),
    [[SERIAL, 'usb', 'Quest_3'], ['192.168.1.42:5555', 'wifi', 'Quest_3'], ['emulator-5554', 'usb', 'Pixel']]);
});

test('the status names the one Quest, or says why none can run', async () => {
  const adb = new StandInAdb();
  assert.deepEqual(await link(adb).status('cable'), { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb' }, reason: null });
  adb.quest.state = 'unauthorized';
  assert.match((await link(adb).status('cable')).reason!, /allow USB debugging/);
  adb.quest.cable = null;
  const none = await link(adb).status('cable');
  assert.equal(none.quest, null); assert.match(none.reason!, /Plug in the Quest/);
  assert.match((await link(null).status('cable')).reason!, /platform-tools in Headset setup/);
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

test('ports are reversed to the Quest and removed again; the launch opens XR, or falls back to Quest Browser', async () => {
  const adb = new StandInAdb(), headset = link(adb), page = 'http://127.0.0.1:5181/preview/app/?app-xr=enter&a=1';
  await headset.reverse(SERIAL, [5181, 5300]);
  assert.deepEqual([...adb.reversed], [5181, 5300]);
  assert.equal(await headset.launch(SERIAL, page, () => {}), 'xr');
  assert.deepEqual(adb.browser, { url: page, xr: true });
  const broadcast = adb.calls.find(call => call.includes('broadcast'))!;
  assert.deepEqual(broadcast.slice(3, 11), ['am', 'broadcast', '-n', 'com.oculus.vrshell/.ShellControlBroadcastReceiver', '-a', 'com.oculus.vrshell.intent.action.LAUNCH', '-d', 'apk://com.oculus.browser']);
  assert.equal(broadcast.at(-1), `'ovrweb://vr?uri=${encodeURIComponent(page)}'`);
  await headset.closePage(SERIAL); await headset.unreverse(SERIAL, [5181, 5300]);
  assert.equal(adb.browser, null); assert.equal(adb.reversed.size, 0);
  adb.quest.shellLink = false;
  assert.equal(await headset.launch(SERIAL, page, () => {}), 'browser');
  assert.deepEqual(adb.browser, { url: page, xr: false });
});
