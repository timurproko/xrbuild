import test from 'node:test';
import assert from 'node:assert/strict';
import { headsetWear } from './headset-wear.mjs';

// The wearer request limits one total block, not five minutes for each step or each relaunch.
for (const [check, limit] of [['mode', 120000], ['headset-package', 120000], ['render', 300000]]) {
  test(`${check}: only wearing starts the deadline, and a later step cannot reset it`, t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const instructions = [];
    const wear = headsetWear(check, text => instructions.push(text));
    t.mock.timers.tick(600000);
    assert.equal(wear.signal.aborted, false, 'preparation is off-head');
    wear.begin();
    t.mock.timers.tick(limit - 1);
    wear.begin();
    assert.equal(wear.signal.aborted, false);
    t.mock.timers.tick(2);
    assert.equal(wear.signal.reason, wear.expired);
    assert.deepEqual(instructions, ['Take off the headset. Wear limit reached.']);
    assert.throws(() => wear.begin(), { message: wear.expired.message });
  });
}

test('removing the headset before the package server wait disarms the wearer deadline', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const instructions = [];
  const wear = headsetWear('headset-package', text => instructions.push(text));
  wear.begin();
  wear.end();
  t.mock.timers.tick(600000);
  assert.equal(wear.signal.aborted, false);
  assert.deepEqual(instructions, ['You can take off the headset.']);
});
