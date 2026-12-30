import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { ManualHeadsetStartup, type HeadsetReadiness } from '../src/headset-startup.ts';

// The approved Mode plan requires capability to follow the leased headset document, not a stale page.
test('live Mode capability belongs to the current headset document', () => {
  const states: HeadsetReadiness[] = [];
  const startup = new ManualHeadsetStartup('http://127.0.0.1:5182/app?app-headset-entry=manual', state => states.push(state), () => {});
  const document = randomUUID(), stranger = randomUUID(), origin = startup.address.origin;
  const report = (stage: string, owner = document, previous?: string) => startup.receive(origin, { token: startup.token, document: owner, stage, previous });
  try {
    assert.equal(report('loaded'), 204);
    assert.equal(report('mode-available', stranger), 404);
    assert.equal(report('mode-available'), 204);
    assert.equal(states.at(-1)?.modeAvailable, true);
    assert.equal(report('mode-no-ar'), 204);
    assert.equal(states.at(-1)?.modeAvailable, false);
    assert.equal(states.at(-1)?.modeUnavailableReason, 'no-ar');
    assert.equal(report('mode-opt-out'), 204);
    assert.equal(states.at(-1)?.modeUnavailableReason, 'opt-out');
    assert.equal(report('left'), 204);
    assert.equal(report('mode-available'), 404);
    assert.equal(report('loaded', stranger, document), 204);
    assert.equal(states.at(-1)?.modeAvailable, undefined);
    assert.equal(states.at(-1)?.modeUnavailableReason, undefined);
    assert.equal(report('vr-recovery', stranger), 204);
    assert.equal(states.at(-1)?.modeAvailable, false);
    assert.equal(states.at(-1)?.modeUnavailableReason, 'recovery');
    assert.equal(states.at(-1)?.vrRecovery, true);
    assert.equal(states.at(-1)?.mrFallback, undefined);
    assert.equal(report('session', stranger), 204);
    assert.equal(states.at(-1)?.vrRecovery, undefined);
    assert.equal(states.at(-1)?.modeUnavailableReason, 'recovery');
    assert.equal(report('frame', stranger), 204);
    assert.equal(report('mode-available', stranger), 204);
    assert.equal(report('exited', stranger), 204);
    assert.equal(states.at(-1)?.modeAvailable, undefined);
  } finally { startup.revoke(); }
});
