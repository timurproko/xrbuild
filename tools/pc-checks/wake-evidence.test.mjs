// Intent: the wake check (PC check 15) credits Play with waking a sleeping Quest only for one attempt the run log shows in
// order, from the first power reading through the admitted page and the hand-back, and keeps a wearer's answer when the
// run ends later. The lines are the panel's own: HeadsetRunTiming's "[Headset timing] <label> +<ms>ms from click" written
// through HostRunner.note, with the labels HeadsetWake and Panel.openOnHeadset mark.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { survivalLine, wakeAttempt } from './wake-evidence.mjs';

const timing = (label, ms) => `[panel] [Headset timing] ${label} +${ms}ms from click`;
const sleptThenWoke = [
  timing('headset power asleep/sleep', 702), timing('headset asleep, put-on simulated', 731),
  timing('headset power awake/standby', 1745), timing('headset power awake/running', 3760), timing('headset awake', 3760),
];

test('a put-on the headset did not acknowledge is never credited as Play waking it, even when an awake reading follows', () => {
  const lines = [timing('headset power asleep/sleep', 702), timing('headset asleep, put-on not sent', 733), ...sleptThenWoke.slice(2),
    timing('VIEW sent', 3912), timing('manual page ready', 6120), timing('proximity sensor handed back', 6305)];
  const attempt = wakeAttempt(lines);
  assert.equal(attempt.asleep, true);
  assert.equal(attempt.qualified, false);
  assert.match(attempt.reason, /did not acknowledge the put-on/);
});

test('a hand-back before any page, or a page that only a retry or fallback opened, is not the same attempt as the wake', () => {
  const deadline = wakeAttempt([...sleptThenWoke, timing('VIEW sent', 3912), timing('proximity sensor handed back', 63912),
    timing('VIEW sent', 66010), timing('manual page ready', 68100)]);
  assert.equal(deadline.qualified, false);
  assert.match(deadline.reason, /handed back before any page was admitted/);
  assert.equal(deadline.page, 'Meta Browser', 'the page the fallback opened is still reported on its own');
  const retried = wakeAttempt([...sleptThenWoke, timing('VIEW sent', 3912), timing('XR Build Dev crash confirmed', 5200),
    timing('VIEW sent', 6300), timing('loaded', 8400), timing('proximity sensor handed back', 8590)]);
  assert.equal(retried.qualified, false);
  assert.match(retried.reason, /admitted only after 2 launches/);
});

// XR2-1204: a hand-back the panel logged as failed is the attempt's own result broken, which fails the run; a missing one is not.
test('a hand-back the panel logged as failed after the admitted page is marked failed, and one not logged is not', () => {
  const page = [...sleptThenWoke, timing('VIEW sent', 3912), timing('manual page ready', 6120)];
  const failed = wakeAttempt([...page, timing('proximity hand-back failed', 6305)]);
  assert.deepEqual([failed.qualified, failed.handBackFailed, failed.reason], [false, true, 'the hand-back after the admitted page failed']);
  const missing = wakeAttempt(page);
  assert.deepEqual([missing.qualified, missing.handBackFailed], [false, false]);
  assert.equal(wakeAttempt([...page, timing('proximity sensor handed back', 6305)]).handBackFailed, false);
});

test('a wearer\'s answer stays in the survival result when the run ends after it', () => {
  const line = survivalLine({ waitS: 240, endedAtS: null, phase: 'running', lease: false, wearer: 'yes', sensor: 'handed back' }, 'idle');
  assert.match(line, /^Survival after hand-back: after a timed 4-minute wait/);
  assert.match(line, /the wearer saw the app drawing; the run ended later \(idle\), after this observation\.$/);
  assert.doesNotMatch(line, /not measured/);
});
