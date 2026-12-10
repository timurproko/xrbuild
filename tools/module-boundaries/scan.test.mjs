import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { collect, violations, key, ratchet, repo } from './scan.mjs';

test('repository boundaries only shrink', () => {
  const data = JSON.parse(fs.readFileSync(new URL('./data-reads.json', import.meta.url)));
  const baseline = JSON.parse(fs.readFileSync(new URL('./baseline.json', import.meta.url)));
  assert.deepEqual(ratchet(violations(repo, data), baseline), [], 'Use published entries; remove resolved baseline entries. Never add new exceptions.');
});
test('all import syntaxes, export maps, embedded rule, data reads and ratchet', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'module-boundaries-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (name, value) => { const f = path.join(root, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, value); };
  put('packages/a/package.json', JSON.stringify({ name: '@test/a', exports: { '.': './index.ts', './testing': './test.ts' } }));
  put('packages/a/index.ts', '');
  put('packages/b/package.json', JSON.stringify({ name: '@test/b' }));
  put('packages/b/index.ts', `import '../a/index.ts'; export * from '../a/index.ts';
import('@test/a/private'); require('../a/index.ts');
type T = import('../a/index.ts').T;
new URL('../a/index.ts', import.meta.url);
path.join(core, 'packages', 'a', 'index.ts');
path.resolve(REPO, 'packages/a/index.ts');
path.join(process.env.XRB_CORE, 'packages/a/index.ts');
const modules = createRequire(import.meta.url); modules.resolve('@test/a/private');
modules.resolve('@test/a/testing');
import '@test/a'; import '@test/a/testing';`);
  put('embedded/plugins/example/package.json', JSON.stringify({ name: 'example' }));
  put('embedded/plugins/example/index.mjs', `import '@test/a'; const modules = createRequire(import.meta.url); modules.resolve('@test/a');`);
  // Use a real core package name/location for embedded's core rule.
  put('packages/a/package.json', JSON.stringify({ name: '@test/a', exports: { '.': './index.ts', './testing': './test.ts' } }));
  const all = collect(root);
  assert.equal(all.length, 12);
  assert.ok(all.every(v => v.line > 0));
  const allowed = all.find(v => v.kind === 'core-path');
  assert.equal(violations(root, [{ ...allowed, reason: 'fixture data' }]).length, 9);
  assert.equal(violations(root, [{ ...allowed, reason: '' }]).length, 12);
  const baseline = [...new Set(all.map(key))];
  assert.deepEqual(ratchet(all, baseline), []);
  assert.match(ratchet(all, [])[0], /New boundary violation: packages\/b\/index.ts:1/);
  assert.match(ratchet([], baseline)[0], /Stale baseline entry/);
});
