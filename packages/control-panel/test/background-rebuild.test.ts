// Background rebuilds (XR2-693 part 2): the keeper's schedule, idle gate, order and failure memory. Panel-level behavior
// is in background-rebuild-panel.test.ts and the job queue's in background-rebuild-jobs.test.ts.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type fs from 'node:fs';
import { test } from 'node:test';
import { BACKGROUND_QUIET_MS, BackgroundKeeper, backgroundRebuildEnabled, isBuildNoise, type KeeperHost, type Piece, type PieceOutcome } from '../src/background-rebuild.ts';

const piece = (key: string, areas = [key]): Piece => ({ label: key, key, areas });
const settle = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));
/** Waits for a condition that timers make true, up to a deadline, so slow timer resolution never decides the result. */
async function until(condition: () => boolean, ms = 3000): Promise<void> { for (const end = Date.now() + ms; !condition() && Date.now() < end;) await settle(10); }

function host(stale: () => Piece[], outcome: (piece: Piece) => PieceOutcome = () => ({ state: 'done' })) {
  const state = { idle: true, enabled: true, refuse: 0, rebuilt: [] as string[], logs: [] as string[] };
  const fake: KeeperHost = {
    enabled: () => state.enabled,
    idle: async () => state.idle,
    // A regression that retries a settled piece ends in the rebuilt assertion instead of looping inside one pass.
    stale: async () => state.rebuilt.length > 6 ? [] : stale(),
    rebuild: async item => { state.rebuilt.push(item.key); return outcome(item); },
    log: line => state.logs.push(line),
  };
  return { state, fake };
}

test('a change schedules a check after the quiet time of the last change, never before (the user asked for about 2 s)', async t => {
  assert.equal(BACKGROUND_QUIET_MS, 2000);
  // Mocked time: a real 50 ms wait can overshoot the 80 ms quiet time on a busy machine and land the second change after it.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // A check reaches stale() after awaiting idle(); an immediate runs once those promises have settled.
  const checked = () => new Promise(resolve => setImmediate(resolve));
  let checks = 0;
  const { fake } = host(() => { checks++; return []; });
  const keeper = new BackgroundKeeper(fake, 80);
  keeper.touch('core'); t.mock.timers.tick(50); keeper.touch('core'); t.mock.timers.tick(50); await checked();
  assert.equal(checks, 0, 'a second change inside the quiet time restarts the wait');
  t.mock.timers.tick(30); await checked();
  assert.equal(checks, 1);
  keeper.close();
});

test('stale pieces are rebuilt one job each in the preparation list order, only while idle and enabled', async () => {
  let stale = [piece('services'), piece('native'), piece('app:apps/demo')];
  const { state, fake } = host(() => { const now = stale; stale = stale.filter(item => !state.rebuilt.includes(item.key)); return now; });
  const keeper = new BackgroundKeeper(fake, 10);
  state.idle = false;
  await keeper.check();
  assert.deepEqual(state.rebuilt, [], 'a running app, a person\'s job or an Update means not idle: nothing starts');
  state.idle = true; state.enabled = false;
  await keeper.check();
  assert.deepEqual(state.rebuilt, [], 'the setting turns it off');
  state.enabled = true;
  await keeper.check();
  assert.deepEqual(state.rebuilt, ['services', 'native', 'app:apps/demo']);
  keeper.close();
});

test('a failed piece is not retried until a watched area of its inputs changes', async () => {
  let failing = true;
  const { state, fake } = host(() => [piece('app:apps/demo', ['app:apps/demo', 'core'])], () => failing ? { state: 'failed' } : { state: 'done' });
  const keeper = new BackgroundKeeper(fake, 10);
  await keeper.check();
  await keeper.check();
  assert.deepEqual(state.rebuilt, ['app:apps/demo'], 'the second check finds the same inputs and does not start the job again');
  keeper.touch('app:apps/other'); await settle(40);
  assert.equal(state.rebuilt.length, 1, 'another app\'s change is not this app\'s input');
  failing = false;
  keeper.touch('core'); await settle(60);
  assert.equal(state.rebuilt.length, 2, 'a change in an area of the piece tries it again');
  keeper.close();
});

test('retry tries a failed piece again with no change to a watched area', async () => {
  let failing = true;
  const { state, fake } = host(() => [piece('app:apps/demo')], () => failing ? { state: 'failed' } : { state: 'done' });
  const keeper = new BackgroundKeeper(fake, 10);
  await keeper.check();
  await keeper.check();
  assert.equal(state.rebuilt.length, 1, 'the failure stands until a person retries');
  failing = false;
  keeper.retry();
  await until(() => state.rebuilt.length === 2);
  assert.deepEqual(state.rebuilt, ['app:apps/demo', 'app:apps/demo']);
  keeper.close();
});

test('a superseded build drops an overdue earlier check and retries after a new quiet window', async () => {
  let stale = true, attempts = 0;
  const { fake } = host(() => stale ? [piece('services', ['core'])] : []);
  const keeper = new BackgroundKeeper(fake, 80);
  const times: number[] = [];
  fake.rebuild = async () => {
    times.push(Date.now());
    if (++attempts === 1) {
      keeper.touch('core'); // The watcher fires while the build is held.
      await settle(120); // Its first timer elapsed before the job found the changed fingerprint.
      return { state: 'superseded' };
    }
    stale = false;
    return { state: 'done' };
  };
  try {
    await keeper.check();
    const ended = Date.now();
    assert.equal(attempts, 1, 'no instant catch-up pass');
    await settle(35); keeper.touch('core');
    await until(() => attempts === 2);
    assert.equal(attempts, 2);
    assert.ok(times[1]! - ended >= 100, 'the second edit restarted the quiet debounce');
    await keeper.check();
    assert.equal(attempts, 2, 'it settles on the current build');
  } finally { keeper.close(); }
});

test('a piece still stale after its own job finished is not started again by later checks, until its area changes', async () => {
  const { state, fake } = host(() => [piece('native')]);
  const keeper = new BackgroundKeeper(fake, 10);
  await keeper.check();
  await keeper.check();
  await keeper.check();
  assert.deepEqual(state.rebuilt, ['native'], 'a job end starts a fresh check; it must not rebuild the same piece again');
  keeper.touch('native'); await settle(40);
  assert.deepEqual(state.rebuilt, ['native', 'native'], 'a change after the job tries it again');
  keeper.close();
});

test('files a failing job writes itself are no new input: the failure stands', async () => {
  let keeper!: BackgroundKeeper;
  const { state, fake } = host(() => [piece('app:apps/demo', ['app:apps/demo'])], () => { keeper.touch('app:apps/demo'); return { state: 'failed' }; });
  keeper = new BackgroundKeeper(fake, 10);
  await keeper.check();
  await settle(40);
  assert.deepEqual(state.rebuilt, ['app:apps/demo'], 'the job\'s own write scheduled a check, which must find the failure unchanged');
  keeper.touch('app:apps/demo'); await settle(40);
  assert.equal(state.rebuilt.length, 2, 'a change after the failure tries it again');
  keeper.close();
});

test('a check that finds the panel busy, or refused by a person\'s action, looks again without any other event', async () => {
  const { state, fake } = host(() => [piece('services')], () => state.refuse-- > 0 ? { state: 'refused' } : { state: 'done' });
  state.refuse = 1;
  const keeper = new BackgroundKeeper(fake, 10, 20);
  state.idle = false;
  await keeper.check(); await settle(60);
  assert.deepEqual(state.rebuilt, [], 'still busy: nothing starts');
  state.idle = true; await until(() => state.rebuilt.length >= 2);
  assert.deepEqual(state.rebuilt, ['services', 'services'], 'idle again: the refused attempt and the retry both ran from the timer alone');
  keeper.close();
});

test('a cancelled or refused piece ends the pass: the person\'s action came first and its end schedules the next check', async () => {
  const { state, fake } = host(() => [piece('services'), piece('native')], () => ({ state: 'cancelled' }));
  const keeper = new BackgroundKeeper(fake, 10);
  await keeper.check();
  assert.deepEqual(state.rebuilt, ['services']);
  keeper.close();
});

test('a piece whose background job a person cancelled is held until a file in its area changes; a job stopped by another action is not', async () => {
  let held = true;
  const { state, fake } = host(() => [piece('app:apps/demo', ['app:apps/demo'])], () => ({ state: 'cancelled', held }));
  const keeper = new BackgroundKeeper(fake, 10);
  await keeper.check();
  await keeper.check();
  assert.deepEqual(state.rebuilt, ['app:apps/demo'], 'Cancel in Jobs holds: the next checks start nothing');
  keeper.touch('app:apps/demo'); await until(() => state.rebuilt.length >= 2);
  assert.equal(state.rebuilt.length, 2, 'a change in its area releases the hold');
  held = false;
  keeper.touch('app:apps/demo'); await until(() => state.rebuilt.length >= 3);
  await keeper.check();
  assert.equal(state.rebuilt.length, 4, 'a job a person\'s other action stopped is tried again at once');
  keeper.close();
});

test('the watcher schedules from source changes and ignores build output and editor temporaries', async () => {
  const emitter = new EventEmitter() as EventEmitter & fs.FSWatcher;
  (emitter as unknown as { close(): void }).close = () => {};
  let listener: (event: string, name: string) => void = () => {};
  const watch = ((_dir: string, _options: unknown, on: typeof listener) => { listener = on; return emitter; }) as unknown as typeof fs.watch;
  let checks = 0;
  const { fake } = host(() => { checks++; return []; });
  const keeper = new BackgroundKeeper(fake, 20);
  keeper.watch([{ dir: 'x', area: relative => relative.startsWith('src/') ? 'core' : null }], watch);
  for (const name of ['node_modules/a/index.js', 'dist/index.html', 'src/main.js~', '.git/index', 'readme.md', 'app/.app-core-copies.json']) listener('change', name);
  await settle(60);
  assert.equal(checks, 0);
  listener('change', 'src/main.js'); await settle(60);
  assert.equal(checks, 1);
  keeper.close();
});

test('build output and package manager folders are never inputs', () => {
  for (const name of ['node_modules/vite/x.js', 'dist/a.js', 'src/.vite/deps', 'projects/apps/demo/.app-core-copies.json', 'runtime.refresh-1a2b3c4d/package.json', 'runtime.backup-20260101-101010/a']) assert.equal(isBuildNoise(name), true, name);
  for (const name of ['src/main.js', 'app.json', 'package.json', 'runtime/package.json']) assert.equal(isBuildNoise(name), false, name);
});

test('background rebuilds default on, off in a managed or plain node:test run, and an environment value or a saved setting decides', () => {
  assert.equal(backgroundRebuildEnabled(null, {}), true);
  assert.equal(backgroundRebuildEnabled(null, { XRB_TEST_RUN: 'token', XRB_TEST_ROOT: 'root' }), false);
  assert.equal(backgroundRebuildEnabled(true, { XRB_TEST_RUN: 'token', XRB_TEST_ROOT: 'root' }), true);
  assert.equal(backgroundRebuildEnabled(null, { NODE_TEST_CONTEXT: 'child-v8' }), false, 'a plain node --test run');
  assert.equal(backgroundRebuildEnabled(true, { NODE_TEST_CONTEXT: 'child-v8' }), false, 'the person\'s saved setting is not the fixture\'s');
  assert.equal(backgroundRebuildEnabled(true, { NODE_TEST_CONTEXT: 'child-v8', XRB_BACKGROUND_REBUILD: 'on' }), true);
  assert.equal(backgroundRebuildEnabled(false, {}), false);
  assert.equal(backgroundRebuildEnabled(false, { XRB_BACKGROUND_REBUILD: 'on' }), true);
  assert.equal(backgroundRebuildEnabled(true, { XRB_BACKGROUND_REBUILD: 'off' }), false);
});

test('an app whose files cannot be read is not built and keeps its hold, is looked at again, and the other pieces are built (XR2-704 review)', async () => {
  let unreadable = true, reads = 0;
  const { state, fake } = host(() => {
    reads++;
    return [{ ...piece('app:apps/demo', ['app:apps/demo']), ...(unreadable ? { unchecked: true } : {}) }, piece('app:apps/other', ['app:apps/other'])];
  }, item => item.key === 'app:apps/demo' ? { state: 'failed' } : { state: 'done' });
  const keeper = new BackgroundKeeper(fake, 10, 20);
  await keeper.check();
  assert.deepEqual(state.rebuilt, ['app:apps/other'], 'the readable app was built; the unreadable one was not');
  const before = reads;
  await until(() => reads > before);
  assert.equal(reads > before, true, 'the unreadable app is looked at again by itself');
  unreadable = false;
  await keeper.check();
  assert.deepEqual(state.rebuilt, ['app:apps/other', 'app:apps/demo'], 'once readable, it is built');
  unreadable = true;
  await keeper.check();
  unreadable = false;
  await keeper.check();
  assert.deepEqual(state.rebuilt, ['app:apps/other', 'app:apps/demo'], 'its failure hold survived the unreadable check');
  keeper.close();
});
