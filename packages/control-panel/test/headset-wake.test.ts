// Play on a sleeping Quest (the captain's ask on XR2-763, part g-wake-on-play): reading the power state, waking by the
// simulated put-on and handing the sensor back, against a stand-in Quest. No real headset is touched.
import assert from 'node:assert/strict';
import test from 'node:test';
import { HeadsetLink, readHeadsetPower, type HeadsetPower } from '../src/headset-adb.ts';
import { HeadsetWake, type HeadsetWakeSource } from '../src/headset-startup.ts';
import { StandInAdb } from './fixtures/stand-in-adb.ts';

const SERIAL = '2G0YC1ZF8K03EY';

test('only Meta RUNNING or Android Awake with no Meta state counts as awake; STANDBY and any sleeping word wins', () => {
  const cases: Array<[string, HeadsetPower]> = [
    ['mWakefulness=Awake\n', 'awake'],
    ['mWakefulness=Asleep\n', 'asleep'],
    ['mWakefulness=Dozing\n', 'asleep'],
    ['mWakefulness=Awake\n  VrPowerState: STANDBY\n', 'asleep'],
    ['mWakefulness=Awake\n  VrPowerState: RUNNING\n', 'awake'],
    ['mWakefulness=Awake\n  VrPowerState: SLEEP\n', 'asleep'],
    ['mWakefulness=Asleep\n  VrPowerState: RUNNING\n', 'asleep'],
    ['mWakefulness=Unknown\n', 'unknown'],
    ['mWakefulness=Dreaming\n', 'unknown'],
    ['', 'unknown'],
    ['Can\'t find service: power', 'unknown'],
  ];
  for (const [text, expected] of cases) assert.equal(readHeadsetPower(text).state, expected, text);
});

test('the link reads power only through dumpsys and sends Meta\'s two proximity broadcasts', async () => {
  const adb = new StandInAdb(), quest = new HeadsetLink({ run: adb.run, wifi: { read: async () => null, write: async () => {} } });
  adb.power = 'asleep';
  assert.equal(await quest.power(SERIAL), 'asleep');
  assert.equal(await quest.simulateWorn(SERIAL), true);
  assert.equal(await quest.power(SERIAL), 'awake');
  assert.equal(await quest.handBackProximity(SERIAL), true);
  assert.deepEqual(adb.proximity, ['com.oculus.vrpowermanager.prox_close', 'com.oculus.vrpowermanager.automation_disable']);
  assert.deepEqual(adb.calls.map(call => call.slice(2, 4).join(' ')), ['shell dumpsys', 'shell am', 'shell dumpsys', 'shell am']);
  adb.power = 'unreadable';
  assert.equal(await quest.power(SERIAL), 'unknown');
  adb.refuseProximity = true;
  assert.equal(await quest.simulateWorn(SERIAL), false);
});

/** A Quest as the wake gate sees it: readings in order, the last one repeating, and every call recorded. */
function quest(readings: Array<HeadsetPower | 'throw'>, options: { refuse?: boolean; handBackFails?: boolean; takenFails?: boolean; slowRead?: Promise<void>; slowTaken?: Promise<void> } = {}) {
  const calls: string[] = [], events: string[] = [], world = { live: true, taken: 0, released: [] as boolean[], readings: [...readings] };
  const source: HeadsetWakeSource = {
    power: async () => {
      calls.push('power');
      if (options.slowRead && calls.filter(call => call === 'power').length === 2) await options.slowRead;
      const next = world.readings.length > 1 ? world.readings.shift()! : world.readings[0];
      if (next === 'throw') throw new Error('adb gone');
      return { state: next, words: next };
    },
    simulateWorn: async () => { calls.push('worn'); return !options.refuse; },
    handBack: async () => { calls.push('back'); return !options.handBackFails; },
  };
  const wake = new HeadsetWake(source, { live: () => world.live, taken: async () => { await options.slowTaken; if (options.takenFails) throw new Error('disk full'); world.taken++; }, released: ok => { world.released.push(ok); }, event: name => events.push(name), pollMs: 5 });
  return { wake, calls, world, events };
}

test('an awake or unreadable headset passes after one read, with no broadcast and nothing to hand back', async () => {
  for (const reading of ['awake', 'unknown', 'throw'] as const) {
    const { wake, calls, world } = quest([reading]);
    assert.equal(await wake.untilAwake(), true, reading);
    await wake.release();
    assert.deepEqual(calls, ['power'], reading);
    assert.equal(world.taken, 0);
    assert.deepEqual(world.released, []);
  }
});

test('asleep then standby then awake: one put-on broadcast, polling until awake, then a hand-back after release', async () => {
  const { wake, calls, world } = quest(['asleep', 'asleep', 'asleep', 'asleep', 'awake']);
  assert.equal(await wake.untilAwake(), true);
  assert.deepEqual(calls, ['power', 'worn', 'power', 'power', 'power', 'power']);
  assert.equal(world.taken, 1);
  await wake.release(); await wake.release();
  assert.deepEqual(calls.slice(-1), ['back']);
  assert.deepEqual(world.released, [true], 'handing back twice is one hand-back');
});

test('an unreadable reading while asleep keeps waiting; a refused broadcast is sent again and the wait still ends awake', async () => {
  const { wake, calls } = quest(['asleep', 'throw', 'unknown', 'asleep', 'asleep', 'asleep', 'asleep', 'awake'], { refuse: true });
  assert.equal(await wake.untilAwake(), true);
  assert.ok(calls.filter(call => call === 'worn').length >= 2, 'refusal does not give up on waking');
});

test('Stop or a lost connection while waiting ends it with false and hands the sensor back once', async () => {
  const { wake, calls, world } = quest(['asleep']);
  const waiting = wake.untilAwake();
  await new Promise(resolve => setTimeout(resolve, 40));
  world.live = false;
  assert.equal(await waiting, false);
  await wake.close();
  assert.equal(calls.filter(call => call === 'back').length, 1);
  assert.equal(await wake.untilAwake(), false, 'a closed gate never lets a start through');
});

test('a hand-back the headset cannot receive is reported as not handed back, so the caller keeps its record', async () => {
  const { wake, world } = quest(['asleep', 'awake'], { handBackFails: true });
  assert.equal(await wake.untilAwake(), true);
  await wake.release();
  assert.deepEqual(world.released, [false]);
});

test('a second start after hand-back reads again and wakes a headset that fell asleep meanwhile', async () => {
  const { wake, calls } = quest(['asleep', 'awake', 'asleep', 'awake']);
  assert.equal(await wake.untilAwake(), true);
  await wake.release();
  assert.equal(await wake.untilAwake(), true);
  assert.equal(calls.filter(call => call === 'worn').length, 2);
});

test('a Stop during a power read never sends a late put-on after the hand-back', async () => {
  const gate = Promise.withResolvers<void>();
  // Readings: asleep (first), then the poll that is still in flight when Stop arrives.
  const { wake, calls, world } = quest(['asleep', 'asleep'], { refuse: true, slowRead: gate.promise });
  const waiting = wake.untilAwake();
  while (calls.filter(call => call === 'power').length < 2) await new Promise(resolve => setTimeout(resolve, 2));
  world.live = false;
  const closing = wake.close();
  gate.resolve();
  assert.equal(await waiting, false);
  await closing;
  assert.deepEqual(calls.filter(call => call !== 'power'), ['worn', 'back'], 'one put-on before Stop, none after the hand-back');
});

test('a proximity record that cannot be saved means no put-on is sent, and the wait still ends when the headset is awake', async () => {
  const { wake, calls } = quest(['asleep', 'asleep', 'awake'], { takenFails: true });
  assert.equal(await wake.untilAwake(), true);
  assert.ok(!calls.includes('worn'), 'nothing is broadcast without a saved record');
  await wake.release();
  assert.ok(!calls.includes('back'));
});

test('a hand-back whose record cannot be cleared still resolves, so a detached release never rejects', async () => {
  const world = { live: true };
  const wake = new HeadsetWake({ power: async () => ({ state: 'asleep', words: 'asleep' }), simulateWorn: async () => true, handBack: async () => true },
    { live: () => world.live, taken: () => {}, released: () => { throw new Error('unlink failed'); }, pollMs: 5 });
  void wake.untilAwake();
  await new Promise(resolve => setTimeout(resolve, 30));
  world.live = false;
  await assert.doesNotReject(wake.close());
});

test('a reading taken long before the open is read again; a fresh one is used as given', async () => {
  const reads: string[] = [];
  const source: HeadsetWakeSource = { power: async () => { reads.push('read'); return { state: 'awake', words: 'awake' }; }, simulateWorn: async () => true, handBack: async () => true };
  const wake = new HeadsetWake(source, { live: () => true, taken: () => {}, released: () => {} });
  assert.equal(await wake.untilAwake({ reading: Promise.resolve({ state: 'awake', words: 'awake' }), at: Date.now() }), true);
  assert.deepEqual(reads, [], 'a fresh reading adds no adb call');
  assert.equal(await wake.untilAwake({ reading: Promise.resolve({ state: 'awake', words: 'awake' }), at: Date.now() - 5_000 }), true);
  assert.deepEqual(reads, ['read'], 'a stale reading is replaced');
});

test('a Stop while the record is being saved sends no put-on, and the hold is still handed back', async () => {
  const gate = Promise.withResolvers<void>();
  const { wake, calls, world } = quest(['asleep', 'asleep'], { slowTaken: gate.promise });
  const waiting = wake.untilAwake();
  await new Promise(resolve => setTimeout(resolve, 20)); // the read is done and the record write is pending
  world.live = false;
  gate.resolve();
  assert.equal(await waiting, false);
  await wake.close();
  assert.deepEqual(calls.filter(call => call !== 'power'), ['back'], 'handed back, never put on');
});

test('the first reading is logged even when it was read earlier in the run', async () => {
  const { wake, events } = quest(['awake']);
  await wake.untilAwake({ reading: Promise.resolve({ state: 'asleep', words: 'asleep/sleep' }), at: Date.now() }).catch(() => {});
  assert.equal(events[0], 'headset power asleep/sleep');
});

test('after the no-page deadline the sensor is back and no later attempt takes it again; Play goes on only while the headset is not known asleep', async () => {
  const { wake, calls } = quest(['asleep', 'asleep', 'awake']);
  const waiting = wake.untilAwake();
  await new Promise(resolve => setTimeout(resolve, 20));
  await wake.expire();
  assert.equal(await waiting, true, 'the waiting attempt reads again and the headset is awake');
  const before = calls.filter(call => call === 'worn').length;
  assert.equal(await wake.untilAwake(), true, 'a later attempt starts without a put-on');
  assert.equal(calls.filter(call => call === 'worn').length, before);
  assert.equal(calls.filter(call => call === 'back').length, 1);
});

test('after the no-page deadline a known-sleeping start keeps waiting, unreadable included, sends no put-on and opens only on a positive awake reading', async () => {
  const { wake, calls, world } = quest(['asleep']);
  const waiting = wake.untilAwake();
  await new Promise(resolve => setTimeout(resolve, 20));
  const worn = calls.filter(call => call === 'worn').length;
  await wake.expire();
  const retry = wake.untilAwake();
  const settled = { waiting: false, retry: false };
  void waiting.then(() => { settled.waiting = true; }); void retry.then(() => { settled.retry = true; });
  world.readings = ['throw'];
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.deepEqual(settled, { waiting: false, retry: false }, 'both still launching: asleep and unreadable are not awake');
  world.readings = ['awake'];
  assert.deepEqual(await Promise.all([waiting, retry]), [true, true]);
  assert.equal(calls.filter(call => call === 'worn').length, worn, 'no put-on after the deadline');
});

test('Stop after the no-page deadline ends a start that is still waiting on a sleeping headset', async () => {
  const { wake, world } = quest(['asleep']);
  const waiting = wake.untilAwake();
  await new Promise(resolve => setTimeout(resolve, 20));
  await wake.expire();
  world.live = false;
  assert.equal(await waiting, false);
});

test('the no-page deadline during the record write sends no put-on, and the hold is handed back', async () => {
  const gate = Promise.withResolvers<void>();
  const { wake, calls, world } = quest(['asleep'], { slowTaken: gate.promise });
  const waiting = wake.untilAwake();
  await new Promise(resolve => setTimeout(resolve, 20));
  const expiring = wake.expire();
  gate.resolve();
  await expiring;
  assert.deepEqual(calls.filter(call => call !== 'power'), ['back'], 'handed back, never put on');
  world.live = false;
  assert.equal(await waiting, false, 'still waiting for a positive awake reading until Stop');
});
