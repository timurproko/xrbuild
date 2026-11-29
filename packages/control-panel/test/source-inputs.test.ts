import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { sourceInputs, assertSourceEntries } from '../src/source-inputs.ts';
import { buildInventory } from '../src/embedded-inputs.ts';

test('source entry checks reject omitted compiled targets across manifest entry forms', () => {
  for (const entry of [
    { exports: './dist/index.js' }, { main: './build/index.js' }, { module: './dist/index.mjs' },
    { types: './dist/index.d.ts' }, { browser: './dist/browser.js' },
    { exports: { '.': { import: './src/index.js', require: './dist/index.cjs' } } },
    { exports: { './*': './dist/*.js' } },
  ]) assert.throws(() => assertSourceEntries({ name: 'helper', ...entry }, ['package.json', 'src/index.js']), /local package entry.*missing from source payload/);
  assertSourceEntries({ name: 'helper', exports: { '.': './src/index.js', './*': './src/*.js' } }, ['src/index.js']);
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
