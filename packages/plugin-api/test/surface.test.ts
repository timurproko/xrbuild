import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as main from '../index.ts';
import * as testing from '../testing.ts';
import * as browser from '../browser.js';

function surface(entry: object) {
  return Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => [name,
    typeof value === 'function' ? /^class\s/.test(Function.prototype.toString.call(value)) ? { kind: 'class' } : { kind: 'function', length: value.length }
      : { kind: value === null ? 'null' : typeof value }]));
}
const actual = { version: main.PLUGIN_API_VERSION, main: surface(main), testing: surface(testing), browser: surface(browser) };
const file = new URL('../api-surface.json', import.meta.url);
if (process.env.UPDATE_PLUGIN_API_SURFACE === '1') await fs.writeFile(file, JSON.stringify(actual, null, 2) + '\n');
test('plugin API export surface is pinned', async () => {
  assert.deepEqual(actual, JSON.parse(await fs.readFile(file, 'utf8')),
    'Plugin API changed: additions require updating api-surface.json (UPDATE_PLUGIN_API_SURFACE=1). Removals or kind changes also require PLUGIN_API_VERSION + 1 and a plugin update.');
});
test('production entry contains no testing helpers', () => {
  for (const name of Object.keys(testing)) assert.equal(name in main, false, name);
});
