// Intent: the panel's ui folder keeps dependencies running one way (application pages, then features, then state, then
// services, then the design system, then shared code), so a lower layer never imports a higher one. The task that
// restructured ui/ asked for this test: "Add a test that fails when a lower layer imports a higher one."
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ui = path.join(path.dirname(fileURLToPath(import.meta.url)), '../ui');

/** Lowest first: a layer may import itself and anything below it. The gallery is a consumer of everything. */
export const LAYERS = ['shared', 'design-system', 'services', 'state', 'features', 'pages', 'gallery'] as const;
const rank = (file: string): number => LAYERS.indexOf(file.split('/')[0] as (typeof LAYERS)[number]);

/** Every import, re-export and dynamic import specifier with its line, comments excluded. */
export function specifiers(source: string): Array<{ line: number; target: string }> {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');
  return [...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\1/g)]
    .map(m => ({ line: code.slice(0, m.index).split('\n').length, target: m[2]! }));
}

/** Where a specifier points, as a ui-relative path, or null for a package, an SDK url or a file outside ui. */
export function resolveTarget(from: string, target: string): string | null {
  const joined = target.startsWith('/') ? target.slice(1) : target.startsWith('.') ? path.posix.join(path.posix.dirname(from), target) : null;
  if (joined === null || joined.startsWith('..')) return null;
  return joined;
}

/** One line per import that points from a lower layer up to a higher one, or at a path that names no layer. */
export function layerViolations(sources: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [file, source] of Object.entries(sources)) {
    const from = rank(file);
    for (const { line, target } of specifiers(source)) {
      const to = resolveTarget(file, target);
      if (to === null || /^(?:sdk|vendor)\//.test(to)) continue;
      if (rank(to) < 0) { found.push(`${file}:${line} imports ${to}, which is outside every layer`); continue; }
      if (rank(to) > from) found.push(`${file}:${line} (${LAYERS[from]}) imports ${to} (${LAYERS[rank(to)]})`);
    }
  }
  return found;
}

function readTree(dir = ui, prefix = ''): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix + entry.name;
    if (entry.isDirectory()) Object.assign(files, readTree(path.join(dir, entry.name), `${rel}/`));
    else if (/\.(?:js|mjs|ts|tsx)$/.test(entry.name) && !/\.d\.ts$/.test(entry.name)) files[rel] = readFileSync(path.join(dir, entry.name), 'utf8');
  }
  return files;
}

test('every ui folder is a layer and no module imports a higher layer', () => {
  const tree = readTree();
  assert.ok(Object.keys(tree).length > 150, 'the tree was read');
  assert.deepEqual(Object.keys(tree).filter(file => rank(file) < 0), [], 'a module outside every layer folder');
  assert.deepEqual(layerViolations(tree), []);
});

test('a lower layer importing a higher one is named with its file, line and both layers', () => {
  const sources = {
    'design-system/components/button.tsx': "import { Hands } from '../../features/hands/page.tsx';\nimport { cls } from '../../shared/classes.js';",
    'shared/storage.ts': "const later = import('../state/store.ts');",
    'state/store.ts': "import { api } from '/services/apps-api.js';",
    'services/apps-api.js': "import { Page } from '../pages/apps.js';",
    'features/apps/header.js': "import { Button } from '../../design-system/components/button.tsx';\nimport '../../pages/style.css';",
    'pages/apps.js': "import { run } from '../features/apps/api.js'; // import { skipped } from '../../shared/x.js';",
  };
  assert.deepEqual(layerViolations(sources), [
    'design-system/components/button.tsx:1 (design-system) imports features/hands/page.tsx (features)',
    'shared/storage.ts:1 (shared) imports state/store.ts (state)',
    'services/apps-api.js:1 (services) imports pages/apps.js (pages)',
    'features/apps/header.js:2 (features) imports pages/style.css (pages)',
  ]);
});
