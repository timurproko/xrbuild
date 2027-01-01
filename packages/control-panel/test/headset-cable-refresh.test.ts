import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { StandInAdb } from './fixtures/stand-in-adb.ts';
import { HeadsetLink } from '../src/headset-adb.ts';
import { questUsbCase, readQuestUsb, type QuestUsb } from '../src/headset-usb.ts';
import { HEADSET_USB_ABSENT as USB_ABSENT, HEADSET_USB_BUSY as USB_BUSY, HEADSET_USB_DEBUGGING_OFF as USB_DEBUGGING_OFF, HEADSET_USB_FAILED as USB_FAILED,
  HEADSET_USB_UNREAD as USB_UNREAD } from '../ui/shared/models/headset-notices.ts';

// The approved Cable recovery plan requires a fresh read and only a previously confirmed offline USB transport may reconnect.
test('Cable refresh bypasses cache, coalesces requests and confirms a scoped reconnect', { timeout: 15000 }, async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel;
  const adb = new StandInAdb(), run = adb.run;
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  adb.run = async (args, options) => {
    if (args[2] === 'reconnect') {
      adb.calls.push(args); entered.resolve(); await release.promise;
      adb.quest.state = 'device';
      return { code: 0, stdout: '', stderr: '' };
    }
    return run(args, options);
  };
  panel.headsetAdb = async () => new HeadsetLink({ run: adb.run, wifi: { read: async () => null, write: async () => {} } });
  assert.equal((await panel.headsetStatus('cable')).quest?.transport, 'usb');
  adb.quest.state = 'offline';
  const first = panel.refreshCableStatus(), second = panel.refreshCableStatus();
  assert.equal(first, second);
  await entered.promise;
  assert.deepEqual(adb.calls.filter(args => args[2] === 'reconnect'), [['-s', '2G0YC1ZF8K03EY', 'reconnect']]);
  release.resolve();
  assert.equal((await first).quest?.transport, 'usb');
});

test('Cable refresh never reconnects an absent, unconfirmed, unauthorized, busy or ambiguous device', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel;
  const adb = new StandInAdb(), original = adb.run;
  let extra = false;
  adb.run = async (args, options) => {
    const result = await original(args, options);
    if (extra && args[0] === 'devices') return { ...result, stdout: result.stdout + 'OTHER123 device usb:1-2 product:sdk model:Pixel transport_id:5\r\n' };
    return result;
  };
  panel.headsetAdb = async () => new HeadsetLink({ run: adb.run, wifi: { read: async () => null, write: async () => {} } });
  adb.quest.state = 'offline';
  await panel.refreshCableStatus();
  adb.quest.state = 'device'; await panel.headsetStatus('cable', true);
  adb.quest.cable = null; await panel.refreshCableStatus();
  adb.quest.cable = '2G0YC1ZF8K03EY'; adb.quest.state = 'unauthorized'; await panel.refreshCableStatus();
  adb.quest.state = 'offline'; extra = true; await panel.refreshCableStatus(); extra = false;
  await new HeadsetLink({ run: adb.run, wifi: { read: async () => null, write: async () => {} } }).reconnectOfflineCable('2G0YC1ZF8K03EY', () => false);
  assert.deepEqual(adb.calls.filter(args => args[2] === 'reconnect'), []);
});

test('the application-owned WiFi transition invalidates Cable before and after tcpip', async () => {
  const adb = new StandInAdb(), transitions: Array<{ finished: boolean; tcpip: number }> = [];
  const headset = new HeadsetLink({ run: adb.run, wifi: { read: async () => null, write: async () => {} },
    cableTransition: finished => transitions.push({ finished, tcpip: adb.calls.filter(args => args.includes('tcpip')).length }) });
  await headset.connect('wifi', () => {});
  assert.deepEqual(transitions, [{ finished: false, tcpip: 0 }, { finished: true, tcpip: 1 }]);
});

test('a Cable selection replaces an in-flight older inventory', { timeout: 15000 }, async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel;
  const adb = new StandInAdb(), run = adb.run;
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  let first = true;
  adb.run = async (args, options) => {
    if (args[0] === 'devices' && first) {
      first = false;
      const old = await run(args, options);
      entered.resolve(); await release.promise; return old;
    }
    return run(args, options);
  };
  panel.headsetAdb = async () => new HeadsetLink({ run: adb.run, wifi: { read: async () => null, write: async () => {} } });
  const old = panel.headsetStatus('cable');
  await entered.promise;
  adb.quest.cable = null;
  const current = await panel.headsetStatus('cable', true);
  assert.equal(current.quest, null);
  release.resolve();
  assert.equal((await old).quest, null);
});

// Windows' USB list as Get-PnpDevice answers it, whole instance ids included: the reading keeps only vendor, product and interface.
type Function = [name: string, cls: string, present: boolean, error: number, id: string];
const windows = (...functions: Function[]) => readQuestUsb(JSON.stringify(functions.map(([n, c, p, e, i]) => ({ n, c, s: !p ? 'Unknown' : e ? 'Error' : 'OK', p, e, i }))));
const COMPOSITE: Function = ['USB Composite Device', 'USB', true, 0, 'USB\\VID_2833&PID_5013\\2G0YC1ZF8K03EY'];
const ADB_INTERFACE: Function = ['Reality Labs Composite ADB Interface', 'RealityLabsUsbDeviceClass', true, 0, 'USB\\VID_2833&PID_5013&MI_03\\7&1A2B3C&0&0003'];
const remembered = (entry: Function): Function => [entry[0], entry[1], false, 45, entry[4]];

async function pressFixture(t: TestContext, usb: QuestUsb, setUp: (adb: StandInAdb) => void) {
  const f = await componentSettingsFixture(t), panel = f.server.panel, adb = new StandInAdb();
  setUp(adb);
  panel.headsetAdb = async () => new HeadsetLink({ run: adb.run, wifi: { read: async () => null, write: async () => {} } });
  panel.questUsb = async () => usb;
  const logged = t.mock.method(console, 'log', () => {});
  const press = async () => {
    const status = await panel.refreshCableStatus(), lines = logged.mock.calls.map(call => String(call.arguments[0]));
    return { status, line: lines.findLast(line => line.includes('[panel] Disconnected press: ')) ?? '', all: lines.join('\n') };
  };
  const recoveries = () => adb.calls.filter(args => args[0] === 'kill-server' || args[2] === 'usb');
  return { panel, adb, press, recoveries };
}

test('the Disconnected press restarts adb when Windows still has the Quest ADB interface, and logs the reading without serials', { timeout: 15000 }, async t => {
  const { adb, press } = await pressFixture(t, windows(COMPOSITE, ADB_INTERFACE), adb => {
    Object.assign(adb, { serverLostUsb: true, wifiLink: '192.168.1.42:5555' }); adb.quest.listening = true;
  });
  const { status, line, all } = await press();
  assert.equal(status.quest?.transport, 'usb');
  assert.deepEqual(adb.calls.filter(args => args[0].endsWith('-server')), [['kill-server'], ['start-server']]);
  assert.match(line, /\[panel\] Disconnected press: adb: Wi-Fi 1 device \(Quest_3\) \| server: 37\.0\.4-14542204, USB NATIVE \| Windows: USB Composite Device present OK \(VID_2833&PID_5013\); Reality Labs Composite ADB Interface present OK \(VID_2833&PID_5013&MI_03\) \| case: adb \| action: adb server restarted \| result: Connected$/);
  assert.doesNotMatch(all, /2G0YC1ZF8K03EY|192\.168\.1\.42|7&1A2B3C/);
});

test('the Disconnected press changes nothing while adb is in use, and says so', { timeout: 15000 }, async t => {
  const { panel, press, recoveries } = await pressFixture(t, windows(COMPOSITE, ADB_INTERFACE), adb => { adb.serverLostUsb = true; });
  Object.defineProperty(panel, 'debugTestHeld', { value: true });
  const { status, line } = await press();
  assert.deepEqual([status.quest, status.usbNotice], [null, USB_BUSY]);
  assert.deepEqual(recoveries(), []);
  assert.match(line, /\| case: adb \| action: none, adb in use \| result: Disconnected: /);
});

test('the Disconnected press asks a Quest it still reaches over Wi-Fi to put adb back on USB', { timeout: 15000 }, async t => {
  const { adb, press, recoveries } = await pressFixture(t, windows(remembered(COMPOSITE), remembered(ADB_INTERFACE)), adb => {
    Object.assign(adb, { usbDropped: true, wifiLink: '192.168.1.42:5555' }); adb.quest.listening = true;
  });
  const { status, line } = await press();
  assert.equal(status.quest?.transport, 'usb');
  assert.deepEqual(recoveries(), [['-s', '192.168.1.42:5555', 'usb']]);
  assert.equal(adb.wifiLink, null, 'ADB over Wi-Fi is off until the next Wi-Fi Play');
  assert.match(line, /\| Windows: USB Composite Device remembered Unknown error 45 \(VID_2833&PID_5013\); .* \| case: absent \| action: asked the Wi-Fi Quest to restart adb on USB \| result: Connected$/);
});

test('with no software way left the Disconnected press names the case in one line', { timeout: 30000 }, async t => {
  const noDriver: Function = ['Reality Labs Composite XRSP Interface', 'RealityLabsUsbDeviceClass', true, 28, 'USB\\VID_2833&PID_5013&MI_00\\7&1A2B3C&0&0000'];
  assert.equal(questUsbCase(windows(COMPOSITE, noDriver, ADB_INTERFACE)), 'adb', 'another interface without a driver does not hide a working ADB interface');
  const cases: Array<[QuestUsb, string, string]> = [
    [windows(COMPOSITE, noDriver), USB_DEBUGGING_OFF, 'no-adb'],
    [windows(remembered(COMPOSITE), remembered(ADB_INTERFACE)), USB_ABSENT, 'absent'],
    [windows([COMPOSITE[0], COMPOSITE[1], true, 43, COMPOSITE[4]]), USB_FAILED, 'failed'],
    [{ entries: null }, USB_UNREAD, 'unread'],
  ];
  for (const [usb, notice, where] of cases) {
    const { press, recoveries } = await pressFixture(t, usb, adb => { adb.quest.cable = null; });
    const { status, line } = await press();
    assert.deepEqual([status.quest, status.problem, status.usbNotice], [null, false, notice], where);
    assert.deepEqual(recoveries(), [], where);
    assert.match(line, new RegExp(`\\| case: ${where} \\| action: none \\| result: Disconnected: `), where);
  }
});
