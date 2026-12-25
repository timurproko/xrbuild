import test from 'node:test';
import assert from 'node:assert/strict';
import { logEntries, LOG_SOURCES } from '../ui/features/console/console.js';

test('log source chips run App, Hands, Jobs, then Panel', () => {
  assert.deepEqual(LOG_SOURCES.map(([id]) => id), ['app', 'hands', 'jobs', 'panel']);
});

test("the app's dev server lines count and read as App; the panel's own lines stay Panel", () => {
  const [dev, panel] = logEntries(['[dev] VITE ready in 240 ms', '[panel] starting the dev server'], { now: 0 });
  assert.deepEqual([dev.source, dev.badge], ['app', 'App']);
  assert.deepEqual([panel.source, panel.badge], ['panel', 'panel']);
});
