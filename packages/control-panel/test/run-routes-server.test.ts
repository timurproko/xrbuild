import test from 'node:test';
import assert from 'node:assert/strict';
import { runOperationFixture as fixture } from './run-operation.fixture.ts';

// Source: the review's decoding and launch findings, observed through the real server: the gate, the route and the
// refusal, not the route table alone. The host start is intercepted, so `started` shows whether a launch reached it.
test('the run state reads by its plain segments; an encoded separator in it is not the state read', async t => {
  const f = await fixture(t);
  const plain = await f.client.request('GET', '/api/run/%73tate');
  assert.equal(plain.status, 200);
  assert.equal(typeof plain.json.phase, 'string', 'the state read answers the run state');
  const joined = await f.client.request('GET', '/api/run%2Fstate');
  assert.notEqual(joined.status, 200, 'main answered run%2Fstate with no route');
});

test('an encoded separator alias to Stop answers as Stop, after discovery', async t => {
  const f = await fixture(t);
  const stop = await f.client.request('POST', '/api/run%2Fstop', {});
  assert.equal(stop.status, 200, JSON.stringify(stop.json));
});

test('a launch that names the archive prefix and an encoded slash for the action is never started', async t => {
  const f = await fixture(t);
  const before = f.started.length;
  const reply = await f.client.request('POST', '/api/projects/archive/desk/%2Frun', { mode: 'built' });
  assert.notEqual(reply.status, 200, JSON.stringify(reply.json));
  assert.equal(f.started.length, before);
});
