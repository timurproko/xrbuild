import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import { logicalInputNames } from '../ui/shared/models/provider-choice.js';
import { appSource } from './app-source.ts';

test('input choices retain hand values while collapsing all saved provider names', () => {
  assert.deepEqual(logicalInputNames(['mouse', 'tracker', 'another', 'simulated', 'replay', 'keyboard']), ['mouse', 'hand', 'keyboard']);
  assert.deepEqual(logicalInputNames(['unknown-provider']), ['hand']);
  assert.deepEqual(logicalInputNames(['none', '', 'mouse', 'mouse']), ['mouse']);
  assert.deepEqual(logicalInputNames([]), []);
});

test('Apps labels the retained hand value Hands and offers it only where it runs', async () => {
  const app = await appSource();
  const declarations = await fs.readFile(new URL('../ui/shared/models/platform-declarations.js', import.meta.url), 'utf8');
  assert.match(declarations, /options: \[\{ value: 'mouse', label: 'Mouse' \}, \{ value: 'keyboard', label: 'Keyboard' \}, \{ value: 'hand', label: 'Hands', availableWhen: \{ equals: \[\{ fact: 'handsAvailable' \}, true\] \} \}\]/);
  assert.match(app, /handsAvailable: handsOffered\(p, m\)/);
  assert.doesNotMatch(app + declarations, /Hands \(unavailable\)/);
});
