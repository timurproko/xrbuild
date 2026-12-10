import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createDebugClient } from '../browser/client.mjs';

test('a paused run holds the debug cards still and resume shows the newest values', async () => {
  const client = createDebugClient({ WebSocket: class {} }), seen = [];
  const stop = client.subscribe('core.frame', () => seen.push(1));
  const before = seen.length;
  client.setPaused(true); client.setPlugins([]); assert.equal(seen.length, before, 'no card update while paused');
  client.setPaused(false); assert.ok(seen.length > before, 'resume refreshes the cards');
  stop(); client.close();
  assert.match(await readFile(new URL('../browser/board.mjs', import.meta.url), 'utf8'), /client\.setPaused\(!!live\?\.paused\);/);
});
