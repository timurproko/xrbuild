// Intent: the design system's primitives (ui/design-system/components) are the layer every feature builds on, so they import
// no store, feature section, controller or page module. Same idea as openspec/specs/module-boundaries: an allowlist of
// entries, and a failure that names the file, line and target.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), '../ui/design-system/components');
// The two shared script modules a primitive may read: the icon set and text helpers, and the tab-order keyboard rules.
const SHARED_SCRIPTS = new Set(['../design-system.js', '../enhancers/tab-reorder.js']);
const SIBLING = /^\.\/[a-z0-9-]+\.(?:tsx?)$/;
const PACKAGE = /^(?:react|react\/jsx-runtime|react-dom|react-dom\/client)$/;

/** Every import, re-export and dynamic import specifier with its line, comments excluded. */
export function specifiers(source: string): Array<{ line: number; target: string }> {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');
  const found: Array<{ line: number; target: string }> = [];
  for (const match of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(['"])([^'"]+)\1/g)) {
    found.push({ line: code.slice(0, match.index).split('\n').length, target: match[2]! });
  }
  return found;
}

export function violations(file: string, source: string): string[] {
  return specifiers(source)
    .filter(({ target }) => !(SIBLING.test(target) || PACKAGE.test(target) || SHARED_SCRIPTS.has(target)))
    .map(({ line, target }) => `${file}:${line} imports ${target}`);
}

test('the design-system folder imports only its own files, React and the two shared script modules', async () => {
  const files = (await readdir(folder)).filter(name => /\.tsx?$/.test(name));
  assert.ok(files.includes('index.ts') && files.length >= 15, 'the folder holds the primitives');
  const found: string[] = [];
  for (const name of files) found.push(...violations(name, await readFile(path.join(folder, name), 'utf8')));
  assert.deepEqual(found, []);
});

test('a store, a feature, a controller or a page imported from a primitive is named with its file and line', () => {
  const source = [
    "import { useStore } from '../store.ts';",
    "import { panelStore } from '../panel-store.ts';",
    "import { Hands } from '../hands/page.tsx';",
    "import { SettingsCard } from '../settings-card.tsx';",
    "import { renderDetail } from '../../apps/detail.js';",
    "import { openConsole } from '../../console.js';",
    "import { Button } from './button.tsx';",
    "import { useRef } from 'react';",
    "const later = import('../sections/app.tsx');",
    "// import { skipped } from '../store.ts';",
  ].join('\n');
  assert.deepEqual(violations('x.tsx', source), [
    'x.tsx:1 imports ../store.ts', 'x.tsx:2 imports ../panel-store.ts', 'x.tsx:3 imports ../hands/page.tsx', 'x.tsx:4 imports ../settings-card.tsx',
    'x.tsx:5 imports ../../apps/detail.js', 'x.tsx:6 imports ../../console.js', 'x.tsx:9 imports ../sections/app.tsx',
  ]);
});
