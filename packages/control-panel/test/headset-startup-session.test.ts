import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ManualHeadsetStartup, type HeadsetReadiness } from '../src/headset-startup.ts';

// Intent: the count a live Environment choice and the page's poll replies are bound to moves once per accepted session start and
// exit, however often a report is retried, restarts with a new page, and a native session stays native between sessions.
test('the headset startup counts each accepted session start and exit once and keeps native capability across sessions', () => {
  const origin = 'http://127.0.0.1:1', seen: HeadsetReadiness[] = [];
  const startup = new ManualHeadsetStartup(`${origin}/app/?app-project=p`, state => seen.push(state), () => {}, 60_000);
  const page = '11111111-1111-4111-8111-111111111111', next = '22222222-2222-4222-8222-222222222222';
  const send = (stage: string, document = page, previous?: string) => startup.receive(origin, { token: startup.token, stage, document, ...(previous ? { previous } : {}) });
  const count = () => seen.at(-1)!.environmentSession;
  try {
    assert.equal(send('loaded'), 204); assert.equal(count(), 0);
    assert.equal(send('session'), 204); assert.equal(count(), 1);
    assert.equal(send('session'), 204); assert.equal(count(), 1, 'a retried start report counts once');
    assert.equal(send('vr-recovery'), 204);
    assert.equal(send('frame'), 204);
    assert.equal(send('exited'), 204); assert.equal(count(), 2);
    assert.equal(send('exited'), 204); assert.equal(count(), 2, 'a retried exit report counts once');
    assert.equal(seen.at(-1)!.modeAvailable, false, 'the page is still native between sessions'); assert.equal(seen.at(-1)!.modeUnavailableReason, 'recovery');
    assert.equal(send('session'), 204); assert.equal(count(), 3);
    assert.equal(send('exited'), 204); assert.equal(count(), 4, 'an exit before any frame counts too');
    assert.equal(send('left'), 204);
    assert.equal(send('loaded', next, page), 204); assert.equal(count(), 0, 'a new page starts its own count');
  } finally { startup.revoke(); }
});

test('HDR load timing does not survive into another headset session', () => {
  const origin = 'http://127.0.0.1:1', seen: HeadsetReadiness[] = [];
  const startup = new ManualHeadsetStartup(`${origin}/app/?app-project=p`, state => seen.push(state), () => {}, 60_000);
  const document = '11111111-1111-4111-8111-111111111111';
  const send = (stage: string) => startup.receive(origin, { token: startup.token, stage, document });
  try {
    send('loaded'); send('session'); send('frame'); send('environment-load:42');
    assert.equal(seen.at(-1)!.environmentLoadMs, 42);
    send('exited'); send('session'); send('frame');
    assert.equal(seen.at(-1)!.environmentLoadMs, undefined);
  } finally { startup.revoke(); }
});
