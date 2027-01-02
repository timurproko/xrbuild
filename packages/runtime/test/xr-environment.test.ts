import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MR_LOOK_DEFAULT, XrEnvironment, mrClear, resolveEnvironment } from '../src/xr-environment.ts';

test('an environment choice is a color; a View type or preset an older build saved is ignored', () => {
  assert.deepEqual(resolveEnvironment({ color: '#ABCDEF' }), { color: '#abcdef' });
  assert.deepEqual(resolveEnvironment({ view: 'hdr', preset: 'studio', color: '#112233' }), { color: '#112233' });
  for (const bad of [undefined, null, {}, { view: 'hdr', preset: 'studio' }, { color: 'red' }, []]) assert.equal(resolveEnvironment(bad), undefined);
});

test('the MR look is stored beside the Color, left out at its defaults and kept only while it changes the room', () => {
  assert.deepEqual(resolveEnvironment({ brightness: 60 }), { mr: { ...MR_LOOK_DEFAULT, brightness: 60 } });
  assert.deepEqual(resolveEnvironment({ color: '#112233', tint: '#3366FF', tintStrength: 40 }), { color: '#112233', mr: { brightness: 100, tint: '#3366ff', strength: 40 } });
  assert.deepEqual(resolveEnvironment({ mr: { brightness: 50, tint: '#AA0000', strength: 0 } }), { mr: { brightness: 50, tint: '#aa0000', strength: 0 } }, 'a stamped look reads as stored');
  for (const neutral of [{ tint: '#3366ff' }, { brightness: 100, tintStrength: 0 }, { brightness: 120 }, { tintStrength: -5 }, { mr: { brightness: 100, tint: '#3366ff', strength: 0 } }]) assert.equal(resolveEnvironment(neutral), undefined, JSON.stringify(neutral));
});

test('MR clears to one premultiplied colour: coverage 1 - b(1 - s), colour s x tint', () => {
  const near = (actual: number[], expected: number[]) => actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-9, `${actual} vs ${expected}`));
  const clear = (brightness: number, strength: number) => mrClear({ brightness, tint: '#ff8000', strength })!;
  assert.equal(mrClear({ brightness: 100, tint: '#ff8000', strength: 0 }), undefined, 'the room as it is draws nothing');
  near([clear(50, 0).alpha, ...clear(50, 0).color], [0.5, 0, 0, 0]);
  near([clear(0, 0).alpha, ...clear(0, 0).color], [1, 0, 0, 0]);
  near([clear(100, 50).alpha, ...clear(100, 50).color.map(c => c * 0.5)], [0.5, 0.5, 0.5 * 128 / 255, 0]);
  near([clear(100, 100).alpha, ...clear(100, 100).color], [1, 1, 128 / 255, 0]);
  // Dimming then tinting leaves room x b(1 - s) + s.T, whatever the room is.
  const { alpha, color } = clear(50, 50), room = 0.8;
  near([room * (1 - alpha) + color[0] * alpha], [room * 0.5 * 0.5 + 0.5 * 1]);
  assert.equal(mrClear({ brightness: 0, tint: '#ff8000', strength: 0 })!.alpha, 1);
});

test('a live MR look draws and is confirmed only on an MR frame; a Color only on a VR frame', () => {
  const env = new XrEnvironment(), reports: string[] = [], look = { brightness: 30, tint: '#ff9a4a', strength: 10 };
  env.enter(undefined); inSession(env);
  env.reply({ environment: { requestId: 'm', mr: look, remainingMs: 8000 }, session: 1, polledAt: performance.now() });
  env.beforeFrame(true, false); env.afterFrame(s => reports.push(s), true, false);
  assert.equal(env.shownMr, undefined); assert.deepEqual(reports, [], 'a VR frame shows no MR look');
  env.beforeFrame(false, true); env.afterFrame(s => reports.push(s), false, true);
  assert.deepEqual(env.shownMr, look); assert.deepEqual(reports, ['environment:m:ok']);
  env.settle('m', true);
  env.beforeFrame(false, true); assert.deepEqual(env.shownMr, look, 'the host counting it keeps it as the confirmed look');
  env.reply({ environment: ask('c', '#00ff00'), session: 1, polledAt: performance.now() });
  env.beforeFrame(false, true); env.afterFrame(s => reports.push(s), false, true);
  assert.deepEqual(reports, ['environment:m:ok'], 'a Color request is not confirmed by an MR frame');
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
  now = 1500; env.reply({ confirmed: { requestId: 'kept', color: '#111111' }, session: 1, polledAt: 1500 });
  assert.equal(env.shown, '#111111', 'past its own deadline an unanswered draw stops showing: the confirmed color is back');
  env.reply({ environment: ask('again', '#333333', 5000), confirmed: { requestId: 'kept', color: '#111111' }, session: 1, polledAt: 1600 });
  env.beforeFrame(true); env.afterFrame(() => {}, true);
  env.endSession(); inSession(env);
  env.beforeFrame(true);
  assert.equal(env.shown, '#111111', 'an unanswered draw of the ended session is not painted into the new one');
  env.settle('again', true);
  assert.equal(env.shown, '#333333', 'it takes the color once the host says it counted');
  env.endSession();
  now = 12000; env.beforeFrame(true);
  assert.equal(env.shown, '#333333', 'and an answered pick depends on no deadline');
});

test('a pick the host accepted survives an Exit before the next poll, and a refused one is undone by the first answer even with a newer pick waiting', (t) => {
  let now = 0; t.mock.method(performance, 'now', () => now);
  const env = new XrEnvironment();
  env.enter({ color: '#000000' }); inSession(env);
  env.reply({ environment: ask('a', '#111111', 5000), session: 1, polledAt: 0 });
  env.beforeFrame(true); env.afterFrame(() => {}, true);
  env.endSession(); inSession(env);
  env.beforeFrame(true);
  assert.equal(env.shown, '#000000', 'the first frame of the next session starts from the last confirmed color, not the unanswered draw');
  env.reply({ confirmed: { requestId: 'a', color: '#111111' }, session: 3, polledAt: 100 });
  now = 6000; env.beforeFrame(true);
  assert.equal(env.shown, '#111111', 'once confirmed it no longer depends on any deadline');
  // A refused pick is undone by the reply that shows it unconfirmed after its deadline, although a newer pick waits undrawn.
  env.reply({ environment: ask('b', '#222222', 1000), confirmed: { requestId: 'a', color: '#111111' }, session: 3, polledAt: 6000 });
  env.beforeFrame(true); env.afterFrame(() => {}, true);
  // The newer pick arrives on an earlier reply, while b is still inside its deadline; the later reply is the one that shows b unconfirmed.
  env.reply({ environment: ask('c', '#333333', 5000), confirmed: { requestId: 'a', color: '#111111' }, session: 3, polledAt: 6500 });
  assert.equal(env.shown, '#222222', 'b is still drawn while its deadline has not passed');
  now = 7100; env.reply({ confirmed: { requestId: 'a', color: '#111111' }, session: 3, polledAt: 7100 });
  assert.equal(env.shown, '#111111', 'the unanswered pick stops showing at its deadline, with the newer pick waiting undrawn');
});

test('the host answer to the drawn report decides at once, also on the first frame of the next session and after the deadline', (t) => {
  let now = 0; t.mock.method(performance, 'now', () => now);
  const draw = (env: XrEnvironment, id: string, color: string, remainingMs = 1000) => {
    env.reply({ environment: ask(id, color, remainingMs), session: 1, polledAt: now }); env.beforeFrame(true); env.afterFrame(() => {}, true);
  };
  const refused = new XrEnvironment();
  refused.enter({ color: '#000000' }); inSession(refused); draw(refused, 'a', '#111111');
  refused.endSession(); inSession(refused);
  refused.beforeFrame(true);
  assert.equal(refused.shown, '#000000', 'the first new frame, with the report answer held, does not draw the old pick');
  refused.settle('a', false);
  assert.equal(refused.shown, '#000000', 'a refused draw stays gone, with no poll answered');
  const accepted = new XrEnvironment();
  accepted.enter({ color: '#000000' }); inSession(accepted); draw(accepted, 'a', '#111111');
  accepted.endSession(); inSession(accepted);
  now = 3000; accepted.beforeFrame(true);
  assert.equal(accepted.shown, '#000000', 'held past the deadline it is still not painted unanswered');
  accepted.settle('a', true);
  assert.equal(accepted.shown, '#111111', 'an accepted draw answered after its deadline stays');
  now = 20000; accepted.beforeFrame(true);
  assert.equal(accepted.shown, '#111111', 'and no later deadline takes it back');
  const order = new XrEnvironment();
  order.enter({ color: '#000000' }); inSession(order); draw(order, 'a', '#111111'); draw(order, 'b', '#222222');
  order.settle('b', false);
  assert.equal(order.shown, '#000000', 'the answer to a later report settles the older draw before it too');
});

test('a poll read before a counted report cannot set back what that report settled', (t) => {
  let now = 0; t.mock.method(performance, 'now', () => now);
  const env = new XrEnvironment();
  env.enter({ color: '#000000' }); inSession(env);
  env.reply({ environment: ask('a', '#111111', 9000), session: 1, polledAt: 0 });
  env.beforeFrame(true); env.afterFrame(() => {}, true); env.settle('a', true);
  now = 100; env.reply({ environment: ask('b', '#222222', 9000), confirmed: { requestId: 'a', color: '#111111' }, session: 1, polledAt: 100 });
  env.beforeFrame(true); env.afterFrame(() => {}, true);
  now = 200; env.settle('b', true);
  // A snapshot started at 150, still confirming a, arrives after b's report was answered.
  now = 300; env.reply({ confirmed: { requestId: 'a', color: '#111111' }, session: 1, polledAt: 150 });
  env.beforeFrame(true);
  assert.equal(env.shown, '#222222', 'the next frame keeps the counted color, before any corrective poll');
  env.reply({ confirmed: { requestId: 'b', color: '#222222' }, session: 1, polledAt: 250 });
  assert.equal(env.shown, '#222222');
});

test('a counted answer still settles a draw after the conservative deadline, a poll omitting it and a long retry, and an unanswered draw stops showing', (t) => {
  let now = 0; t.mock.method(performance, 'now', () => now);
  const env = new XrEnvironment();
  env.enter({ color: '#000000' }); inSession(env);
  env.reply({ environment: ask('a', '#111111', 1000), session: 1, polledAt: 0 });
  now = 900; env.beforeFrame(true); env.afterFrame(() => {}, true);
  assert.equal(env.shown, '#111111');
  // A poll that began after the local cutoff and before the host counted the report omits the draw.
  now = 1100; env.reply({ session: 1, polledAt: 1100 });
  assert.equal(env.shown, '#000000', 'the tentative color stops showing at its deadline');
  now = 60000; env.settle('a', true);
  env.beforeFrame(true);
  assert.equal(env.shown, '#111111', 'the counted answer, however late, is the confirmed color on the next frame, with no corrective poll');
  // A slower outbound poll gave the newer draw the earlier local cutoff; the older draw must not come back.
  const two = new XrEnvironment();
  now = 0; two.enter({ color: '#000000' }); inSession(two);
  two.reply({ environment: ask('a', '#111111', 7000), session: 1, polledAt: 0 });
  now = 100; two.beforeFrame(true); two.afterFrame(() => {}, true);
  two.reply({ environment: ask('b', '#222222', 6400), session: 1, polledAt: 100 });
  now = 200; two.beforeFrame(true); two.afterFrame(() => {}, true);
  assert.equal(two.shown, '#222222');
  now = 6600; two.beforeFrame(true);
  assert.equal(two.shown, '#000000', 'the expired newest draw falls back to the confirmed color, never the superseded older draw');
  two.settle('b', true); two.beforeFrame(true);
  assert.equal(two.shown, '#222222', 'both draws stay reconcilable by their answers');
  const none = new XrEnvironment();
  none.enter({ color: '#000000' }); inSession(none);
  now = 0; none.reply({ environment: ask('b', '#222222', 1000), session: 1, polledAt: 0 });
  none.beforeFrame(true); none.afterFrame(() => {}, true);
  now = 1200; none.beforeFrame(true);
  assert.equal(none.shown, '#000000', 'with no answer in the same session the draw is rolled back at its deadline');
});

test('an HDR entry keeps its saved Color until a VR frame can promote the decoded panorama', async () => {
  let finish!: (texture: { dispose(): void }) => void;
  const loaded = new Promise<{ dispose(): void }>(resolve => { finish = resolve; });
  const texture = { dispose() {} };
  const env = new XrEnvironment({ loadPanorama: () => loaded as Promise<never> });
  env.enter({ view: 'hdr', preset: 'studio', color: '#112233' }); inSession(env);
  env.beforeFrame(true);
  assert.equal(env.shown, '#112233');
  assert.equal(env.shownPanorama, undefined, 'the first frame does not wait for the panorama');
  finish(texture);
  await loaded; await Promise.resolve();
  env.beforeFrame(false);
  assert.equal(env.shownPanorama, undefined, 'an unowned frame cannot promote the panorama');
  env.beforeFrame(true);
  assert.equal(env.shownPanorama, texture);
  env.dispose();
});

test('a retired panorama load cannot replace a newer Color and its late texture is disposed', async () => {
  let finish!: (texture: { dispose(): void }) => void, disposed = 0;
  const loaded = new Promise<{ dispose(): void }>(resolve => { finish = resolve; });
  const texture = { dispose() { disposed++; } };
  const env = new XrEnvironment({ loadPanorama: () => loaded as Promise<never> });
  env.enter({ view: 'hdr', preset: 'studio', color: '#112233' }); inSession(env);
  env.enter({ color: '#445566' });
  finish(texture);
  await loaded; await Promise.resolve();
  env.beforeFrame(true);
  assert.equal(env.shown, '#445566');
  assert.equal(env.shownPanorama, undefined);
  assert.equal(disposed, 1);
  env.dispose();
});

test('an unconfirmed Color draw returns to the last HDR panorama at its deadline', async t => {
  let now = 0, disposed = 0; t.mock.method(performance, 'now', () => now);
  const texture = { dispose() { disposed++; } };
  const env = new XrEnvironment({ loadPanorama: async () => texture as never });
  env.enter({ view: 'hdr', preset: 'studio', color: '#112233' }); inSession(env);
  await Promise.resolve();
  env.beforeFrame(true);
  assert.equal(env.shownPanorama, texture);
  env.reply({ environment: ask('pending', '#445566', 1000), session: 1, polledAt: 0 });
  env.beforeFrame(true); env.afterFrame(() => {}, true);
  assert.equal(env.shownPanorama, undefined, 'the pending Color is drawn');
  now = 1001; env.beforeFrame(true);
  assert.equal(env.shownPanorama, texture, 'expiry restores the last confirmed HDR');
  assert.equal(disposed, 0);
  env.dispose();
  assert.equal(disposed, 1);
});
