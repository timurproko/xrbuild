import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { definePanelExtension, PANEL_EXTENSION_VERSION } from '../browser.js';

test('browser entry is a Node-free leaf and validates its version-one mount', async () => {
  const source = await fs.readFile(new URL('../browser.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /(?:import\s|import\(|require\(|node:)/);
  assert.equal(PANEL_EXTENSION_VERSION, 1);
  assert.throws(() => definePanelExtension(null), /mount function/);
  const mount = () => () => {};
  const entry = definePanelExtension(mount);
  assert.equal(entry.mount, mount); assert.equal(entry.version, 1); assert.ok(Object.isFrozen(entry));
});
