// Background rebuilds (XR2-693 part 2): the keeper's schedule, idle gate, order and failure memory. Panel-level behavior
// is in background-rebuild-panel.test.ts and the job queue's in background-rebuild-jobs.test.ts.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type fs from 'node:fs';
import { test } from 'node:test';
import { BACKGROUND_QUIET_MS, BackgroundKeeper, backgroundRebuildEnabled, isBuildNoise, type KeeperHost, type Piece, type PieceOutcome } from '../src/background-rebuild.ts';

const piece = (key: string, areas = [key]): Piece => ({ label: key, key, areas });
const settle = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));

function host(stale: () => Piece[], outcome: (piece: Piece) => PieceOutcome = () => ({ state: 'done' })) {
  const state = { idle: true, enabled: true, rebuilt: [] as string[], logs: [] as string[] };
  const fake: KeeperHost = {
    enabled: () => state.enabled,
    idle: async () => state.idle,
    stale: async () => stale(),
    rebuild: async item => { state.rebuilt.push(item.key); return outcome(item); },
    log: line => state.logs.push(line),
  };
  return { state, fake };
}

test('a change schedules a check after the quiet time of the last change, never before (the user asked for about 2 s)', async () => {
  assert.equal(BACKGROUND_QUIET_MS, 2000);
  let checks = 0;
  const { fake } = host(() => { checks++; return []; });
  const keeper = new BackgroundKeeper(fake, 80);
  keeper.touch('core'); await settle(50); keeper.touch('core'); await settle(50);
  assert.equal(checks, 0, 'a second change inside the quiet time restarts the wait');
  await settle(100);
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

test('a piece still stale after its own job finished is not started again in a loop', async () => {
  const { state, fake } = host(() => [piece('native')]);
  const keeper = new BackgroundKeeper(fake, 10);
  await keeper.check();
  assert.deepEqual(state.rebuilt, ['native']);
  keeper.close();
});

test('a cancelled or refused piece ends the pass: the person\'s action came first and its end schedules the next check', async () => {
  const { state, fake } = host(() => [piece('services'), piece('native')], () => ({ state: 'cancelled' }));
  const keeper = new BackgroundKeeper(fake, 10);
  await keeper.check();
  assert.deepEqual(state.rebuilt, ['services']);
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

test('background rebuilds default on, off in a managed test run, and an environment value or a saved setting decides', () => {
  assert.equal(backgroundRebuildEnabled(null, {}), true);
  assert.equal(backgroundRebuildEnabled(null, { XRB_TEST_RUN: 'token', XRB_TEST_ROOT: 'root' }), false);
  assert.equal(backgroundRebuildEnabled(true, { XRB_TEST_RUN: 'token', XRB_TEST_ROOT: 'root' }), true);
  assert.equal(backgroundRebuildEnabled(false, {}), false);
  assert.equal(backgroundRebuildEnabled(false, { XRB_BACKGROUND_REBUILD: 'on' }), true);
  assert.equal(backgroundRebuildEnabled(true, { XRB_BACKGROUND_REBUILD: 'off' }), false);
});
