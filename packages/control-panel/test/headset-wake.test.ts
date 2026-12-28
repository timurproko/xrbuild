// Play on a sleeping Quest (the captain's ask on XR2-763, part g-wake-on-play): reading the power state, waking by the
// simulated put-on and handing the sensor back, against a stand-in Quest. No real headset is touched.
import assert from 'node:assert/strict';
import test from 'node:test';
import { HeadsetLink, parseHeadsetPower, type HeadsetPower } from '../src/headset-adb.ts';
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
    ['', 'unknown'],
    ['Can\'t find service: power', 'unknown'],
  ];
  for (const [text, expected] of cases) assert.equal(parseHeadsetPower(text), expected, text);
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
function quest(readings: Array<HeadsetPower | 'throw'>, options: { refuse?: boolean; handBackFails?: boolean } = {}) {
  const calls: string[] = [], world = { live: true, taken: 0, released: [] as boolean[], readings: [...readings] };
  const source: HeadsetWakeSource = {
    power: async () => {
      calls.push('power');
      const next = world.readings.length > 1 ? world.readings.shift()! : world.readings[0];
      if (next === 'throw') throw new Error('adb gone');
      return next;
    },
    simulateWorn: async () => { calls.push('worn'); return !options.refuse; },
    handBack: async () => { calls.push('back'); return !options.handBackFails; },
  };
  const wake = new HeadsetWake(source, { live: () => world.live, taken: () => { world.taken++; }, released: ok => { world.released.push(ok); }, pollMs: 5 });
  return { wake, calls, world };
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
