import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { StandInAdb } from './fixtures/stand-in-adb.ts';
import { HeadsetLink } from '../src/headset-adb.ts';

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
