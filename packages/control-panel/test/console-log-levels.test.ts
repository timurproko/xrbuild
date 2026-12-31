// Intent: after a desktop run, the embedded browser's harmless startup lines stay in Logs as rows of their own without
// counting as errors, and a real error from the browser or the app still counts. Source: the Logs alert lit after every
// desktop run of Voice Assistant and UI Kit on a Windows PC.
import test from 'node:test';
import assert from 'node:assert/strict';
import { logEntries } from '../ui/features/console/console.ts';
import { BROWSER_GPU_EXIT, HARMLESS_BROWSER_LINES } from './chromium-log-lines.fixture.ts';

test("the browser's harmless startup lines are App rows of their own, tagged browser, and not errors", () => {
  const [registry, otherRegistry, cache] = HARMLESS_BROWSER_LINES;
  const entries = logEntries(['    0.667 [channel] listening on 127.0.0.1:50295', registry, otherRegistry,
    '    1.060 [host] first page frame (GPU shared texture)', cache], { startedMs: 0, now: 0 });
  assert.deepEqual(entries.map(e => [e.badge, e.source, e.level, e.text]), [
    ['channel', 'app', 'info', 'listening on 127.0.0.1:50295'],
    ['browser', 'app', 'info', registry],
    ['browser', 'app', 'info', otherRegistry],
    ['host', 'app', 'info', 'first page frame (GPU shared texture)'],
    ['browser', 'app', 'info', cache],
  ]);
});

test('a real browser error and an app error still count as errors', () => {
  const entries = logEntries([BROWSER_GPU_EXIT, '    2.110 [page] Uncaught Error: voice model not found  (https://app.local/assets/index.js:41)'], { startedMs: 0, now: 0 });
  assert.deepEqual(entries.map(e => [e.badge, e.level]), [['browser', 'err'], ['page', 'err']]);
});
