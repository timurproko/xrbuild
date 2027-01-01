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
  env.request('a', '#ff0000');
  env.beforeFrame(false); env.afterFrame(s => reports.push(s), false);
  assert.equal(env.shown, '#000000'); assert.deepEqual(reports, []);
  env.beforeFrame(true); env.afterFrame(s => reports.push(s), true);
  assert.equal(env.shown, '#ff0000'); assert.deepEqual(reports, ['environment:a:ok']);
  env.request('a', '#00ff00'); env.beforeFrame(true); env.afterFrame(s => reports.push(s), true);
  assert.equal(env.shown, '#ff0000', 'an answered request is not drawn again'); assert.equal(reports.length, 1);
});
