import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { temporaryDirectorySync } from '../test-runner/temp.mjs';
import { collect, violations, repo } from './scan.mjs';

test('repository has no module boundary violations or baseline escape hatch', () => {
  const data = JSON.parse(fs.readFileSync(new URL('./data-reads.json', import.meta.url)));
  assert.deepEqual(violations(repo, data), [], 'Use published entries; data reads do not permit loading code.');
  for (const file of ['baseline.json', 'prune.mjs']) assert.equal(fs.existsSync(new URL(file, import.meta.url)), false, `${file} must not return`);
});
test('all import syntaxes, export maps, embedded rule and reasoned data reads', t => {
  const root = temporaryDirectorySync(t, { prefix: 'module-boundaries' });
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
  assert.ok(violations(root).some(v => v.file === 'packages/b/index.ts' && v.line === 1));
});
test('tools tests may load the temp helper by path, but not other tools internals', t => {
  // Intent: captain's choice on XR2-510 (option 1): tools tests import the temp helper by relative path without install.
  const root = temporaryDirectorySync(t, { prefix: 'temp-exempt' });
  const put = (name, value) => { const f = path.join(root, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, value); };
  put('tools/fetch-deps/a.test.mjs', "import { temporaryDirectory } from '../test-runner/temp.mjs';");
  put('tools/fetch-deps/b.test.mjs', "import { other } from '../test-runner/other.mjs';");
  put('tools/test-runner/temp.mjs', 'export const x = 1;');
  const found = collect(root).map(v => `${v.file}:${v.target}`);
  assert.deepEqual(found, ['tools/fetch-deps/b.test.mjs:../test-runner/other.mjs']);
});
