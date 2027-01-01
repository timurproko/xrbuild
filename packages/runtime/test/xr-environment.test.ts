import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XrEnvironment, resolveEnvironment } from '../src/xr-environment.ts';

test('an environment choice is a color; a View type or preset an older build saved is ignored', () => {
  assert.deepEqual(resolveEnvironment({ color: '#ABCDEF' }), { color: '#abcdef' });
  assert.deepEqual(resolveEnvironment({ view: 'hdr', preset: 'studio', color: '#112233' }), { color: '#112233' });
  for (const bad of [undefined, null, {}, { view: 'hdr', preset: 'studio' }, { color: 'red' }, []]) assert.equal(resolveEnvironment(bad), undefined);
});

const ask = (id: string, color = '#ff0000', remainingMs = 8000) => ({ requestId: id, color, remainingMs });
// The host counts this page's session starts and exits: start k is 2k-1, exit k is 2k.
const inSession = (env: XrEnvironment) => env.sessionStarted();

test('a live color shows only on a frame that can draw it, and that frame reports it once', () => {
  const env = new XrEnvironment();
  const reports: string[] = [];
  env.enter({ color: '#000000' }); inSession(env);
  env.reply({ environment: ask('a'), session: 1, polledAt: performance.now() });
  env.beforeFrame(false); env.afterFrame(s => reports.push(s), false);
  assert.equal(env.shown, '#000000'); assert.deepEqual(reports, []);
  env.beforeFrame(true); env.afterFrame(s => reports.push(s), true);
  assert.equal(env.shown, '#ff0000'); assert.deepEqual(reports, ['environment:a:ok']);
  env.reply({ environment: ask('a', '#00ff00'), confirmed: { requestId: 'a', color: '#ff0000' }, session: 1, polledAt: performance.now() });
  env.beforeFrame(true); env.afterFrame(s => reports.push(s), true);
  assert.equal(env.shown, '#ff0000', 'an answered request is not drawn again'); assert.equal(reports.length, 1);
});

test('an unconfirmed request is gone when the host stops serving it, when its session ends, or after its remaining time', (t) => {
  const reports: string[] = [], report = (s: string) => reports.push(s);
  const env = new XrEnvironment();
  let now = 0; t.mock.method(performance, 'now', () => now);
  env.enter({ color: '#000000' }); inSession(env);
  env.reply({ environment: ask('a'), session: 1, polledAt: 0 }); env.reply({ session: 1, polledAt: 0 });
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000', 'the host dropped it'); assert.deepEqual(reports, []);
  env.reply({ environment: ask('b'), session: 1, polledAt: 0 }); env.endSession(); inSession(env); env.reply({ environment: ask('b'), session: 3, polledAt: 0 });
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000', 'a retired request never comes back'); assert.deepEqual(reports, []);
  env.reply({ environment: ask('c', '#ff0000', 500), session: 3, polledAt: 0 }); now = 501;
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000', 'the time the host left it is counted from the start of the read'); assert.deepEqual(reports, []);
});

test('a reply read in another session changes nothing, a pick it carries or omits included, whatever was read in between', () => {
  const reports: string[] = [], report = (s: string) => reports.push(s);
  const env = new XrEnvironment();
  env.enter({ color: '#000000' }); inSession(env);
  env.endSession();
  // Two more sessions passed with no poll read between: counts 1 to 4 are not the third session's (5).
  inSession(env); env.endSession(); inSession(env);
  for (const session of [1, 2, 3, 4]) env.reply({ environment: ask('unseen'), session, polledAt: 0 });
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#000000'); assert.deepEqual(reports, []);
  env.reply({ environment: ask('fresh', '#00ff00'), session: 5, polledAt: 0 });
  env.reply({ session: 1, polledAt: 0 });
  env.beforeFrame(true); env.afterFrame(report, true);
  assert.equal(env.shown, '#00ff00', 'the reply of this session counts, and an older reply omitting it does not clear it'); assert.deepEqual(reports, ['environment:fresh:ok']);
});

test('a pick drawn on time that the host did not confirm gives way to the last confirmed color, also after its session', (t) => {
  let now = 0; t.mock.method(performance, 'now', () => now);
  const env = new XrEnvironment();
  env.enter({ color: '#000000' }); inSession(env);
  env.reply({ environment: ask('kept', '#111111', 1000), session: 1, polledAt: 0 });
  env.beforeFrame(true); env.afterFrame(() => {}, true);
  env.reply({ confirmed: { requestId: 'kept', color: '#111111' }, session: 1, polledAt: 10 });
  env.reply({ environment: ask('late', '#222222', 1000), confirmed: { requestId: 'kept', color: '#111111' }, session: 1, polledAt: 20 });
  env.beforeFrame(true); env.afterFrame(() => {}, true);
  assert.equal(env.shown, '#222222', 'drawn, its receipt still on its way');
  env.reply({ confirmed: { requestId: 'kept', color: '#111111' }, session: 1, polledAt: 500 });
  assert.equal(env.shown, '#222222', 'a read before its deadline cannot say it was refused');
  env.reply({ confirmed: { requestId: 'kept', color: '#111111' }, session: 1, polledAt: 1500 });
  assert.equal(env.shown, '#111111', 'the receipt was refused after the deadline: the confirmed color is back');
  env.reply({ environment: ask('again', '#333333', 5000), confirmed: { requestId: 'kept', color: '#111111' }, session: 1, polledAt: 1600 });
  env.beforeFrame(true); env.afterFrame(() => {}, true);
  env.endSession();
  assert.equal(env.shown, '#333333', 'an Exit before any poll does not decide it: the pick keeps showing, as an accepted one must on re-entry');
  now = 6700; env.beforeFrame(true);
  assert.equal(env.shown, '#111111', 'its own deadline, met on a frame, retires it even when no poll ever answers');
});

test('a pick the host accepted survives an Exit before the next poll, and a refused one is undone by the first answer even with a newer pick waiting', (t) => {
  let now = 0; t.mock.method(performance, 'now', () => now);
  const env = new XrEnvironment();
  env.enter({ color: '#000000' }); inSession(env);
  env.reply({ environment: ask('a', '#111111', 5000), session: 1, polledAt: 0 });
  env.beforeFrame(true); env.afterFrame(() => {}, true);
  env.endSession(); inSession(env);
  env.beforeFrame(true);
  assert.equal(env.shown, '#111111', 'the first frame of the next session still shows the drawn pick');
  env.reply({ confirmed: { requestId: 'a', color: '#111111' }, session: 3, polledAt: 100 });
  now = 6000; env.beforeFrame(true);
  assert.equal(env.shown, '#111111', 'once confirmed it no longer depends on any deadline');
  // A refused pick is undone by the reply that shows it unconfirmed after its deadline, although a newer pick waits undrawn.
  env.reply({ environment: ask('b', '#222222', 1000), confirmed: { requestId: 'a', color: '#111111' }, session: 3, polledAt: 6000 });
  env.beforeFrame(true); env.afterFrame(() => {}, true);
  env.reply({ environment: ask('c', '#333333', 5000), confirmed: { requestId: 'a', color: '#111111' }, session: 3, polledAt: 7100 });
  assert.equal(env.shown, '#111111', 'the refused pick is gone on that reply, not one poll later');
});
