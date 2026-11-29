import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { sourceInputs, assertSourceEntries } from '../src/source-inputs.ts';
import { buildInventory } from '../src/embedded-inputs.ts';

async function entryFixture(t: { after(fn: () => Promise<void>): void }, files: string[]) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'source-entries-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const name of files) { const file = path.join(root, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, 'export {};'); }
  return root;
}

test('source entry checks compare every original target across manifest entry forms', async t => {
  const original = ['src/index.js', 'dist/index.js', 'build/index.js', 'dist/index.mjs', 'dist/index.d.ts', 'dist/browser.js', 'dist/index.cjs'];
  const root = await entryFixture(t, original);
  for (const entry of [
    { exports: './dist/index.js' }, { main: './build/index.js' }, { module: './dist/index.mjs' },
    { bin: './dist/index.js' }, { bin: { helper: './dist/index.js' } },
    { types: './dist/index.d.ts' }, { typings: './dist/index.d.ts' }, { browser: './dist/browser.js' },
    { browser: { './src/index.js': './dist/browser.js' } },
    { imports: { '#helper': './dist/index.js' } },
    { exports: { '.': { import: './src/index.js', require: './dist/index.cjs' } } },
    { exports: { './*': './dist/*.js' } },
  ]) await assert.rejects(assertSourceEntries({ name: 'helper', ...entry }, ['src/index.js'], root), /helper: .*target.*excluded from source payload/);
  await assertSourceEntries({ name: 'helper', exports: { '.': './src/index.js', './*': './src/*.js' }, imports: { '#helper': './src/index.js' }, bin: { helper: './src/index.js' } }, ['src/index.js'], root);
});

test('mixed retained and omitted wildcard matches block exports, imports and conditional patterns', async t => {
  const root = await entryFixture(t, ['src/index.js', 'dist/index.js']);
  for (const entry of [
    { exports: { './*': './*/index.js' } },
    { exports: { './*': { import: './src/index.js', default: ['./*/index.js', null] } } },
    { imports: { '#helper/*': './*/index.js' } },
    { imports: { '#helper/*': { node: './*/index.js' } } },
    { typesVersions: { '*': { '*': ['./*/index.js'] } } },
  ]) {
    await assert.rejects(assertSourceEntries({ name: 'helper', ...entry }, ['src/index.js'], root), /helper: (?:exports|imports|typesVersions).*dist\/index.js, excluded from source payload/);
    await assertSourceEntries({ name: 'helper', ...entry }, ['src/index.js', 'dist/index.js'], root);
  }
});

test('unprovable entry forms fail with package and manifest-field diagnostics', async t => {
  const root = await entryFixture(t, ['src/index.js']);
  for (const [field, entry] of [
    ['exports', { exports: './src/index.js?raw' }],
    ['exports', { exports: './src/*.js' }],
    ['imports', { imports: { '#helper': './src/*.js' } }],
    ['exports', { exports: { './*': './src/*/*/index.js' } }],
    ['imports', { imports: { '#helper': 'external-package/*' } }],
    ['main', { main: './src/*.js' }], ['module', { module: './src/*.js' }],
    ['bin', { bin: { helper: './src/*.js' } }], ['types', { types: './src/*.js' }],
    ['exports', { exports: './src' }], ['directories', { directories: { bin: './src' } }],
  ] as const) await assert.rejects(assertSourceEntries({ name: 'helper', ...entry }, ['src/index.js'], root), new RegExp(`helper: ${field}.*cannot establish completeness`));
  await assert.rejects(assertSourceEntries({ name: 'helper', exports: './missing.js' }, ['missing.js'], root), /exports:.*no concrete original files/);
  await fs.symlink(path.join(root, 'src'), path.join(root, 'linked'), 'junction');
  await assert.rejects(assertSourceEntries({ name: 'helper', exports: { './*': './*/index.js' } }, ['src/index.js'], root), /exports.*linked\/unsupported original target linked/);
  await fs.unlink(path.join(root, 'linked')); await fs.mkdir(path.join(root, 'node_modules'));
  await assert.rejects(assertSourceEntries({ name: 'helper', typesVersions: { '*': { '*': ['./*/index.js'] } } }, ['src/index.js'], root), /typesVersions.*pattern crosses an installed node_modules tree/);
});

test('only fully accounted local-package mirror hardlinks receive the source-only exception', async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const owner = await fs.mkdtemp(path.join(scratch, 'source-links-'));
  t.after(() => fs.rm(owner, { recursive: true, force: true }));
  const source = path.join(owner, 'app'), helper = path.join(owner, 'helper');
  const mirror = path.join(source, 'node_modules/.pnpm/helper@file+..+helper/node_modules/helper');
  await fs.mkdir(helper); await fs.mkdir(mirror, { recursive: true });
  const file = path.join(helper, 'index.js'), copy = path.join(mirror, 'index.js');
  await fs.writeFile(file, 'export const value = 42;'); await fs.link(file, copy);
  const reader = sourceInputs(source, owner); await reader.registerPackage(helper, 'helper', 'file:../helper');
  assert.deepEqual((await reader.inventory(helper, [])).files, ['index.js']);
  await assert.rejects(buildInventory(helper), /link/, 'no change to ordinary inventory link policy');
  await fs.link(file, path.join(owner, 'unknown-alias.js'));
  await assert.rejects(reader.inventory(helper, []), /hard link is not fully accounted for/);
  await fs.unlink(copy); await fs.writeFile(copy, 'export const value = 42;');
  await assert.rejects(reader.inventory(helper, []), /hard link is not fully accounted for/, 'equal bytes are not identity proof');
});

test('nested selected package mirrors are counted together without permitting unknown aliases', async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const owner = await fs.mkdtemp(path.join(scratch, 'source-nested-'));
  t.after(() => fs.rm(owner, { recursive: true, force: true }));
  const source = path.join(owner, 'app'), helper = path.join(owner, 'helper'), child = path.join(helper, '.hidden/child');
  const parentMirror = path.join(source, 'node_modules/.pnpm/helper@file+..+helper/node_modules/helper/.hidden/child');
  const childMirror = path.join(source, 'node_modules/.pnpm/child@file+..+helper+.hidden+child/node_modules/child');
  for (const directory of [child, parentMirror, childMirror]) await fs.mkdir(directory, { recursive: true });
  const file = path.join(child, 'index.js'); await fs.writeFile(file, 'export {};');
  await fs.link(file, path.join(parentMirror, 'index.js')); await fs.link(file, path.join(childMirror, 'index.js'));
  const reader = sourceInputs(source, owner);
  await reader.registerPackage(helper, 'helper', 'file:../helper'); await reader.registerPackage(child, 'child', 'file:../helper/.hidden/child');
  assert.deepEqual((await reader.inventory(helper, [])).files, ['.hidden/child/index.js']);
  await fs.link(file, path.join(owner, 'unknown-alias.js'));
  await assert.rejects(reader.inventory(helper, []), /hard link is not fully accounted for/);
});

test('a mirror-shaped location without a locked file dependency cannot authorize links', async t => {
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const owner = await fs.mkdtemp(path.join(scratch, 'source-unproven-'));
  t.after(() => fs.rm(owner, { recursive: true, force: true }));
  const source = path.join(owner, 'app'), helper = path.join(owner, 'helper');
  const mirror = path.join(source, 'node_modules/.pnpm/helper@file+..+helper/node_modules/helper');
  await fs.mkdir(helper); await fs.mkdir(mirror, { recursive: true });
  await fs.writeFile(path.join(helper, 'index.js'), 'export {};');
  await fs.link(path.join(helper, 'index.js'), path.join(mirror, 'index.js'));
  const reader = sourceInputs(source, owner); await reader.registerPackage(helper, 'helper', 'link:../helper');
  await assert.rejects(reader.inventory(helper, []), /hard link is not fully accounted for/);
});
