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

test('an unconfirmed request is gone when the host stops serving it, when its session ends, or after its lifetime', (t) => {
  const reports: string[] = [], report = (s: string) => reports.push(s);
  const env = new XrEnvironment();
  env.enter({ color: '#000000' });
  env.request({ requestId: 'a', color: '#ff0000' }); env.request(undefined);
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000', 'the host dropped it'); assert.deepEqual(reports, []);
  env.request({ requestId: 'b', color: '#ff0000' }); env.retire(); env.request({ requestId: 'b', color: '#ff0000' });
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000', 'a late poll cannot bring a retired request back'); assert.deepEqual(reports, []);
  let now = 0; t.mock.method(performance, 'now', () => now);
  env.request({ requestId: 'c', color: '#ff0000' }); now = 8001;
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000', 'it waited past its lifetime, for example behind the app background'); assert.deepEqual(reports, []);
});
