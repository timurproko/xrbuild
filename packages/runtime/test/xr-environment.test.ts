import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XrEnvironment, resolveEnvironment } from '../src/xr-environment.ts';

test('an environment choice is a color; a View type or preset an older build saved is ignored', () => {
  assert.deepEqual(resolveEnvironment({ color: '#ABCDEF' }), { color: '#abcdef' });
  assert.deepEqual(resolveEnvironment({ view: 'hdr', preset: 'studio', color: '#112233' }), { color: '#112233' });
  for (const bad of [undefined, null, {}, { view: 'hdr', preset: 'studio' }, { color: 'red' }, []]) assert.equal(resolveEnvironment(bad), undefined);
});

test('a live color shows only on a frame that can draw it, and that frame reports it once', () => {
  const env = new XrEnvironment();
  const reports: string[] = [];
  env.enter({ color: '#000000' });
  env.request({ requestId: 'a', color: '#ff0000' });
  env.beforeFrame(false); env.afterFrame(s => reports.push(s), false);
  assert.equal(env.shown, '#000000'); assert.deepEqual(reports, []);
  env.beforeFrame(true); env.afterFrame(s => reports.push(s), true);
  assert.equal(env.shown, '#ff0000'); assert.deepEqual(reports, ['environment:a:ok']);
  env.request({ requestId: 'a', color: '#00ff00' }); env.beforeFrame(true); env.afterFrame(s => reports.push(s), true);
  assert.equal(env.shown, '#ff0000', 'an answered request is not drawn again'); assert.equal(reports.length, 1);
});

test('an unconfirmed request is gone when the host stops serving it, when its session ends, or after its remaining time', (t) => {
  const reports: string[] = [], report = (s: string) => reports.push(s);
  const env = new XrEnvironment();
  let now = 0; t.mock.method(performance, 'now', () => now);
  const ask = (id: string, remainingMs = 8000) => ({ requestId: id, color: '#ff0000', remainingMs });
  env.enter({ color: '#000000' });
  env.request(ask('a'), 1, 0); env.request(undefined, 1, 0);
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000', 'the host dropped it'); assert.deepEqual(reports, []);
  env.request(ask('b'), 1, 0); env.endSession(); env.request(ask('b'), 1, 0);
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000', 'a late poll cannot bring a retired request back'); assert.deepEqual(reports, []);
  env.request(ask('c', 500), 3, 0); now = 501;
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000', 'the time the host left it is counted from the start of the read, for example behind the app background'); assert.deepEqual(reports, []);
});

test('a reply held across exit and re-entry of the same page changes nothing, a pick it carries included', () => {
  const reports: string[] = [], report = (s: string) => reports.push(s);
  const env = new XrEnvironment();
  env.enter({ color: '#000000' });
  env.request(undefined, 1, 0);
  env.endSession();
  // Read before the exit reached the host (session 1), or between its exit and the new session (session 2): neither is the new session's.
  env.request({ requestId: 'unseen', color: '#ff0000', remainingMs: 8000 }, 1, 0);
  env.request({ requestId: 'unseen', color: '#ff0000', remainingMs: 8000 }, 2, 0);
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000'); assert.deepEqual(reports, []);
  env.request({ requestId: 'fresh', color: '#00ff00', remainingMs: 8000 }, 3, 0);
  env.request(undefined, 1, 0);
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#00ff00', 'a reply of the new session counts, and an older held reply omitting it does not clear it'); assert.deepEqual(reports, ['environment:fresh:ok']);
});
