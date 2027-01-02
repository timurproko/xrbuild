// Intent: the composites (ui/design-system/composites) build on the primitives and a few shared scripts only, so a dialog, a
// menu or a setting renderer never reaches into a store, feature section or controller. Same allowlist idea as the
// primitives' boundary test, and it reuses that test's import reader.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { specifiers } from './design-system-boundary.test.ts';

const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), '../ui/design-system/composites');
const SHARED = new Set(['../design-system.js', '../enhancers/menu-keyboard.js', '../../shared/progress-autoclose.js', '../status-words.ts']);
const SIBLING = /^\.\/[a-z0-9-]+\.(?:tsx?)$/;
const PACKAGE = /^(?:react|react\/jsx-runtime|react-dom|react-dom\/client)$/;
const allowed = (target: string) => SIBLING.test(target) || PACKAGE.test(target) || SHARED.has(target) || target === '../components/index.ts';

test('the composites folder imports its own files, the primitives, React and four shared scripts', async () => {
  const files = (await readdir(folder)).filter(name => /\.tsx?$/.test(name));
  assert.ok(files.includes('index.ts') && files.includes('dialog.tsx') && files.includes('property-field.tsx'), 'the folder holds the composites');
  const found: string[] = [];
  for (const name of files) for (const { line, target } of specifiers(await readFile(path.join(folder, name), 'utf8'))) if (!allowed(target)) found.push(`${name}:${line} imports ${target}`);
  assert.deepEqual(found, []);
});
