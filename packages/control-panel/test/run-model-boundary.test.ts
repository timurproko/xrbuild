// The pure Run/preset/platform/save models stay pure: their whole import graph is browser-safe sibling modules that
// read no DOM, page globals, storage, network, timers, clock, randomness or filesystem. Kept outside the timed
// `test:run-model` set (it reads source files).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ui = path.join(path.dirname(fileURLToPath(import.meta.url)), '../ui');
const ROOTS = ['shared/models/run-model.ts', 'shared/models/run-resolver.ts', 'shared/models/run-preset-model.ts', 'shared/models/platform-state.ts', 'shared/models/settings-save-state.ts', 'shared/models/run-parameter-summary.ts', 'shared/models/platform-order.ts'];
const FORBIDDEN = /\b(document|window|localStorage|sessionStorage|navigator|fetch|XMLHttpRequest|EventSource|BroadcastChannel|setTimeout|setInterval|requestAnimationFrame|Date\.now|Math\.random|crypto|process|require)\b/;
const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, "''");

test('the pure model graph imports only browser-safe siblings and touches no page, IO or clock', async () => {
  const seen = new Set<string>(), queue = [...ROOTS];
  while (queue.length) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = await readFile(path.join(ui, file), 'utf8');
    for (const [, spec] of source.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/gm)) {
      assert.match(spec, /^\.\.?\/(?:[a-z0-9-]+\/)?[a-z0-9-]+\.(?:ts|js)$/, `${file} imports ${spec}: only sibling ui modules or the shared folder above`);
      queue.push(path.posix.join(path.posix.dirname(file), spec));
    }
    assert.doesNotMatch(stripComments(source), /\bimport\s*\(/, `${file} has no dynamic import`);
    const found = stripComments(source).match(FORBIDDEN);
    assert.equal(found, null, `${file} uses ${found?.[0]}`);
  }
  assert.ok(seen.size >= ROOTS.length);
});

test('importing the models has no side effects on page globals', async () => {
  const before = Object.keys(globalThis).sort().join(',');
  for (const file of ROOTS) await import(path.join(ui, file).replace(/\\/g, '/').replace(/^([A-Za-z]):/, 'file:///$1:'));
  assert.equal(Object.keys(globalThis).sort().join(','), before);
});
