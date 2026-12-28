// Intent: the panel server keeps its layers one way: shared models, then platform, then flat helpers, then feature
// modules, then the app (panel.ts and server.ts). A lower layer never imports a higher one, a feature reaches another
// feature only through its contracts.ts, and src reads ui/ only through ui/shared/models. Source: the panel server split
// plan, first step: "add the guardrail tests later parts must pass, before any code moves". The ui/ rules are in
// test/ui-layers.test.ts.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { specifiers } from './ui-layers.test.ts';

const pkg = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Lowest first: a layer may import itself and anything below it. */
export const SERVER_LAYERS = ['model', 'platform', 'helpers', 'features', 'app'] as const;

const APP_FILES = new Set(['src/panel.ts', 'src/server.ts']);

/** The layer of a package-relative source path, or -1 for a file that sits in no layer. */
export function serverRank(file: string): number {
  if (file.startsWith('ui/shared/models/')) return 0;
  if (file.startsWith('src/platform/')) return 1;
  if (APP_FILES.has(file)) return 4;
  if (/^src\/features\/[^/]+\//.test(file)) return 3;
  if (/^src\/[^/]+\.(?:ts|mjs|js)$/.test(file)) return 2;
  return -1;
}

/** The feature folder a package-relative path belongs to, or null outside src/features. */
export function featureOf(file: string): string | null {
  return /^src\/features\/([^/]+)\//.exec(file)?.[1] ?? null;
}

/**
 * Imports that break a rule today, each listed by the importing file and the target it reaches. A listed pair is
 * waived; a pair that no import matches any more fails the test, so the list only shrinks. The groups name the rule
 * each waives; the composition-root and models parts remove them.
 */
export const ALLOWANCE: ReadonlyArray<readonly [file: string, target: string]> = [
  // src reads ui/ only through ui/shared/models; these are the other ui files it reads today.
  ['src/app-ai.ts', 'ui/shared/ai-notices.ts'],
  ['src/app-ai.ts', 'ui/shared/app-ai-choices.ts'],
  ['src/app-ai-settings.ts', 'ui/shared/app-ai-choices.ts'],
  ['src/run-settings-api.ts', 'ui/shared/app-ai-choices.ts'],
  ['src/debug-tools.ts', 'ui/shared/shortcut.js'],
  ['src/host-runner.ts', 'ui/shared/shortcut.js'],
  ['src/package-content.ts', 'ui/shared/shortcut.js'],
  ['src/plugin-manager.ts', 'ui/shared/shortcut.js'],
  ['src/jobs.ts', 'ui/shared/job-lines.js'],
  ['src/packaging.ts', 'ui/shared/job-lines.js'],
  ['src/headset-adb.ts', 'ui/shared/headset-notices.ts'],
  ['src/panel.ts', 'ui/shared/headset-notices.ts'],
  ['src/hand-mesh-setup.ts', 'ui/shared/hand-mesh-name.js'],
  ['src/navigation.ts', 'ui/services/hands-routes.js'],
  ['src/server.ts', 'ui/services/hands-routes.js'],
  ['src/dev.ts', 'ui/design-system/enhancers/preparation-progress.js'],
  ['src/server.ts', 'ui/gallery/fixtures/prerequisite-setup-fixture.js'],
  // A helper reaches the app layer: public entries that re-export the server or Panel, and type imports of its options.
  ['src/dev.ts', 'src/server.ts'],
  ['src/dev.ts', 'src/panel.ts'],
  ['src/testing.ts', 'src/server.ts'],
  ['src/dev-preparation.ts', 'src/panel.ts'],
  ['src/panel-front-lifecycle.ts', 'src/server.ts'],
  ['src/panel-handoff.ts', 'src/server.ts'],
  ['src/panel-worker.ts', 'src/server.ts'],
  // A shared model imports a ui module that is not a model.
  ['ui/shared/models/plugin-model.js', 'ui/shared/hand-mesh-name.js'],
  ['ui/shared/models/run-settings-state.js', 'ui/shared/panel-availability.js'],
];

/** Why an import from `file` (in layer `from`) to `to` breaks a rule, or null when it does not. */
function importProblem(file: string, from: number, to: string, line: number): string | null {
  if (to.startsWith('ui/')) {
    if (from === 0) return `${file}:${line} (model) imports ${to}: models import only models`;
    return `${file}:${line} (${SERVER_LAYERS[from]}) imports ${to} (ui outside ui/shared/models)`;
  }
  const toRank = serverRank(to);
  if (toRank < 0) return `${file}:${line} imports ${to}, which sits in no layer`;
  if (from === 3 && toRank === 3) {
    const own = featureOf(file), other = featureOf(to);
    if (own === other || /\/contracts\.ts$/.test(to)) return null;
    return `${file}:${line} (features) imports ${to} (features): reach feature ${other} through its contracts.ts`;
  }
  if (toRank > from) return `${file}:${line} (${SERVER_LAYERS[from]}) imports ${to} (${SERVER_LAYERS[toRank]})`;
  return null;
}

/**
 * One line per import that breaks the rules, given every source file by its package-relative path. A listed pair in
 * `allowance` is waived, and a listed pair that matches no import is reported as stale.
 */
export function serverLayerViolations(sources: Record<string, string>, allowance: ReadonlyArray<readonly [string, string]> = ALLOWANCE): string[] {
  const found: string[] = [];
  const used = new Set<string>();
  for (const [file, source] of Object.entries(sources)) {
    const from = serverRank(file);
    if (from < 0) { found.push(`${file} sits in no layer; put it in src/platform, src/features/<id>, a flat src file, or ui/shared/models`); continue; }
    for (const { line, target } of specifiers(source)) {
      if (!target.startsWith('.')) continue;
      const to = path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
      if (to.startsWith('..') || to.startsWith('ui/shared/models/') || !(to.startsWith('src/') || to.startsWith('ui/'))) continue;
      const problem = importProblem(file, from, to, line);
      if (problem === null) continue;
      const key = `${file} ${to}`;
      if (allowance.some(([f, t]) => `${f} ${t}` === key)) { used.add(key); continue; }
      found.push(problem);
    }
  }
  for (const [file, target] of allowance) {
    if (!used.has(`${file} ${target}`)) found.push(`allowance entry ${file} -> ${target} matches no import; remove the entry`);
  }
  return found;
}

function readTree(dir: string, prefix: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of readdirSync(path.join(pkg, dir), { withFileTypes: true })) {
    const rel = `${prefix}${entry.name}`;
    if (entry.isDirectory()) Object.assign(files, readTree(`${dir}/${entry.name}`, `${rel}/`));
    else if (/\.(?:js|mjs|ts)$/.test(entry.name) && !/\.d\.ts$/.test(entry.name)) files[rel] = readFileSync(path.join(pkg, dir, entry.name), 'utf8');
  }
  return files;
}

test('every server source file sits in a layer and the panel server imports only downward', () => {
  const sources = { ...readTree('src', 'src/'), ...readTree('ui/shared/models', 'ui/shared/models/') };
  assert.ok(Object.keys(sources).length > 100, 'the server tree was read');
  assert.deepEqual(serverLayerViolations(sources), []);
});

test('a broken import names its file, line and both layers, and a stale allowance entry is named', () => {
  const sources = {
    'src/platform/ports.ts': "import { panel } from '../panel.ts';",
    'src/helpers.ts': "export { run } from './features/runs/service.ts';",
    'src/features/runs/service.ts': "import { jobs } from '../jobs/service.ts';\nimport { api } from '../projects/contracts.ts';",
    'src/features/projects/contracts.ts': "import { run } from '../runs/service.ts';",
    'src/features/projects/index.ts': "import { shortcut } from '../../../ui/shared/shortcut.js';\nimport { list } from '../../../ui/shared/models/projects.js';",
    'src/navigation.ts': "const late = import('./server.ts');",
    'src/server.ts': "import { x } from '../ui/shared/models/run-model.js';",
    'ui/shared/models/run-model.js': "import { y } from '../../../src/platform/ports.ts';",
  };
  assert.deepEqual(serverLayerViolations(sources, [['src/navigation.ts', 'ui/services/hands-routes.js']]), [
    'src/platform/ports.ts:1 (platform) imports src/panel.ts (app)',
    'src/helpers.ts:1 (helpers) imports src/features/runs/service.ts (features)',
    'src/features/runs/service.ts:1 (features) imports src/features/jobs/service.ts (features): reach feature jobs through its contracts.ts',
    'src/features/projects/contracts.ts:1 (features) imports src/features/runs/service.ts (features): reach feature runs through its contracts.ts',
    'src/features/projects/index.ts:1 (features) imports ui/shared/shortcut.js (ui outside ui/shared/models)',
    'src/navigation.ts:1 (helpers) imports src/server.ts (app)',
    'ui/shared/models/run-model.js:1 (model) imports src/platform/ports.ts (platform)',
    'allowance entry src/navigation.ts -> ui/services/hands-routes.js matches no import; remove the entry',
  ]);
});
