import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HeadsetRuntimeProgress } from '../src/headset-runtime-progress.ts';

// Move the clock separately from the tiny timers so tests don't depend on wall-clock scheduling.
const never = new Promise<never>(() => {});

test('Dev allows new module progress past ten seconds but not duplicate URLs, boot or errors', async () => {
  let now = 0;
  const progress = new HeadsetRuntimeProgress('dev', () => now);
  progress.mark('html'); progress.mark('boot');
  now = 9_000; progress.mark('module', '/src/app.ts');
  now = 11_000; progress.mark('loaded');
  assert.equal(await progress.wait(Promise.resolve('ready')), 'ready');
  now = 21_001;
  progress.mark('module', '/src/app.ts'); progress.mark('boot'); progress.mark('script-error');
  await assert.rejects(progress.wait(never), /stopped making startup progress/);
  assert.match(progress.describe(), /runtime connected after 21\.0s.*1 Dev scripts served.*could not load a script/);
});

test('a stream of Dev modules does not extend the hard limit; Built retains ten seconds', async () => {
  let now = 0;
  const dev = new HeadsetRuntimeProgress('dev', () => now);
  for (let i = 1; i <= 5; i++) { now = i * 9_000; dev.mark('module', `/module/${i}`); }
  await assert.rejects(dev.wait(never), /reached its startup time limit/);
  assert.match(dev.describe(), /Dev modules loading after 45\.0s/);
  now = 0;
  const built = new HeadsetRuntimeProgress('built', () => now);
  now = 9_999; built.mark('xr-requested');
  now = 10_000;
  await assert.rejects(built.wait(never), /reached its startup time limit/);
});
