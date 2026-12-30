import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { definePanelExtension, PANEL_EXTENSION_VERSION, RUN_DECLARATION_VERSION, validateRunDeclaration } from '../browser.js';

/** Runtime import specifiers: JSDoc type references are erased and never count. */
const imports = (source: string) => [...source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]|require\(/g)].map(m => m[1] ?? m[2] ?? 'require');

test('browser entry is Node-free: its only import is the dependency-free Run declaration leaf', async () => {
  const source = await fs.readFile(new URL('../browser.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /node:|require\(|import\(/);
  assert.deepEqual(imports(source), ['@xr-build/control-panel/run-declarations']);
  const leaf = await fs.readFile(fileURLToPath(import.meta.resolve('@xr-build/control-panel/run-declarations')), 'utf8');
  assert.deepEqual(imports(leaf), [], 'the Run declaration module imports nothing');
  assert.doesNotMatch(leaf, /\b(?:document|window|localStorage|fetch|process|globalThis)\b/, 'it reads no DOM, storage, network or environment');
  assert.equal(PANEL_EXTENSION_VERSION, 1);
  assert.throws(() => definePanelExtension(null), /mount function/);
  const mount = () => () => {};
  const entry = definePanelExtension(mount);
  assert.equal(entry.mount, mount); assert.equal(entry.version, 1); assert.ok(Object.isFrozen(entry));
  assert.equal(RUN_DECLARATION_VERSION, 1);
  assert.equal(validateRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' }, parameters: [] }).ok, true);
});
